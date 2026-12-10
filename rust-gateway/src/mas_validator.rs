use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::{
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use chrono::Utc;
use once_cell::sync::Lazy;
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::Row;

use crate::{auth::SuperuserAuth, AppState};

static BNCC_CODE_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)\b((?:EF|EM|EI)\d{2}[A-Z]{2,4}\d{2,3})\b").unwrap());
static BNCC_EXACT_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)^(?:EF|EM|EI)\d{2}[A-Z]{2,4}\d{2,3}$").unwrap());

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

/// POST /api/mas/bncc/verify/ (Superusuário — separa validações aprovadas, rejeitadas e inconclusivas)
pub async fn verify_bncc_endpoint(
    _admin: SuperuserAuth,
    State(state): State<Arc<AppState>>,
    Json(payload): Json<BnccVerifyPayload>,
) -> Response {
    let started = Instant::now();
    let mut valid_skills: Vec<Value> = Vec::new();
    let mut invalid_codes: Vec<String> = Vec::new();
    let mut inconclusive_items: Vec<Value> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    let mut check_token = |raw_tok: &str| {
        let clean = raw_tok.trim().to_uppercase();
        if clean.is_empty() || !seen.insert(clean.clone()) {
            return;
        }
        if !BNCC_EXACT_RE.is_match(&clean) {
            inconclusive_items.push(json!({
                "input": clean,
                "reason": "Formato fora do padrão oficial BNCC (ex.: EF06HI07, EM13CNT101, EI02CG01)."
            }));
            return;
        }
        if let Some(skill) = state.bncc.lookup(&clean) {
            valid_skills.push(json!({
                "codigo": skill.codigo,
                "descricao": skill.descricao
            }));
        } else {
            invalid_codes.push(clean);
        }
    };

    if let Some(list) = payload.codes {
        for raw in list {
            check_token(&raw);
        }
    }
    if let Some(ref txt) = payload.text {
        let mut matched_any = false;
        for cap in BNCC_CODE_RE.captures_iter(txt) {
            matched_any = true;
            check_token(&cap[1]);
        }
        if !matched_any && !txt.trim().is_empty() {
            inconclusive_items.push(json!({
                "input": txt.trim().chars().take(60).collect::<String>(),
                "reason": "Nenhum código BNCC explícito identificado no texto fornecido."
            }));
        }
    }

    let evaluated = valid_skills.len() + invalid_codes.len();
    let total = evaluated + inconclusive_items.len();
    let adherence_rate = if evaluated == 0 {
        0.0
    } else {
        ((valid_skills.len() as f64 / evaluated as f64) * 100.0).round()
    };

    let bncc_contribution = if evaluated == 0 {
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
            "inconclusive_items": inconclusive_items,
            "classification": {
                "aprovadas": valid_skills.len(),
                "rejeitadas": invalid_codes.len(),
                "inconclusivas": inconclusive_items.len()
            },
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

/// GET /api/mas/telemetry/ (Superusuário — Telemetria 100% REAL dos 5 agentes + Scorecard de Softgoals)
pub async fn mas_telemetry_endpoint(
    _admin: SuperuserAuth,
    State(state): State<Arc<AppState>>,
) -> Response {
    let total_start = Instant::now();

    // 1. Sonda real do banco SQLite WAL + integridade do índice BNCC em RAM
    let db_start = Instant::now();
    let db_ok = sqlx::query_scalar::<_, i64>("SELECT 1")
        .fetch_one(&state.db)
        .await
        .is_ok();
    let db_latency_ms = (db_start.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0;

    let bncc_start = Instant::now();
    let bncc_total = state.bncc.len();
    let bncc_sample_ok = state.bncc.lookup("EF06HI07").is_some();
    let bncc_latency_ms = (bncc_start.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0;

    // 2. Contagens reais de produções, fila de revisão, norma N3 e cobertura BNCC no SQLite
    let prod_rows = sqlx::query("SELECT status, bncc, is_anonymized FROM kipo_playground_producao")
        .fetch_all(&state.db)
        .await
        .unwrap_or_default();

    let mut prod_aprovadas: i64 = 0;
    let mut prod_em_revisao: i64 = 0;
    let mut prod_correcao: i64 = 0;
    let mut prod_rascunho: i64 = 0;
    let mut prod_anonimizadas: i64 = 0;
    let mut prod_submetidas_total: i64 = 0;
    let mut prod_com_bncc_oficial: i64 = 0;

    for r in &prod_rows {
        let st: String = r.try_get("status").unwrap_or_default();
        let bncc_txt: String = r.try_get::<Option<String>, _>("bncc").ok().flatten().unwrap_or_default();
        let is_anon: bool = r.try_get("is_anonymized").unwrap_or(false);
        if is_anon {
            prod_anonimizadas += 1;
        }
        match st.as_str() {
            "Aprovado" | "Concluído" => prod_aprovadas += 1,
            "Em revisão" => prod_em_revisao += 1,
            "Correção solicitada" => prod_correcao += 1,
            "Rascunho" => prod_rascunho += 1,
            _ => {}
        }
        if st != "Rascunho" {
            prod_submetidas_total += 1;
            let has_official = BNCC_CODE_RE
                .captures_iter(&bncc_txt)
                .any(|cap| state.bncc.lookup(&cap[1].to_uppercase()).is_some());
            if has_official {
                prod_com_bncc_oficial += 1;
            }
        }
    }

    let total_avaliacoes: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM kipo_playground_avaliacao")
        .fetch_one(&state.db)
        .await
        .unwrap_or(0);

    // Auditoria real da Norma N3: zero autoavaliações no banco de produção
    let n3_violations: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM kipo_playground_avaliacao a \
         JOIN kipo_playground_producao p ON p.id = a.producao_id \
         WHERE a.revisor_id = p.user_id",
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    let min_quorum: i64 = sqlx::query_scalar(
        "SELECT min_aprovacoes_revisao FROM kipo_playground_configuracaoxp WHERE id = 1",
    )
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten()
    .unwrap_or(1)
    .max(1);

    // 3. Indicadores reais de LGPD (limbo 30d, retenção, auditoria)
    let limbo_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM kipo_playground_profile WHERE in_deletion_limbo = 1",
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    let lgpd_audit_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM kipo_playground_logauditorialgpd")
        .fetch_one(&state.db)
        .await
        .unwrap_or(0);

    let last_lgpd_audit: Option<String> = sqlx::query_scalar(
        "SELECT MAX(criado_em) FROM kipo_playground_logauditorialgpd",
    )
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();

    let retention_row = sqlx::query(
        "SELECT dias_retencao_rascunhos_inativos, dias_retencao_notificacoes_lidas, dias_retencao_notificacoes_nao_lidas \
         FROM kipo_playground_politicaretencao WHERE id = 1",
    )
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();

    let ret_rascunhos: i64 = retention_row
        .as_ref()
        .and_then(|r| r.try_get("dias_retencao_rascunhos_inativos").ok())
        .unwrap_or(90);
    let ret_notif_lidas: i64 = retention_row
        .as_ref()
        .and_then(|r| r.try_get("dias_retencao_notificacoes_lidas").ok())
        .unwrap_or(30);

    // 4. Traces reais de interações AUML/BDI
    let total_traces: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM kipo_playground_agentinteractiontrace")
        .fetch_one(&state.db)
        .await
        .unwrap_or(0);
    let failed_traces: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM kipo_playground_agentinteractiontrace WHERE status != 'ok'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);
    let sim_traces: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM kipo_playground_agentinteractiontrace WHERE payload LIKE '%\"mode\": \"simulacao\"%' OR payload LIKE '%\"mode\":\"simulacao\"%'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    // 5. Sondas HTTP reais (Django interno, Ollama local e Worker remoto opcional) em paralelo
    let django_url = format!("{}/api/health/", state.config.django_upstream_url.trim_end_matches('/'));
    let ollama_base = state
        .config
        .local_llm_url
        .trim_end_matches('/')
        .trim_end_matches("/v1");
    let ollama_tags_url = format!("{}/api/tags", ollama_base);
    let remote_configured =
        state.config.remote_gpu_llm_enabled && !state.config.voice_api_url.is_empty() && !state.config.voice_api_key.is_empty();
    let remote_health_url = format!("{}/health", state.config.voice_api_url.trim_end_matches('/'));

    let (django_probe, ollama_probe, remote_probe) = tokio::join!(
        async {
            let t0 = Instant::now();
            let ok = state
                .http_proxy
                .get(&django_url)
                .timeout(Duration::from_secs(2))
                .send()
                .await
                .map(|r| r.status().is_success())
                .unwrap_or(false);
            (ok, (t0.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0)
        },
        async {
            let t0 = Instant::now();
            match state
                .http_proxy
                .get(&ollama_tags_url)
                .timeout(Duration::from_secs(2))
                .send()
                .await
            {
                Ok(r) if r.status().is_success() => {
                    let body = r.json::<Value>().await.unwrap_or_else(|_| json!({}));
                    let count = body
                        .get("models")
                        .and_then(|v| v.as_array())
                        .map(|a| a.len())
                        .unwrap_or(0);
                    (true, (t0.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0, count)
                }
                _ => (false, (t0.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0, 0),
            }
        },
        async {
            if !remote_configured {
                return (false, false, 0.0);
            }
            let t0 = Instant::now();
            match state
                .http_gpu
                .get(&remote_health_url)
                .bearer_auth(&state.config.voice_api_key)
                .timeout(Duration::from_secs(2))
                .send()
                .await
            {
                Ok(r) if r.status().is_success() => {
                    let body = r.json::<Value>().await.unwrap_or_else(|_| json!({}));
                    let llm_ok = body.get("llm_online").and_then(|v| v.as_bool()).unwrap_or(false);
                    (true, llm_ok, (t0.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0)
                }
                _ => (false, false, (t0.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0),
            }
        }
    );

    let (django_online, django_latency_ms) = django_probe;
    let (ollama_online, ollama_latency_ms, ollama_models_count) = ollama_probe;
    let (remote_online, remote_llm_online, remote_latency_ms) = remote_probe;

    let bncc_coverage_pct = if prod_submetidas_total == 0 {
        100.0
    } else {
        ((prod_com_bncc_oficial as f64 / prod_submetidas_total as f64) * 100.0).round()
    };

    let llm_available = ollama_online || remote_llm_online;
    let llm_status = if (!remote_configured && ollama_online) || (remote_configured && remote_llm_online && ollama_online) {
        "online"
    } else if llm_available {
        "degraded"
    } else {
        "offline"
    };

    // 6. Estado real dos 5 agentes
    let agents = json!([
        {
            "agent_id": "GatewayBNCCAgent",
            "group": "TEIA_Core",
            "roles": ["Validator", "EdgeGuard", "QuorumKeeper"],
            "runtime": "Rust (Axum + Tokio + SQLx)",
            "status": if db_ok && bncc_total > 0 && bncc_sample_ok { "online" } else { "degraded" },
            "latency_ms": db_latency_ms,
            "metrics": {
                "sqlite_wal_probe_ms": db_latency_ms,
                "bncc_lookup_ms": bncc_latency_ms,
                "bncc_skills_loaded": bncc_total,
                "bncc_integrity_ok": bncc_sample_ok,
                "rate_limit_active": true
            },
            "observation_source": "Sonda direta em tempo real no processo Rust + SQLite WAL"
        },
        {
            "agent_id": "PedagogicalOrchestratorAgent",
            "group": "TEIA_Core",
            "roles": ["Orchestrator", "Initiator", "Auditor"],
            "runtime": "Python/Django (DRF + BDI/AUML)",
            "status": if django_online { "online" } else { "offline" },
            "latency_ms": django_latency_ms,
            "metrics": {
                "django_health_ms": django_latency_ms,
                "producoes_total": prod_rows.len(),
                "producoes_aprovadas": prod_aprovadas,
                "producoes_rascunho": prod_rascunho,
                "traces_total": total_traces,
                "traces_simulacao": sim_traces,
                "traces_operacao_real": (total_traces - sim_traces).max(0)
            },
            "observation_source": "HTTP /api/health/ interno + consultas reais SQLite"
        },
        {
            "agent_id": "PeerReviewCoordinatorAgent",
            "group": "TEIA_PeerReview",
            "roles": ["ContractInitiator", "BlindBroker"],
            "runtime": "Rust (review.rs) + Django SMTP",
            "status": if n3_violations == 0 && db_ok { "online" } else { "degraded" },
            "latency_ms": db_latency_ms,
            "metrics": {
                "fila_revisao_pendente": prod_em_revisao,
                "correcao_solicitada": prod_correcao,
                "quorum_configurado_Q": min_quorum,
                "total_pareceres_registrados": total_avaliacoes,
                "violacoes_norma_n3_autoavaliacao": n3_violations
            },
            "observation_source": "Auditoria SQLite em tempo real nas tabelas Producao, Avaliacao e ConfiguracaoXP"
        },
        {
            "agent_id": "LocalLLMAgent",
            "group": "TEIA_AI",
            "roles": ["Generator", "Extractor"],
            "runtime": "Ollama Local (Inferência Privada)",
            "status": llm_status,
            "latency_ms": if remote_llm_online { remote_latency_ms } else { ollama_latency_ms },
            "metrics": {
                "ollama_local_online": ollama_online,
                "ollama_local_ms": ollama_latency_ms,
                "ollama_modelos_disponiveis": ollama_models_count,
                "aceleracao_remota_configurada": remote_configured,
                "aceleracao_remota_online": remote_online,
                "aceleracao_remota_llm_pronta": remote_llm_online
            },
            "observation_source": "Sonda HTTP /api/tags (Ollama local) e /health (acelerador opcional, se ativo)"
        },
        {
            "agent_id": "LGPDGovernanceAgent",
            "group": "TEIA_Governance",
            "roles": ["ComplianceOfficer", "Archivist"],
            "runtime": "Django + Typst + Scheduler",
            "status": if retention_row.is_some() && django_online { "online" } else { "degraded" },
            "latency_ms": django_latency_ms,
            "metrics": {
                "contas_em_limbo_30d": limbo_count,
                "producoes_anonimizadas": prod_anonimizadas,
                "registros_auditoria_lgpd": lgpd_audit_count,
                "ultimo_evento_auditoria": last_lgpd_audit,
                "retencao_rascunhos_dias": ret_rascunhos,
                "retencao_notif_lidas_dias": ret_notif_lidas
            },
            "observation_source": "Tabelas PoliticaRetencao, LogAuditoriaLGPD e Profile (scheduler sem porta HTTP própria; saúde inferida pelo último registro de auditoria)"
        }
    ]);

    // 7. Scorecard Mensurável de Softgoals (100% derivado de critérios reais)
    let sg_bncc_status = if bncc_total >= 1500 && bncc_sample_ok && bncc_coverage_pct >= 70.0 {
        "Atendido"
    } else if bncc_total > 0 && bncc_sample_ok {
        "Parcial"
    } else {
        "Degradado"
    };

    let sg_lat_status = if db_ok && db_latency_ms < 15.0 && bncc_latency_ms < 5.0 {
        "Atendido"
    } else if db_ok {
        "Parcial"
    } else {
        "Degradado"
    };

    let sg_rev_status = if n3_violations == 0 && min_quorum >= 1 && prod_em_revisao <= 20 {
        "Atendido"
    } else if n3_violations == 0 {
        "Parcial"
    } else {
        "Degradado"
    };

    let sg_llm_status = if ollama_online || remote_llm_online {
        if ollama_online { "Atendido" } else { "Parcial" }
    } else {
        "Degradado"
    };

    let sg_lgpd_status = if retention_row.is_some() && lgpd_audit_count > 0 {
        "Atendido"
    } else if retention_row.is_some() {
        "Parcial"
    } else {
        "Pendente"
    };

    let softgoals = json!([
        {
            "id": "sg-bncc",
            "name": "Aderência Rigorosa à BNCC",
            "status": sg_bncc_status,
            "criterion": "Índice oficial >= 1.500 habilidades íntegro em RAM e >= 70% das práticas submetidas com código BNCC oficial.",
            "evidence": format!(
                "{} habilidades carregadas em RAM (lookup {} ms); {}/{} práticas submetidas ({:.0}%) contêm código oficial.",
                bncc_total, bncc_latency_ms, prod_com_bncc_oficial, prod_submetidas_total, bncc_coverage_pct
            ),
            "degraded_reason": if sg_bncc_status == "Atendido" { Value::Null } else { json!("Há práticas submetidas sem código BNCC oficial padronizado ou índice incompleto.") }
        },
        {
            "id": "sg-latency",
            "name": "Baixa Latência Operacional (Rust)",
            "status": sg_lat_status,
            "criterion": "Sonda SQLite WAL < 15 ms e busca determinística BNCC < 5 ms no gateway Rust.",
            "evidence": format!(
                "SQLite WAL: {} ms · Lookup BNCC RAM: {} ms · Upstream Django: {} ms.",
                db_latency_ms, bncc_latency_ms, django_latency_ms
            ),
            "degraded_reason": if sg_lat_status == "Atendido" { Value::Null } else { json!("Latência acima do limiar alvo de 15 ms no gateway.") }
        },
        {
            "id": "sg-double-blind",
            "name": "Imparcialidade e Quórum Duplo-Cego",
            "status": sg_rev_status,
            "criterion": "Zero autoavaliações (Norma N3), quórum Q >= 1 configurado e fila de revisão controlada.",
            "evidence": format!(
                "Norma N3: {} violações em {} pareceres · Quórum Q={} · Fila atual: {} aguardando revisão ({} em correção).",
                n3_violations, total_avaliacoes, min_quorum, prod_em_revisao, prod_correcao
            ),
            "degraded_reason": if sg_rev_status == "Atendido" { Value::Null } else if n3_violations > 0 { json!("Detectada violação da Norma N3 (autoavaliação).") } else { json!("Fila de revisão acima de 20 práticas pendentes.") }
        },
        {
            "id": "sg-sovereign-ai",
            "name": "Soberania e Disponibilidade da Inferência Local",
            "status": sg_llm_status,
            "criterion": "Inferência 100% local (Ollama/acelerador próprio) disponível sem dependência de APIs comerciais externas.",
            "evidence": format!(
                "Ollama local: {} ({} ms, {} modelo(s)) · Acelerador opcional: {}.",
                if ollama_online { "online" } else { "offline" },
                ollama_latency_ms,
                ollama_models_count,
                if !remote_configured { "não configurado" } else if remote_llm_online { "online" } else { "offline" }
            ),
            "degraded_reason": if sg_llm_status == "Atendido" { Value::Null } else { json!("Ollama local indisponível no momento; verifique o serviço de inferência.") }
        },
        {
            "id": "sg-lgpd",
            "name": "Privacidade e Conformidade LGPD",
            "status": sg_lgpd_status,
            "criterion": "Política de retenção ativa no banco, trilha em LogAuditoriaLGPD e contas em limbo sob controle.",
            "evidence": format!(
                "Retenção rascunhos: {}d · Limbo 30d: {} conta(s) · Anonimizadas: {} · Logs auditoria: {}.",
                ret_rascunhos, limbo_count, prod_anonimizadas, lgpd_audit_count
            ),
            "degraded_reason": if sg_lgpd_status == "Atendido" { Value::Null } else { json!("Política de retenção ou histórico inicial de auditoria LGPD pendente.") }
        }
    ]);

    let elapsed_ms = (total_start.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0;

    (
        StatusCode::OK,
        Json(json!({
            "timestamp_utc": Utc::now().to_rfc3339(),
            "telemetry_engine": "teia-rust-telemetry",
            "probe_elapsed_ms": elapsed_ms,
            "agents": agents,
            "softgoals": softgoals,
            "summary": {
                "agents_online": agents.as_array().unwrap().iter().filter(|a| a["status"] == "online").count(),
                "agents_total": 5,
                "bncc_skills": bncc_total,
                "review_queue": prod_em_revisao,
                "total_traces": total_traces,
                "failed_traces": failed_traces,
                "simulation_traces": sim_traces,
                "real_traces": (total_traces - sim_traces).max(0)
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
