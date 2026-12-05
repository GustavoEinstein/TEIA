use std::collections::{BTreeSet, HashSet};
use std::sync::Arc;

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use chrono::{FixedOffset, NaiveDateTime, TimeZone, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::Row;

use crate::{
    auth::{nivel_por_pontos, AuthUser},
    AppState,
};

pub fn parse_sqlite_dt(raw: &str) -> Option<chrono::DateTime<Utc>> {
    let trimmed = raw.trim().trim_end_matches('Z');
    let formats = [
        "%Y-%m-%d %H:%M:%S%.f",
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%dT%H:%M:%S%.f",
        "%Y-%m-%dT%H:%M:%S",
    ];
    for fmt in formats {
        if let Ok(naive) = NaiveDateTime::parse_from_str(trimmed, fmt) {
            return Some(Utc.from_utc_datetime(&naive));
        }
    }
    if let Ok(dt) = chrono::DateTime::parse_from_rfc3339(raw.trim()) {
        return Some(dt.with_timezone(&Utc));
    }
    None
}

pub fn fmt_br_date(raw: &str) -> String {
    let Some(dt) = parse_sqlite_dt(raw) else {
        return String::new();
    };
    let br = FixedOffset::west_opt(3 * 3600).unwrap();
    dt.with_timezone(&br).format("%d/%m/%Y").to_string()
}

pub fn fmt_br_short_dt(raw: &str) -> String {
    let Some(dt) = parse_sqlite_dt(raw) else {
        return String::new();
    };
    let br = FixedOffset::west_opt(3 * 3600).unwrap();
    dt.with_timezone(&br).format("%d/%m %H:%M").to_string()
}

pub fn fmt_br_full_dt(raw: &str) -> String {
    let Some(dt) = parse_sqlite_dt(raw) else {
        return String::new();
    };
    let br = FixedOffset::west_opt(3 * 3600).unwrap();
    dt.with_timezone(&br).format("%d/%m/%Y %H:%M").to_string()
}

pub fn fmt_iso_utc(raw: &str) -> String {
    match parse_sqlite_dt(raw) {
        Some(dt) => dt.to_rfc3339(),
        None => raw.to_string(),
    }
}

pub fn author_display_name(
    exibir_autor: bool,
    status: &str,
    is_anonymized: bool,
    user_id: Option<i64>,
    in_limbo: bool,
    first_name: &str,
    last_name: &str,
    username: &str,
) -> Option<String> {
    if user_id.is_none() || is_anonymized || in_limbo {
        return None;
    }
    if exibir_autor && (status == "Aprovado" || status == "Concluído") {
        let full = format!("{} {}", first_name.trim(), last_name.trim())
            .trim()
            .to_string();
        if !full.is_empty() {
            Some(full)
        } else if !first_name.trim().is_empty() {
            Some(first_name.trim().to_string())
        } else if !username.trim().is_empty() {
            Some(username.trim().to_string())
        } else {
            None
        }
    } else {
        None
    }
}

pub(crate) fn build_media_url(state: &AppState, rel: Option<String>) -> Option<String> {
    let path = rel?.trim().to_string();
    if path.is_empty() {
        return None;
    }
    if path.starts_with("http://") || path.starts_with("https://") {
        return Some(path);
    }
    Some(format!(
        "{}/media/{}",
        state.config.frontend_url,
        path.trim_start_matches('/')
    ))
}

/// GET /api/health/ (<1ms em Rust)
pub async fn health_check(State(state): State<Arc<AppState>>) -> Response {
    let db_ok = sqlx::query_scalar::<_, i64>("SELECT 1")
        .fetch_one(&state.db)
        .await
        .is_ok();

    if db_ok {
        (
            StatusCode::OK,
            Json(json!({
                "status": "healthy",
                "database": "ok",
                "cache": "ok",
                "gateway": "rust",
                "bncc_skills_loaded": state.bncc.len()
            })),
        )
            .into_response()
    } else {
        (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({
                "status": "unhealthy",
                "database": "error",
                "cache": "ok",
                "gateway": "rust"
            })),
        )
            .into_response()
    }
}

/// GET /api/public/retention-policy/
pub async fn public_retention_policy(State(state): State<Arc<AppState>>) -> Response {
    let row = sqlx::query(
        r#"
        SELECT
            dias_limbo_exclusao, dias_retencao_logs_acesso,
            dias_retencao_notificacoes_lidas, dias_retencao_notificacoes_nao_lidas,
            dias_retencao_rascunhos_inativos, anos_retencao_consentimentos,
            anos_retencao_auditoria_admin, anos_retencao_crm_diario,
            ultima_limpeza_em, atualizado_em, atualizado_por
        FROM kipo_playground_politicaretencao
        WHERE id = 1
        "#,
    )
    .fetch_optional(&state.db)
    .await;

    let Ok(Some(r)) = row else {
        return (
            StatusCode::OK,
            Json(json!({
                "dias_limbo_exclusao": 30,
                "dias_retencao_logs_acesso": 180,
                "dias_retencao_notificacoes_lidas": 90,
                "dias_retencao_notificacoes_nao_lidas": 365,
                "dias_retencao_rascunhos_inativos": 365,
                "anos_retencao_consentimentos": 5,
                "anos_retencao_auditoria_admin": 5,
                "anos_retencao_crm_diario": 2,
                "ultima_limpeza_em": null,
                "atualizado_em": null,
                "atualizado_por": null
            })),
        )
            .into_response();
    };

    let ultima: Option<String> = r.try_get::<Option<String>, _>("ultima_limpeza_em").ok().flatten();
    let atualizado: Option<String> = r.try_get::<Option<String>, _>("atualizado_em").ok().flatten();
    let por: Option<String> = r.try_get::<Option<String>, _>("atualizado_por").ok().flatten();

    (
        StatusCode::OK,
        Json(json!({
            "dias_limbo_exclusao": r.try_get::<i64, _>("dias_limbo_exclusao").unwrap_or(30),
            "dias_retencao_logs_acesso": r.try_get::<i64, _>("dias_retencao_logs_acesso").unwrap_or(180),
            "dias_retencao_notificacoes_lidas": r.try_get::<i64, _>("dias_retencao_notificacoes_lidas").unwrap_or(90),
            "dias_retencao_notificacoes_nao_lidas": r.try_get::<i64, _>("dias_retencao_notificacoes_nao_lidas").unwrap_or(365),
            "dias_retencao_rascunhos_inativos": r.try_get::<i64, _>("dias_retencao_rascunhos_inativos").unwrap_or(365),
            "anos_retencao_consentimentos": r.try_get::<i64, _>("anos_retencao_consentimentos").unwrap_or(5),
            "anos_retencao_auditoria_admin": r.try_get::<i64, _>("anos_retencao_auditoria_admin").unwrap_or(5),
            "anos_retencao_crm_diario": r.try_get::<i64, _>("anos_retencao_crm_diario").unwrap_or(2),
            "ultima_limpeza_em": ultima.map(|s| fmt_iso_utc(&s)),
            "atualizado_em": atualizado.map(|s| fmt_iso_utc(&s)),
            "atualizado_por": por
        })),
    )
        .into_response()
}

#[derive(Deserialize)]
pub struct FeedQuery {
    pub q: Option<String>,
    pub search: Option<String>,
    pub busca: Option<String>,
    pub disciplina: Option<String>,
    pub nivel: Option<String>,
    pub bncc: Option<String>,
    pub ia: Option<String>,
    pub modelo_ia: Option<String>,
    pub categoria: Option<String>,
    pub only_favorites: Option<String>,
    pub order: Option<String>,
    pub paginated: Option<String>,
    pub page: Option<usize>,
    pub page_size: Option<usize>,
}

/// GET /api/public/feed/ (100% paridade com ProducaoFeedItemSerializer + filtros + paginação)
pub async fn public_feed(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Query(q): Query<FeedQuery>,
) -> Response {
    let rows = match sqlx::query(
        r#"
        SELECT
            p.id, p.titulo, p.disciplina, p.nivel, p.modelo_ia, p.categoria,
            COALESCE(p.bncc, '') AS bncc,
            COALESCE(p.bncc_computacao, '') AS bncc_computacao,
            COALESCE(p.duracao, '') AS duracao,
            COALESCE(p.metodologia, '') AS metodologia,
            COALESCE(p.experiencia, '') AS experiencia,
            COALESCE(p.resultados, '') AS resultados,
            p.data_criacao, p.status, p.exibir_autor, p.is_anonymized,
            p.user_id, p.producao_base_id,
            pb.titulo AS base_titulo,
            COALESCE(u.first_name, '') AS u_first_name,
            COALESCE(u.last_name, '') AS u_last_name,
            COALESCE(u.username, '') AS u_username,
            COALESCE(pr.in_deletion_limbo, 0) AS u_in_limbo,
            (SELECT COUNT(*) FROM kipo_playground_curtidaproducao c WHERE c.producao_id = p.id) AS likes_count,
            (SELECT COUNT(*) FROM kipo_playground_favoritoproducao f WHERE f.producao_id = p.id) AS favs_count
        FROM kipo_playground_producao p
        LEFT JOIN kipo_playground_producao pb ON pb.id = p.producao_base_id
        LEFT JOIN auth_user u ON u.id = p.user_id
        LEFT JOIN kipo_playground_profile pr ON pr.user_id = p.user_id
        WHERE p.status IN ('Aprovado', 'Concluído')
        "#,
    )
    .fetch_all(&state.db)
    .await
    {
        Ok(r) => r,
        Err(e) => {
            tracing::error!("Erro SQLite em /api/public/feed/: {}", e);
            return (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "erro": "Erro ao carregar feed." }))).into_response();
        }
    };

    let liked_ids: HashSet<i64> = sqlx::query_scalar::<_, i64>(
        "SELECT producao_id FROM kipo_playground_curtidaproducao WHERE user_id = ?",
    )
    .bind(user.id)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default()
    .into_iter()
    .collect();

    let fav_ids: HashSet<i64> = sqlx::query_scalar::<_, i64>(
        "SELECT producao_id FROM kipo_playground_favoritoproducao WHERE user_id = ?",
    )
    .bind(user.id)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default()
    .into_iter()
    .collect();

    let mut disciplinas_opts = BTreeSet::new();
    let mut niveis_opts = BTreeSet::new();
    let mut ias_opts = BTreeSet::new();
    let mut categorias_opts = BTreeSet::new();

    struct FeedRow {
        id: i64,
        titulo: String,
        disciplina: String,
        nivel: String,
        modelo_ia: String,
        categoria: String,
        bncc: String,
        bncc_comp: String,
        metodologia: String,
        experiencia: String,
        resultados: String,
        data_criacao_raw: String,
        likes: i64,
        favs: i64,
        json_val: Value,
    }

    let mut all_items: Vec<FeedRow> = Vec::with_capacity(rows.len());
    for r in rows {
        let id: i64 = r.try_get("id").unwrap_or(0);
        let titulo: String = r.try_get("titulo").unwrap_or_default();
        let disciplina: String = r.try_get("disciplina").unwrap_or_default();
        let nivel: String = r.try_get("nivel").unwrap_or_default();
        let modelo_ia: String = r.try_get("modelo_ia").unwrap_or_default();
        let categoria: String = r.try_get("categoria").unwrap_or_default();
        let bncc: String = r.try_get("bncc").unwrap_or_default();
        let bncc_comp: String = r.try_get("bncc_computacao").unwrap_or_default();
        let duracao: String = r.try_get("duracao").unwrap_or_default();
        let metodologia: String = r.try_get("metodologia").unwrap_or_default();
        let experiencia: String = r.try_get("experiencia").unwrap_or_default();
        let resultados: String = r.try_get("resultados").unwrap_or_default();
        let data_raw: String = r.try_get("data_criacao").unwrap_or_default();
        let status: String = r.try_get("status").unwrap_or_default();
        let exibir_autor: bool = r.try_get("exibir_autor").unwrap_or(false);
        let is_anonymized: bool = r.try_get("is_anonymized").unwrap_or(false);
        let author_uid: Option<i64> = r.try_get::<Option<i64>, _>("user_id").ok().flatten();
        let u_first: String = r.try_get("u_first_name").unwrap_or_default();
        let u_last: String = r.try_get("u_last_name").unwrap_or_default();
        let u_user: String = r.try_get("u_username").unwrap_or_default();
        let u_limbo: bool = r.try_get("u_in_limbo").unwrap_or(false);
        let base_id: Option<i64> = r.try_get::<Option<i64>, _>("producao_base_id").ok().flatten();
        let base_titulo: Option<String> = r.try_get::<Option<String>, _>("base_titulo").ok().flatten();
        let likes: i64 = r.try_get("likes_count").unwrap_or(0);
        let favs: i64 = r.try_get("favs_count").unwrap_or(0);

        if !disciplina.is_empty() { disciplinas_opts.insert(disciplina.clone()); }
        if !nivel.is_empty() { niveis_opts.insert(nivel.clone()); }
        if !modelo_ia.is_empty() { ias_opts.insert(modelo_ia.clone()); }
        if !categoria.is_empty() { categorias_opts.insert(categoria.clone()); }

        let autor = author_display_name(
            exibir_autor,
            &status,
            is_anonymized,
            author_uid,
            u_limbo,
            &u_first,
            &u_last,
            &u_user,
        );
        let mostrar_autor = autor.is_some();

        let trimmed_exp = experiencia.trim();
        let resumo = if trimmed_exp.chars().count() > 160 {
            let cut: String = trimmed_exp.chars().take(160).collect();
            format!("{}...", cut)
        } else {
            trimmed_exp.to_string()
        };

        let producao_base = match (base_id, base_titulo) {
            (Some(bid), Some(bt)) => json!({ "id": bid, "titulo": bt }),
            _ => Value::Null,
        };

        let json_val = json!({
            "id": id,
            "titulo": titulo,
            "disciplina": disciplina,
            "nivel": nivel,
            "modelo_ia": modelo_ia,
            "categoria": categoria,
            "bncc": bncc,
            "duracao": duracao,
            "metodologia": metodologia,
            "autor": autor,
            "exibir_autor": mostrar_autor,
            "is_anonymized": is_anonymized,
            "producao_base": producao_base,
            "resumo": resumo,
            "data": fmt_br_date(&data_raw),
            "data_criacao": fmt_iso_utc(&data_raw),
            "likes": likes,
            "liked_by_me": liked_ids.contains(&id),
            "favorites_count": favs,
            "favorited_by_me": fav_ids.contains(&id),
        });

        all_items.push(FeedRow {
            id,
            titulo,
            disciplina,
            nivel,
            modelo_ia,
            categoria,
            bncc,
            bncc_comp,
            metodologia,
            experiencia,
            resultados,
            data_criacao_raw: data_raw,
            likes,
            favs,
            json_val,
        });
    }

    let busca = q
        .q
        .as_deref()
        .or(q.search.as_deref())
        .or(q.busca.as_deref())
        .unwrap_or("")
        .trim()
        .to_lowercase();
    let f_disc = q.disciplina.as_deref().unwrap_or("").trim().to_lowercase();
    let f_nivel = q.nivel.as_deref().unwrap_or("").trim().to_lowercase();
    let f_bncc = q.bncc.as_deref().unwrap_or("").trim().to_lowercase();
    let f_ia = q
        .ia
        .as_deref()
        .or(q.modelo_ia.as_deref())
        .unwrap_or("")
        .trim()
        .to_lowercase();
    let f_cat = q.categoria.as_deref().unwrap_or("").trim().to_lowercase();
    let only_favs = matches!(
        q.only_favorites.as_deref().map(|s| s.trim().to_lowercase()).as_deref(),
        Some("1" | "true" | "yes")
    );

    let mut filtered: Vec<FeedRow> = all_items
        .into_iter()
        .filter(|item| {
            if !busca.is_empty() {
                let hit = item.titulo.to_lowercase().contains(&busca)
                    || item.disciplina.to_lowercase().contains(&busca)
                    || item.categoria.to_lowercase().contains(&busca)
                    || item.bncc.to_lowercase().contains(&busca)
                    || item.bncc_comp.to_lowercase().contains(&busca)
                    || item.modelo_ia.to_lowercase().contains(&busca)
                    || item.metodologia.to_lowercase().contains(&busca)
                    || item.experiencia.to_lowercase().contains(&busca)
                    || item.resultados.to_lowercase().contains(&busca);
                if !hit { return false; }
            }
            if !f_disc.is_empty() && item.disciplina.to_lowercase() != f_disc { return false; }
            if !f_nivel.is_empty() && !item.nivel.to_lowercase().contains(&f_nivel) { return false; }
            if !f_bncc.is_empty()
                && !item.bncc.to_lowercase().contains(&f_bncc)
                && !item.bncc_comp.to_lowercase().contains(&f_bncc)
            {
                return false;
            }
            if !f_ia.is_empty() && !item.modelo_ia.to_lowercase().contains(&f_ia) { return false; }
            if !f_cat.is_empty() && item.categoria.to_lowercase() != f_cat { return false; }
            if only_favs && !fav_ids.contains(&item.id) { return false; }
            true
        })
        .collect();

    let order = q.order.as_deref().unwrap_or("populares").trim().to_lowercase();
    match order.as_str() {
        "recentes" => filtered.sort_by(|a, b| {
            b.data_criacao_raw
                .cmp(&a.data_criacao_raw)
                .then_with(|| b.id.cmp(&a.id))
        }),
        "salvas" => filtered.sort_by(|a, b| {
            b.favs
                .cmp(&a.favs)
                .then_with(|| b.likes.cmp(&a.likes))
                .then_with(|| b.data_criacao_raw.cmp(&a.data_criacao_raw))
                .then_with(|| b.id.cmp(&a.id))
        }),
        "titulo" => filtered.sort_by(|a, b| {
            a.titulo
                .to_lowercase()
                .cmp(&b.titulo.to_lowercase())
                .then_with(|| b.data_criacao_raw.cmp(&a.data_criacao_raw))
                .then_with(|| b.id.cmp(&a.id))
        }),
        _ => filtered.sort_by(|a, b| {
            b.likes
                .cmp(&a.likes)
                .then_with(|| b.favs.cmp(&a.favs))
                .then_with(|| b.data_criacao_raw.cmp(&a.data_criacao_raw))
                .then_with(|| b.id.cmp(&a.id))
        }),
    }

    let quer_paginado = matches!(
        q.paginated.as_deref(),
        Some("1" | "true" | "True")
    ) || q.page.is_some();
    if !quer_paginado {
        let arr: Vec<Value> = filtered.into_iter().map(|f| f.json_val).collect();
        return (StatusCode::OK, Json(Value::Array(arr))).into_response();
    }

    let page_size = q.page_size.unwrap_or(12).clamp(1, 48);
    let total_count = filtered.len();
    let total_pages = total_count.div_ceil(page_size).max(1);
    let page = q.page.unwrap_or(1).max(1).min(total_pages);
    let offset = (page - 1) * page_size;
    let page_results: Vec<Value> = filtered
        .into_iter()
        .skip(offset)
        .take(page_size)
        .map(|f| f.json_val)
        .collect();

    (
        StatusCode::OK,
        Json(json!({
            "results": page_results,
            "count": total_count,
            "page": page,
            "page_size": page_size,
            "total_pages": total_pages,
            "favorites_total": fav_ids.len(),
            "available_filters": {
                "disciplinas": disciplinas_opts.into_iter().collect::<Vec<_>>(),
                "niveis": niveis_opts.into_iter().collect::<Vec<_>>(),
                "modelos_ia": ias_opts.into_iter().collect::<Vec<_>>(),
                "categorias": categorias_opts.into_iter().collect::<Vec<_>>(),
            }
        })),
    )
        .into_response()
}

/// GET /api/production/list/ (Minhas Produções)
pub async fn list_my_productions(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    let cfg = sqlx::query(
        "SELECT xp_aprovacao, min_aprovacoes_revisao FROM kipo_playground_configuracaoxp WHERE id = 1",
    )
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();
    let xp_aprovacao: i64 = cfg
        .as_ref()
        .and_then(|r| r.try_get("xp_aprovacao").ok())
        .unwrap_or(50);
    let min_aprovacoes: i64 = cfg
        .as_ref()
        .and_then(|r| r.try_get("min_aprovacoes_revisao").ok())
        .unwrap_or(1)
        .max(1);

    let rows = sqlx::query(
        r#"
        SELECT
            p.id, p.titulo, p.disciplina, p.nivel, p.categoria,
            p.data_criacao, p.status, p.modelo_ia, p.producao_base_id,
            pb.titulo AS base_titulo,
            (SELECT COUNT(*) FROM kipo_playground_avaliacao a WHERE a.producao_id = p.id AND a.aprovado = 1) AS total_aprovacoes,
            (SELECT a.feedback_revisao FROM kipo_playground_avaliacao a WHERE a.producao_id = p.id ORDER BY a.id DESC LIMIT 1) AS last_feedback
        FROM kipo_playground_producao p
        LEFT JOIN kipo_playground_producao pb ON pb.id = p.producao_base_id
        WHERE p.user_id = ?
        ORDER BY p.data_criacao DESC
        "#,
    )
    .bind(user.id)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let lista: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            let status: String = r.try_get("status").unwrap_or_default();
            let base_id: Option<i64> = r.try_get::<Option<i64>, _>("producao_base_id").ok().flatten();
            let base_titulo: Option<String> = r.try_get::<Option<String>, _>("base_titulo").ok().flatten();
            let producao_base = match (base_id, base_titulo) {
                (Some(bid), Some(bt)) => json!({ "id": bid, "titulo": bt }),
                _ => Value::Null,
            };
            let last_feedback: Option<String> = r.try_get::<Option<String>, _>("last_feedback").ok().flatten();
            let xp_ganho = if status == "Aprovado" || status == "Concluído" {
                xp_aprovacao
            } else {
                0
            };
            json!({
                "id": r.try_get::<i64, _>("id").unwrap_or(0),
                "titulo": r.try_get::<String, _>("titulo").unwrap_or_default(),
                "disciplina": r.try_get::<String, _>("disciplina").unwrap_or_default(),
                "nivel": r.try_get::<String, _>("nivel").unwrap_or_default(),
                "categoria": r.try_get::<String, _>("categoria").unwrap_or_default(),
                "data": fmt_br_date(&r.try_get::<String, _>("data_criacao").unwrap_or_default()),
                "status": status,
                "modelo_ia": r.try_get::<String, _>("modelo_ia").unwrap_or_default(),
                "producao_base": producao_base,
                "feedback_revisor": last_feedback,
                "total_aprovacoes": r.try_get::<i64, _>("total_aprovacoes").unwrap_or(0),
                "aprovacoes_necessarias": min_aprovacoes,
                "xp_ganho": xp_ganho
            })
        })
        .collect();

    (StatusCode::OK, Json(lista)).into_response()
}

/// GET /api/production/:pk/ (Detalhes com blindagem duplo-cego estrita)
pub async fn get_production_details(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Path(pk): Path<i64>,
) -> Response {
    let row = sqlx::query(
        r#"
        SELECT
            p.id, p.titulo, p.disciplina, p.nivel, p.modelo_ia, p.prompts_ia,
            p.categoria, p.bncc, p.bncc_computacao, p.metodologia, p.duracao,
            p.recursos, p.experiencia, p.resultados, p.arquivo, p.link_material,
            p.data_criacao, p.status, p.exibir_autor, p.is_anonymized,
            p.user_id, p.producao_base_id,
            COALESCE(u.first_name, '') AS u_first_name,
            COALESCE(u.last_name, '') AS u_last_name,
            COALESCE(u.username, '') AS u_username,
            COALESCE(pr.in_deletion_limbo, 0) AS u_in_limbo,
            pb.titulo AS base_titulo, pb.status AS base_status,
            pb.exibir_autor AS base_exibir_autor, pb.is_anonymized AS base_anonymized,
            pb.user_id AS base_user_id,
            COALESCE(bu.first_name, '') AS bu_first_name,
            COALESCE(bu.last_name, '') AS bu_last_name,
            COALESCE(bu.username, '') AS bu_username,
            COALESCE(bpr.in_deletion_limbo, 0) AS bu_in_limbo
        FROM kipo_playground_producao p
        LEFT JOIN auth_user u ON u.id = p.user_id
        LEFT JOIN kipo_playground_profile pr ON pr.user_id = p.user_id
        LEFT JOIN kipo_playground_producao pb ON pb.id = p.producao_base_id
        LEFT JOIN auth_user bu ON bu.id = pb.user_id
        LEFT JOIN kipo_playground_profile bpr ON bpr.user_id = pb.user_id
        WHERE p.id = ?
        "#,
    )
    .bind(pk)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();

    let Some(r) = row else {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "erro": "Produção não encontrada" })),
        )
            .into_response();
    };

    let author_uid: Option<i64> = r.try_get::<Option<i64>, _>("user_id").ok().flatten();
    let status: String = r.try_get("status").unwrap_or_default();
    let disciplina: String = r.try_get("disciplina").unwrap_or_default();

    let is_dono = author_uid == Some(user.id);
    let is_admin = user.is_superuser;
    let is_aprovado = status == "Aprovado" || status == "Concluído";

    let aval_rows = sqlx::query(
        r#"
        SELECT id, revisor_id, aprovado, feedback_revisao, data_avaliacao,
               nota_coerencia, nota_qualidade, nota_metodologia,
               nota_avaliacao, nota_inclusao, nota_inovacao
        FROM kipo_playground_avaliacao
        WHERE producao_id = ?
        ORDER BY data_avaliacao ASC, id ASC
        "#,
    )
    .bind(pk)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let is_revisor_desta_pratica = aval_rows
        .iter()
        .any(|a| a.try_get::<Option<i64>, _>("revisor_id").ok().flatten() == Some(user.id));

    let is_potencial_revisor =
        status == "Em revisão" && disciplina == user.disciplina && !is_dono;

    if !(is_dono || is_admin || is_aprovado || is_revisor_desta_pratica || is_potencial_revisor) {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "erro": "Acesso negado. Esta produção é privada ou ainda está em avaliação." })),
        )
            .into_response();
    }

    let mut total_aprovacoes: i64 = 0;
    let mut last_feedback: Option<String> = None;
    let mut avaliacoes_filtradas: Vec<Value> = Vec::new();

    for (idx, a) in aval_rows.iter().enumerate() {
        let rev_id: Option<i64> = a.try_get("revisor_id").ok().flatten();
        let aprovado: bool = a.try_get("aprovado").unwrap_or(false);
        if aprovado {
            total_aprovacoes += 1;
        }
        let raw_fb: String = a.try_get::<Option<String>, _>("feedback_revisao").ok().flatten().unwrap_or_default();
        last_feedback = Some(raw_fb.clone());

        let (pontos_fortes, pontos_melhoria) = if let Some((left, right)) = raw_fb.split_once("SUGESTÕES DE MELHORIA:") {
            (
                left.replace("PONTOS FORTES:", "").trim().to_string(),
                right.trim().to_string(),
            )
        } else {
            (raw_fb.clone(), String::new())
        };

        let notas = json!({
            "coerencia": a.try_get::<i64, _>("nota_coerencia").unwrap_or(0),
            "qualidade": a.try_get::<i64, _>("nota_qualidade").unwrap_or(0),
            "metodologia": a.try_get::<i64, _>("nota_metodologia").unwrap_or(0),
            "avaliacao": a.try_get::<i64, _>("nota_avaliacao").unwrap_or(0),
            "inclusao": a.try_get::<i64, _>("nota_inclusao").unwrap_or(0),
            "inovacao": a.try_get::<i64, _>("nota_inovacao").unwrap_or(0),
        });

        let data_aval = fmt_br_date(&a.try_get::<String, _>("data_avaliacao").unwrap_or_default());

        if is_admin {
            avaliacoes_filtradas.push(json!({
                "ordem": idx + 1,
                "revisor_id": rev_id,
                "aprovado": aprovado,
                "pontos_fortes": pontos_fortes,
                "pontos_melhoria": pontos_melhoria,
                "data": data_aval,
                "notas": notas
            }));
        } else if is_dono || (is_revisor_desta_pratica && rev_id == Some(user.id)) {
            // Blindagem duplo-cego: nunca inclui revisor_id
            avaliacoes_filtradas.push(json!({
                "ordem": idx + 1,
                "aprovado": aprovado,
                "pontos_fortes": pontos_fortes,
                "pontos_melhoria": pontos_melhoria,
                "data": data_aval,
                "notas": notas
            }));
        }
    }

    let notas_final = avaliacoes_filtradas
        .last()
        .and_then(|v| v.get("notas"))
        .cloned()
        .unwrap_or(Value::Null);

    let recursos_raw: String = r.try_get::<Option<String>, _>("recursos").ok().flatten().unwrap_or_default();
    let lista_recursos: Vec<String> = if recursos_raw.trim().is_empty() {
        Vec::new()
    } else {
        recursos_raw
            .split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect()
    };

    let base_id: Option<i64> = r.try_get("producao_base_id").ok().flatten();
    let dados_referencia = if let Some(bid) = base_id {
        let base_autor = author_display_name(
            r.try_get("base_exibir_autor").unwrap_or(false),
            &r.try_get::<String, _>("base_status").unwrap_or_default(),
            r.try_get("base_anonymized").unwrap_or(false),
            r.try_get("base_user_id").ok().flatten(),
            r.try_get("bu_in_limbo").unwrap_or(false),
            &r.try_get::<String, _>("bu_first_name").unwrap_or_default(),
            &r.try_get::<String, _>("bu_last_name").unwrap_or_default(),
            &r.try_get::<String, _>("bu_username").unwrap_or_default(),
        );
        json!({
            "id": bid,
            "titulo": r.try_get::<String, _>("base_titulo").unwrap_or_default(),
            "autor": base_autor
        })
    } else {
        Value::Null
    };

    let nome_autor = author_display_name(
        r.try_get("exibir_autor").unwrap_or(false),
        &status,
        r.try_get("is_anonymized").unwrap_or(false),
        author_uid,
        r.try_get("u_in_limbo").unwrap_or(false),
        &r.try_get::<String, _>("u_first_name").unwrap_or_default(),
        &r.try_get::<String, _>("u_last_name").unwrap_or_default(),
        &r.try_get::<String, _>("u_username").unwrap_or_default(),
    );
    let mostrar_autor = nome_autor.is_some();

    let min_aprovacoes: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT min_aprovacoes_revisao FROM kipo_playground_configuracaoxp WHERE id = 1",
    )
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten()
    .unwrap_or(1)
    .max(1);

    let likes: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM kipo_playground_curtidaproducao WHERE producao_id = ?",
    )
    .bind(pk)
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);
    let liked_by_me: bool = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM kipo_playground_curtidaproducao WHERE producao_id = ? AND user_id = ?",
    )
    .bind(pk)
    .bind(user.id)
    .fetch_one(&state.db)
    .await
    .unwrap_or(0)
        > 0;

    let favs: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM kipo_playground_favoritoproducao WHERE producao_id = ?",
    )
    .bind(pk)
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);
    let fav_by_me: bool = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM kipo_playground_favoritoproducao WHERE producao_id = ? AND user_id = ?",
    )
    .bind(pk)
    .bind(user.id)
    .fetch_one(&state.db)
    .await
    .unwrap_or(0)
        > 0;

    let arquivo_rel: Option<String> = r.try_get("arquivo").ok().flatten();
    let arquivo_url = build_media_url(&state, arquivo_rel);

    (
        StatusCode::OK,
        Json(json!({
            "id": pk,
            "titulo": r.try_get::<String, _>("titulo").unwrap_or_default(),
            "disciplina": disciplina,
            "nivel": r.try_get::<String, _>("nivel").unwrap_or_default(),
            "modelo_ia": r.try_get::<String, _>("modelo_ia").unwrap_or_default(),
            "prompts_ia": r.try_get::<Option<String>, _>("prompts_ia").ok().flatten(),
            "categoria": r.try_get::<String, _>("categoria").unwrap_or_default(),
            "bncc": r.try_get::<Option<String>, _>("bncc").ok().flatten(),
            "bncc_computacao": r.try_get::<Option<String>, _>("bncc_computacao").ok().flatten(),
            "metodologia": r.try_get::<Option<String>, _>("metodologia").ok().flatten(),
            "duracao": r.try_get::<Option<String>, _>("duracao").ok().flatten(),
            "recursos": lista_recursos,
            "experiencia": r.try_get::<Option<String>, _>("experiencia").ok().flatten(),
            "resultados": r.try_get::<Option<String>, _>("resultados").ok().flatten(),
            "arquivo": arquivo_url,
            "link_material": r.try_get::<Option<String>, _>("link_material").ok().flatten(),
            "data": fmt_br_date(&r.try_get::<String, _>("data_criacao").unwrap_or_default()),
            "status": status,
            "autor": nome_autor,
            "exibir_autor": mostrar_autor,
            "anonimo": !mostrar_autor,
            "is_dono": is_dono,
            "is_admin": is_admin,
            "is_revisor": is_revisor_desta_pratica,
            "revisao_realizada": !avaliacoes_filtradas.is_empty(),
            "avaliacoes_detalhadas": avaliacoes_filtradas,
            "feedback_texto": if is_dono || is_admin { last_feedback } else { None },
            "notas": notas_final,
            "total_avaliacoes": aval_rows.len(),
            "total_aprovacoes": total_aprovacoes,
            "aprovacoes_necessarias": min_aprovacoes,
            "likes": likes,
            "liked_by_me": liked_by_me,
            "favorites_count": favs,
            "favorited_by_me": fav_by_me,
            "is_aprovado": is_aprovado,
            "producao_base": dados_referencia
        })),
    )
        .into_response()
}

/// POST /api/production/:pk/like/
pub async fn toggle_like_production(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Path(pk): Path<i64>,
) -> Response {
    let exists = sqlx::query_scalar::<_, i64>(
        "SELECT id FROM kipo_playground_producao WHERE id = ? AND status IN ('Aprovado', 'Concluído')",
    )
    .bind(pk)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();

    if exists.is_none() {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "erro": "Produção aprovada não encontrada." })),
        )
            .into_response();
    }

    let existing = sqlx::query_scalar::<_, i64>(
        "SELECT id FROM kipo_playground_curtidaproducao WHERE user_id = ? AND producao_id = ?",
    )
    .bind(user.id)
    .bind(pk)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();

    let liked = if existing.is_some() {
        let _ = sqlx::query(
            "DELETE FROM kipo_playground_curtidaproducao WHERE user_id = ? AND producao_id = ?",
        )
        .bind(user.id)
        .bind(pk)
        .execute(&state.db)
        .await;
        false
    } else {
        let now = Utc::now().format("%Y-%m-%d %H:%M:%S%.6f").to_string();
        let _ = sqlx::query(
            "INSERT INTO kipo_playground_curtidaproducao (criado_em, producao_id, user_id) VALUES (?, ?, ?)",
        )
        .bind(now)
        .bind(pk)
        .bind(user.id)
        .execute(&state.db)
        .await;
        true
    };

    let likes_count: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM kipo_playground_curtidaproducao WHERE producao_id = ?",
    )
    .bind(pk)
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    (
        StatusCode::OK,
        Json(json!({ "liked": liked, "likes_count": likes_count })),
    )
        .into_response()
}

/// POST /api/production/:pk/favorite/
pub async fn toggle_favorite_production(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Path(pk): Path<i64>,
) -> Response {
    let exists = sqlx::query_scalar::<_, i64>(
        "SELECT id FROM kipo_playground_producao WHERE id = ? AND status IN ('Aprovado', 'Concluído')",
    )
    .bind(pk)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();

    if exists.is_none() {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "erro": "Produção aprovada não encontrada." })),
        )
            .into_response();
    }

    let existing = sqlx::query_scalar::<_, i64>(
        "SELECT id FROM kipo_playground_favoritoproducao WHERE user_id = ? AND producao_id = ?",
    )
    .bind(user.id)
    .bind(pk)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();

    let favorited = if existing.is_some() {
        let _ = sqlx::query(
            "DELETE FROM kipo_playground_favoritoproducao WHERE user_id = ? AND producao_id = ?",
        )
        .bind(user.id)
        .bind(pk)
        .execute(&state.db)
        .await;
        false
    } else {
        let now = Utc::now().format("%Y-%m-%d %H:%M:%S%.6f").to_string();
        let _ = sqlx::query(
            "INSERT INTO kipo_playground_favoritoproducao (criado_em, producao_id, user_id) VALUES (?, ?, ?)",
        )
        .bind(now)
        .bind(pk)
        .bind(user.id)
        .execute(&state.db)
        .await;
        true
    };

    let favorites_count: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM kipo_playground_favoritoproducao WHERE producao_id = ?",
    )
    .bind(pk)
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    (
        StatusCode::OK,
        Json(json!({ "favorited": favorited, "favorites_count": favorites_count })),
    )
        .into_response()
}

/// GET /api/ranking/ (Hall da Fama em 4 abas respeitando opt-out LGPD)
pub async fn ranking_gamificacao(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    let rows = sqlx::query(
        r#"
        SELECT
            u.id, u.username, COALESCE(u.first_name, '') AS first_name,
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
        WHERE p.in_deletion_limbo = 0
          AND p.is_frozen = 0
          AND p.aparecer_no_ranking = 1
        "#,
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    #[derive(Clone)]
    struct RankItem {
        id: i64,
        nome: String,
        disciplina: String,
        escola: String,
        pontos: i64,
        conquistas: i64,
        aprovadas: i64,
        revisoes: i64,
        forum: i64,
    }

    let items: Vec<RankItem> = rows
        .into_iter()
        .map(|r| {
            let fnm: String = r.try_get("first_name").unwrap_or_default();
            let unm: String = r.try_get("username").unwrap_or_default();
            let nome = if !fnm.trim().is_empty() { fnm } else { unm };
            let disc: String = r.try_get("disciplina").unwrap_or_else(|_| "Geral".to_string());
            RankItem {
                id: r.try_get("id").unwrap_or(0),
                nome,
                disciplina: if disc.is_empty() { "Geral".to_string() } else { disc },
                escola: r.try_get("escola").unwrap_or_default(),
                pontos: r.try_get("pontos").unwrap_or(0),
                conquistas: r.try_get("total_conquistas").unwrap_or(0),
                aprovadas: r.try_get("total_aprovadas").unwrap_or(0),
                revisoes: r.try_get("total_revisoes").unwrap_or(0),
                forum: r.try_get("total_forum").unwrap_or(0),
            }
        })
        .collect();

    let compute_my_rank = |ordered: &[(i64, i64)]| -> Value {
        if !user.aparecer_no_ranking {
            return json!({
                "oculto_lgpd": true,
                "posicao": null,
                "pontuacao": 0,
                "falta_proximo": null,
                "falta_top10": null,
                "total_participantes": ordered.len()
            });
        }
        let mut pos: Option<usize> = None;
        let mut score: i64 = 0;
        for (idx, (uid, sc)) in ordered.iter().enumerate() {
            if *uid == user.id {
                pos = Some(idx + 1);
                score = *sc;
                break;
            }
        }
        let falta_proximo = pos.and_then(|p| {
            if p > 1 {
                let acima = ordered[p - 2].1;
                Some(if acima >= score { (acima - score + 1).max(1) } else { 0 })
            } else {
                None
            }
        });
        let falta_top10 = if ordered.len() >= 10 {
            let decimo = ordered[9].1;
            if pos.is_none() || pos.unwrap() > 10 {
                Some((decimo - score + 1).max(1))
            } else {
                None
            }
        } else {
            None
        };
        json!({
            "oculto_lgpd": false,
            "posicao": pos,
            "pontuacao": score,
            "falta_proximo": falta_proximo,
            "falta_top10": falta_top10,
            "total_participantes": ordered.len()
        })
    };

    // 1. Top XP
    let mut xp_items: Vec<&RankItem> = items.iter().filter(|i| i.pontos > 0).collect();
    xp_items.sort_by(|a, b| b.pontos.cmp(&a.pontos).then_with(|| a.id.cmp(&b.id)));
    let xp_pairs: Vec<(i64, i64)> = xp_items.iter().map(|i| (i.id, i.pontos)).collect();
    let top_xp: Vec<Value> = xp_items.iter().take(10).map(|i| json!({
        "id": i.id, "nome": i.nome, "disciplina": i.disciplina, "escola": i.escola,
        "pontos": i.pontos, "nivel": nivel_por_pontos(i.pontos),
        "total_conquistas": i.conquistas, "is_me": i.id == user.id
    })).collect();

    // 2. Top Autores
    let mut aut_items: Vec<&RankItem> = items.iter().filter(|i| i.aprovadas > 0).collect();
    aut_items.sort_by(|a, b| b.aprovadas.cmp(&a.aprovadas).then_with(|| b.pontos.cmp(&a.pontos)).then_with(|| a.id.cmp(&b.id)));
    let aut_pairs: Vec<(i64, i64)> = aut_items.iter().map(|i| (i.id, i.aprovadas)).collect();
    let top_autores: Vec<Value> = aut_items.iter().take(10).map(|i| json!({
        "id": i.id, "nome": i.nome, "disciplina": i.disciplina, "escola": i.escola,
        "total": i.aprovadas, "nivel": nivel_por_pontos(i.pontos),
        "total_conquistas": i.conquistas, "is_me": i.id == user.id
    })).collect();

    // 3. Top Revisores
    let mut rev_items: Vec<&RankItem> = items.iter().filter(|i| i.revisoes > 0).collect();
    rev_items.sort_by(|a, b| b.revisoes.cmp(&a.revisoes).then_with(|| b.pontos.cmp(&a.pontos)).then_with(|| a.id.cmp(&b.id)));
    let rev_pairs: Vec<(i64, i64)> = rev_items.iter().map(|i| (i.id, i.revisoes)).collect();
    let top_revisores: Vec<Value> = rev_items.iter().take(10).map(|i| json!({
        "id": i.id, "nome": i.nome, "disciplina": i.disciplina, "escola": i.escola,
        "total": i.revisoes, "nivel": nivel_por_pontos(i.pontos),
        "total_conquistas": i.conquistas, "is_me": i.id == user.id
    })).collect();

    // 4. Vozes do Fórum
    let mut for_items: Vec<&RankItem> = items.iter().filter(|i| i.forum > 0).collect();
    for_items.sort_by(|a, b| b.forum.cmp(&a.forum).then_with(|| b.pontos.cmp(&a.pontos)).then_with(|| a.id.cmp(&b.id)));
    let for_pairs: Vec<(i64, i64)> = for_items.iter().map(|i| (i.id, i.forum)).collect();
    let top_forum: Vec<Value> = for_items.iter().take(10).map(|i| json!({
        "id": i.id, "nome": i.nome, "disciplina": i.disciplina, "escola": i.escola,
        "total": i.forum, "nivel": nivel_por_pontos(i.pontos),
        "total_conquistas": i.conquistas, "is_me": i.id == user.id
    })).collect();

    (
        StatusCode::OK,
        Json(json!({
            "top_xp": top_xp,
            "top_autores": top_autores,
            "top_revisores": top_revisores,
            "top_forum": top_forum,
            "meu_perfil": {
                "id": user.id,
                "nome": user.display_name(),
                "disciplina": if user.disciplina.is_empty() { "Geral" } else { &user.disciplina },
                "escola": user.escola,
                "pontos": user.pontos,
                "nivel": nivel_por_pontos(user.pontos),
                "aparecer_no_ranking": user.aparecer_no_ranking
            },
            "minha_posicao": {
                "xp": compute_my_rank(&xp_pairs),
                "autores": compute_my_rank(&aut_pairs),
                "revisores": compute_my_rank(&rev_pairs),
                "forum": compute_my_rank(&for_pairs),
            }
        })),
    )
        .into_response()
}

/// GET /api/notificacoes/
pub async fn list_notifications(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    let rows = sqlx::query(
        r#"
        SELECT id, titulo, mensagem, tipo, lida, data_criacao
        FROM kipo_playground_notificacao
        WHERE user_id = ?
        ORDER BY data_criacao DESC, id DESC
        LIMIT 30
        "#,
    )
    .bind(user.id)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let lista: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            let dt_raw: String = r.try_get("data_criacao").unwrap_or_default();
            json!({
                "id": r.try_get::<i64, _>("id").unwrap_or(0),
                "titulo": r.try_get::<String, _>("titulo").unwrap_or_default(),
                "mensagem": r.try_get::<String, _>("mensagem").unwrap_or_default(),
                "tipo": r.try_get::<String, _>("tipo").unwrap_or_default(),
                "lida": r.try_get::<bool, _>("lida").unwrap_or(false),
                "data": fmt_br_short_dt(&dt_raw),
                "data_completa": fmt_br_full_dt(&dt_raw)
            })
        })
        .collect();

    (StatusCode::OK, Json(lista)).into_response()
}

/// POST /api/notificacoes/ler/
pub async fn mark_notifications_read(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    let res = sqlx::query(
        "UPDATE kipo_playground_notificacao SET lida = 1 WHERE user_id = ? AND lida = 0",
    )
    .bind(user.id)
    .execute(&state.db)
    .await;

    let updated = res.map(|r| r.rows_affected()).unwrap_or(0);
    (
        StatusCode::OK,
        Json(json!({
            "mensagem": "Notificações marcadas como lidas.",
            "atualizadas": updated
        })),
    )
        .into_response()
}

/// POST /api/notificacoes/:pk/ler/
pub async fn mark_single_notification_read(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Path(pk): Path<i64>,
) -> Response {
    let exists = sqlx::query_scalar::<_, i64>(
        "SELECT id FROM kipo_playground_notificacao WHERE id = ? AND user_id = ?",
    )
    .bind(pk)
    .bind(user.id)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();

    if exists.is_none() {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "detail": "Notificação não encontrada." })),
        )
            .into_response();
    }

    let _ = sqlx::query(
        "UPDATE kipo_playground_notificacao SET lida = 1 WHERE id = ? AND user_id = ?",
    )
    .bind(pk)
    .bind(user.id)
    .execute(&state.db)
    .await;

    (
        StatusCode::OK,
        Json(json!({
            "mensagem": "Notificação marcada como lida.",
            "id": pk
        })),
    )
        .into_response()
}

/// DELETE /api/notificacoes/limpar/
pub async fn clear_read_notifications(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    let res = sqlx::query(
        "DELETE FROM kipo_playground_notificacao WHERE user_id = ? AND lida = 1",
    )
    .bind(user.id)
    .execute(&state.db)
    .await;

    let deleted = res.map(|r| r.rows_affected()).unwrap_or(0);
    (
        StatusCode::OK,
        Json(json!({
            "mensagem": "Notificações lidas removidas.",
            "removidas": deleted
        })),
    )
        .into_response()
}

/// GET /api/forum/topicos/ (Leitura ultrarrápida em Rust; POST vai pro Django)
pub async fn list_forum_topics(
    _user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    let rows = sqlx::query(
        r#"
        SELECT
            t.id, t.titulo, t.categoria, t.data_criacao, t.resolvido, t.autor_id,
            COALESCE(u.first_name, '') AS u_first_name,
            COALESCE(u.username, '') AS u_username,
            COALESCE(pr.disciplina, 'Geral') AS u_disciplina,
            (SELECT COUNT(*) FROM kipo_playground_comentario c WHERE c.topico_id = t.id) AS total_comentarios
        FROM kipo_playground_topico t
        LEFT JOIN auth_user u ON u.id = t.autor_id
        LEFT JOIN kipo_playground_profile pr ON pr.user_id = t.autor_id
        ORDER BY t.data_criacao DESC, t.id DESC
        "#,
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let lista: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            let autor_id: Option<i64> = r.try_get("autor_id").ok().flatten();
            let (autor_nome, disc) = if autor_id.is_some() {
                let fnm: String = r.try_get("u_first_name").unwrap_or_default();
                let unm: String = r.try_get("u_username").unwrap_or_default();
                let d: String = r.try_get("u_disciplina").unwrap_or_else(|_| "Geral".to_string());
                (if !fnm.trim().is_empty() { fnm } else { unm }, d)
            } else {
                ("Usuário anonimizado".to_string(), "Comunidade".to_string())
            };

            json!({
                "id": r.try_get::<i64, _>("id").unwrap_or(0),
                "titulo": r.try_get::<String, _>("titulo").unwrap_or_default(),
                "categoria": r.try_get::<String, _>("categoria").unwrap_or_default(),
                "autor": autor_nome,
                "disciplina_autor": disc,
                "data": fmt_br_full_dt(&r.try_get::<String, _>("data_criacao").unwrap_or_default()),
                "resolvido": r.try_get::<bool, _>("resolvido").unwrap_or(false),
                "total_comentarios": r.try_get::<i64, _>("total_comentarios").unwrap_or(0)
            })
        })
        .collect();

    (StatusCode::OK, Json(lista)).into_response()
}

/// GET /api/forum/topicos/:pk/ (Leitura ultrarrápida em Rust; POST/PUT/DELETE vão pro Django)
pub async fn get_forum_topic_detail(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Path(pk): Path<i64>,
) -> Response {
    let row = sqlx::query(
        r#"
        SELECT
            t.id, t.titulo, t.conteudo, t.categoria, t.resolvido, t.data_criacao,
            t.arquivo, t.autor_id, t.producao_base_id,
            COALESCE(u.first_name, '') AS u_first_name,
            COALESCE(u.username, '') AS u_username,
            pb.titulo AS base_titulo, pb.disciplina AS base_disciplina,
            pb.status AS base_status, pb.exibir_autor AS base_exibir_autor,
            pb.is_anonymized AS base_anonymized, pb.user_id AS base_user_id,
            COALESCE(bu.first_name, '') AS bu_first_name,
            COALESCE(bu.last_name, '') AS bu_last_name,
            COALESCE(bu.username, '') AS bu_username,
            COALESCE(bpr.in_deletion_limbo, 0) AS bu_in_limbo
        FROM kipo_playground_topico t
        LEFT JOIN auth_user u ON u.id = t.autor_id
        LEFT JOIN kipo_playground_producao pb ON pb.id = t.producao_base_id
        LEFT JOIN auth_user bu ON bu.id = pb.user_id
        LEFT JOIN kipo_playground_profile bpr ON bpr.user_id = pb.user_id
        WHERE t.id = ?
        "#,
    )
    .bind(pk)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();

    let Some(r) = row else {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "erro": "Tópico não encontrado" })),
        )
            .into_response();
    };

    let topico_autor_id: Option<i64> = r.try_get("autor_id").ok().flatten();
    let autor_topico = if topico_autor_id.is_some() {
        let fnm: String = r.try_get("u_first_name").unwrap_or_default();
        let unm: String = r.try_get("u_username").unwrap_or_default();
        if !fnm.trim().is_empty() { fnm } else { unm }
    } else {
        "Usuário anonimizado".to_string()
    };

    let com_rows = sqlx::query(
        r#"
        SELECT c.id, c.conteudo, c.data_criacao, c.autor_id,
               COALESCE(u.first_name, '') AS u_first_name,
               COALESCE(u.username, '') AS u_username
        FROM kipo_playground_comentario c
        LEFT JOIN auth_user u ON u.id = c.autor_id
        WHERE c.topico_id = ?
        ORDER BY c.data_criacao ASC, c.id ASC
        "#,
    )
    .bind(pk)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let comentarios: Vec<Value> = com_rows
        .into_iter()
        .map(|c| {
            let caid: Option<i64> = c.try_get("autor_id").ok().flatten();
            let autor_c = if caid.is_some() {
                let fnm: String = c.try_get("u_first_name").unwrap_or_default();
                let unm: String = c.try_get("u_username").unwrap_or_default();
                if !fnm.trim().is_empty() { fnm } else { unm }
            } else {
                "Usuário anonimizado".to_string()
            };
            json!({
                "id": c.try_get::<i64, _>("id").unwrap_or(0),
                "autor": autor_c,
                "is_autor_topico": caid.is_some() && caid == topico_autor_id,
                "conteudo": c.try_get::<String, _>("conteudo").unwrap_or_default(),
                "data": fmt_br_full_dt(&c.try_get::<String, _>("data_criacao").unwrap_or_default())
            })
        })
        .collect();

    let base_id: Option<i64> = r.try_get("producao_base_id").ok().flatten();
    let dados_base = if let Some(bid) = base_id {
        let autor_base = author_display_name(
            r.try_get("base_exibir_autor").unwrap_or(false),
            &r.try_get::<String, _>("base_status").unwrap_or_default(),
            r.try_get("base_anonymized").unwrap_or(false),
            r.try_get("base_user_id").ok().flatten(),
            r.try_get("bu_in_limbo").unwrap_or(false),
            &r.try_get::<String, _>("bu_first_name").unwrap_or_default(),
            &r.try_get::<String, _>("bu_last_name").unwrap_or_default(),
            &r.try_get::<String, _>("bu_username").unwrap_or_default(),
        );
        json!({
            "id": bid,
            "titulo": r.try_get::<String, _>("base_titulo").unwrap_or_default(),
            "disciplina": r.try_get::<String, _>("base_disciplina").unwrap_or_default(),
            "autor": autor_base
        })
    } else {
        Value::Null
    };

    let arquivo_url = build_media_url(&state, r.try_get("arquivo").ok().flatten());

    (
        StatusCode::OK,
        Json(json!({
            "id": pk,
            "titulo": r.try_get::<String, _>("titulo").unwrap_or_default(),
            "conteudo": r.try_get::<String, _>("conteudo").unwrap_or_default(),
            "categoria": r.try_get::<String, _>("categoria").unwrap_or_default(),
            "resolvido": r.try_get::<bool, _>("resolvido").unwrap_or(false),
            "autor": autor_topico,
            "is_dono_topico": topico_autor_id == Some(user.id),
            "data": fmt_br_full_dt(&r.try_get::<String, _>("data_criacao").unwrap_or_default()),
            "arquivo": arquivo_url,
            "producao_base": dados_base,
            "comentarios": comentarios
        })),
    )
        .into_response()
}
