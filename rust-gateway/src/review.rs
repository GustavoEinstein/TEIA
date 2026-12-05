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
use sqlx::{Row, Sqlite, Transaction};

use crate::{
    auth::{nivel_por_pontos, AuthUser},
    read_api::fmt_br_date,
    AppState,
};

pub(crate) async fn award_xp_tx(
    tx: &mut Transaction<'_, Sqlite>,
    user_id: i64,
    quantidade: i64,
    descricao: &str,
    now_str: &str,
) {
    let row = sqlx::query(
        "SELECT id, pontos FROM kipo_playground_profile WHERE user_id = ?",
    )
    .bind(user_id)
    .fetch_optional(&mut **tx)
    .await
    .ok()
    .flatten();

    let Some(r) = row else {
        return;
    };
    let perfil_id: i64 = r.try_get("id").unwrap_or(0);
    let pontos_antes: i64 = r.try_get("pontos").unwrap_or(0);
    let pontos_depois = pontos_antes + quantidade;

    let _ = sqlx::query("UPDATE kipo_playground_profile SET pontos = ? WHERE id = ?")
        .bind(pontos_depois)
        .bind(perfil_id)
        .execute(&mut **tx)
        .await;

    let _ = sqlx::query(
        "INSERT INTO kipo_playground_registroxp (quantidade, descricao, data, perfil_id) VALUES (?, ?, ?, ?)",
    )
    .bind(quantidade)
    .bind(descricao)
    .bind(now_str)
    .bind(perfil_id)
    .execute(&mut **tx)
    .await;

    let _ = sqlx::query(
        "INSERT INTO kipo_playground_notificacao (titulo, mensagem, tipo, lida, data_criacao, user_id) VALUES (?, ?, 'XP', 0, ?, ?)",
    )
    .bind(format!("+{} XP", quantidade))
    .bind(descricao)
    .bind(now_str)
    .bind(user_id)
    .execute(&mut **tx)
    .await;

    let nivel_antes = nivel_por_pontos(pontos_antes);
    let nivel_depois = nivel_por_pontos(pontos_depois);
    if nivel_antes != nivel_depois {
        let _ = sqlx::query(
            "INSERT INTO kipo_playground_notificacao (titulo, mensagem, tipo, lida, data_criacao, user_id) VALUES (?, ?, 'NIVEL', 0, ?, ?)",
        )
        .bind("🎉 Subiu de Nível!")
        .bind(format!("Parabéns! Você alcançou o título de: {}", nivel_depois))
        .bind(now_str)
        .bind(user_id)
        .execute(&mut **tx)
        .await;
    }
}

/// GET /api/production/review-list/ (Fila de Revisão Duplo-Cega)
pub async fn list_review_queue(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    let min_aprovacoes: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT min_aprovacoes_revisao FROM kipo_playground_configuracaoxp WHERE id = 1",
    )
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten()
    .unwrap_or(1)
    .max(1);

    let rows = sqlx::query(
        r#"
        SELECT
            p.id, p.titulo, p.disciplina, p.nivel, p.categoria, p.data_criacao, p.modelo_ia,
            (SELECT COUNT(*) FROM kipo_playground_avaliacao a WHERE a.producao_id = p.id AND a.aprovado = 1) AS aprovacoes_atuais
        FROM kipo_playground_producao p
        LEFT JOIN kipo_playground_profile pr ON pr.user_id = p.user_id
        WHERE p.disciplina = ?
          AND p.status = 'Em revisão'
          AND p.user_id IS NOT NULL
          AND p.user_id != ?
          AND COALESCE(pr.in_deletion_limbo, 0) = 0
          AND NOT EXISTS (
              SELECT 1 FROM kipo_playground_avaliacao a
              WHERE a.producao_id = p.id AND a.revisor_id = ?
          )
        ORDER BY p.data_criacao ASC, p.id ASC
        "#,
    )
    .bind(&user.disciplina)
    .bind(user.id)
    .bind(user.id)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let lista: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            json!({
                "id": r.try_get::<i64, _>("id").unwrap_or(0),
                "titulo": r.try_get::<String, _>("titulo").unwrap_or_default(),
                "disciplina": r.try_get::<String, _>("disciplina").unwrap_or_default(),
                "nivel": r.try_get::<String, _>("nivel").unwrap_or_default(),
                "categoria": r.try_get::<String, _>("categoria").unwrap_or_default(),
                "data": fmt_br_date(&r.try_get::<String, _>("data_criacao").unwrap_or_default()),
                "modelo_ia": r.try_get::<String, _>("modelo_ia").unwrap_or_default(),
                "aprovacoes_atuais": r.try_get::<i64, _>("aprovacoes_atuais").unwrap_or(0),
                "aprovacoes_necessarias": min_aprovacoes
            })
        })
        .collect();

    (StatusCode::OK, Json(lista)).into_response()
}

/// GET /api/production/history/ (Histórico de Revisões do Docente)
pub async fn review_history(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
) -> Response {
    let rows = sqlx::query(
        r#"
        SELECT
            a.aprovado, a.data_avaliacao,
            p.id AS prod_id, p.titulo, p.disciplina,
            COALESCE(p.nivel, '') AS nivel,
            COALESCE(p.modelo_ia, '') AS modelo_ia,
            p.status AS status_atual
        FROM kipo_playground_avaliacao a
        INNER JOIN kipo_playground_producao p ON p.id = a.producao_id
        WHERE a.revisor_id = ?
        ORDER BY a.data_avaliacao DESC, a.id DESC
        "#,
    )
    .bind(user.id)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let lista: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            let aprovado: bool = r.try_get("aprovado").unwrap_or(false);
            let disc: String = r.try_get("disciplina").unwrap_or_default();
            let dt = fmt_br_date(&r.try_get::<String, _>("data_avaliacao").unwrap_or_default());
            json!({
                "id": r.try_get::<i64, _>("prod_id").unwrap_or(0),
                "titulo": r.try_get::<String, _>("titulo").unwrap_or_default(),
                "disciplina": disc,
                "nivel": r.try_get::<String, _>("nivel").unwrap_or_default(),
                "modelo_ia": r.try_get::<String, _>("modelo_ia").unwrap_or_default(),
                "status_atual": r.try_get::<String, _>("status_atual").unwrap_or_default(),
                "data_revisao": if dt.is_empty() { "Data n/d".to_string() } else { dt },
                "meu_veredito": if aprovado { "APROVADO" } else { "REJEITADO" },
                "autor_anonimo": format!("Prof. de {}", disc)
            })
        })
        .collect();

    (StatusCode::OK, Json(lista)).into_response()
}

fn parse_bool_val(val: Option<&Value>) -> bool {
    match val {
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_i64().unwrap_or(0) != 0,
        Some(Value::String(s)) => matches!(
            s.trim().to_lowercase().as_str(),
            "true" | "1" | "t" | "y" | "yes"
        ),
        _ => false,
    }
}

fn parse_score(data: &Value, campo: &str) -> Result<i64, String> {
    let Some(raw) = data.get(campo) else {
        return Ok(0);
    };
    let parsed = match raw {
        Value::Null => 0,
        Value::Number(n) => n.as_i64().ok_or_else(|| format!("Nota inválida para {}.", campo))?,
        Value::String(s) => {
            let t = s.trim();
            if t.is_empty() {
                0
            } else {
                t.parse::<i64>()
                    .map_err(|_| format!("Nota inválida para {}.", campo))?
            }
        }
        _ => return Err(format!("Nota inválida para {}.", campo)),
    };
    if !(0..=5).contains(&parsed) {
        return Err("As notas devem estar entre 1 e 5.".to_string());
    }
    Ok(parsed)
}

/// POST /api/production/:pk/review/ (Transação atômica SQLite em ~2ms + e-mail assíncrono em background)
pub async fn submit_review(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Path(pk): Path<i64>,
    Json(data): Json<Value>,
) -> Response {
    // 1. Validações de entrada (antes de abrir transação)
    let aprovado = parse_bool_val(data.get("aprovado"));
    let pontos_fortes = data
        .get("pontos_fortes")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let pontos_melhoria = data
        .get("pontos_melhoria")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();

    let nota_coerencia = match parse_score(&data, "nota_coerencia") {
        Ok(v) => v,
        Err(msg) => return (StatusCode::BAD_REQUEST, Json(json!({ "erro": msg }))).into_response(),
    };
    let nota_qualidade = match parse_score(&data, "nota_qualidade") {
        Ok(v) => v,
        Err(msg) => return (StatusCode::BAD_REQUEST, Json(json!({ "erro": msg }))).into_response(),
    };
    let nota_metodologia = match parse_score(&data, "nota_metodologia") {
        Ok(v) => v,
        Err(msg) => return (StatusCode::BAD_REQUEST, Json(json!({ "erro": msg }))).into_response(),
    };
    let nota_avaliacao = match parse_score(&data, "nota_avaliacao") {
        Ok(v) => v,
        Err(msg) => return (StatusCode::BAD_REQUEST, Json(json!({ "erro": msg }))).into_response(),
    };
    let nota_inclusao = match parse_score(&data, "nota_inclusao") {
        Ok(v) => v,
        Err(msg) => return (StatusCode::BAD_REQUEST, Json(json!({ "erro": msg }))).into_response(),
    };
    let nota_inovacao = match parse_score(&data, "nota_inovacao") {
        Ok(v) => v,
        Err(msg) => return (StatusCode::BAD_REQUEST, Json(json!({ "erro": msg }))).into_response(),
    };

    let notas_all = [
        nota_coerencia,
        nota_qualidade,
        nota_metodologia,
        nota_avaliacao,
        nota_inclusao,
        nota_inovacao,
    ];
    if notas_all.iter().all(|&v| v > 0) {
        let sum: i64 = notas_all.iter().sum();
        let media = (sum as f64) / (notas_all.len() as f64);
        let tem_critica = notas_all.iter().any(|&v| v <= 1);
        if aprovado && (tem_critica || media < 3.5) {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({
                    "erro": "Para aprovar uma prática na rubrica completa, a média mínima é 3,5 e nenhum critério pode receber nota 1 (Insuficiente). Solicite ajustes ao autor."
                })),
            )
                .into_response();
        }
    }

    // 2. Transação atômica SQLite
    let mut tx = match state.db.begin().await {
        Ok(t) => t,
        Err(e) => {
            tracing::error!("Erro ao abrir transação SQLite em submit_review: {}", e);
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "erro": "Erro interno ao registrar avaliação." })),
            )
                .into_response();
        }
    };

    let prod_row = sqlx::query(
        "SELECT id, titulo, status, user_id FROM kipo_playground_producao WHERE id = ?",
    )
    .bind(pk)
    .fetch_optional(&mut *tx)
    .await
    .ok()
    .flatten();

    let Some(pr) = prod_row else {
        let _ = tx.rollback().await;
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "erro": "Produção não encontrada" })),
        )
            .into_response();
    };

    let prod_titulo: String = pr.try_get("titulo").unwrap_or_default();
    let prod_status: String = pr.try_get("status").unwrap_or_default();
    let author_uid: Option<i64> = pr.try_get("user_id").ok().flatten();

    if author_uid == Some(user.id) {
        let _ = tx.rollback().await;
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "erro": "Não pode avaliar a sua própria produção." })),
        )
            .into_response();
    }

    if prod_status != "Em revisão" {
        let _ = tx.rollback().await;
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "erro": "Esta produção não está disponível para avaliação." })),
        )
            .into_response();
    }

    let already_reviewed: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM kipo_playground_avaliacao WHERE producao_id = ? AND revisor_id = ?",
    )
    .bind(pk)
    .bind(user.id)
    .fetch_one(&mut *tx)
    .await
    .unwrap_or(0);

    if already_reviewed > 0 {
        let _ = tx.rollback().await;
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "erro": "Você já avaliou esta produção." })),
        )
            .into_response();
    }

    let now_str = Utc::now().format("%Y-%m-%d %H:%M:%S%.6f").to_string();
    let feedback_texto = format!(
        "PONTOS FORTES:\n{}\n\nSUGESTÕES DE MELHORIA:\n{}",
        pontos_fortes, pontos_melhoria
    );

    if let Err(e) = sqlx::query(
        r#"
        INSERT INTO kipo_playground_avaliacao (
            data_avaliacao, aprovado, feedback_revisao,
            nota_coerencia, nota_qualidade, nota_metodologia,
            nota_avaliacao, nota_inclusao, nota_inovacao,
            producao_id, revisor_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        "#,
    )
    .bind(&now_str)
    .bind(aprovado)
    .bind(&feedback_texto)
    .bind(nota_coerencia)
    .bind(nota_qualidade)
    .bind(nota_metodologia)
    .bind(nota_avaliacao)
    .bind(nota_inclusao)
    .bind(nota_inovacao)
    .bind(pk)
    .bind(user.id)
    .execute(&mut *tx)
    .await
    {
        tracing::error!("Erro ao inserir avaliação: {}", e);
        let _ = tx.rollback().await;
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "erro": "Erro ao salvar avaliação." })),
        )
            .into_response();
    }

    let cfg_row = sqlx::query(
        "SELECT xp_revisao, xp_aprovacao, min_aprovacoes_revisao FROM kipo_playground_configuracaoxp WHERE id = 1",
    )
    .fetch_optional(&mut *tx)
    .await
    .ok()
    .flatten();

    let xp_revisao: i64 = cfg_row
        .as_ref()
        .and_then(|r| r.try_get("xp_revisao").ok())
        .unwrap_or(20);
    let xp_aprovacao: i64 = cfg_row
        .as_ref()
        .and_then(|r| r.try_get("xp_aprovacao").ok())
        .unwrap_or(50);
    let min_aprovacoes: i64 = cfg_row
        .as_ref()
        .and_then(|r| r.try_get("min_aprovacoes_revisao").ok())
        .unwrap_or(1)
        .max(1);

    award_xp_tx(
        &mut tx,
        user.id,
        xp_revisao,
        &format!("Revisão da produção: {}", prod_titulo),
        &now_str,
    )
    .await;

    let total_aprovacoes: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM kipo_playground_avaliacao WHERE producao_id = ? AND aprovado = 1",
    )
    .bind(pk)
    .fetch_one(&mut *tx)
    .await
    .unwrap_or(0);

    let mut email_trigger: Option<(i64, bool, i64)> = None;
    let (novo_status, msg_response) = if !aprovado {
        if let Some(auid) = author_uid {
            let _ = sqlx::query(
                "INSERT INTO kipo_playground_notificacao (titulo, mensagem, tipo, lida, data_criacao, user_id) VALUES (?, ?, 'AVALIACAO', 0, ?, ?)",
            )
            .bind("Correção solicitada na revisão")
            .bind(format!(
                "Sua prática '{}' recebeu sugestões de melhoria na revisão por pares.",
                prod_titulo
            ))
            .bind(&now_str)
            .bind(auid)
            .execute(&mut *tx)
            .await;
            email_trigger = Some((pk, false, 0));
        }
        (
            "Correção solicitada".to_string(),
            format!(
                "Sua avaliação foi registrada. Você ganhou +{} XP! A produção foi devolvida ao autor para correção.",
                xp_revisao
            ),
        )
    } else if total_aprovacoes >= min_aprovacoes {
        if let Some(auid) = author_uid {
            let _ = sqlx::query(
                "INSERT INTO kipo_playground_notificacao (titulo, mensagem, tipo, lida, data_criacao, user_id) VALUES (?, ?, 'AVALIACAO', 0, ?, ?)",
            )
            .bind("Prática aprovada e publicada!")
            .bind(format!(
                "Sua prática '{}' atingiu {}/{} aprovações e já está publicada na Comunidade T.E.I.A.",
                prod_titulo, total_aprovacoes, min_aprovacoes
            ))
            .bind(&now_str)
            .bind(auid)
            .execute(&mut *tx)
            .await;

            award_xp_tx(
                &mut tx,
                auid,
                xp_aprovacao,
                &format!("Produção aprovada pela comunidade: {}", prod_titulo),
                &now_str,
            )
            .await;
            email_trigger = Some((pk, true, xp_aprovacao));
        }
        (
            "Aprovado".to_string(),
            format!(
                "Revisão registrada! Você ganhou +{} XP. A produção atingiu {}/{} aprovações e foi publicada na comunidade.",
                xp_revisao, total_aprovacoes, min_aprovacoes
            ),
        )
    } else {
        let faltam = min_aprovacoes - total_aprovacoes;
        if let Some(auid) = author_uid {
            let _ = sqlx::query(
                "INSERT INTO kipo_playground_notificacao (titulo, mensagem, tipo, lida, data_criacao, user_id) VALUES (?, ?, 'AVALIACAO', 0, ?, ?)",
            )
            .bind("1ª aprovação recebida!")
            .bind(format!(
                "Sua prática '{}' recebeu aprovação ({}/{}). Falta {} parecer para publicação.",
                prod_titulo, total_aprovacoes, min_aprovacoes, faltam
            ))
            .bind(&now_str)
            .bind(auid)
            .execute(&mut *tx)
            .await;
        }
        (
            "Em revisão".to_string(),
            format!(
                "Revisão registrada! Você ganhou +{} XP. A prática agora tem {}/{} aprovações (falta {} parecer para publicação).",
                xp_revisao, total_aprovacoes, min_aprovacoes, faltam
            ),
        )
    };

    let _ = sqlx::query("UPDATE kipo_playground_producao SET status = ? WHERE id = ?")
        .bind(&novo_status)
        .bind(pk)
        .execute(&mut *tx)
        .await;

    if let Err(e) = tx.commit().await {
        tracing::error!("Erro ao commitar transação em submit_review: {}", e);
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "erro": "Erro ao confirmar avaliação." })),
        )
            .into_response();
    }

    // 3. Dispara e-mail anti-spam em background (0ms de espera para o revisor!)
    if let Some((prod_id, was_approved, xp_val)) = email_trigger {
        let state_bg = Arc::clone(&state);
        tokio::spawn(async move {
            let url = format!("{}/api/internal/review-email/", state_bg.config.django_upstream_url);
            let res = state_bg
                .http_proxy
                .post(&url)
                .header("X-Internal-Gateway-Secret", &state_bg.config.internal_secret)
                .timeout(Duration::from_secs(25))
                .json(&json!({
                    "producao_id": prod_id,
                    "aprovado": was_approved,
                    "xp_aprovacao": xp_val
                }))
                .send()
                .await;
            if let Err(err) = res {
                tracing::warn!("Falha ao acionar gancho de e-mail de revisão para prod={}: {}", prod_id, err);
            }
        });
    }

    (
        StatusCode::OK,
        Json(json!({
            "mensagem": msg_response,
            "xp_ganho": xp_revisao,
            "status": novo_status,
            "aprovacoes_atuais": total_aprovacoes,
            "aprovacoes_necessarias": min_aprovacoes
        })),
    )
        .into_response()
}
