use std::sync::Arc;
use std::time::Duration;

use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use chrono::Utc;
use serde_json::{json, Value};
use sqlx::Row;

use crate::{auth::AuthUser, review::award_xp_tx, AppState};

/// POST /api/forum/topicos/:pk/ (Adiciona comentário + XP + notificação em tx atômica + e-mail async)
pub async fn post_forum_comment(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Path(pk): Path<i64>,
    Json(data): Json<Value>,
) -> Response {
    let conteudo = data
        .get("conteudo")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if conteudo.trim().is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "erro": "O comentário não pode ser vazio." })),
        )
            .into_response();
    }

    let mut tx = match state.db.begin().await {
        Ok(t) => t,
        Err(e) => {
            tracing::error!("Erro ao abrir tx SQLite em post_forum_comment: {}", e);
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "erro": "Erro ao salvar comentário." })),
            )
                .into_response();
        }
    };

    let topic = sqlx::query(
        "SELECT id, titulo, resolvido, autor_id FROM kipo_playground_topico WHERE id = ?",
    )
    .bind(pk)
    .fetch_optional(&mut *tx)
    .await
    .ok()
    .flatten();

    let Some(t) = topic else {
        let _ = tx.rollback().await;
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "erro": "Tópico não encontrado" })),
        )
            .into_response();
    };

    let resolvido: bool = t.try_get("resolvido").unwrap_or(false);
    if resolvido {
        let _ = tx.rollback().await;
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "erro": "Este tópico já está resolvido e fechado." })),
        )
            .into_response();
    }

    let titulo: String = t.try_get("titulo").unwrap_or_default();
    let owner_id: Option<i64> = t.try_get("autor_id").ok().flatten();
    let now_str = Utc::now().format("%Y-%m-%d %H:%M:%S%.6f").to_string();

    if let Err(e) = sqlx::query(
        "INSERT INTO kipo_playground_comentario (conteudo, data_criacao, autor_id, topico_id) VALUES (?, ?, ?, ?)",
    )
    .bind(&conteudo)
    .bind(&now_str)
    .bind(user.id)
    .bind(pk)
    .execute(&mut *tx)
    .await
    {
        tracing::error!("Erro ao inserir comentário no fórum: {}", e);
        let _ = tx.rollback().await;
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "erro": "Erro ao registrar comentário." })),
        )
            .into_response();
    }

    let xp_comentario: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT xp_comentario FROM kipo_playground_configuracaoxp WHERE id = 1",
    )
    .fetch_optional(&mut *tx)
    .await
    .ok()
    .flatten()
    .unwrap_or(5);

    if xp_comentario > 0 {
        award_xp_tx(
            &mut tx,
            user.id,
            xp_comentario,
            &format!("Comentário no tópico: {}", titulo),
            &now_str,
        )
        .await;
    }

    let mut email_trigger: Option<(i64, String)> = None;
    if let Some(oid) = owner_id {
        if oid != user.id {
            let autor_resposta = user.display_name();
            let _ = sqlx::query(
                "INSERT INTO kipo_playground_notificacao (titulo, mensagem, tipo, lida, data_criacao, user_id) VALUES (?, ?, 'SISTEMA', 0, ?, ?)",
            )
            .bind("Nova resposta no Fórum")
            .bind(format!("{} respondeu ao seu tópico '{}'.", autor_resposta, titulo))
            .bind(&now_str)
            .bind(oid)
            .execute(&mut *tx)
            .await;

            email_trigger = Some((pk, autor_resposta));
        }
    }

    if let Err(e) = tx.commit().await {
        tracing::error!("Erro ao commitar tx de post_forum_comment: {}", e);
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "erro": "Erro ao confirmar comentário." })),
        )
            .into_response();
    }

    // Dispara e-mail opt-in anti-spam em background (0ms de espera para o docente!)
    if let Some((topico_id, autor_resposta)) = email_trigger {
        let state_bg = Arc::clone(&state);
        tokio::spawn(async move {
            let url = format!("{}/api/internal/forum-email/", state_bg.config.django_upstream_url);
            let res = state_bg
                .http_proxy
                .post(&url)
                .header("X-Internal-Gateway-Secret", &state_bg.config.internal_secret)
                .timeout(Duration::from_secs(25))
                .json(&json!({
                    "topico_id": topico_id,
                    "autor_resposta": autor_resposta
                }))
                .send()
                .await;
            if let Err(err) = res {
                tracing::warn!(
                    "Falha ao acionar gancho de e-mail do fórum para topico={}: {}",
                    topico_id,
                    err
                );
            }
        });
    }

    (
        StatusCode::OK,
        Json(json!({
            "mensagem": format!("Comentário adicionado com sucesso! Você ganhou +{} XP.", xp_comentario),
            "xp_ganho": xp_comentario
        })),
    )
        .into_response()
}

/// PUT /api/forum/topicos/:pk/ (Marca tópico como resolvido — apenas autor)
pub async fn resolve_forum_topic(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Path(pk): Path<i64>,
) -> Response {
    let row = sqlx::query("SELECT autor_id FROM kipo_playground_topico WHERE id = ?")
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

    let owner_id: Option<i64> = r.try_get("autor_id").ok().flatten();
    if owner_id != Some(user.id) {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "erro": "Apenas o autor pode fechar o tópico." })),
        )
            .into_response();
    }

    let _ = sqlx::query("UPDATE kipo_playground_topico SET resolvido = 1 WHERE id = ?")
        .bind(pk)
        .execute(&state.db)
        .await;

    (
        StatusCode::OK,
        Json(json!({ "mensagem": "Tópico marcado como resolvido!" })),
    )
        .into_response()
}

/// DELETE /api/forum/topicos/:pk/ (Exclui tópico — autor ou superuser)
pub async fn delete_forum_topic(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Path(pk): Path<i64>,
) -> Response {
    let mut tx = match state.db.begin().await {
        Ok(t) => t,
        Err(_) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "erro": "Erro ao excluir tópico." })),
            )
                .into_response()
        }
    };

    let row = sqlx::query("SELECT autor_id FROM kipo_playground_topico WHERE id = ?")
        .bind(pk)
        .fetch_optional(&mut *tx)
        .await
        .ok()
        .flatten();

    let Some(r) = row else {
        let _ = tx.rollback().await;
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "erro": "Tópico não encontrado" })),
        )
            .into_response();
    };

    let owner_id: Option<i64> = r.try_get("autor_id").ok().flatten();
    if owner_id != Some(user.id) && !user.is_superuser {
        let _ = tx.rollback().await;
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "erro": "Você não tem permissão para excluir este tópico." })),
        )
            .into_response();
    }

    let _ = sqlx::query("DELETE FROM kipo_playground_comentario WHERE topico_id = ?")
        .bind(pk)
        .execute(&mut *tx)
        .await;
    let _ = sqlx::query("DELETE FROM kipo_playground_topico WHERE id = ?")
        .bind(pk)
        .execute(&mut *tx)
        .await;

    if tx.commit().await.is_err() {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "erro": "Erro ao confirmar exclusão do tópico." })),
        )
            .into_response();
    }

    (
        StatusCode::OK,
        Json(json!({ "mensagem": "Tópico excluído com sucesso!" })),
    )
        .into_response()
}
