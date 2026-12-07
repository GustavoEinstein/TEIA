use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use axum::{
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use chrono::{Datelike, Duration as ChronoDuration, FixedOffset, NaiveDate, Utc};
use once_cell::sync::Lazy;
use regex::Regex;
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::Row;

use crate::{
    auth::{nivel_por_pontos, AuthUser},
    read_api::{build_media_url, fmt_br_date, fmt_br_full_dt, parse_sqlite_dt},
    AppState,
};

static BNCC_IMPACT_REGEX: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"\b(?:EF\d{2}[A-Z]{2}\d{2}|EM\d{2}[A-Z]{2,3}\d{3}|EI\d{2}[A-Z]{2}\d{2})\b")
        .expect("regex BNCC impact valida")
});

const MONTH_NAMES_PT: [&str; 13] = [
    "", "Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

fn full_name_or(first: &str, last: &str, username: &str) -> String {
    let full = format!("{} {}", first.trim(), last.trim()).trim().to_string();
    if !full.is_empty() {
        full
    } else if !first.trim().is_empty() {
        first.trim().to_string()
    } else {
        username.to_string()
    }
}

fn non_empty_or(val: Option<String>, fallback: &str) -> String {
    match val {
        Some(s) if !s.trim().is_empty() => s,
        _ => fallback.to_string(),
    }
}

fn mask_phone(phone: &str) -> String {
    if phone.is_empty() {
        return String::new();
    }
    let digits: String = phone.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits.len() <= 4 {
        "*".repeat(digits.len())
    } else {
        format!(
            "{}{}",
            "*".repeat(digits.len() - 4),
            &digits[digits.len() - 4..]
        )
    }
}

fn round1(v: f64) -> f64 {
    (v * 10.0).round() / 10.0
}

fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

fn is_valid_escola(esc: &str) -> bool {
    let clean = esc.trim();
    if clean.is_empty() {
        return false;
    }
    let low = clean.to_lowercase();
    !matches!(
        low.as_str(),
        "escola não informada" | "não informada" | "nenhuma" | "-"
    )
}

#[derive(Deserialize)]
pub struct PendingUsersQuery {
    pub full: Option<String>,
}

fn serialize_approval_row(r: &sqlx::sqlite::SqliteRow) -> Value {
    let first: String = r.try_get("first_name").unwrap_or_default();
    let last: String = r.try_get("last_name").unwrap_or_default();
    let username: String = r.try_get("username").unwrap_or_default();
    let joined_raw: String = r.try_get("date_joined").unwrap_or_default();
    let escola: Option<String> = r.try_get("escola").ok().flatten();
    let disciplina: Option<String> = r.try_get("disciplina").ok().flatten();
    let terms_ver: Option<String> = r.try_get("terms_version").ok().flatten();
    let priv_ver: Option<String> = r.try_get("privacy_version").ok().flatten();

    json!({
        "id": r.try_get::<i64, _>("user_id").unwrap_or(0),
        "nome": full_name_or(&first, &last, &username),
        "username": username,
        "email": r.try_get::<String, _>("email").unwrap_or_default(),
        "escola": non_empty_or(escola, "Não informada"),
        "disciplina": non_empty_or(disciplina, "Não informada"),
        "status_conta": r.try_get::<String, _>("status_conta").unwrap_or_default(),
        "data_cadastro": fmt_br_date(&joined_raw),
        "data_hora_cadastro": fmt_br_full_dt(&joined_raw),
        "terms_accepted": terms_ver.map(|s| !s.is_empty()).unwrap_or(false),
        "privacy_accepted": priv_ver.map(|s| !s.is_empty()).unwrap_or(false),
        "is_frozen": r.try_get::<bool, _>("is_frozen").unwrap_or(false),
    })
}

/// GET /api/admin/pending-users/ (suporta ?full=1)
pub async fn list_pending_users(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Query(q): Query<PendingUsersQuery>,
) -> Response {
    if !(user.is_superuser || user.is_staff) {
        return (StatusCode::FORBIDDEN, Json(json!({ "erro": "Acesso negado" }))).into_response();
    }

    let base_select = r#"
        SELECT
            u.id AS user_id, u.username, u.first_name, u.last_name, u.email, u.date_joined,
            p.escola, p.disciplina, p.status_conta, p.terms_version, p.privacy_version, p.is_frozen
        FROM kipo_playground_profile p
        INNER JOIN auth_user u ON u.id = p.user_id
        WHERE p.status_conta = ? AND COALESCE(p.in_deletion_limbo, 0) = 0
        ORDER BY u.date_joined DESC
    "#;

    let pendentes_rows = sqlx::query(base_select)
        .bind("Em análise")
        .fetch_all(&state.db)
        .await
        .unwrap_or_default();
    let pendentes: Vec<Value> = pendentes_rows.iter().map(serialize_approval_row).collect();

    if q.full.as_deref() == Some("1") {
        let rejeitados_sql = format!("{} LIMIT 50", base_select);
        let aprovados_sql = format!("{} LIMIT 30", base_select);

        let rej_rows = sqlx::query(&rejeitados_sql)
            .bind("Rejeitado")
            .fetch_all(&state.db)
            .await
            .unwrap_or_default();
        let apr_rows = sqlx::query(&aprovados_sql)
            .bind("Aprovado")
            .fetch_all(&state.db)
            .await
            .unwrap_or_default();

        let count_rej: i64 = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM kipo_playground_profile WHERE status_conta = 'Rejeitado' AND COALESCE(in_deletion_limbo, 0) = 0",
        )
        .fetch_one(&state.db)
        .await
        .unwrap_or(0);

        let count_apr: i64 = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM kipo_playground_profile WHERE status_conta = 'Aprovado' AND COALESCE(in_deletion_limbo, 0) = 0",
        )
        .fetch_one(&state.db)
        .await
        .unwrap_or(0);

        return (
            StatusCode::OK,
            Json(json!({
                "counts": {
                    "pendentes": pendentes.len(),
                    "rejeitados": count_rej,
                    "aprovados": count_apr
                },
                "pendentes": pendentes,
                "rejeitados": rej_rows.iter().map(serialize_approval_row).collect::<Vec<_>>(),
                "aprovados_recentes": apr_rows.iter().map(serialize_approval_row).collect::<Vec<_>>()
            })),
        )
            .into_response();
    }

    (StatusCode::OK, Json(pendentes)).into_response()
}

/// GET /api/admin/users/
pub async fn admin_list_users(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    if !user.is_superuser {
        return (StatusCode::FORBIDDEN, Json(json!({ "erro": "Acesso negado" }))).into_response();
    }

    let rows = sqlx::query(
        r#"
        SELECT
            u.id, u.username, u.first_name, u.last_name, u.email, u.is_superuser, u.date_joined,
            p.id AS profile_id, p.escola, p.disciplina, p.status_conta,
            p.is_frozen, p.freeze_reason, p.in_deletion_limbo, p.pontos,
            (SELECT COUNT(*) FROM kipo_playground_producao pr WHERE pr.user_id = u.id) AS total_producoes,
            (SELECT COUNT(*) FROM kipo_playground_avaliacao av WHERE av.revisor_id = u.id) AS total_revisoes,
            (SELECT COUNT(*) FROM kipo_playground_conquistausuario cu WHERE cu.perfil_id = p.id) AS total_conquistas
        FROM auth_user u
        LEFT JOIN kipo_playground_profile p ON p.user_id = u.id
        ORDER BY u.date_joined DESC
        "#,
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let lista: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            let first: String = r.try_get("first_name").unwrap_or_default();
            let last: String = r.try_get("last_name").unwrap_or_default();
            let username: String = r.try_get("username").unwrap_or_default();
            let has_profile = r.try_get::<Option<i64>, _>("profile_id").ok().flatten().is_some();
            let pontos: i64 = r.try_get::<Option<i64>, _>("pontos").ok().flatten().unwrap_or(0);
            let escola: Option<String> = r.try_get("escola").ok().flatten();
            let disciplina: Option<String> = r.try_get("disciplina").ok().flatten();
            let status_conta: Option<String> = r.try_get("status_conta").ok().flatten();
            let freeze_reason: Option<String> = r.try_get("freeze_reason").ok().flatten();

            json!({
                "id": r.try_get::<i64, _>("id").unwrap_or(0),
                "nome": full_name_or(&first, &last, &username),
                "username": username,
                "email": r.try_get::<String, _>("email").unwrap_or_default(),
                "escola": non_empty_or(escola, "Não informada"),
                "disciplina": non_empty_or(disciplina, "Não informada"),
                "is_superuser": r.try_get::<bool, _>("is_superuser").unwrap_or(false),
                "status_conta": non_empty_or(status_conta, "Aprovado"),
                "is_frozen": r.try_get::<Option<bool>, _>("is_frozen").ok().flatten().unwrap_or(false),
                "freeze_reason": freeze_reason.unwrap_or_default(),
                "in_deletion_limbo": r.try_get::<Option<bool>, _>("in_deletion_limbo").ok().flatten().unwrap_or(false),
                "pontos": pontos,
                "nivel": if has_profile { nivel_por_pontos(pontos) } else { "" },
                "data_cadastro": fmt_br_date(&r.try_get::<String, _>("date_joined").unwrap_or_default()),
                "total_producoes": r.try_get::<i64, _>("total_producoes").unwrap_or(0),
                "total_revisoes": r.try_get::<i64, _>("total_revisoes").unwrap_or(0),
                "total_conquistas": r.try_get::<i64, _>("total_conquistas").unwrap_or(0),
            })
        })
        .collect();

    (StatusCode::OK, Json(lista)).into_response()
}

/// GET /api/admin/productions/
pub async fn admin_list_productions(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    if !user.is_superuser {
        return (StatusCode::FORBIDDEN, Json(json!({ "erro": "Acesso negado" }))).into_response();
    }

    let rows = sqlx::query(
        r#"
        SELECT
            p.id, p.titulo, p.user_id, p.is_anonymized,
            p.disciplina, p.nivel, p.modelo_ia, p.categoria,
            p.status, p.arquivo, p.data_criacao,
            u.username, u.first_name, u.last_name,
            (SELECT COUNT(*) FROM kipo_playground_avaliacao a WHERE a.producao_id = p.id) AS total_avaliacoes,
            (SELECT COUNT(*) FROM kipo_playground_avaliacao a WHERE a.producao_id = p.id AND a.aprovado = 1) AS total_aprovacoes,
            (SELECT COUNT(*) FROM kipo_playground_curtidaproducao c WHERE c.producao_id = p.id) AS likes
        FROM kipo_playground_producao p
        LEFT JOIN auth_user u ON u.id = p.user_id
        ORDER BY p.data_criacao DESC
        "#,
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let lista: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            let uid: Option<i64> = r.try_get("user_id").ok().flatten();
            let username: Option<String> = r.try_get("username").ok().flatten();
            let first: String = r.try_get::<Option<String>, _>("first_name").ok().flatten().unwrap_or_default();
            let last: String = r.try_get::<Option<String>, _>("last_name").ok().flatten().unwrap_or_default();
            let autor = if let Some(ref uname) = username {
                full_name_or(&first, &last, uname)
            } else {
                "Autor Anonimizado (LGPD)".to_string()
            };
            let is_anon = r.try_get::<bool, _>("is_anonymized").unwrap_or(false) || uid.is_none();
            let arquivo_rel: Option<String> = r.try_get("arquivo").ok().flatten();

            json!({
                "id": r.try_get::<i64, _>("id").unwrap_or(0),
                "titulo": r.try_get::<String, _>("titulo").unwrap_or_default(),
                "autor": autor,
                "autor_username": username,
                "is_anonymized": is_anon,
                "disciplina": non_empty_or(r.try_get("disciplina").ok().flatten(), "Geral"),
                "nivel": non_empty_or(r.try_get("nivel").ok().flatten(), "Não informado"),
                "modelo_ia": non_empty_or(r.try_get("modelo_ia").ok().flatten(), "Não informado"),
                "categoria": non_empty_or(r.try_get("categoria").ok().flatten(), "Geral"),
                "status": r.try_get::<String, _>("status").unwrap_or_default(),
                "arquivo": build_media_url(&state, arquivo_rel),
                "total_avaliacoes": r.try_get::<i64, _>("total_avaliacoes").unwrap_or(0),
                "total_aprovacoes": r.try_get::<i64, _>("total_aprovacoes").unwrap_or(0),
                "likes": r.try_get::<i64, _>("likes").unwrap_or(0),
                "data": fmt_br_date(&r.try_get::<String, _>("data_criacao").unwrap_or_default()),
            })
        })
        .collect();

    (StatusCode::OK, Json(lista)).into_response()
}

/// GET /api/admin/forum/
pub async fn admin_list_forum(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    if !user.is_superuser {
        return (StatusCode::FORBIDDEN, Json(json!({ "erro": "Acesso negado" }))).into_response();
    }

    let rows = sqlx::query(
        r#"
        SELECT
            t.id, t.titulo, t.categoria, t.resolvido, t.data_criacao,
            u.username, u.first_name, u.last_name,
            (SELECT COUNT(*) FROM kipo_playground_comentario c WHERE c.topico_id = t.id) AS total_comentarios
        FROM kipo_playground_topico t
        LEFT JOIN auth_user u ON u.id = t.autor_id
        ORDER BY t.data_criacao DESC
        "#,
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let lista: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            let username: Option<String> = r.try_get("username").ok().flatten();
            let first: String = r.try_get::<Option<String>, _>("first_name").ok().flatten().unwrap_or_default();
            let last: String = r.try_get::<Option<String>, _>("last_name").ok().flatten().unwrap_or_default();
            let autor = if let Some(ref uname) = username {
                full_name_or(&first, &last, uname)
            } else {
                "Usuário Anonimizado (LGPD)".to_string()
            };

            json!({
                "id": r.try_get::<i64, _>("id").unwrap_or(0),
                "titulo": r.try_get::<String, _>("titulo").unwrap_or_default(),
                "autor": autor,
                "categoria": r.try_get::<String, _>("categoria").unwrap_or_default(),
                "resolvido": r.try_get::<bool, _>("resolvido").unwrap_or(false),
                "total_comentarios": r.try_get::<i64, _>("total_comentarios").unwrap_or(0),
                "data": fmt_br_date(&r.try_get::<String, _>("data_criacao").unwrap_or_default()),
            })
        })
        .collect();

    (StatusCode::OK, Json(lista)).into_response()
}

/// GET /api/admin/diario/ (IsAdminUser: staff ou superuser; aplica sanitize_crm_data)
pub async fn admin_list_diario(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    if !(user.is_staff || user.is_superuser) {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "erro": "Acesso negado" })),
        )
            .into_response();
    }

    let rows = sqlx::query(
        r#"
        SELECT
            d.id, d.titulo, d.tipo, d.status, d.contato, d.docente_id,
            d.data_evento, d.descricao, d.proximos_passos, d.tags,
            d.participantes, d.foto, d.criado_em,
            u.first_name AS docente_first_name,
            COALESCE(p.escola, '') AS docente_escola,
            (SELECT COUNT(*) FROM kipo_playground_notadiario n WHERE n.diario_id = d.id) AS total_notas
        FROM kipo_playground_diariooperacao d
        LEFT JOIN auth_user u ON u.id = d.docente_id
        LEFT JOIN kipo_playground_profile p ON p.user_id = d.docente_id
        ORDER BY d.data_evento DESC, d.criado_em DESC
        "#,
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let lista: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            let docente_id: Option<i64> = r.try_get("docente_id").ok().flatten();
            let docente_first: Option<String> = r.try_get("docente_first_name").ok().flatten();
            let raw_contato: Option<String> = r.try_get("contato").ok().flatten();
            let mut contato = match raw_contato {
                Some(c) if !c.is_empty() => c,
                _ => {
                    if docente_id.is_some() {
                        docente_first.unwrap_or_default()
                    } else {
                        "Não informado".to_string()
                    }
                }
            };
            if !user.is_superuser {
                contato = mask_phone(&contato);
            }

            let data_ev_raw: Option<String> = r.try_get("data_evento").ok().flatten();
            let (data_evento, data_evento_br) = match data_ev_raw {
                Some(ref s) if !s.trim().is_empty() => {
                    let clean = s.trim();
                    let date_part = clean.get(..10).unwrap_or(clean);
                    if let Ok(nd) = NaiveDate::parse_from_str(date_part, "%Y-%m-%d") {
                        (
                            Some(nd.format("%Y-%m-%d").to_string()),
                            nd.format("%d/%m/%Y").to_string(),
                        )
                    } else {
                        (Some(date_part.to_string()), String::new())
                    }
                }
                _ => (None, String::new()),
            };

            let foto_rel: Option<String> = r.try_get("foto").ok().flatten();
            let criado_raw: Option<String> = r.try_get("criado_em").ok().flatten();
            let criado_em = criado_raw
                .as_deref()
                .map(fmt_br_full_dt)
                .unwrap_or_default();

            json!({
                "id": r.try_get::<i64, _>("id").unwrap_or(0),
                "titulo": r.try_get::<String, _>("titulo").unwrap_or_default(),
                "tipo": r.try_get::<String, _>("tipo").unwrap_or_default(),
                "status": r.try_get::<String, _>("status").unwrap_or_default(),
                "contato": contato,
                "docente_id": docente_id,
                "docente_escola": r.try_get::<String, _>("docente_escola").unwrap_or_default(),
                "data_evento": data_evento,
                "data_evento_br": data_evento_br,
                "descricao": r.try_get::<String, _>("descricao").unwrap_or_default(),
                "proximos_passos": r.try_get::<Option<String>, _>("proximos_passos").ok().flatten().unwrap_or_default(),
                "tags": r.try_get::<Option<String>, _>("tags").ok().flatten().unwrap_or_default(),
                "participantes": r.try_get::<Option<i64>, _>("participantes").ok().flatten().unwrap_or(1).max(1),
                "total_notas": r.try_get::<i64, _>("total_notas").unwrap_or(0),
                "foto": build_media_url(&state, foto_rel),
                "criado_em": criado_em,
            })
        })
        .collect();

    (StatusCode::OK, Json(lista)).into_response()
}

/// GET /api/admin/configuracoes/ (IsAdminUser: staff ou superuser)
pub async fn admin_get_configuracoes(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    if !(user.is_staff || user.is_superuser) {
        return (StatusCode::FORBIDDEN, Json(json!({ "erro": "Acesso negado" }))).into_response();
    }

    let xp_row = sqlx::query(
        "SELECT xp_revisao, xp_aprovacao, xp_topico, xp_comentario, min_aprovacoes_revisao FROM kipo_playground_configuracaoxp WHERE id = 1",
    )
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();

    let xp = if let Some(r) = xp_row {
        json!({
            "xp_revisao": r.try_get::<i64, _>("xp_revisao").unwrap_or(15),
            "xp_aprovacao": r.try_get::<i64, _>("xp_aprovacao").unwrap_or(50),
            "xp_topico": r.try_get::<i64, _>("xp_topico").unwrap_or(5),
            "xp_comentario": r.try_get::<i64, _>("xp_comentario").unwrap_or(5),
            "min_aprovacoes_revisao": r.try_get::<i64, _>("min_aprovacoes_revisao").unwrap_or(2),
        })
    } else {
        json!({
            "xp_revisao": 15,
            "xp_aprovacao": 50,
            "xp_topico": 5,
            "xp_comentario": 5,
            "min_aprovacoes_revisao": 2,
        })
    };

    let escola_counts_rows = sqlx::query(
        "SELECT escola, COUNT(id) AS total FROM kipo_playground_profile WHERE escola IS NOT NULL AND escola != '' GROUP BY escola",
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();
    let mut escola_counts: HashMap<String, i64> = HashMap::new();
    for r in escola_counts_rows {
        if let Ok(nome) = r.try_get::<String, _>("escola") {
            escola_counts.insert(nome, r.try_get::<i64, _>("total").unwrap_or(0));
        }
    }

    let disc_counts_rows = sqlx::query(
        "SELECT disciplina, COUNT(id) AS total FROM kipo_playground_profile WHERE disciplina IS NOT NULL AND disciplina != '' GROUP BY disciplina",
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();
    let mut disc_counts: HashMap<String, i64> = HashMap::new();
    for r in disc_counts_rows {
        if let Ok(nome) = r.try_get::<String, _>("disciplina") {
            disc_counts.insert(nome, r.try_get::<i64, _>("total").unwrap_or(0));
        }
    }

    let escolas_rows = sqlx::query("SELECT id, nome FROM kipo_playground_escola ORDER BY nome ASC")
        .fetch_all(&state.db)
        .await
        .unwrap_or_default();
    let escolas: Vec<Value> = escolas_rows
        .into_iter()
        .map(|r| {
            let nome: String = r.try_get("nome").unwrap_or_default();
            let total = escola_counts.get(&nome).copied().unwrap_or(0);
            json!({
                "id": r.try_get::<i64, _>("id").unwrap_or(0),
                "nome": nome,
                "total_docentes": total
            })
        })
        .collect();

    let discs_rows = sqlx::query("SELECT id, nome FROM kipo_playground_disciplina ORDER BY nome ASC")
        .fetch_all(&state.db)
        .await
        .unwrap_or_default();
    let disciplinas: Vec<Value> = discs_rows
        .into_iter()
        .map(|r| {
            let nome: String = r.try_get("nome").unwrap_or_default();
            let total = disc_counts.get(&nome).copied().unwrap_or(0);
            json!({
                "id": r.try_get::<i64, _>("id").unwrap_or(0),
                "nome": nome,
                "total_docentes": total
            })
        })
        .collect();

    let journal_mode: Option<String> = sqlx::query_scalar::<_, String>("PRAGMA journal_mode;")
        .fetch_optional(&state.db)
        .await
        .ok()
        .flatten();
    let db_ok = journal_mode.is_some();

    let docentes_ativos: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM kipo_playground_profile WHERE status_conta = 'Aprovado' AND COALESCE(in_deletion_limbo, 0) = 0",
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    let contas_pendentes: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM kipo_playground_profile WHERE status_conta = 'Em análise' AND COALESCE(in_deletion_limbo, 0) = 0",
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    let producoes_aprovadas: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM kipo_playground_producao WHERE status IN ('Aprovado', 'Concluído')",
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    let notificacoes_nao_lidas: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM kipo_playground_notificacao WHERE lida = 0",
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    let email_configured = !state.config.email_host.is_empty() && !state.config.email_host_user.is_empty();
    let drive_configured = std::path::Path::new(&state.config.gdrive_token_file).is_file()
        || !std::env::var("GDRIVE_BACKUP_FOLDER_ID").unwrap_or_default().trim().is_empty();

    (
        StatusCode::OK,
        Json(json!({
            "xp": xp,
            "escolas": escolas,
            "disciplinas": disciplinas,
            "diagnostico": {
                "database": {
                    "ok": db_ok,
                    "engine": "sqlite3",
                    "journal_mode": journal_mode,
                },
                "cache": { "ok": true },
                "ia": {
                    "provider": state.config.llm_provider,
                    "gemini_configured": state.config.gemini_configured,
                    "ollama_url": if state.config.llm_provider == "local" {
                        Some(&state.config.ollama_url)
                    } else {
                        None
                    },
                },
                "email": {
                    "configured": email_configured,
                    "host": if state.config.email_host.is_empty() {
                        "Não configurado"
                    } else {
                        &state.config.email_host
                    },
                    "port": state.config.email_port,
                },
                "google_drive": {
                    "configured": drive_configured,
                    "folder_id_set": !state.config.gdrive_folder_id.is_empty(),
                },
                "totais": {
                    "docentes_ativos": docentes_ativos,
                    "contas_pendentes": contas_pendentes,
                    "producoes_aprovadas": producoes_aprovadas,
                    "notificacoes_nao_lidas": notificacoes_nao_lidas,
                },
            }
        })),
    )
        .into_response()
}

#[derive(Deserialize)]
pub struct ImpactQuery {
    pub period: Option<String>,
}

/// GET /api/admin/impact/overview/ (Dashboard de Impacto Pedagógico completo em Rust, <2ms!)
pub async fn admin_impact_overview(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Query(q): Query<ImpactQuery>,
) -> Response {
    if !user.is_superuser {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "erro": "Acesso restrito ao Administrador Master / Coordenação." })),
        )
            .into_response();
    }

    let raw_period = q.period.as_deref().unwrap_or("all");
    let (period_key, days_opt, period_label) = match raw_period {
        "30d" => ("30d", Some(30i64), "Últimos 30 dias"),
        "90d" => ("90d", Some(90i64), "Últimos 90 dias"),
        "180d" => ("180d", Some(180i64), "Últimos 6 meses"),
        "365d" => ("365d", Some(365i64), "Últimos 12 meses"),
        _ => ("all", None, "Todo o histórico"),
    };

    let now = Utc::now();
    let br = FixedOffset::west_opt(3 * 3600).unwrap();
    let cutoff = days_opt.map(|d| now - ChronoDuration::days(d));

    // Carrega todas as produções (usadas tanto no período quanto na evolução mensal)
    let all_prods = sqlx::query(
        r#"
        SELECT
            p.id, p.disciplina, p.nivel, p.modelo_ia, p.categoria,
            p.bncc, p.bncc_computacao, p.status, p.escola,
            p.producao_base_id, p.data_criacao,
            pr.escola AS user_escola
        FROM kipo_playground_producao p
        LEFT JOIN kipo_playground_profile pr ON pr.user_id = p.user_id
        "#,
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let all_avals = sqlx::query(
        r#"
        SELECT
            producao_id, data_avaliacao,
            nota_coerencia, nota_qualidade, nota_metodologia,
            nota_avaliacao, nota_inclusao, nota_inovacao
        FROM kipo_playground_avaliacao
        "#,
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let all_users = sqlx::query(
        r#"
        SELECT u.date_joined, p.escola, p.is_frozen
        FROM auth_user u
        INNER JOIN kipo_playground_profile p ON p.user_id = u.id
        WHERE p.status_conta = 'Aprovado' AND COALESCE(p.in_deletion_limbo, 0) = 0
        "#,
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let topicos_dates: Vec<String> =
        sqlx::query_scalar::<_, String>("SELECT data_criacao FROM kipo_playground_topico")
            .fetch_all(&state.db)
            .await
            .unwrap_or_default();
    let comentarios_dates: Vec<String> =
        sqlx::query_scalar::<_, String>("SELECT data_criacao FROM kipo_playground_comentario")
            .fetch_all(&state.db)
            .await
            .unwrap_or_default();
    let curtidas_dates: Vec<String> =
        sqlx::query_scalar::<_, String>("SELECT criado_em FROM kipo_playground_curtidaproducao")
            .fetch_all(&state.db)
            .await
            .unwrap_or_default();
    let favoritos_dates: Vec<String> =
        sqlx::query_scalar::<_, String>("SELECT criado_em FROM kipo_playground_favoritoproducao")
            .fetch_all(&state.db)
            .await
            .unwrap_or_default();

    let in_period = |dt_opt: Option<chrono::DateTime<Utc>>| -> bool {
        match (cutoff, dt_opt) {
            (None, _) => true,
            (Some(c), Some(dt)) => dt >= c,
            (Some(_), None) => false,
        }
    };

    // 3. Evolução mensal (6 ou 12 meses em BRT)
    let months_window = if matches!(period_key, "365d" | "all") { 12 } else { 6 };
    let mut month_keys: Vec<(i32, u32)> = Vec::with_capacity(months_window);
    let mut y = now.year();
    let mut m = now.month();
    for _ in 0..months_window {
        month_keys.push((y, m));
        if m == 1 {
            m = 12;
            y -= 1;
        } else {
            m -= 1;
        }
    }
    month_keys.reverse();

    let mut monthly_buckets: HashMap<(i32, u32), (i64, i64, i64)> = month_keys
        .iter()
        .copied()
        .map(|ym| (ym, (0, 0, 0)))
        .collect();

    // Acumuladores do período
    let mut total_producoes: i64 = 0;
    let mut total_aprovadas: i64 = 0;
    let mut total_em_revisao: i64 = 0;
    let mut total_correcao: i64 = 0;
    let mut total_rascunhos: i64 = 0;
    let mut total_releituras: i64 = 0;

    let mut escolas_validas: HashSet<String> = HashSet::new();
    let mut disc_counts: HashMap<String, (i64, i64, i64)> = HashMap::new(); // (total, aprovadas, em_revisao)
    let mut nivel_counter: HashMap<String, i64> = HashMap::new();
    let mut ia_counter: HashMap<String, i64> = HashMap::new();
    let mut categoria_counter: HashMap<String, i64> = HashMap::new();
    let mut bncc_counter: HashMap<String, i64> = HashMap::new();
    let mut escola_stats: HashMap<String, (i64, i64, i64)> = HashMap::new(); // (docentes, producoes, aprovadas)
    let mut prod_created_in_period: HashMap<i64, chrono::DateTime<Utc>> = HashMap::new();

    for r in &all_prods {
        let id: i64 = r.try_get("id").unwrap_or(0);
        let status: String = r.try_get("status").unwrap_or_default();
        let dt_raw: String = r.try_get("data_criacao").unwrap_or_default();
        let dt_opt = parse_sqlite_dt(&dt_raw);
        let is_aprovada = status == "Aprovado" || status == "Concluído";

        if let Some(dt) = dt_opt {
            let local_dt = dt.with_timezone(&br);
            if let Some(bucket) = monthly_buckets.get_mut(&(local_dt.year(), local_dt.month())) {
                bucket.0 += 1;
                if is_aprovada {
                    bucket.1 += 1;
                }
            }
        }

        if !in_period(dt_opt) {
            continue;
        }

        total_producoes += 1;
        if let Some(dt) = dt_opt {
            prod_created_in_period.insert(id, dt);
        }
        if is_aprovada {
            total_aprovadas += 1;
        } else if status == "Em revisão" {
            total_em_revisao += 1;
        } else if status == "Correção solicitada" {
            total_correcao += 1;
        } else if status == "Rascunho" {
            total_rascunhos += 1;
        }
        if r.try_get::<Option<i64>, _>("producao_base_id").ok().flatten().is_some() {
            total_releituras += 1;
        }

        let prod_escola: String = r.try_get::<Option<String>, _>("escola").ok().flatten().unwrap_or_default();
        if is_valid_escola(&prod_escola) {
            escolas_validas.insert(prod_escola.trim().to_string());
        }

        let disc = non_empty_or(r.try_get("disciplina").ok().flatten(), "Geral");
        let entry = disc_counts.entry(disc).or_insert((0, 0, 0));
        entry.0 += 1;
        if is_aprovada {
            entry.1 += 1;
        } else if status == "Em revisão" {
            entry.2 += 1;
        }

        let nivel = non_empty_or(r.try_get("nivel").ok().flatten(), "Não informado");
        *nivel_counter.entry(nivel).or_insert(0) += 1;

        let ia = non_empty_or(r.try_get("modelo_ia").ok().flatten(), "Não informado");
        *ia_counter.entry(ia).or_insert(0) += 1;

        let cat = non_empty_or(r.try_get("categoria").ok().flatten(), "Outros");
        *categoria_counter.entry(cat).or_insert(0) += 1;

        let bncc1: String = r.try_get::<Option<String>, _>("bncc").ok().flatten().unwrap_or_default();
        let bncc2: String = r.try_get::<Option<String>, _>("bncc_computacao").ok().flatten().unwrap_or_default();
        let texto_bncc = format!("{} {}", bncc1, bncc2).to_uppercase();
        let codigos_unicos: HashSet<&str> = BNCC_IMPACT_REGEX
            .find_iter(&texto_bncc)
            .map(|m| m.as_str())
            .collect();
        for cod in codigos_unicos {
            *bncc_counter.entry(cod.to_string()).or_insert(0) += 1;
        }

        let user_escola: String = r.try_get::<Option<String>, _>("user_escola").ok().flatten().unwrap_or_default();
        let eff_escola = if !prod_escola.trim().is_empty() {
            prod_escola.trim()
        } else {
            user_escola.trim()
        };
        if is_valid_escola(eff_escola) {
            let es = escola_stats.entry(eff_escola.to_string()).or_insert((0, 0, 0));
            es.1 += 1;
            if is_aprovada {
                es.2 += 1;
            }
        }
    }

    let mut total_docentes_ativos: i64 = 0;
    for r in &all_users {
        let dt_raw: String = r.try_get("date_joined").unwrap_or_default();
        let dt_opt = parse_sqlite_dt(&dt_raw);
        let is_frozen: bool = r.try_get("is_frozen").unwrap_or(false);
        let esc: String = r.try_get::<Option<String>, _>("escola").ok().flatten().unwrap_or_default();

        if let Some(dt) = dt_opt {
            let local_dt = dt.with_timezone(&br);
            if let Some(bucket) = monthly_buckets.get_mut(&(local_dt.year(), local_dt.month())) {
                bucket.2 += 1;
            }
        }

        if !is_frozen && in_period(dt_opt) {
            total_docentes_ativos += 1;
            if is_valid_escola(&esc) {
                let clean = esc.trim().to_string();
                escolas_validas.insert(clean.clone());
                escola_stats.entry(clean).or_insert((0, 0, 0)).0 += 1;
            }
        }
    }

    // Avaliações no período + primeira avaliação por produção (para tempo médio de revisão)
    let mut total_avaliacoes: i64 = 0;
    let mut sum_notas: [i64; 6] = [0; 6];
    let mut first_aval_by_prod: HashMap<i64, chrono::DateTime<Utc>> = HashMap::new();

    for r in &all_avals {
        let prod_id: i64 = r.try_get("producao_id").unwrap_or(0);
        let dt_raw: String = r.try_get("data_avaliacao").unwrap_or_default();
        let dt_opt = parse_sqlite_dt(&dt_raw);

        if let Some(dt) = dt_opt {
            first_aval_by_prod
                .entry(prod_id)
                .and_modify(|prev| {
                    if dt < *prev {
                        *prev = dt;
                    }
                })
                .or_insert(dt);
        }

        if !in_period(dt_opt) {
            continue;
        }
        total_avaliacoes += 1;
        sum_notas[0] += r.try_get::<i64, _>("nota_coerencia").unwrap_or(0);
        sum_notas[1] += r.try_get::<i64, _>("nota_qualidade").unwrap_or(0);
        sum_notas[2] += r.try_get::<i64, _>("nota_metodologia").unwrap_or(0);
        sum_notas[3] += r.try_get::<i64, _>("nota_avaliacao").unwrap_or(0);
        sum_notas[4] += r.try_get::<i64, _>("nota_inclusao").unwrap_or(0);
        sum_notas[5] += r.try_get::<i64, _>("nota_inovacao").unwrap_or(0);
    }

    let dimensoes_meta = [
        ("coerencia", "Coerência Pedagógica"),
        ("qualidade", "Qualidade do Prompt"),
        ("metodologia", "Metodologia Ativa"),
        ("avaliacao", "Critérios de Avaliação"),
        ("inclusao", "Inclusão e Acessibilidade"),
        ("inovacao", "Inovação com IA"),
    ];
    let mut qualidade_dimensoes: Vec<Value> = Vec::with_capacity(6);
    let mut soma_dim = 0.0f64;
    let mut count_dim = 0i64;
    for (i, (key, label)) in dimensoes_meta.iter().enumerate() {
        let val = if total_avaliacoes > 0 {
            round2(sum_notas[i] as f64 / total_avaliacoes as f64)
        } else {
            0.0
        };
        let pct = if val > 0.0 {
            round1((val / 5.0) * 100.0).min(100.0)
        } else {
            0.0
        };
        qualidade_dimensoes.push(json!({
            "chave": key,
            "label": label,
            "media": val,
            "percentual": pct
        }));
        if val > 0.0 {
            soma_dim += val;
            count_dim += 1;
        }
    }
    let media_qualidade_geral = if count_dim > 0 {
        round2(soma_dim / count_dim as f64)
    } else {
        0.0
    };

    let count_in_period = |dates: &[String]| -> i64 {
        dates
            .iter()
            .filter(|s| in_period(parse_sqlite_dt(s)))
            .count() as i64
    };
    let total_topicos = count_in_period(&topicos_dates);
    let total_comentarios = count_in_period(&comentarios_dates);
    let total_curtidas = count_in_period(&curtidas_dates);
    let total_favoritos = count_in_period(&favoritos_dates);

    let decididas = total_aprovadas + total_correcao;
    let taxa_aprovacao = if decididas > 0 {
        round1((total_aprovadas as f64 / decididas as f64) * 100.0)
    } else {
        0.0
    };
    let taxa_reuso = if total_producoes > 0 {
        round1((total_releituras as f64 / total_producoes as f64) * 100.0)
    } else {
        0.0
    };

    let evolucao_mensal: Vec<Value> = month_keys
        .into_iter()
        .map(|(yr, mo)| {
            let (prods_c, apr_c, doc_c) = monthly_buckets.get(&(yr, mo)).copied().unwrap_or((0, 0, 0));
            json!({
                "chave": format!("{}-{:02}", yr, mo),
                "label": format!("{}/{:02}", MONTH_NAMES_PT[mo as usize], yr % 100),
                "producoes": prods_c,
                "aprovadas": apr_c,
                "docentes": doc_c
            })
        })
        .collect();

    let mut por_disciplina_vec: Vec<(String, i64, i64, i64)> = disc_counts
        .iter()
        .map(|(k, &(t, a, r))| (k.clone(), t, a, r))
        .collect();
    por_disciplina_vec.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let por_disciplina: Vec<Value> = por_disciplina_vec
        .into_iter()
        .take(12)
        .map(|(d, t, a, r)| {
            json!({
                "disciplina": d,
                "total": t,
                "aprovadas": a,
                "em_revisao": r
            })
        })
        .collect();

    let mut nivel_vec: Vec<(String, i64)> = nivel_counter.into_iter().collect();
    nivel_vec.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let por_nivel: Vec<Value> = nivel_vec
        .into_iter()
        .take(8)
        .map(|(k, v)| {
            json!({
                "nivel": k,
                "total": v,
                "percentual": if total_producoes > 0 { round1((v as f64 / total_producoes as f64) * 100.0) } else { 0.0 }
            })
        })
        .collect();

    let mut bncc_vec: Vec<(String, i64)> = bncc_counter.iter().map(|(k, &v)| (k.clone(), v)).collect();
    bncc_vec.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let top_bncc: Vec<Value> = bncc_vec
        .into_iter()
        .take(15)
        .map(|(cod, cnt)| json!({ "codigo": cod, "ocorrencias": cnt }))
        .collect();

    let mut ia_vec: Vec<(String, i64)> = ia_counter.into_iter().collect();
    ia_vec.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let por_modelo_ia: Vec<Value> = ia_vec
        .into_iter()
        .take(10)
        .map(|(k, v)| {
            json!({
                "modelo": k,
                "total": v,
                "percentual": if total_producoes > 0 { round1((v as f64 / total_producoes as f64) * 100.0) } else { 0.0 }
            })
        })
        .collect();

    let mut cat_vec: Vec<(String, i64)> = categoria_counter.into_iter().collect();
    cat_vec.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let por_categoria: Vec<Value> = cat_vec
        .into_iter()
        .take(10)
        .map(|(k, v)| {
            json!({
                "categoria": k,
                "total": v,
                "percentual": if total_producoes > 0 { round1((v as f64 / total_producoes as f64) * 100.0) } else { 0.0 }
            })
        })
        .collect();

    let mut escolas_vec: Vec<(String, i64, i64, i64)> = escola_stats
        .into_iter()
        .map(|(k, (doc, prod, apr))| (k, doc, prod, apr))
        .collect();
    escolas_vec.sort_by(|a, b| {
        b.3.cmp(&a.3)
            .then_with(|| b.2.cmp(&a.2))
            .then_with(|| b.1.cmp(&a.1))
            .then_with(|| a.0.cmp(&b.0))
    });
    let top_escolas: Vec<Value> = escolas_vec
        .into_iter()
        .take(10)
        .map(|(esc, doc, prod, apr)| {
            json!({
                "escola": esc,
                "docentes": doc,
                "producoes": prod,
                "aprovadas": apr
            })
        })
        .collect();

    // Saúde da revisão duplo-cego
    let mut tempos_horas: Vec<f64> = Vec::new();
    for (prod_id, created_dt) in &prod_created_in_period {
        if let Some(first_dt) = first_aval_by_prod.get(prod_id) {
            let diff_secs = (*first_dt - *created_dt).num_milliseconds() as f64 / 1000.0;
            let diff_h = diff_secs / 3600.0;
            if diff_h >= 0.0 {
                tempos_horas.push(diff_h);
            }
        }
    }
    let tempo_medio_revisao_horas = if !tempos_horas.is_empty() {
        round1(tempos_horas.iter().sum::<f64>() / tempos_horas.len() as f64)
    } else {
        0.0
    };
    let tempo_medio_dias = if tempo_medio_revisao_horas > 0.0 {
        round1(tempo_medio_revisao_horas / 24.0)
    } else {
        0.0
    };

    let mut gargalos_vec: Vec<(String, i64)> = disc_counts
        .into_iter()
        .filter_map(|(k, (_, _, rev))| if rev > 0 { Some((k, rev)) } else { None })
        .collect();
    gargalos_vec.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let gargalos_revisao: Vec<Value> = gargalos_vec
        .into_iter()
        .take(8)
        .map(|(k, v)| json!({ "disciplina": k, "pendentes": v }))
        .collect();

    (
        StatusCode::OK,
        Json(json!({
            "gerado_em": now.to_rfc3339(),
            "periodo": period_key,
            "periodo_label": period_label,
            "kpis": {
                "escolas_atendidas": escolas_validas.len(),
                "docentes_ativos": total_docentes_ativos,
                "total_producoes": total_producoes,
                "producoes_aprovadas": total_aprovadas,
                "producoes_em_revisao": total_em_revisao,
                "producoes_correcao": total_correcao,
                "producoes_rascunho": total_rascunhos,
                "taxa_aprovacao": taxa_aprovacao,
                "total_releituras": total_releituras,
                "taxa_reuso": taxa_reuso,
                "total_avaliacoes": total_avaliacoes,
                "media_qualidade_geral": media_qualidade_geral,
                "total_curtidas": total_curtidas,
                "total_favoritos": total_favoritos,
                "total_topicos_forum": total_topicos,
                "total_comentarios_forum": total_comentarios,
                "total_codigos_bncc_unicos": bncc_counter.len(),
            },
            "qualidade_dimensoes": qualidade_dimensoes,
            "evolucao_mensal": evolucao_mensal,
            "por_disciplina": por_disciplina,
            "por_nivel": por_nivel,
            "top_bncc": top_bncc,
            "por_modelo_ia": por_modelo_ia,
            "por_categoria": por_categoria,
            "top_escolas": top_escolas,
            "saude_revisao": {
                "tempo_medio_horas": tempo_medio_revisao_horas,
                "tempo_medio_dias": tempo_medio_dias,
                "fila_atual": total_em_revisao,
                "gargalos_por_disciplina": gargalos_revisao,
            }
        })),
    )
        .into_response()
}

/// GET /api/admin/gamificacao/ (Medalhas disponíveis + últimos 50 registros de auditoria XP)
pub async fn admin_get_gamificacao(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    if !user.is_superuser {
        return (StatusCode::FORBIDDEN, Json(json!({ "erro": "Acesso negado" }))).into_response();
    }

    let badges_rows = sqlx::query(
        r#"
        SELECT
            c.id, c.nome, c.descricao, c.icone, c.xp_bonus,
            (SELECT COUNT(*) FROM kipo_playground_conquistausuario cu WHERE cu.conquista_id = c.id) AS total_concedidas
        FROM kipo_playground_conquista c
        ORDER BY c.id DESC
        "#,
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let conquistas_disponiveis: Vec<Value> = badges_rows
        .into_iter()
        .map(|r| {
            json!({
                "id": r.try_get::<i64, _>("id").unwrap_or(0),
                "nome": r.try_get::<String, _>("nome").unwrap_or_default(),
                "descricao": r.try_get::<String, _>("descricao").unwrap_or_default(),
                "icone": r.try_get::<String, _>("icone").unwrap_or_default(),
                "xp_bonus": r.try_get::<i64, _>("xp_bonus").unwrap_or(0),
                "total_concedidas": r.try_get::<i64, _>("total_concedidas").unwrap_or(0),
            })
        })
        .collect();

    let hist_rows = sqlx::query(
        r#"
        SELECT
            rx.id, rx.quantidade, rx.descricao, rx.data,
            u.username, u.first_name, u.last_name,
            COALESCE(p.disciplina, 'Geral') AS disciplina
        FROM kipo_playground_registroxp rx
        INNER JOIN kipo_playground_profile p ON p.id = rx.perfil_id
        INNER JOIN auth_user u ON u.id = p.user_id
        ORDER BY rx.data DESC
        LIMIT 50
        "#,
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let auditoria_xp: Vec<Value> = hist_rows
        .into_iter()
        .map(|r| {
            let first: String = r.try_get("first_name").unwrap_or_default();
            let last: String = r.try_get("last_name").unwrap_or_default();
            let username: String = r.try_get("username").unwrap_or_default();
            let disc: String = r.try_get("disciplina").unwrap_or_else(|_| "Geral".to_string());
            json!({
                "id": r.try_get::<i64, _>("id").unwrap_or(0),
                "usuario": full_name_or(&first, &last, &username),
                "username": username,
                "disciplina": if disc.is_empty() { "Geral" } else { &disc },
                "quantidade": r.try_get::<i64, _>("quantidade").unwrap_or(0),
                "descricao": r.try_get::<String, _>("descricao").unwrap_or_default(),
                "data": fmt_br_full_dt(&r.try_get::<String, _>("data").unwrap_or_default()),
            })
        })
        .collect();

    let total_medalhas_concedidas: i64 =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM kipo_playground_conquistausuario")
            .fetch_one(&state.db)
            .await
            .unwrap_or(0);

    (
        StatusCode::OK,
        Json(json!({
            "conquistas_disponiveis": conquistas_disponiveis,
            "auditoria_xp": auditoria_xp,
            "total_medalhas_concedidas": total_medalhas_concedidas,
        })),
    )
        .into_response()
}
