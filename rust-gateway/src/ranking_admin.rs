use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use axum::{
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use chrono::Utc;
use serde_json::{json, Value};
use sqlx::Row;

use crate::{
    auth::{nivel_por_pontos, AuthUser},
    read_api::fmt_br_full_dt,
    AppState,
};

pub const RANKING_CATEGORIES: [&str; 4] = ["xp", "autores", "revisores", "forum"];

#[derive(Clone, Debug)]
pub struct CuradoriaRow {
    pub ordem_manual_ids: Vec<i64>,
    pub ocultos_ids: Vec<i64>,
    pub atualizado_em: String,
    pub atualizado_por: Option<String>,
}

#[derive(Clone, Debug)]
pub struct EligibleRankingUser {
    pub id: i64,
    pub nome: String,
    pub username: String,
    pub disciplina: String,
    pub escola: String,
    pub pontos: i64,
    pub conquistas: i64,
    pub aprovadas: i64,
    pub revisoes: i64,
    pub forum: i64,
    pub is_superuser: bool,
}

fn parse_id_list(raw: &str) -> Vec<i64> {
    serde_json::from_str::<Vec<i64>>(raw).unwrap_or_default()
}

pub async fn load_curadoria_map(state: &AppState) -> HashMap<String, CuradoriaRow> {
    let mut map = HashMap::new();
    let Ok(rows) = sqlx::query(
        "SELECT categoria, ordem_manual_ids, ocultos_ids, atualizado_em, atualizado_por FROM kipo_playground_curadoriaranking",
    )
    .fetch_all(&state.db)
    .await
    else {
        return map;
    };

    for r in rows {
        let cat: String = r.try_get("categoria").unwrap_or_default();
        let ordem_raw: String = r.try_get("ordem_manual_ids").unwrap_or_else(|_| "[]".to_string());
        let ocultos_raw: String = r.try_get("ocultos_ids").unwrap_or_else(|_| "[]".to_string());
        let atualizado_em: String = r.try_get("atualizado_em").unwrap_or_default();
        let atualizado_por: Option<String> = r.try_get::<Option<String>, _>("atualizado_por").ok().flatten();
        map.insert(
            cat,
            CuradoriaRow {
                ordem_manual_ids: parse_id_list(&ordem_raw),
                ocultos_ids: parse_id_list(&ocultos_raw),
                atualizado_em,
                atualizado_por,
            },
        );
    }
    map
}

pub async fn load_eligible_users(state: &AppState) -> Vec<EligibleRankingUser> {
    let rows = sqlx::query(
        r#"
        SELECT
            u.id, u.username, u.is_superuser,
            COALESCE(u.first_name, '') AS first_name,
            COALESCE(p.disciplina, 'Geral') AS disciplina,
            COALESCE(p.escola, '') AS escola,
            COALESCE(p.pontos, 0) AS pontos,
            (SELECT COUNT(*) FROM kipo_playground_conquistausuario cu WHERE cu.perfil_id = p.id) AS total_conquistas,
            (SELECT COUNT(*) FROM kipo_playground_producao pr
             WHERE pr.user_id = u.id AND pr.status IN ('Aprovado', 'Concluído') AND pr.is_anonymized = 0) AS total_aprovadas,
            (SELECT COUNT(*) FROM kipo_playground_avaliacao av WHERE av.revisor_id = u.id) AS total_revisoes,
            (SELECT COUNT(*) FROM kipo_playground_topico tp WHERE tp.autor_id = u.id)
              + (SELECT COUNT(*) FROM kipo_playground_comentario cm WHERE cm.autor_id = u.id) AS total_forum
        FROM auth_user u
        INNER JOIN kipo_playground_profile p ON p.user_id = u.id
        WHERE u.is_active = 1
          AND p.in_deletion_limbo = 0
          AND p.is_frozen = 0
          AND p.aparecer_no_ranking = 1
        "#,
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    rows.into_iter()
        .map(|r| {
            let fnm: String = r.try_get("first_name").unwrap_or_default();
            let unm: String = r.try_get("username").unwrap_or_default();
            let nome = if !fnm.trim().is_empty() { fnm } else { unm.clone() };
            let disc: String = r.try_get("disciplina").unwrap_or_else(|_| "Geral".to_string());
            EligibleRankingUser {
                id: r.try_get("id").unwrap_or(0),
                nome,
                username: unm,
                disciplina: if disc.is_empty() { "Geral".to_string() } else { disc },
                escola: r.try_get("escola").unwrap_or_default(),
                pontos: r.try_get("pontos").unwrap_or(0),
                conquistas: r.try_get("total_conquistas").unwrap_or(0),
                aprovadas: r.try_get("total_aprovadas").unwrap_or(0),
                revisoes: r.try_get("total_revisoes").unwrap_or(0),
                forum: r.try_get("total_forum").unwrap_or(0),
                is_superuser: r.try_get("is_superuser").unwrap_or(false),
            }
        })
        .collect()
}

pub fn score_for_category(u: &EligibleRankingUser, cat: &str) -> i64 {
    match cat {
        "xp" => u.pontos,
        "autores" => u.aprovadas,
        "revisores" => u.revisoes,
        "forum" => u.forum,
        _ => 0,
    }
}

/// Retorna (todos_ordenados_para_posicao, top10_exibido) aplicando ocultação e ordem manual.
pub fn resolve_category_ranking<'a>(
    items: &'a [EligibleRankingUser],
    cat: &str,
    cur: Option<&CuradoriaRow>,
) -> (Vec<&'a EligibleRankingUser>, Vec<&'a EligibleRankingUser>) {
    let by_id: HashMap<i64, &'a EligibleRankingUser> = items.iter().map(|u| (u.id, u)).collect();
    let ocultos_set: HashSet<i64> = cur
        .map(|c| c.ocultos_ids.iter().copied().collect())
        .unwrap_or_default();

    let mut auto_list: Vec<&'a EligibleRankingUser> = items
        .iter()
        .filter(|u| !ocultos_set.contains(&u.id) && score_for_category(u, cat) > 0)
        .collect();

    if cat == "xp" {
        auto_list.sort_by(|a, b| b.pontos.cmp(&a.pontos).then_with(|| a.id.cmp(&b.id)));
    } else {
        auto_list.sort_by(|a, b| {
            score_for_category(b, cat)
                .cmp(&score_for_category(a, cat))
                .then_with(|| b.pontos.cmp(&a.pontos))
                .then_with(|| a.id.cmp(&b.id))
        });
    }

    let ordem_manual = cur.map(|c| c.ordem_manual_ids.as_slice()).unwrap_or(&[]);
    if ordem_manual.is_empty() {
        let top10: Vec<&'a EligibleRankingUser> = auto_list.iter().take(10).copied().collect();
        return (auto_list, top10);
    }

    let mut manual_top: Vec<&'a EligibleRankingUser> = Vec::with_capacity(10);
    let mut seen: HashSet<i64> = HashSet::new();
    for &uid in ordem_manual {
        if seen.contains(&uid) || ocultos_set.contains(&uid) {
            continue;
        }
        if let Some(&u) = by_id.get(&uid) {
            manual_top.push(u);
            seen.insert(uid);
            if manual_top.len() >= 10 {
                break;
            }
        }
    }

    let mut combined = manual_top.clone();
    for u in auto_list {
        if !seen.contains(&u.id) {
            combined.push(u);
        }
    }

    (combined, manual_top)
}

async fn build_admin_ranking_payload(state: &AppState) -> Value {
    let items = load_eligible_users(state).await;
    let cur_map = load_curadoria_map(state).await;
    let by_id: HashMap<i64, &EligibleRankingUser> = items.iter().map(|u| (u.id, u)).collect();

    let mut categorias_obj = serde_json::Map::new();
    for cat in RANKING_CATEGORIES {
        let cur = cur_map.get(cat);
        let (_, top10) = resolve_category_ranking(&items, cat, cur);
        let modo = if cur.map(|c| !c.ordem_manual_ids.is_empty()).unwrap_or(false) {
            "manual"
        } else {
            "automatico"
        };

        let itens_json: Vec<Value> = top10
            .into_iter()
            .enumerate()
            .map(|(idx, u)| {
                json!({
                    "posicao": idx + 1,
                    "id": u.id,
                    "nome": u.nome,
                    "username": u.username,
                    "disciplina": u.disciplina,
                    "escola": u.escola,
                    "pontos": u.pontos,
                    "score": score_for_category(u, cat),
                    "nivel": nivel_por_pontos(u.pontos),
                    "total_conquistas": u.conquistas,
                    "is_superuser": u.is_superuser,
                })
            })
            .collect();

        let ocultos_json: Vec<Value> = cur
            .map(|c| {
                c.ocultos_ids
                    .iter()
                    .filter_map(|uid| {
                        by_id.get(uid).map(|u| {
                            json!({
                                "id": u.id,
                                "nome": u.nome,
                                "username": u.username,
                                "disciplina": u.disciplina,
                                "escola": u.escola,
                                "score": score_for_category(u, cat),
                                "is_superuser": u.is_superuser,
                            })
                        })
                    })
                    .collect()
            })
            .unwrap_or_default();

        categorias_obj.insert(
            cat.to_string(),
            json!({
                "modo": modo,
                "itens": itens_json,
                "ocultos": ocultos_json,
                "atualizado_em": cur.map(|c| fmt_br_full_dt(&c.atualizado_em)).unwrap_or_default(),
                "atualizado_por": cur.and_then(|c| c.atualizado_por.clone()),
            }),
        );
    }

    let mut candidatos_sorted = items.clone();
    candidatos_sorted.sort_by(|a, b| {
        a.nome
            .to_lowercase()
            .cmp(&b.nome.to_lowercase())
            .then_with(|| a.id.cmp(&b.id))
    });

    let candidatos: Vec<Value> = candidatos_sorted
        .into_iter()
        .map(|u| {
            json!({
                "id": u.id,
                "nome": u.nome,
                "username": u.username,
                "disciplina": u.disciplina,
                "escola": u.escola,
                "pontos": u.pontos,
                "aprovadas": u.aprovadas,
                "revisoes": u.revisoes,
                "forum": u.forum,
                "is_superuser": u.is_superuser,
            })
        })
        .collect();

    json!({
        "categorias": Value::Object(categorias_obj),
        "candidatos": candidatos,
    })
}

async fn upsert_curadoria(
    state: &AppState,
    categoria: &str,
    ordem_manual: &[i64],
    ocultos: &[i64],
    ator: &str,
) -> Result<(), sqlx::Error> {
    let ordem_json = serde_json::to_string(ordem_manual).unwrap_or_else(|_| "[]".to_string());
    let ocultos_json = serde_json::to_string(ocultos).unwrap_or_else(|_| "[]".to_string());
    let now_str = Utc::now().format("%Y-%m-%d %H:%M:%S%.6f").to_string();

    sqlx::query(
        r#"
        INSERT INTO kipo_playground_curadoriaranking (categoria, ordem_manual_ids, ocultos_ids, atualizado_em, atualizado_por)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(categoria) DO UPDATE SET
            ordem_manual_ids = excluded.ordem_manual_ids,
            ocultos_ids = excluded.ocultos_ids,
            atualizado_em = excluded.atualizado_em,
            atualizado_por = excluded.atualizado_por
        "#,
    )
    .bind(categoria)
    .bind(ordem_json)
    .bind(ocultos_json)
    .bind(now_str)
    .bind(ator)
    .execute(&state.db)
    .await?;
    Ok(())
}

/// GET /api/admin/ranking/ (Exclusivo Superuser)
pub async fn admin_get_ranking(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    if !user.is_superuser {
        return (StatusCode::FORBIDDEN, Json(json!({ "erro": "Acesso negado" }))).into_response();
    }
    let payload = build_admin_ranking_payload(&state).await;
    (StatusCode::OK, Json(payload)).into_response()
}

/// POST /api/admin/ranking/action/ (Curadoria: remover, restaurar, trocar, mover, adicionar, resetar)
pub async fn admin_ranking_action(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Json(data): Json<Value>,
) -> Response {
    if !user.is_superuser {
        return (StatusCode::FORBIDDEN, Json(json!({ "erro": "Acesso negado" }))).into_response();
    }

    let categoria = data
        .get("categoria")
        .and_then(|v| v.as_str())
        .unwrap_or("xp")
        .trim()
        .to_lowercase();
    if !RANKING_CATEGORIES.contains(&categoria.as_str()) {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "erro": "Categoria de ranking inválida." })),
        )
            .into_response();
    }

    let acao = data
        .get("acao")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_lowercase();

    let parse_id = |k: &str| -> Option<i64> {
        data.get(k).and_then(|v| {
            v.as_i64()
                .or_else(|| v.as_str().and_then(|s| s.trim().parse::<i64>().ok()))
        })
    };

    let items = load_eligible_users(&state).await;
    let eligible_ids: HashSet<i64> = items.iter().map(|u| u.id).collect();
    let cur_map = load_curadoria_map(&state).await;
    let cur_atual = cur_map.get(&categoria);

    let mut ordem: Vec<i64> = cur_atual.map(|c| c.ordem_manual_ids.clone()).unwrap_or_default();
    let mut ocultos: Vec<i64> = cur_atual.map(|c| c.ocultos_ids.clone()).unwrap_or_default();

    let snapshot_if_auto = |ordem_vec: &mut Vec<i64>| {
        if ordem_vec.is_empty() {
            let (_, top10) = resolve_category_ranking(&items, &categoria, cur_atual);
            *ordem_vec = top10.into_iter().map(|u| u.id).collect();
        }
    };

    let mensagem: String = match acao.as_str() {
        "remover" => {
            let Some(uid) = parse_id("user_id") else {
                return (StatusCode::BAD_REQUEST, Json(json!({ "erro": "Informe o docente a remover." }))).into_response();
            };
            let todas = data.get("todas_categorias").and_then(|v| v.as_bool()).unwrap_or(false);
            let target_cats: Vec<&str> = if todas {
                RANKING_CATEGORIES.to_vec()
            } else {
                vec![categoria.as_str()]
            };

            for cat in target_cats {
                let c_row = cur_map.get(cat);
                let mut o = c_row.map(|c| c.ordem_manual_ids.clone()).unwrap_or_default();
                let mut h = c_row.map(|c| c.ocultos_ids.clone()).unwrap_or_default();
                o.retain(|&x| x != uid);
                if !h.contains(&uid) {
                    h.push(uid);
                }
                if let Err(e) = upsert_curadoria(&state, cat, &o, &h, &user.username).await {
                    tracing::error!("Erro ao salvar curadoria remover: {}", e);
                    return (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "erro": "Erro ao salvar curadoria." }))).into_response();
                }
            }
            if todas {
                "Docente removido de todas as abas do Ranking!".to_string()
            } else {
                "Docente removido desta aba do Ranking!".to_string()
            }
        }
        "restaurar" => {
            let Some(uid) = parse_id("user_id") else {
                return (StatusCode::BAD_REQUEST, Json(json!({ "erro": "Informe o docente a restaurar." }))).into_response();
            };
            let todas = data.get("todas_categorias").and_then(|v| v.as_bool()).unwrap_or(false);
            let target_cats: Vec<&str> = if todas {
                RANKING_CATEGORIES.to_vec()
            } else {
                vec![categoria.as_str()]
            };
            for cat in target_cats {
                let c_row = cur_map.get(cat);
                let o = c_row.map(|c| c.ordem_manual_ids.clone()).unwrap_or_default();
                let mut h = c_row.map(|c| c.ocultos_ids.clone()).unwrap_or_default();
                h.retain(|&x| x != uid);
                if let Err(e) = upsert_curadoria(&state, cat, &o, &h, &user.username).await {
                    tracing::error!("Erro ao salvar curadoria restaurar: {}", e);
                    return (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "erro": "Erro ao restaurar docente." }))).into_response();
                }
            }
            "Docente restaurado no Ranking!".to_string()
        }
        "trocar" => {
            let (Some(old_uid), Some(new_uid)) = (parse_id("old_user_id"), parse_id("new_user_id")) else {
                return (StatusCode::BAD_REQUEST, Json(json!({ "erro": "Informe o docente atual e o substituto." }))).into_response();
            };
            if old_uid == new_uid {
                return (StatusCode::BAD_REQUEST, Json(json!({ "erro": "Selecione um docente diferente para realizar a troca." }))).into_response();
            }
            if !eligible_ids.contains(&new_uid) {
                return (StatusCode::BAD_REQUEST, Json(json!({ "erro": "O docente escolhido não está elegível para o Ranking (inativo, congelado ou oculto por LGPD)." }))).into_response();
            }

            snapshot_if_auto(&mut ordem);
            ocultos.retain(|&x| x != new_uid);

            let pos_old = ordem.iter().position(|&x| x == old_uid);
            let pos_new = ordem.iter().position(|&x| x == new_uid);

            match (pos_old, pos_new) {
                (Some(i_old), Some(i_new)) => {
                    ordem.swap(i_old, i_new);
                }
                (Some(i_old), None) => {
                    ordem[i_old] = new_uid;
                }
                (None, _) => {
                    return (StatusCode::NOT_FOUND, Json(json!({ "erro": "Docente selecionado não está mais nesta posição." }))).into_response();
                }
            }
            ordem.truncate(10);

            if let Err(e) = upsert_curadoria(&state, &categoria, &ordem, &ocultos, &user.username).await {
                tracing::error!("Erro ao salvar curadoria trocar: {}", e);
                return (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "erro": "Erro ao trocar docente no ranking." }))).into_response();
            }
            "Posição atualizada no Ranking com sucesso!".to_string()
        }
        "mover" => {
            let Some(uid) = parse_id("user_id") else {
                return (StatusCode::BAD_REQUEST, Json(json!({ "erro": "Informe o docente a mover." }))).into_response();
            };
            let direcao = data.get("direcao").and_then(|v| v.as_str()).unwrap_or("");
            snapshot_if_auto(&mut ordem);

            let Some(idx) = ordem.iter().position(|&x| x == uid) else {
                return (StatusCode::NOT_FOUND, Json(json!({ "erro": "Docente não encontrado no Top 10." }))).into_response();
            };
            if direcao == "up" && idx > 0 {
                ordem.swap(idx, idx - 1);
            } else if direcao == "down" && idx + 1 < ordem.len() {
                ordem.swap(idx, idx + 1);
            }
            if let Err(e) = upsert_curadoria(&state, &categoria, &ordem, &ocultos, &user.username).await {
                tracing::error!("Erro ao salvar curadoria mover: {}", e);
                return (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "erro": "Erro ao reordenar ranking." }))).into_response();
            }
            "Ordem do Ranking atualizada!".to_string()
        }
        "adicionar" => {
            let Some(uid) = parse_id("user_id") else {
                return (StatusCode::BAD_REQUEST, Json(json!({ "erro": "Selecione um docente para adicionar." }))).into_response();
            };
            if !eligible_ids.contains(&uid) {
                return (StatusCode::BAD_REQUEST, Json(json!({ "erro": "Docente não está elegível para o Ranking." }))).into_response();
            }
            snapshot_if_auto(&mut ordem);
            ocultos.retain(|&x| x != uid);
            if !ordem.contains(&uid) {
                if ordem.len() >= 10 {
                    return (
                        StatusCode::BAD_REQUEST,
                        Json(json!({ "erro": "O Top 10 desta aba já está completo. Remova ou troque um docente antes de adicionar." })),
                    )
                        .into_response();
                }
                ordem.push(uid);
            }
            if let Err(e) = upsert_curadoria(&state, &categoria, &ordem, &ocultos, &user.username).await {
                tracing::error!("Erro ao salvar curadoria adicionar: {}", e);
                return (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "erro": "Erro ao adicionar docente." }))).into_response();
            }
            "Docente adicionado ao Ranking!".to_string()
        }
        "resetar" => {
            let limpar_ocultos = data
                .get("limpar_ocultos")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            ordem.clear();
            if limpar_ocultos {
                ocultos.clear();
            }
            if let Err(e) = upsert_curadoria(&state, &categoria, &ordem, &ocultos, &user.username).await {
                tracing::error!("Erro ao salvar curadoria resetar: {}", e);
                return (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "erro": "Erro ao restaurar ranking automático." }))).into_response();
            }
            "Ranking restaurado para o modo automático!".to_string()
        }
        _ => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "erro": "Ação de curadoria desconhecida." })),
            )
                .into_response();
        }
    };

    let mut payload = build_admin_ranking_payload(&state).await;
    if let Some(obj) = payload.as_object_mut() {
        obj.insert("mensagem".to_string(), Value::String(mensagem));
    }
    (StatusCode::OK, Json(payload)).into_response()
}
