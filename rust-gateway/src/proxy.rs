use std::sync::Arc;

use axum::{
    body::Body,
    extract::{Request, State},
    http::{HeaderName, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde_json::json;

use crate::AppState;

/// Proxy reverso transparente assincrono para o backend Django interno.
/// Bloqueia qualquer acesso externo a /api/internal/* (uso exclusivo do gateway).
pub async fn proxy_to_django(
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Response {
    let path_and_query = req
        .uri()
        .path_and_query()
        .map(|pq| pq.as_str().to_string())
        .unwrap_or_else(|| "/".to_string());

    // Blindagem: nunca permite que clientes externos chamem ganchos internos
    if path_and_query.starts_with("/api/internal/") {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "erro": "Acesso negado." })),
        )
            .into_response();
    }

    let target_url = format!("{}{}", state.config.django_upstream_url, path_and_query);
    let method = req.method().clone();
    let req_headers = req.headers().clone();

    let body_bytes = match axum::body::to_bytes(req.into_body(), 35 * 1024 * 1024).await {
        Ok(b) => b,
        Err(_) => {
            return (
                StatusCode::PAYLOAD_TOO_LARGE,
                Json(json!({ "erro": "Corpo da requisição excede o limite permitido." })),
            )
                .into_response();
        }
    };

    let reqwest_method = match reqwest::Method::from_bytes(method.as_str().as_bytes()) {
        Ok(m) => m,
        Err(_) => return StatusCode::METHOD_NOT_ALLOWED.into_response(),
    };

    let mut upstream_req = state.http_proxy.request(reqwest_method, &target_url);

    // Repassa headers relevantes (Authorization, Cookie, Content-Type, X-CSRFToken, X-Forwarded-*, Host)
    for (name, value) in req_headers.iter() {
        let lower = name.as_str().to_ascii_lowercase();
        if matches!(
            lower.as_str(),
            "connection" | "keep-alive" | "transfer-encoding" | "content-length" | "accept-encoding"
        ) {
            continue;
        }
        if let (Ok(rn), Ok(rv)) = (
            reqwest::header::HeaderName::from_bytes(name.as_str().as_bytes()),
            reqwest::header::HeaderValue::from_bytes(value.as_bytes()),
        ) {
            upstream_req = upstream_req.header(rn, rv);
        }
    }

    if !body_bytes.is_empty() {
        upstream_req = upstream_req.body(body_bytes);
    }

    let upstream_resp = match upstream_req.send().await {
        Ok(r) => r,
        Err(err) => {
            tracing::error!("Proxy Django erro em {}: {}", path_and_query, err);
            return (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "erro": "Serviço interno temporariamente indisponível." })),
            )
                .into_response();
        }
    };

    let status = StatusCode::from_u16(upstream_resp.status().as_u16())
        .unwrap_or(StatusCode::BAD_GATEWAY);
    let resp_headers = upstream_resp.headers().clone();
    let resp_bytes = upstream_resp.bytes().await.unwrap_or_default();

    let mut response = Response::builder().status(status);
    if let Some(headers_mut) = response.headers_mut() {
        for (name, value) in resp_headers.iter() {
            let lower = name.as_str().to_ascii_lowercase();
            if matches!(
                lower.as_str(),
                "connection"
                    | "keep-alive"
                    | "transfer-encoding"
                    | "content-length"
                    | "content-encoding"
            ) {
                continue;
            }
            if let (Ok(hn), Ok(hv)) = (
                HeaderName::from_bytes(name.as_str().as_bytes()),
                HeaderValue::from_bytes(value.as_bytes()),
            ) {
                headers_mut.append(hn, hv);
            }
        }
    }

    response
        .body(Body::from(resp_bytes))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}
