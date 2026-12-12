mod admin_read;
mod auth;
mod bncc;
mod config;
mod forum_write;
mod llm;
mod mas_validator;
mod proxy;
mod ranking_admin;
mod rate_limit;
mod read_api;
mod review;
mod uploads;
mod user_prod;
mod voice_ai;

use std::net::SocketAddr;
use std::str::FromStr;
use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::{
    extract::DefaultBodyLimit,
    http::{header, HeaderName, HeaderValue, Method},
    middleware::{self, Next},
    response::Response,
    routing::{delete, get, post, put},
    Router,
};
use serde_json::Value;
use sqlx::{
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous},
    SqlitePool,
};
use tokio::sync::RwLock;
use tower_http::{
    compression::CompressionLayer,
    cors::{AllowOrigin, CorsLayer},
};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

use crate::{bncc::BnccIndex, config::AppConfig, rate_limit::EdgeRateLimiter};

pub struct AppState {
    pub config: AppConfig,
    pub db: SqlitePool,
    pub bncc: BnccIndex,
    pub http_gpu: reqwest::Client,
    pub http_proxy: reqwest::Client,
    pub voice_status_cache: RwLock<Option<(Instant, Value)>>,
    pub rate_limiter: EdgeRateLimiter,
}

async fn security_headers_middleware(
    req: axum::extract::Request,
    next: Next,
) -> Response {
    let mut resp = next.run(req).await;
    let headers = resp.headers_mut();
    headers
        .entry(header::X_CONTENT_TYPE_OPTIONS)
        .or_insert_with(|| HeaderValue::from_static("nosniff"));
    headers
        .entry(header::X_FRAME_OPTIONS)
        .or_insert_with(|| HeaderValue::from_static("DENY"));
    headers
        .entry(header::REFERRER_POLICY)
        .or_insert_with(|| HeaderValue::from_static("strict-origin-when-cross-origin"));
    headers
        .entry(HeaderName::from_static("permissions-policy"))
        .or_insert_with(|| {
            HeaderValue::from_static(
                "geolocation=(), microphone=(self), camera=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()",
            )
        });
    headers.insert(
        HeaderName::from_static("x-teia-edge"),
        HeaderValue::from_static("rust"),
    );
    resp
}

#[tokio::main]
async fn main() {
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "teia_rust_gateway=info,tower_http=info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let cfg = AppConfig::from_env();
    tracing::info!(
        "Iniciando T.E.I.A Rust Gateway na porta {} (upstream Django: {}, SQLite: {})",
        cfg.port,
        cfg.django_upstream_url,
        cfg.sqlite_path
    );

    let sqlite_url = format!("sqlite://{}", cfg.sqlite_path);
    let connect_opts = SqliteConnectOptions::from_str(&sqlite_url)
        .expect("SQLITE_PATH invalido")
        .create_if_missing(false)
        .journal_mode(SqliteJournalMode::Wal)
        .synchronous(SqliteSynchronous::Normal)
        .busy_timeout(Duration::from_secs(15))
        .pragma("temp_store", "MEMORY")
        .pragma("cache_size", "-16000")
        .pragma("mmap_size", "67108864");

    let db = SqlitePoolOptions::new()
        .max_connections(16)
        .acquire_timeout(Duration::from_secs(10))
        .connect_with(connect_opts)
        .await
        .expect("Falha ao conectar no SQLite compartilhado");

    let bncc = BnccIndex::load_from_dir(&cfg.bncc_dir);
    tracing::info!(
        "Indice oficial da BNCC carregado em memoria: {} habilidades",
        bncc.len()
    );

    let http_gpu = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(cfg.voice_api_connect_timeout_secs.min(5)))
        .pool_max_idle_per_host(8)
        .build()
        .expect("Falha ao inicializar cliente HTTP GPU");

    let http_proxy = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(180))
        .pool_max_idle_per_host(32)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .expect("Falha ao inicializar cliente HTTP Proxy");

    let allowed_origins: Vec<HeaderValue> = cfg
        .cors_allowed_origins
        .iter()
        .filter_map(|o| HeaderValue::from_str(o).ok())
        .collect();

    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::list(allowed_origins))
        .allow_credentials(true)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([
            header::AUTHORIZATION,
            header::CONTENT_TYPE,
            header::ACCEPT,
            header::ORIGIN,
            HeaderName::from_static("x-csrftoken"),
            HeaderName::from_static("x-requested-with"),
        ]);

    let port = cfg.port;
    let state = Arc::new(AppState {
        config: cfg,
        db,
        bncc,
        http_gpu,
        http_proxy,
        voice_status_cache: RwLock::new(None),
        rate_limiter: EdgeRateLimiter::new(),
    });

    // Rotas nativas em Rust (alta velocidade, assincronas, Brotli/Gzip)
    // Tudo o mais cai automaticamente no fallback transparente -> Django!
    let app = Router::new()
        // Saúde, Política Pública e Opções de Cadastro
        .route("/api/health/", get(read_api::health_check))
        .route("/api/public/retention-policy/", get(read_api::public_retention_policy))
        .route("/api/register-options/", get(user_prod::register_options))
        // Perfil, Sessão e Onboarding (GET + PUT/avatar com limpeza EXIF 100% em Rust!)
        .route(
            "/api/user/me/",
            get(user_prod::get_user_me).put(uploads::update_user_profile),
        )
        .route("/api/user/account-status/", get(user_prod::get_account_status))
        .route("/api/user/onboarding-complete/", post(user_prod::complete_onboarding))
        // Voz & IA Assíncrona (zero travamento de workers!)
        .route("/api/production/voice-status/", get(voice_ai::voice_status))
        .route("/api/production/transcribe-audio/", post(voice_ai::transcribe_audio))
        .route("/api/production/voice-extract/", post(voice_ai::voice_extract))
        .route("/api/production/gerar-plano-qwen/", post(voice_ai::gerar_plano_qwen))
        .route("/api/production/auto-catalog-ai/", post(voice_ai::auto_catalog_ai))
        // Feed, Produções (leitura, uploads seguros com EXIF strip e ações rápidas) & Ranking
        .route("/api/public/feed/", get(read_api::public_feed))
        .route("/api/production/create/", post(uploads::create_production))
        .route("/api/production/list/", get(read_api::list_my_productions))
        .route(
            "/api/production/:pk/",
            get(read_api::get_production_details)
                .post(proxy::proxy_to_django)
                .put(proxy::proxy_to_django)
                .patch(proxy::proxy_to_django)
                .delete(proxy::proxy_to_django),
        )
        .route("/api/production/:pk/update/", put(uploads::update_production))
        .route("/api/production/:pk/like/", post(read_api::toggle_like_production))
        .route("/api/production/:pk/favorite/", post(read_api::toggle_favorite_production))
        .route("/api/production/:pk/toggle-author/", put(user_prod::toggle_author_visibility))
        .route("/api/production/:pk/delete/", delete(user_prod::delete_draft_production))
        .route("/api/production/:pk/duplicate/", post(user_prod::duplicate_production))
        .route("/api/ranking/", get(read_api::ranking_gamificacao))
        // Revisão Duplo-Cega completa em Rust (+ e-mail assíncrono via Django)
        .route("/api/production/review-list/", get(review::list_review_queue))
        .route("/api/production/history/", get(review::review_history))
        .route("/api/production/:pk/review/", post(review::submit_review))
        // Notificações (alta frequência)
        .route("/api/notificacoes/", get(read_api::list_notifications))
        .route("/api/notificacoes/ler/", post(read_api::mark_notifications_read))
        .route("/api/notificacoes/:pk/ler/", post(read_api::mark_single_notification_read))
        .route("/api/notificacoes/limpar/", delete(read_api::clear_read_notifications))
        // Fórum 100% em Rust (leitura + criação com anexo seguro + comentário/resolução/exclusão)
        .route(
            "/api/forum/topicos/",
            get(read_api::list_forum_topics).post(uploads::create_forum_topic),
        )
        .route(
            "/api/forum/topicos/:pk/",
            get(read_api::get_forum_topic_detail)
                .post(forum_write::post_forum_comment)
                .put(forum_write::resolve_forum_topic)
                .delete(forum_write::delete_forum_topic),
        )
        // Leituras rápidas do Painel Admin + Dashboard de Impacto Pedagógico em Rust
        .route("/api/admin/pending-users/", get(admin_read::list_pending_users))
        .route("/api/admin/users/", get(admin_read::admin_list_users))
        .route("/api/admin/productions/", get(admin_read::admin_list_productions))
        .route("/api/admin/forum/", get(admin_read::admin_list_forum))
        .route(
            "/api/admin/gamificacao/",
            get(admin_read::admin_get_gamificacao).post(proxy::proxy_to_django),
        )
        .route(
            "/api/admin/diario/",
            get(admin_read::admin_list_diario).post(proxy::proxy_to_django),
        )
        .route(
            "/api/admin/configuracoes/",
            get(admin_read::admin_get_configuracoes).post(proxy::proxy_to_django),
        )
        .route("/api/admin/impact/overview/", get(admin_read::admin_impact_overview))
        // Curadoria do Ranking (Hall da Fama) 100% em Rust
        .route("/api/admin/ranking/", get(ranking_admin::admin_get_ranking))
        .route("/api/admin/ranking/action/", post(ranking_admin::admin_ranking_action))
        // Motor Determinístico MAS & Telemetria Real (Superusuário)
        .route("/api/mas/telemetry/", get(mas_validator::mas_telemetry_endpoint))
        .route("/api/mas/acl/validate/", post(mas_validator::validate_acl_endpoint))
        .route("/api/mas/bncc/verify/", post(mas_validator::verify_bncc_endpoint))
        // Todas as demais rotas (Auth, Escritas Admin, LGPD, PDF, Backup...) -> Proxy Django transparente
        .fallback(proxy::proxy_to_django)
        .layer(DefaultBodyLimit::max(30 * 1024 * 1024))
        .layer(middleware::from_fn_with_state(
            Arc::clone(&state),
            rate_limit::edge_rate_limit_middleware,
        ))
        .layer(middleware::from_fn(security_headers_middleware))
        // Compressao Brotli + Gzip nativa em TODAS as respostas (otimo para internet fraca!)
        .layer(CompressionLayer::new().br(true).gzip(true))
        .layer(cors)
        .with_state(state);

    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("Falha ao abrir porta TCP");
    tracing::info!("T.E.I.A Rust Gateway pronto em http://{}", addr);

    axum::serve(listener, app)
        .await
        .expect("Erro no servidor HTTP Axum");
}
