use std::collections::HashMap;
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex,
};
use std::time::{Duration, Instant};

use axum::{
    extract::{Request, State},
    http::{HeaderName, HeaderValue, Method, StatusCode},
    middleware::Next,
    response::{IntoResponse, Response},
    Json,
};
use serde_json::json;

use crate::AppState;

#[derive(Clone, Debug)]
struct Bucket {
    count: u32,
    window_start: Instant,
    window_secs: u64,
}

pub struct EdgeRateLimiter {
    buckets: Mutex<HashMap<(String, &'static str), Bucket>>,
    ops_counter: AtomicU64,
}

impl EdgeRateLimiter {
    pub fn new() -> Self {
        Self {
            buckets: Mutex::new(HashMap::with_capacity(256)),
            ops_counter: AtomicU64::new(0),
        }
    }

    /// Verifica e incrementa contador. Retorna Ok(remaining) ou Err(retry_after_secs).
    pub fn check(&self, ip: &str, scope: &'static str, limit: u32, window_secs: u64) -> Result<u32, u64> {
        let now = Instant::now();
        let window = Duration::from_secs(window_secs);
        let ops = self.ops_counter.fetch_add(1, Ordering::Relaxed);

        let mut map = match self.buckets.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };

        // Limpeza periódica para manter uso de RAM sempre mínimo
        if ops % 512 == 0 && map.len() > 256 {
            map.retain(|_, b| now.duration_since(b.window_start) < Duration::from_secs(b.window_secs));
        }

        let key = (ip.to_string(), scope);
        let entry = map.entry(key).or_insert(Bucket {
            count: 0,
            window_start: now,
            window_secs,
        });

        let elapsed = now.duration_since(entry.window_start);
        if elapsed >= window {
            entry.count = 1;
            entry.window_start = now;
            entry.window_secs = window_secs;
            return Ok(limit.saturating_sub(1));
        }

        if entry.count >= limit {
            let retry_after = window_secs.saturating_sub(elapsed.as_secs()).max(1);
            return Err(retry_after);
        }

        entry.count += 1;
        Ok(limit.saturating_sub(entry.count))
    }
}

fn extract_client_ip(req: &Request) -> String {
    if let Some(val) = req.headers().get("x-real-ip").and_then(|v| v.to_str().ok()) {
        let ip = val.trim();
        if !ip.is_empty() {
            return ip.to_string();
        }
    }
    if let Some(val) = req.headers().get("x-forwarded-for").and_then(|v| v.to_str().ok()) {
        if let Some(first) = val.split(',').next() {
            let ip = first.trim();
            if !ip.is_empty() {
                return ip.to_string();
            }
        }
    }
    "local".to_string()
}

fn classify_route(method: &Method, path: &str) -> Option<(&'static str, u32, u64)> {
    // Nunca limita healthcheck nem preflight CORS
    if *method == Method::OPTIONS || path == "/api/health/" || path == "/api/health" {
        return None;
    }

    // 1. Proteção estrita anti-força-bruta em autenticação / senhas / cadastro
    if *method == Method::POST {
        if path == "/api/token/" {
            return Some(("auth_login", 20, 300)); // 20 tentativas / 5 min por IP
        }
        if path == "/api/register/" {
            return Some(("auth_register", 10, 600)); // 10 cadastros / 10 min por IP
        }
        if path.starts_with("/api/password_reset") {
            return Some(("auth_reset", 8, 900)); // 8 pedidos / 15 min por IP
        }
        // 2. Proteção de GPU / IA
        if path == "/api/production/transcribe-audio/"
            || path == "/api/production/voice-extract/"
            || path == "/api/production/gerar-plano-qwen/"
            || path == "/api/production/auto-catalog-ai/"
        {
            return Some(("ai_gpu", 30, 600)); // 30 chamadas IA / 10 min por IP
        }
        // 3. Uploads de produção / fórum
        if path == "/api/production/create/" || path == "/api/forum/topicos/" {
            return Some(("uploads", 40, 300));
        }
    }

    if *method == Method::PUT
        && (path == "/api/user/me/" || (path.starts_with("/api/production/") && path.ends_with("/update/")))
    {
        return Some(("uploads", 40, 300));
    }

    // 4. Teto global anti-flood (folgado para escolas com NAT compartilhado)
    Some(("global", 600, 60))
}

/// Middleware de Rate Limiting de borda em Rust (<0,05 ms, protege Django e GPU)
pub async fn edge_rate_limit_middleware(
    State(state): State<Arc<AppState>>,
    req: Request,
    next: Next,
) -> Response {
    let method = req.method().clone();
    let path = req.uri().path().to_string();

    if let Some((scope, limit, window_secs)) = classify_route(&method, &path) {
        let ip = extract_client_ip(&req);
        // Também aplica teto global quando a rota é específica
        if scope != "global" {
            if let Err(retry) = state.rate_limiter.check(&ip, "global", 600, 60) {
                return too_many_response("global", retry);
            }
        }
        match state.rate_limiter.check(&ip, scope, limit, window_secs) {
            Ok(_) => {}
            Err(retry) => {
                tracing::warn!(
                    "Rate limit acionado na borda Rust: ip={} scope={} path={} retry={}s",
                    ip,
                    scope,
                    path,
                    retry
                );
                return too_many_response(scope, retry);
            }
        }
    }

    next.run(req).await
}

fn too_many_response(scope: &'static str, retry_after: u64) -> Response {
    let mut resp = (
        StatusCode::TOO_MANY_REQUESTS,
        Json(json!({
            "erro": "Muitas requisições em pouco tempo. Aguarde alguns instantes e tente novamente.",
            "detail": "Muitas requisições em pouco tempo. Aguarde alguns instantes e tente novamente.",
            "retry_after": retry_after
        })),
    )
        .into_response();
    if let Ok(v) = HeaderValue::from_str(&retry_after.to_string()) {
        resp.headers_mut().insert(HeaderName::from_static("retry-after"), v);
    }
    resp.headers_mut().insert(
        HeaderName::from_static("x-ratelimit-scope"),
        HeaderValue::from_static(scope),
    );
    resp
}
