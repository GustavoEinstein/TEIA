use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::Instant;

use axum::{
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use once_cell::sync::Lazy;
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::{auth::SuperuserAuth, AppState};

static BNCC_CODE_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)\b((?:EF|EM|EI)\d{2}[A-Z]{2,4}\d{2,3})\b").unwrap());

const VALID_PERFORMATIVES: [&str; 12] = [
    "cfp",
    "propose",
    "accept-proposal",
    "reject-proposal",
    "inform",
    "inform-done",
    "inform-result",
    "request",
    "refuse",
    "agree",
    "failure",
    "cancel",
];

#[derive(Debug, Clone, Serialize)]
pub struct ValidationIssue {
    pub element_id: Option<String>,
    pub link_id: Option<String>,
    pub rule: String,
    pub severity: &'static str,
    pub message: String,
    pub suggestion: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct SoftgoalEvaluation {
    pub id: String,
    pub actor_id: String,
    pub actor_name: String,
    pub text: String,
    pub score: i32,
    pub status: &'static str,
    pub contributions: Vec<Value>,
}

#[derive(Debug, Clone)]
struct ElemMeta {
    id: String,
    text: String,
    elem_type: String,
    parent_actor: Option<String>,
    is_dependum: bool,
}

fn is_container_type(t: &str) -> bool {
    matches!(t, "istar.Actor" | "istar.Agent" | "istar.Role")
}

fn is_intentional_type(t: &str) -> bool {
    matches!(t, "istar.Goal" | "istar.Quality" | "istar.Task" | "istar.Resource")
}

fn is_goal_or_task(t: &str) -> bool {
    matches!(t, "istar.Goal" | "istar.Task")
}

fn contribution_weight(label: &str) -> i32 {
    match label {
        "make" => 2,
        "help" => 1,
        "hurt" => -1,
        "break" => -2,
        _ => 0,
    }
}

fn softgoal_status(score: i32, has_break: bool, has_make: bool) -> &'static str {
    if has_break && !has_make {
        "Denied"
    } else if has_make && !has_break && score >= 2 {
        "Satisficed"
    } else if score > 0 {
        "Weakly Satisficed"
    } else if score < 0 {
        "Weakly Denied"
    } else {
        "Neutral"
    }
}

fn has_cycle(adj: &HashMap<String, Vec<String>>) -> Vec<String> {
    let mut visited: HashSet<String> = HashSet::new();
    let mut stack: HashSet<String> = HashSet::new();
    let mut cycle_nodes: Vec<String> = Vec::new();

    fn dfs(
        u: &str,
        adj: &HashMap<String, Vec<String>>,
        visited: &mut HashSet<String>,
        stack: &mut HashSet<String>,
        cycle_nodes: &mut Vec<String>,
    ) {
        visited.insert(u.to_string());
        stack.insert(u.to_string());
        if let Some(neighbors) = adj.get(u) {
            for v in neighbors {
                if !visited.contains(v) {
                    dfs(v, adj, visited, stack, cycle_nodes);
                } else if stack.contains(v) {
                    cycle_nodes.push(v.clone());
                }
            }
        }
        stack.remove(u);
    }

    for node in adj.keys() {
        if !visited.contains(node) {
            dfs(node, adj, &mut visited, &mut stack, &mut cycle_nodes);
        }
    }
    cycle_nodes
}

/// Motor determinístico de validação iStar 2.0 / piStar (espelha 100% jhcp/piStar constraints.js + ciclos + avaliação de Softgoals)
pub fn validate_istar_json(model: &Value) -> Value {
    let started = Instant::now();
    let mut errors: Vec<ValidationIssue> = Vec::new();
    let mut warnings: Vec<ValidationIssue> = Vec::new();

    let actors = model.get("actors").and_then(|v| v.as_array());
    let dependencies = model.get("dependencies").and_then(|v| v.as_array());
    let links = model.get("links").and_then(|v| v.as_array());

    if actors.is_none() {
        errors.push(ValidationIssue {
            element_id: None,
            link_id: None,
            rule: "PISTAR_SCHEMA_ACTORS".to_string(),
            severity: "error",
            message: "Campo obrigatório 'actors' ausente ou inválido no JSON piStar.".to_string(),
            suggestion: "Inclua um array 'actors' seguindo o schema piStar 2.1.0 / iStar 2.0.".to_string(),
        });
    }

    let empty_vec: Vec<Value> = Vec::new();
    let actors_arr = actors.unwrap_or(&empty_vec);
    let deps_arr = dependencies.unwrap_or(&empty_vec);
    let links_arr = links.unwrap_or(&empty_vec);

    let mut elements: HashMap<String, ElemMeta> = HashMap::new();
    let mut actor_names: HashMap<String, String> = HashMap::new();
    let mut counts: HashMap<&'static str, usize> = HashMap::new();

    for a in actors_arr {
        let id = a.get("id").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
        let text = a.get("text").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
        let etype = a.get("type").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
        let x = a.get("x").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let y = a.get("y").and_then(|v| v.as_f64()).unwrap_or(0.0);

        if id.is_empty() {
            errors.push(ValidationIssue {
                element_id: None,
                link_id: None,
                rule: "MISSING_ID".to_string(),
                severity: "error",
                message: format!("Ator '{}' sem atributo 'id'.", text),
                suggestion: "Atribua um UUID ou identificador único ao ator.".to_string(),
            });
            continue;
        }
        if !is_container_type(&etype) {
            errors.push(ValidationIssue {
                element_id: Some(id.clone()),
                link_id: None,
                rule: "INVALID_ACTOR_TYPE".to_string(),
                severity: "error",
                message: format!("Tipo '{}' inválido para ator '{}'.", etype, text),
                suggestion: "Use 'istar.Actor', 'istar.Agent' ou 'istar.Role'.".to_string(),
            });
        }
        if x <= 0.0 || y <= 0.0 {
            warnings.push(ValidationIssue {
                element_id: Some(id.clone()),
                link_id: None,
                rule: "PISTAR_COORDS_POSITIVE".to_string(),
                severity: "warning",
                message: format!("Ator '{}' possui coordenadas x/y <= 0 ({}, {}).", text, x, y),
                suggestion: "O carregador oficial do piStar exige coordenadas x > 0 e y > 0.".to_string(),
            });
        }
        if elements.contains_key(&id) {
            errors.push(ValidationIssue {
                element_id: Some(id.clone()),
                link_id: None,
                rule: "DUPLICATE_ID".to_string(),
                severity: "error",
                message: format!("Identificador duplicado '{}'.", id),
                suggestion: "Cada elemento do modelo deve possuir um ID único.".to_string(),
            });
        }

        match etype.as_str() {
            "istar.Actor" => *counts.entry("actors").or_insert(0) += 1,
            "istar.Agent" => *counts.entry("agents").or_insert(0) += 1,
            "istar.Role" => *counts.entry("roles").or_insert(0) += 1,
            _ => {}
        }

        actor_names.insert(id.clone(), text.clone());
        elements.insert(
            id.clone(),
            ElemMeta {
                id: id.clone(),
                text: text.clone(),
                elem_type: etype,
                parent_actor: Some(id.clone()),
                is_dependum: false,
            },
        );

        if let Some(nodes) = a.get("nodes").and_then(|v| v.as_array()) {
            for n in nodes {
                let nid = n.get("id").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
                let ntext = n.get("text").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
                let ntype = n.get("type").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
                let nx = n.get("x").and_then(|v| v.as_f64()).unwrap_or(0.0);
                let ny = n.get("y").and_then(|v| v.as_f64()).unwrap_or(0.0);

                if nid.is_empty() {
                    errors.push(ValidationIssue {
                        element_id: Some(id.clone()),
                        link_id: None,
                        rule: "MISSING_NODE_ID".to_string(),
                        severity: "error",
                        message: format!("Elemento interno '{}' no ator '{}' está sem ID.", ntext, text),
                        suggestion: "Atribua um ID único ao elemento intencional.".to_string(),
                    });
                    continue;
                }
                if !is_intentional_type(&ntype) {
                    errors.push(ValidationIssue {
                        element_id: Some(nid.clone()),
                        link_id: None,
                        rule: "INVALID_NODE_TYPE".to_string(),
                        severity: "error",
                        message: format!("Tipo '{}' inválido para elemento '{}'.", ntype, ntext),
                        suggestion: "Use 'istar.Goal', 'istar.Quality', 'istar.Task' ou 'istar.Resource'.".to_string(),
                    });
                }
                if nx <= 0.0 || ny <= 0.0 {
                    warnings.push(ValidationIssue {
                        element_id: Some(nid.clone()),
                        link_id: None,
                        rule: "PISTAR_COORDS_POSITIVE".to_string(),
                        severity: "warning",
                        message: format!("Elemento '{}' possui coordenadas x/y <= 0.", ntext),
                        suggestion: "Use coordenadas x > 0 e y > 0 para compatibilidade com o piStar.".to_string(),
                    });
                }
                if elements.contains_key(&nid) {
                    errors.push(ValidationIssue {
                        element_id: Some(nid.clone()),
                        link_id: None,
                        rule: "DUPLICATE_ID".to_string(),
                        severity: "error",
                        message: format!("Identificador duplicado '{}'.", nid),
                        suggestion: "Garanta IDs únicos entre todos os atores e elementos.".to_string(),
                    });
                }

                match ntype.as_str() {
                    "istar.Goal" => *counts.entry("goals").or_insert(0) += 1,
                    "istar.Quality" => *counts.entry("qualities").or_insert(0) += 1,
                    "istar.Task" => *counts.entry("tasks").or_insert(0) += 1,
                    "istar.Resource" => *counts.entry("resources").or_insert(0) += 1,
                    _ => {}
                }

                elements.insert(
                    nid.clone(),
                    ElemMeta {
                        id: nid,
                        text: ntext,
                        elem_type: ntype,
                        parent_actor: Some(id.clone()),
                        is_dependum: false,
                    },
                );
            }
        }
    }

    // Registra dependums
    let mut depender_elmt_ids: HashSet<String> = HashSet::new();
    for d in deps_arr {
        let did = d.get("id").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
        let dtext = d.get("text").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
        let dtype = d.get("type").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();

        if did.is_empty() {
            errors.push(ValidationIssue {
                element_id: None,
                link_id: None,
                rule: "MISSING_DEPENDUM_ID".to_string(),
                severity: "error",
                message: format!("Dependência '{}' sem ID.", dtext),
                suggestion: "Atribua um ID único ao dependum.".to_string(),
            });
            continue;
        }
        if !is_intentional_type(&dtype) {
            errors.push(ValidationIssue {
                element_id: Some(did.clone()),
                link_id: None,
                rule: "INVALID_DEPENDUM_TYPE".to_string(),
                severity: "error",
                message: format!("Tipo '{}' inválido para dependum '{}'.", dtype, dtext),
                suggestion: "Um dependum deve ser Goal, Quality, Task ou Resource.".to_string(),
            });
        }
        elements.insert(
            did.clone(),
            ElemMeta {
                id: did,
                text: dtext,
                elem_type: dtype,
                parent_actor: None,
                is_dependum: true,
            },
        );
    }

    // Valida dependências estratégicas
    for d in deps_arr {
        let did = d.get("id").and_then(|v| v.as_str()).unwrap_or("").trim();
        let src = d.get("source").and_then(|v| v.as_str()).unwrap_or("").trim();
        let tgt = d.get("target").and_then(|v| v.as_str()).unwrap_or("").trim();

        let (Some(sm), Some(tm)) = (elements.get(src), elements.get(tgt)) else {
            errors.push(ValidationIssue {
                element_id: Some(did.to_string()),
                link_id: None,
                rule: "DEPENDENCY_MISSING_ENDPOINT".to_string(),
                severity: "error",
                message: format!("Dependência '{}' referencia origem ('{}') ou destino ('{}') inexistente.", did, src, tgt),
                suggestion: "Conecte depender e dependee a atores ou elementos válidos.".to_string(),
            });
            continue;
        };

        if sm.is_dependum || tm.is_dependum {
            errors.push(ValidationIssue {
                element_id: Some(did.to_string()),
                link_id: None,
                rule: "DEPENDENCY_TO_DEPENDUM".to_string(),
                severity: "error",
                message: format!("Dependência '{}' não pode iniciar ou terminar em outro dependum.", did),
                suggestion: "Ligue dependências apenas entre atores ou seus elementos internos.".to_string(),
            });
        }
        if sm.parent_actor == tm.parent_actor {
            errors.push(ValidationIssue {
                element_id: Some(did.to_string()),
                link_id: None,
                rule: "DEPENDENCY_SAME_ACTOR".to_string(),
                severity: "error",
                message: format!("Dependência '{}' deve envolver dois atores distintos (iStar 2.0 Guide, p. 14).", did),
                suggestion: "Para relações internas ao mesmo ator, use refinamento, neededBy ou contribuição.".to_string(),
            });
        }
        if is_intentional_type(&sm.elem_type) {
            depender_elmt_ids.insert(src.to_string());
        }
    }

    // Valida todos os links
    let mut actor_link_pairs: HashMap<(String, String), Vec<String>> = HashMap::new();
    let mut node_pair_links: HashMap<(String, String), HashSet<String>> = HashMap::new();
    let mut ref_types_by_parent: HashMap<String, HashSet<String>> = HashMap::new();
    let mut ref_adj: HashMap<String, Vec<String>> = HashMap::new();
    let mut isa_adj: HashMap<String, Vec<String>> = HashMap::new();
    let mut part_adj: HashMap<String, Vec<String>> = HashMap::new();
    let mut quality_contribs: HashMap<String, Vec<(String, String, String)>> = HashMap::new();

    for lk in links_arr {
        let lid = lk.get("id").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
        let ltype = lk.get("type").and_then(|v| v.as_str()).unwrap_or("").trim();
        let src = lk.get("source").and_then(|v| v.as_str()).unwrap_or("").trim();
        let tgt = lk.get("target").and_then(|v| v.as_str()).unwrap_or("").trim();

        let (Some(sm), Some(tm)) = (elements.get(src), elements.get(tgt)) else {
            errors.push(ValidationIssue {
                element_id: None,
                link_id: Some(lid),
                rule: "LINK_MISSING_ENDPOINT".to_string(),
                severity: "error",
                message: format!("Link '{}' referencia nó inexistente ('{}' -> '{}').", ltype, src, tgt),
                suggestion: "Remova o link órfão ou corrija os IDs de origem e destino.".to_string(),
            });
            continue;
        };

        if src == tgt {
            errors.push(ValidationIssue {
                element_id: Some(src.to_string()),
                link_id: Some(lid),
                rule: "SELF_LINK".to_string(),
                severity: "error",
                message: format!("Auto-relacionamento '{}' não permitido no elemento '{}'.", ltype, sm.text),
                suggestion: "Conecte dois elementos distintos.".to_string(),
            });
            continue;
        }

        if ltype == "istar.DependencyLink" {
            continue;
        }

        let pair_key = if src < tgt {
            (src.to_string(), tgt.to_string())
        } else {
            (tgt.to_string(), src.to_string())
        };

        match ltype {
            "istar.IsALink" => {
                if sm.elem_type != tm.elem_type
                    || !matches!(sm.elem_type.as_str(), "istar.Actor" | "istar.Role")
                {
                    errors.push(ValidationIssue {
                        element_id: Some(src.to_string()),
                        link_id: Some(lid.clone()),
                        rule: "ISA_TYPE_MISMATCH".to_string(),
                        severity: "error",
                        message: format!(
                            "Link is-a inválido entre '{}' ({}) e '{}' ({}): apenas Actor→Actor ou Role→Role (nunca Agent).",
                            sm.text, sm.elem_type, tm.text, tm.elem_type
                        ),
                        suggestion: "Para ligar Agent a Role ou Agent a Agent, utilize 'participates-in'.".to_string(),
                    });
                }
                actor_link_pairs.entry(pair_key).or_default().push(lid.clone());
                isa_adj.entry(src.to_string()).or_default().push(tgt.to_string());
            }
            "istar.ParticipatesInLink" => {
                if !is_container_type(&sm.elem_type) || !is_container_type(&tm.elem_type) {
                    errors.push(ValidationIssue {
                        element_id: Some(src.to_string()),
                        link_id: Some(lid.clone()),
                        rule: "PARTICIPATES_IN_NON_ACTOR".to_string(),
                        severity: "error",
                        message: format!("Link participates-in '{}' deve conectar apenas atores/agentes/papéis.", lid),
                        suggestion: "Conecte containers válidos (Actor, Agent ou Role).".to_string(),
                    });
                }
                actor_link_pairs.entry(pair_key).or_default().push(lid.clone());
                part_adj.entry(src.to_string()).or_default().push(tgt.to_string());
            }
            "istar.AndRefinementLink" | "istar.OrRefinementLink" => {
                if !is_goal_or_task(&sm.elem_type) || !is_goal_or_task(&tm.elem_type) {
                    errors.push(ValidationIssue {
                        element_id: Some(src.to_string()),
                        link_id: Some(lid.clone()),
                        rule: "REFINEMENT_INVALID_TYPE".to_string(),
                        severity: "error",
                        message: format!(
                            "Refinamento '{}' entre '{}' ({}) e '{}' ({}) exige apenas Goal ou Task.",
                            ltype, sm.text, sm.elem_type, tm.text, tm.elem_type
                        ),
                        suggestion: "Qualities usam Contribution/Qualification e Resources usam NeededBy.".to_string(),
                    });
                }
                if sm.is_dependum || tm.is_dependum {
                    errors.push(ValidationIssue {
                        element_id: Some(tgt.to_string()),
                        link_id: Some(lid.clone()),
                        rule: "REFINEMENT_DEPENDUM".to_string(),
                        severity: "error",
                        message: "Refinamentos não podem conectar dependums (iStar 2.0 Guide, p. 14).".to_string(),
                        suggestion: "Aplique o refinamento dentro do boundary de um ator.".to_string(),
                    });
                }
                if sm.parent_actor != tm.parent_actor {
                    errors.push(ValidationIssue {
                        element_id: Some(tgt.to_string()),
                        link_id: Some(lid.clone()),
                        rule: "REFINEMENT_CROSS_ACTOR".to_string(),
                        severity: "error",
                        message: format!("Refinamento entre '{}' e '{}' cruza fronteiras de atores distintos.", sm.text, tm.text),
                        suggestion: "Mantenha pai e filho dentro do mesmo ator ou use Dependency.".to_string(),
                    });
                }
                if depender_elmt_ids.contains(tgt) {
                    errors.push(ValidationIssue {
                        element_id: Some(tgt.to_string()),
                        link_id: Some(lid.clone()),
                        rule: "REFINE_DEPENDER_ELEMENT".to_string(),
                        severity: "error",
                        message: format!(
                            "Elemento '{}' é origem de uma dependência (dependerElmt) e não pode ser refinado (iStar 2.0 Guide, p. 14).",
                            tm.text
                        ),
                        suggestion: "Mova a dependência para um sub-elemento filho ou remova o refinamento.".to_string(),
                    });
                }
                ref_types_by_parent.entry(tgt.to_string()).or_default().insert(ltype.to_string());
                ref_adj.entry(src.to_string()).or_default().push(tgt.to_string());
                node_pair_links.entry(pair_key).or_default().insert(ltype.to_string());
            }
            "istar.NeededByLink" => {
                if sm.elem_type != "istar.Resource" || tm.elem_type != "istar.Task" {
                    errors.push(ValidationIssue {
                        element_id: Some(src.to_string()),
                        link_id: Some(lid.clone()),
                        rule: "NEEDEDBY_INVALID_TYPE".to_string(),
                        severity: "error",
                        message: format!(
                            "NeededBy exige Resource → Task; encontrado {} → {}.",
                            sm.elem_type, tm.elem_type
                        ),
                        suggestion: "Origine o link NeededBy em um Resource e aponte para uma Task do mesmo ator.".to_string(),
                    });
                }
                if sm.is_dependum || tm.is_dependum || sm.parent_actor != tm.parent_actor {
                    errors.push(ValidationIssue {
                        element_id: Some(src.to_string()),
                        link_id: Some(lid.clone()),
                        rule: "NEEDEDBY_BOUNDARY".to_string(),
                        severity: "error",
                        message: "NeededBy deve ligar Resource e Task dentro do mesmo ator.".to_string(),
                        suggestion: "Para recursos externos, modele uma Dependência de Recurso.".to_string(),
                    });
                }
            }
            "istar.ContributionLink" => {
                let label = lk.get("label").and_then(|v| v.as_str()).unwrap_or("").trim().to_lowercase();
                if !is_intentional_type(&sm.elem_type) || tm.elem_type != "istar.Quality" {
                    errors.push(ValidationIssue {
                        element_id: Some(tgt.to_string()),
                        link_id: Some(lid.clone()),
                        rule: "CONTRIBUTION_INVALID_TYPE".to_string(),
                        severity: "error",
                        message: format!(
                            "Contribution deve ter destino 'istar.Quality'; encontrado '{}' ({}).",
                            tm.text, tm.elem_type
                        ),
                        suggestion: "Aponte a contribuição para uma Quality (Softgoal) do mesmo ator.".to_string(),
                    });
                }
                if !matches!(label.as_str(), "make" | "help" | "hurt" | "break") {
                    errors.push(ValidationIssue {
                        element_id: Some(tgt.to_string()),
                        link_id: Some(lid.clone()),
                        rule: "CONTRIBUTION_INVALID_LABEL".to_string(),
                        severity: "error",
                        message: format!("Rótulo de contribuição '{}' inválido.", label),
                        suggestion: "Use exatamente 'make', 'help', 'hurt' ou 'break' (iStar 2.0).".to_string(),
                    });
                }
                if sm.is_dependum || tm.is_dependum || sm.parent_actor != tm.parent_actor {
                    errors.push(ValidationIssue {
                        element_id: Some(tgt.to_string()),
                        link_id: Some(lid.clone()),
                        rule: "CONTRIBUTION_BOUNDARY".to_string(),
                        severity: "error",
                        message: "Contribuições devem ocorrer entre elementos do mesmo ator.".to_string(),
                        suggestion: "Mantenha origem e Quality dentro do mesmo boundary.".to_string(),
                    });
                }
                if depender_elmt_ids.contains(tgt) {
                    errors.push(ValidationIssue {
                        element_id: Some(tgt.to_string()),
                        link_id: Some(lid.clone()),
                        rule: "CONTRIBUTE_DEPENDER_ELEMENT".to_string(),
                        severity: "error",
                        message: format!("Quality '{}' é dependerElmt e não pode receber contribuições internas.", tm.text),
                        suggestion: "Mova a dependência para uma sub-quality ou remova a contribuição.".to_string(),
                    });
                }
                node_pair_links.entry(pair_key).or_default().insert(ltype.to_string());
                quality_contribs
                    .entry(tgt.to_string())
                    .or_default()
                    .push((src.to_string(), sm.text.clone(), label));
            }
            "istar.QualificationLink" => {
                if sm.elem_type != "istar.Quality"
                    || !matches!(tm.elem_type.as_str(), "istar.Goal" | "istar.Task" | "istar.Resource")
                {
                    errors.push(ValidationIssue {
                        element_id: Some(src.to_string()),
                        link_id: Some(lid.clone()),
                        rule: "QUALIFICATION_INVALID_TYPE".to_string(),
                        severity: "error",
                        message: format!(
                            "Qualification exige Quality → Goal/Task/Resource; encontrado {} → {}.",
                            sm.elem_type, tm.elem_type
                        ),
                        suggestion: "Origine a qualificação em uma Quality apontando para Goal, Task ou Resource.".to_string(),
                    });
                }
                if sm.is_dependum || tm.is_dependum || sm.parent_actor != tm.parent_actor {
                    errors.push(ValidationIssue {
                        element_id: Some(src.to_string()),
                        link_id: Some(lid.clone()),
                        rule: "QUALIFICATION_BOUNDARY".to_string(),
                        severity: "error",
                        message: "Qualification deve conectar elementos do mesmo ator.".to_string(),
                        suggestion: "Verifique se Quality e elemento qualificado estão no mesmo boundary.".to_string(),
                    });
                }
                node_pair_links.entry(pair_key).or_default().insert(ltype.to_string());
            }
            other => {
                warnings.push(ValidationIssue {
                    element_id: None,
                    link_id: Some(lid),
                    rule: "UNKNOWN_LINK_TYPE".to_string(),
                    severity: "warning",
                    message: format!("Tipo de link não padrão iStar 2.0: '{}'.", other),
                    suggestion: "Utilize os tipos oficiais do metamodelo iStar 2.0 / piStar.".to_string(),
                });
            }
        }
    }

    // Mistura AND + OR no mesmo pai
    for (parent_id, rtypes) in &ref_types_by_parent {
        if rtypes.len() > 1 {
            let pname = elements.get(parent_id).map(|m| m.text.as_str()).unwrap_or(parent_id);
            errors.push(ValidationIssue {
                element_id: Some(parent_id.clone()),
                link_id: None,
                rule: "MIXED_AND_OR_REFINEMENT".to_string(),
                severity: "error",
                message: format!(
                    "Elemento '{}' mistura refinamento AND e OR simultaneamente (iStar 2.0 Guide, p. 10).",
                    pname
                ),
                suggestion: "Um elemento pai pode ser refinado apenas por AND ou apenas por OR; crie um sub-objetivo intermediário se precisar combinar.".to_string(),
            });
        }
    }

    // Múltiplos links entre o mesmo par de atores (is-a + participates-in)
    for ((a, b), lids) in &actor_link_pairs {
        if lids.len() > 1 {
            errors.push(ValidationIssue {
                element_id: Some(a.clone()),
                link_id: lids.last().cloned(),
                rule: "MULTIPLE_ACTOR_LINKS".to_string(),
                severity: "error",
                message: format!("Existe mais de um link de ator entre '{}' e '{}' (iStar 2.0 Guide, p. 14).", a, b),
                suggestion: "Mantenha apenas um relacionamento ('is-a' ou 'participates-in') por par de atores.".to_string(),
            });
        }
    }

    // Colisão Contribution + Qualification no mesmo par
    for ((a, b), ltypes) in &node_pair_links {
        if ltypes.contains("istar.ContributionLink") && ltypes.contains("istar.QualificationLink") {
            errors.push(ValidationIssue {
                element_id: Some(a.clone()),
                link_id: None,
                rule: "CONTRIBUTION_QUALIFICATION_CONFLICT".to_string(),
                severity: "error",
                message: format!(
                    "Os elementos '{}' e '{}' não podem ter Contribution e Qualification simultaneamente (iStar 2.0 Guide, p. 15).",
                    a, b
                ),
                suggestion: "Escolha apenas Contribution (efeito) ou Qualification (atributo).".to_string(),
            });
        }
    }

    // Detecção de ciclos em refinamentos, is-a e participates-in
    for cid in has_cycle(&ref_adj) {
        errors.push(ValidationIssue {
            element_id: Some(cid.clone()),
            link_id: None,
            rule: "REFINEMENT_CYCLE".to_string(),
            severity: "error",
            message: format!("Ciclo detectado no refinamento envolvendo '{}'.", cid),
            suggestion: "Refinamentos AND/OR devem formar um grafo acíclico direcionado (DAG).".to_string(),
        });
    }
    for cid in has_cycle(&isa_adj) {
        errors.push(ValidationIssue {
            element_id: Some(cid.clone()),
            link_id: None,
            rule: "ISA_CYCLE".to_string(),
            severity: "error",
            message: format!("Ciclo de especialização is-a detectado em '{}'.", cid),
            suggestion: "Remova a herança circular entre papéis/atores.".to_string(),
        });
    }
    for cid in has_cycle(&part_adj) {
        warnings.push(ValidationIssue {
            element_id: Some(cid.clone()),
            link_id: None,
            rule: "PARTICIPATES_IN_CYCLE".to_string(),
            severity: "warning",
            message: format!("Ciclo de associação participates-in detectado em '{}'.", cid),
            suggestion: "Evite ciclos em participates-in (iStar 2.0 Guide, p. 14).".to_string(),
        });
    }

    // Avaliação de Softgoals / Qualities
    let mut softgoals: Vec<SoftgoalEvaluation> = Vec::new();
    for elem in elements.values() {
        if elem.elem_type == "istar.Quality" && !elem.is_dependum {
            let actor_id = elem.parent_actor.clone().unwrap_or_default();
            let actor_name = actor_names.get(&actor_id).cloned().unwrap_or_default();
            let contribs = quality_contribs.get(&elem.id).cloned().unwrap_or_default();
            let mut score = 0;
            let mut has_make = false;
            let mut has_break = false;
            let mut details = Vec::new();
            for (src_id, src_text, label) in contribs {
                let w = contribution_weight(&label);
                score += w;
                if label == "make" {
                    has_make = true;
                }
                if label == "break" {
                    has_break = true;
                }
                details.push(json!({
                    "source_id": src_id,
                    "source_text": src_text,
                    "label": label,
                    "weight": w
                }));
            }
            softgoals.push(SoftgoalEvaluation {
                id: elem.id.clone(),
                actor_id,
                actor_name,
                text: elem.text.clone(),
                score,
                status: softgoal_status(score, has_break, has_make),
                contributions: details,
            });
        }
    }
    softgoals.sort_by(|a, b| b.score.cmp(&a.score).then_with(|| a.text.cmp(&b.text)));

    let elapsed_ms = (started.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0;

    json!({
        "valid": errors.is_empty(),
        "engine": "teia-rust-istar2-validator",
        "elapsed_ms": elapsed_ms,
        "errors": errors,
        "warnings": warnings,
        "summary": {
            "actors": counts.get("actors").copied().unwrap_or(0),
            "agents": counts.get("agents").copied().unwrap_or(0),
            "roles": counts.get("roles").copied().unwrap_or(0),
            "goals": counts.get("goals").copied().unwrap_or(0),
            "qualities": counts.get("qualities").copied().unwrap_or(0),
            "tasks": counts.get("tasks").copied().unwrap_or(0),
            "resources": counts.get("resources").copied().unwrap_or(0),
            "dependencies": deps_arr.len(),
            "links": links_arr.len(),
        },
        "softgoals": softgoals
    })
}

/// POST /api/mas/istar/validate/ (Superusuário — validação determinística iStar 2.0 / piStar em Rust)
pub async fn validate_istar_endpoint(
    _admin: SuperuserAuth,
    Json(payload): Json<Value>,
) -> Response {
    let model = payload.get("model").unwrap_or(&payload);
    let result = validate_istar_json(model);
    (StatusCode::OK, Json(result)).into_response()
}

#[derive(Debug, Deserialize)]
pub struct AclMessagePayload {
    pub performative: Option<String>,
    pub sender: Option<String>,
    pub receiver: Option<String>,
    pub conversation_id: Option<String>,
    pub protocol: Option<String>,
    pub ontology: Option<String>,
    pub content_language: Option<String>,
    pub content: Option<Value>,
    pub blocking: Option<bool>,
    pub timeout_ms: Option<u64>,
}

/// POST /api/mas/acl/validate/ (Superusuário — valida envelope FIPA ACL em Rust)
pub async fn validate_acl_endpoint(
    _admin: SuperuserAuth,
    Json(msg): Json<AclMessagePayload>,
) -> Response {
    let started = Instant::now();
    let mut errors: Vec<String> = Vec::new();

    let perf = msg.performative.as_deref().unwrap_or("").trim().to_lowercase();
    if !VALID_PERFORMATIVES.contains(&perf.as_str()) {
        errors.push(format!(
            "Performativo FIPA ACL inválido '{}'. Permitidos: {}.",
            perf,
            VALID_PERFORMATIVES.join(", ")
        ));
    }
    if msg.sender.as_deref().unwrap_or("").trim().is_empty() {
        errors.push("Campo 'sender' é obrigatório no envelope FIPA ACL.".to_string());
    }
    if msg.receiver.as_deref().unwrap_or("").trim().is_empty() {
        errors.push("Campo 'receiver' é obrigatório no envelope FIPA ACL.".to_string());
    }
    if msg.conversation_id.as_deref().unwrap_or("").trim().is_empty() {
        errors.push("Campo 'conversation_id' é obrigatório para rastreabilidade AUML.".to_string());
    }
    if msg.protocol.as_deref().unwrap_or("").trim().is_empty() {
        errors.push("Campo 'protocol' é obrigatório (ex.: sd_revisao_contract_net).".to_string());
    }
    if msg.ontology.as_deref().unwrap_or("").trim().is_empty() {
        errors.push("Campo 'ontology' é obrigatório (ex.: TEIA-BNCC-Ontology).".to_string());
    }
    if let Some(t) = msg.timeout_ms {
        if t == 0 || t > 600_000 {
            errors.push("Campo 'timeout_ms' deve estar entre 1 e 600000 ms.".to_string());
        }
    }
    if msg.content.is_none() {
        errors.push("Campo 'content' (payload estruturado) é obrigatório.".to_string());
    }

    let elapsed_ms = (started.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0;
    (
        StatusCode::OK,
        Json(json!({
            "valid": errors.is_empty(),
            "engine": "teia-rust-fipa-acl-validator",
            "elapsed_ms": elapsed_ms,
            "performative": perf,
            "content_language": msg.content_language.unwrap_or_else(|| "TEIA-JSON-SL v1.0".to_string()),
            "blocking": msg.blocking.unwrap_or(false),
            "errors": errors
        })),
    )
        .into_response()
}

#[derive(Debug, Deserialize)]
pub struct BnccVerifyPayload {
    pub codes: Option<Vec<String>>,
    pub text: Option<String>,
}

/// POST /api/mas/bncc/verify/ (Superusuário — verifica códigos BNCC no índice oficial em RAM + impacto em Softgoals)
pub async fn verify_bncc_endpoint(
    _admin: SuperuserAuth,
    State(state): State<Arc<AppState>>,
    Json(payload): Json<BnccVerifyPayload>,
) -> Response {
    let started = Instant::now();
    let mut candidate_codes: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    if let Some(list) = payload.codes {
        for raw in list {
            let clean = raw.trim().to_uppercase();
            if !clean.is_empty() && seen.insert(clean.clone()) {
                candidate_codes.push(clean);
            }
        }
    }
    if let Some(ref txt) = payload.text {
        for cap in BNCC_CODE_RE.captures_iter(txt) {
            let code = cap[1].to_uppercase();
            if seen.insert(code.clone()) {
                candidate_codes.push(code);
            }
        }
    }

    let mut valid_skills: Vec<Value> = Vec::new();
    let mut invalid_codes: Vec<String> = Vec::new();

    for code in &candidate_codes {
        if let Some(skill) = state.bncc.lookup(code) {
            valid_skills.push(json!({
                "codigo": skill.codigo,
                "descricao": skill.descricao
            }));
        } else {
            invalid_codes.push(code.clone());
        }
    }

    let total = candidate_codes.len();
    let adherence_rate = if total == 0 {
        0.0
    } else {
        ((valid_skills.len() as f64 / total as f64) * 100.0).round()
    };

    let bncc_contribution = if total == 0 {
        "hurt"
    } else if invalid_codes.is_empty() {
        "make"
    } else if !valid_skills.is_empty() {
        "help"
    } else {
        "break"
    };

    let elapsed_ms = (started.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0;

    (
        StatusCode::OK,
        Json(json!({
            "engine": "teia-rust-bncc-verifier",
            "index_size": state.bncc.len(),
            "elapsed_ms": elapsed_ms,
            "total_checked": total,
            "valid_skills": valid_skills,
            "invalid_codes": invalid_codes,
            "adherence_rate": adherence_rate,
            "softgoal_impact": {
                "quality": "Aderência Rigorosa à BNCC",
                "contribution": bncc_contribution,
                "weight": contribution_weight(bncc_contribution)
            }
        })),
    )
        .into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_clean_istar_model_and_softgoals() {
        let model = json!({
            "actors": [
                {
                    "id": "r1", "text": "Professor Autor", "type": "istar.Role", "x": 100, "y": 100,
                    "nodes": [
                        {"id": "g1", "text": "Criar Plano", "type": "istar.Goal", "x": 120, "y": 140},
                        {"id": "t1", "text": "Usar IA", "type": "istar.Task", "x": 120, "y": 220},
                        {"id": "res1", "text": "Relato", "type": "istar.Resource", "x": 220, "y": 220},
                        {"id": "q1", "text": "Agilidade", "type": "istar.Quality", "x": 220, "y": 140}
                    ]
                },
                {
                    "id": "r0", "text": "Docente", "type": "istar.Role", "x": 400, "y": 100,
                    "nodes": []
                }
            ],
            "orphans": [],
            "dependencies": [],
            "links": [
                {"id": "l1", "type": "istar.IsALink", "source": "r1", "target": "r0"},
                {"id": "l2", "type": "istar.OrRefinementLink", "source": "t1", "target": "g1"},
                {"id": "l3", "type": "istar.NeededByLink", "source": "res1", "target": "t1"},
                {"id": "l4", "type": "istar.ContributionLink", "source": "t1", "target": "q1", "label": "make"}
            ]
        });

        let res = validate_istar_json(&model);
        assert_eq!(res["valid"], json!(true), "Erros inesperados: {}", res);
        assert_eq!(res["softgoals"][0]["score"], json!(2));
        assert_eq!(res["softgoals"][0]["status"], json!("Satisficed"));
    }

    #[test]
    fn catches_istar_metamodel_violations() {
        let bad = json!({
            "actors": [
                {
                    "id": "ag1", "text": "Agente A", "type": "istar.Agent", "x": 100, "y": 100,
                    "nodes": [
                        {"id": "g1", "text": "Meta", "type": "istar.Goal", "x": 120, "y": 140},
                        {"id": "t1", "text": "T1", "type": "istar.Task", "x": 120, "y": 200},
                        {"id": "t2", "text": "T2", "type": "istar.Task", "x": 200, "y": 200},
                        {"id": "q1", "text": "Q1", "type": "istar.Quality", "x": 240, "y": 140}
                    ]
                },
                {"id": "ag2", "text": "Agente B", "type": "istar.Agent", "x": 400, "y": 100, "nodes": []}
            ],
            "orphans": [],
            "dependencies": [],
            "links": [
                {"id": "l-isa", "type": "istar.IsALink", "source": "ag1", "target": "ag2"},
                {"id": "l-and", "type": "istar.AndRefinementLink", "source": "t1", "target": "g1"},
                {"id": "l-or", "type": "istar.OrRefinementLink", "source": "t2", "target": "g1"},
                {"id": "l-c", "type": "istar.ContributionLink", "source": "t1", "target": "q1", "label": "help"},
                {"id": "l-q", "type": "istar.QualificationLink", "source": "q1", "target": "t1"}
            ]
        });

        let res = validate_istar_json(&bad);
        assert_eq!(res["valid"], json!(false));
        let rules: Vec<&str> = res["errors"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|e| e["rule"].as_str())
            .collect();
        assert!(rules.contains(&"ISA_TYPE_MISMATCH"));
        assert!(rules.contains(&"MIXED_AND_OR_REFINEMENT"));
        assert!(rules.contains(&"CONTRIBUTION_QUALIFICATION_CONFLICT"));
    }
}
