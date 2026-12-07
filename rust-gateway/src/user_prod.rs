use std::sync::Arc;

use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use chrono::Utc;
use serde_json::{json, Value};
use sqlx::Row;

use crate::{
    auth::{nivel_por_pontos, AuthUser},
    read_api::{build_media_url, fmt_br_date, fmt_iso_utc},
    AppState,
};

pub(crate) fn progresso_proximo_nivel(pontos: i64) -> Value {
    let marcos: [i64; 5] = [0, 100, 400, 1000, 2500];
    let mut nivel_atual_idx = 0usize;
    for (i, &marco) in marcos.iter().enumerate() {
        if pontos >= marco {
            nivel_atual_idx = i;
        } else {
            break;
        }
    }

    if nivel_atual_idx >= marcos.len() - 1 {
        return json!({
            "porcentagem": 100,
            "falta": 0,
            "proximo_marco": "∞",
            "label": "Nível Máximo"
        });
    }

    let inicio_faixa = marcos[nivel_atual_idx];
    let fim_faixa = marcos[nivel_atual_idx + 1];
    let pontos_na_faixa = pontos - inicio_faixa;
    let tamanho_faixa = fim_faixa - inicio_faixa;
    let pct_raw = (pontos_na_faixa as f64 / tamanho_faixa as f64) * 100.0;
    let porcentagem = (pct_raw * 10.0).round() / 10.0;
    let falta = fim_faixa - pontos;

    json!({
        "porcentagem": porcentagem,
        "falta": falta,
        "proximo_marco": fim_faixa,
        "label": format!("{} / {} XP", pontos, fim_faixa)
    })
}

/// GET /api/register-options/ (público, sub-ms)
pub async fn register_options(State(state): State<Arc<AppState>>) -> Response {
    let escolas: Vec<String> = sqlx::query_scalar::<_, String>(
        "SELECT nome FROM kipo_playground_escola ORDER BY nome ASC",
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let mut disciplinas: Vec<String> = sqlx::query_scalar::<_, String>(
        "SELECT nome FROM kipo_playground_disciplina ORDER BY nome ASC",
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    if !disciplinas.iter().any(|d| d == "Outra") {
        disciplinas.push("Outra".to_string());
    }

    (
        StatusCode::OK,
        Json(json!({
            "escolas": escolas,
            "disciplinas": disciplinas
        })),
    )
        .into_response()
}

/// GET /api/user/me/ (100% paridade com Django api_user_profile GET; PUT continua no Django)
pub async fn get_user_me(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    let row = sqlx::query(
        r#"
        SELECT
            id, avatar, disciplina, escola, pontos,
            aparecer_no_ranking, onboarding_concluido,
            notif_email_aprovacao_conta, notif_email_revisao_producao,
            notif_email_forum_respostas
        FROM kipo_playground_profile
        WHERE user_id = ?
        "#,
    )
    .bind(user.id)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();

    let (
        profile_id,
        avatar_rel,
        disciplina,
        escola,
        pontos,
        aparecer_no_ranking,
        onboarding_concluido,
        notif_aprov,
        notif_rev,
        notif_forum,
    ) = if let Some(r) = row {
        (
            r.try_get::<i64, _>("id").ok(),
            r.try_get::<Option<String>, _>("avatar").ok().flatten(),
            r.try_get::<String, _>("disciplina").unwrap_or_default(),
            r.try_get::<Option<String>, _>("escola").ok().flatten(),
            r.try_get::<i64, _>("pontos").unwrap_or(0),
            r.try_get::<bool, _>("aparecer_no_ranking").unwrap_or(true),
            r.try_get::<bool, _>("onboarding_concluido").unwrap_or(false),
            r.try_get::<bool, _>("notif_email_aprovacao_conta").unwrap_or(true),
            r.try_get::<bool, _>("notif_email_revisao_producao").unwrap_or(true),
            r.try_get::<bool, _>("notif_email_forum_respostas").unwrap_or(true),
        )
    } else {
        (
            user.profile_id,
            None,
            user.disciplina.clone(),
            if user.escola.is_empty() { None } else { Some(user.escola.clone()) },
            user.pontos,
            user.aparecer_no_ranking,
            false,
            true,
            true,
            true,
        )
    };

    let avatar_url = build_media_url(&state, avatar_rel);
    let nome_exibicao = user.display_name();
    let progresso = progresso_proximo_nivel(pontos);

    let conquistas: Vec<Value> = if let Some(pid) = profile_id {
        let rows = sqlx::query(
            r#"
            SELECT c.id, c.nome, c.descricao, c.icone, cu.data_conquista
            FROM kipo_playground_conquistausuario cu
            INNER JOIN kipo_playground_conquista c ON c.id = cu.conquista_id
            WHERE cu.perfil_id = ?
            "#,
        )
        .bind(pid)
        .fetch_all(&state.db)
        .await
        .unwrap_or_default();

        rows.into_iter()
            .map(|r| {
                json!({
                    "id": r.try_get::<i64, _>("id").unwrap_or(0),
                    "nome": r.try_get::<String, _>("nome").unwrap_or_default(),
                    "descricao": r.try_get::<String, _>("descricao").unwrap_or_default(),
                    "icone": r.try_get::<String, _>("icone").unwrap_or_default(),
                    "data": fmt_br_date(&r.try_get::<String, _>("data_conquista").unwrap_or_default()),
                })
            })
            .collect()
    } else {
        Vec::new()
    };

    let total_favoritos: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM kipo_playground_favoritoproducao WHERE user_id = ?",
    )
    .bind(user.id)
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    let total_curtidas: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM kipo_playground_curtidaproducao WHERE user_id = ?",
    )
    .bind(user.id)
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    (
        StatusCode::OK,
        Json(json!({
            "id": user.id,
            "username": nome_exibicao,
            "email": user.email,
            "disciplina": disciplina,
            "escola": escola,
            "avatar": avatar_url,
            "is_superuser": user.is_superuser,
            "pontos": pontos,
            "nivel": nivel_por_pontos(pontos),
            "progresso": progresso,
            "conquistas": conquistas,
            "aparecer_no_ranking": aparecer_no_ranking,
            "onboarding_concluido": onboarding_concluido,
            "notif_email_aprovacao_conta": notif_aprov,
            "notif_email_revisao_producao": notif_rev,
            "notif_email_forum_respostas": notif_forum,
            "total_favoritos": total_favoritos,
            "total_curtidas": total_curtidas
        })),
    )
        .into_response()
}

/// GET /api/user/account-status/
pub async fn get_account_status(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    let row = sqlx::query(
        r#"
        SELECT
            is_frozen, frozen_at, freeze_reason,
            in_deletion_limbo, deletion_requested_at, deletion_scheduled_for
        FROM kipo_playground_profile
        WHERE user_id = ?
        "#,
    )
    .bind(user.id)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();

    let Some(r) = row else {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "erro": "Perfil não encontrado." })),
        )
            .into_response();
    };

    let dias_limbo: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT dias_limbo_exclusao FROM kipo_playground_politicaretencao WHERE id = 1",
    )
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten()
    .unwrap_or(30);

    let frozen_at: Option<String> = r.try_get("frozen_at").ok().flatten();
    let del_req: Option<String> = r.try_get("deletion_requested_at").ok().flatten();
    let del_sched: Option<String> = r.try_get("deletion_scheduled_for").ok().flatten();
    let freeze_reason: Option<String> = r.try_get("freeze_reason").ok().flatten();

    (
        StatusCode::OK,
        Json(json!({
            "is_frozen": r.try_get::<bool, _>("is_frozen").unwrap_or(false),
            "frozen_at": frozen_at.map(|s| fmt_iso_utc(&s)),
            "freeze_reason": freeze_reason,
            "in_deletion_limbo": r.try_get::<bool, _>("in_deletion_limbo").unwrap_or(false),
            "deletion_requested_at": del_req.map(|s| fmt_iso_utc(&s)),
            "deletion_scheduled_for": del_sched.map(|s| fmt_iso_utc(&s)),
            "dias_limbo_padrao": dias_limbo
        })),
    )
        .into_response()
}

/// POST /api/user/onboarding-complete/
pub async fn complete_onboarding(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    body: Option<Json<Value>>,
) -> Response {
    let reset = body
        .as_ref()
        .and_then(|Json(v)| v.get("reset"))
        .map(|val| match val {
            Value::Bool(b) => *b,
            Value::Number(n) => n.as_i64().unwrap_or(0) != 0,
            Value::String(s) => !s.trim().is_empty()
                && !matches!(s.trim().to_lowercase().as_str(), "false" | "0"),
            _ => false,
        })
        .unwrap_or(false);

    let concluido = !reset;
    let _ = sqlx::query(
        "UPDATE kipo_playground_profile SET onboarding_concluido = ? WHERE user_id = ?",
    )
    .bind(concluido)
    .bind(user.id)
    .execute(&state.db)
    .await;

    (
        StatusCode::OK,
        Json(json!({
            "onboarding_concluido": concluido,
            "mensagem": if reset { "Tour reiniciado." } else { "Onboarding concluído com sucesso!" }
        })),
    )
        .into_response()
}

/// PUT /api/production/:pk/toggle-author/
pub async fn toggle_author_visibility(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Path(pk): Path<i64>,
) -> Response {
    let row = sqlx::query(
        "SELECT exibir_autor FROM kipo_playground_producao WHERE id = ? AND user_id = ?",
    )
    .bind(pk)
    .bind(user.id)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();

    let Some(r) = row else {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "erro": "Acesso negado ou prática não encontrada." })),
        )
            .into_response();
    };

    let current: bool = r.try_get("exibir_autor").unwrap_or(false);
    let novo = !current;

    let _ = sqlx::query("UPDATE kipo_playground_producao SET exibir_autor = ? WHERE id = ?")
        .bind(novo)
        .bind(pk)
        .execute(&state.db)
        .await;

    let status_msg = if novo { "visível" } else { "oculto" };
    let nome_autor = if novo {
        Some(user.full_name_or_username())
    } else {
        None
    };

    (
        StatusCode::OK,
        Json(json!({
            "mensagem": format!("Seu nome agora está {} na comunidade.", status_msg),
            "exibir_autor": novo,
            "anonimo": !novo,
            "autor": nome_autor
        })),
    )
        .into_response()
}

/// DELETE /api/production/:pk/delete/ (exclui apenas rascunhos do próprio autor)
pub async fn delete_draft_production(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Path(pk): Path<i64>,
) -> Response {
    let mut tx = match state.db.begin().await {
        Ok(t) => t,
        Err(_) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "erro": "Erro interno ao excluir rascunho." })),
            )
                .into_response()
        }
    };

    let row = sqlx::query(
        "SELECT status FROM kipo_playground_producao WHERE id = ? AND user_id = ?",
    )
    .bind(pk)
    .bind(user.id)
    .fetch_optional(&mut *tx)
    .await
    .ok()
    .flatten();

    let Some(r) = row else {
        let _ = tx.rollback().await;
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "erro": "Produção não encontrada." })),
        )
            .into_response();
    };

    let status: String = r.try_get("status").unwrap_or_default();
    if status != "Rascunho" {
        let _ = tx.rollback().await;
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "erro": "Apenas rascunhos podem ser excluídos diretamente pelo autor." })),
        )
            .into_response();
    }

    // Replica ON DELETE CASCADE / SET NULL do Django ORM no SQLite
    let _ = sqlx::query("DELETE FROM kipo_playground_avaliacao WHERE producao_id = ?")
        .bind(pk)
        .execute(&mut *tx)
        .await;
    let _ = sqlx::query("DELETE FROM kipo_playground_curtidaproducao WHERE producao_id = ?")
        .bind(pk)
        .execute(&mut *tx)
        .await;
    let _ = sqlx::query("DELETE FROM kipo_playground_favoritoproducao WHERE producao_id = ?")
        .bind(pk)
        .execute(&mut *tx)
        .await;
    let _ = sqlx::query("UPDATE kipo_playground_producao SET producao_base_id = NULL WHERE producao_base_id = ?")
        .bind(pk)
        .execute(&mut *tx)
        .await;
    let _ = sqlx::query("UPDATE kipo_playground_topico SET producao_base_id = NULL WHERE producao_base_id = ?")
        .bind(pk)
        .execute(&mut *tx)
        .await;
    let _ = sqlx::query("DELETE FROM kipo_playground_producao WHERE id = ?")
        .bind(pk)
        .execute(&mut *tx)
        .await;

    if tx.commit().await.is_err() {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "erro": "Erro ao confirmar exclusão do rascunho." })),
        )
            .into_response();
    }

    (
        StatusCode::OK,
        Json(json!({ "mensagem": "Rascunho excluído com sucesso." })),
    )
        .into_response()
}

/// POST /api/production/:pk/duplicate/
pub async fn duplicate_production(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Path(pk): Path<i64>,
) -> Response {
    let row = sqlx::query(
        r#"
        SELECT
            id, user_id, titulo, disciplina, nivel, modelo_ia, prompts_ia,
            categoria, bncc, bncc_computacao, metodologia, duracao, recursos,
            experiencia, resultados, arquivo, exibir_autor, link_material, status
        FROM kipo_playground_producao
        WHERE id = ?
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
            Json(json!({ "erro": "Produção não encontrada." })),
        )
            .into_response();
    };

    let orig_uid: Option<i64> = r.try_get("user_id").ok().flatten();
    let orig_status: String = r.try_get("status").unwrap_or_default();
    let is_own = orig_uid == Some(user.id);
    let is_public_approved = orig_status == "Aprovado" || orig_status == "Concluído";

    if !(is_own || is_public_approved) {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "erro": "Produção não disponível para duplicação." })),
        )
            .into_response();
    }

    let orig_titulo: String = r.try_get("titulo").unwrap_or_default();
    let prefixo = if is_own { "Cópia de" } else { "Adaptação de" };
    let novo_titulo: String = format!("{} {}", prefixo, orig_titulo)
        .chars()
        .take(255)
        .collect();

    let user_escola: Option<String> = if user.escola.trim().is_empty() {
        None
    } else {
        Some(user.escola.chars().take(149).collect())
    };
    let arquivo: Option<String> = if is_own {
        r.try_get::<Option<String>, _>("arquivo").ok().flatten()
    } else {
        None
    };
    let exibir_autor: bool = if is_own {
        r.try_get("exibir_autor").unwrap_or(false)
    } else {
        false
    };
    let now_str = Utc::now().format("%Y-%m-%d %H:%M:%S%.6f").to_string();

    let res = sqlx::query(
        r#"
        INSERT INTO kipo_playground_producao (
            user_id, escola, titulo, disciplina, nivel, modelo_ia, prompts_ia,
            categoria, bncc, bncc_computacao, metodologia, duracao, recursos,
            experiencia, resultados, arquivo, exibir_autor, is_anonymized,
            link_material, data_criacao, status, producao_base_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'Rascunho', ?)
        "#,
    )
    .bind(user.id)
    .bind(user_escola)
    .bind(&novo_titulo)
    .bind(r.try_get::<String, _>("disciplina").unwrap_or_default())
    .bind(r.try_get::<String, _>("nivel").unwrap_or_default())
    .bind(r.try_get::<String, _>("modelo_ia").unwrap_or_default())
    .bind(r.try_get::<Option<String>, _>("prompts_ia").ok().flatten())
    .bind(r.try_get::<String, _>("categoria").unwrap_or_default())
    .bind(r.try_get::<Option<String>, _>("bncc").ok().flatten())
    .bind(r.try_get::<Option<String>, _>("bncc_computacao").ok().flatten())
    .bind(r.try_get::<Option<String>, _>("metodologia").ok().flatten())
    .bind(r.try_get::<Option<String>, _>("duracao").ok().flatten())
    .bind(r.try_get::<Option<String>, _>("recursos").ok().flatten())
    .bind(r.try_get::<Option<String>, _>("experiencia").ok().flatten())
    .bind(r.try_get::<Option<String>, _>("resultados").ok().flatten())
    .bind(arquivo)
    .bind(exibir_autor)
    .bind(r.try_get::<Option<String>, _>("link_material").ok().flatten())
    .bind(&now_str)
    .bind(pk)
    .execute(&state.db)
    .await;

    let Ok(inserted) = res else {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "erro": "Erro ao duplicar produção." })),
        )
            .into_response();
    };

    let new_id = inserted.last_insert_rowid();
    (
        StatusCode::CREATED,
        Json(json!({
            "id": new_id,
            "titulo": novo_titulo,
            "status": "Rascunho",
            "adapted": !is_own,
            "message": if is_own {
                "Produção duplicada como rascunho com sucesso."
            } else {
                "Prática adaptada para sua turma! Edite o rascunho para personalizar."
            }
        })),
    )
        .into_response()
}
