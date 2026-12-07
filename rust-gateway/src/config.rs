use std::env;
use sha2::{Digest, Sha256};

#[derive(Clone, Debug)]
pub struct AppConfig {
    pub port: u16,
    pub secret_key: String,
    pub internal_secret: String,
    pub sqlite_path: String,
    pub django_upstream_url: String,
    pub frontend_url: String,
    pub cors_allowed_origins: Vec<String>,
    pub voice_api_url: String,
    pub voice_api_key: String,
    pub voice_api_connect_timeout_secs: u64,
    pub voice_api_timeout_secs: u64,
    pub voice_max_audio_mb: usize,
    pub remote_gpu_llm_enabled: bool,
    pub remote_gpu_llm_model: String,
    pub local_llm_url: String,
    pub local_llm_model: String,
    pub bncc_dir: String,
    pub media_dir: String,
    pub llm_provider: String,
    pub gemini_configured: bool,
    pub ollama_url: String,
    pub email_host: String,
    pub email_host_user: String,
    pub email_port: u16,
    pub gdrive_folder_id: String,
    pub gdrive_token_file: String,
}

fn clean_env(key: &str, default: &str) -> String {
    env::var(key)
        .unwrap_or_else(|_| default.to_string())
        .trim()
        .trim_matches('"')
        .trim_matches('\'')
        .to_string()
}

impl AppConfig {
    pub fn from_env() -> Self {
        let port = clean_env("PORT", "8000").parse::<u16>().unwrap_or(8000);
        let secret_key = clean_env("SECRET_KEY", "");
        let mut hasher = Sha256::new();
        hasher.update(format!("teia-internal:{}", secret_key).as_bytes());
        let internal_secret = hex::encode(hasher.finalize());

        let sqlite_path = clean_env("SQLITE_PATH", "/app/database/db.sqlite3");
        let django_upstream_url = clean_env("DJANGO_UPSTREAM_URL", "http://teia-backend:8000")
            .trim_end_matches('/')
            .to_string();
        let frontend_url = clean_env("FRONTEND_URL", "https://teia.cic.unb.br")
            .trim_end_matches('/')
            .to_string();

        let cors_raw = clean_env(
            "CORS_ALLOWED_ORIGINS",
            "https://teia.cic.unb.br,http://localhost:5173,http://127.0.0.1:5173",
        );
        let cors_allowed_origins = cors_raw
            .split(',')
            .map(|s| s.trim().trim_end_matches('/').to_string())
            .filter(|s| !s.is_empty())
            .collect();

        let voice_api_url = clean_env("VOICE_API_URL", "").trim_end_matches('/').to_string();
        let voice_api_key = clean_env("VOICE_API_KEY", "");
        let voice_api_connect_timeout_secs = clean_env("VOICE_API_CONNECT_TIMEOUT", "5")
            .parse::<u64>()
            .unwrap_or(5);
        let voice_api_timeout_secs = clean_env("VOICE_API_TIMEOUT", "45")
            .parse::<u64>()
            .unwrap_or(45);
        let voice_max_audio_mb = clean_env("VOICE_MAX_AUDIO_MB", "20")
            .parse::<usize>()
            .unwrap_or(20)
            .max(1);

        let remote_gpu_llm_enabled = matches!(
            clean_env("REMOTE_GPU_LLM_ENABLED", "True").to_lowercase().as_str(),
            "true" | "1" | "yes"
        );
        let remote_gpu_llm_model = clean_env("REMOTE_GPU_LLM_MODEL", "");
        let local_llm_url = clean_env("LOCAL_LLM_URL", "http://host.docker.internal:11434/v1")
            .trim_end_matches('/')
            .to_string();
        let local_llm_model = clean_env("LOCAL_LLM_MODEL", "qwen2.5:7b");
        let bncc_dir = clean_env("BNCC_DIR", "/app/bncc_fatiada");
        let media_dir = clean_env("MEDIA_DIR", "/app/media");
        let llm_provider = clean_env("LLM_PROVIDER", "local").to_lowercase();
        let gemini_configured = !clean_env("GEMINI_API_KEY", "").is_empty();
        let raw_ollama = clean_env("OLLAMA_URL", "http://host.docker.internal:11434");
        let ollama_url = if raw_ollama.ends_with("/api/chat") {
            raw_ollama
        } else {
            format!("{}/api/chat", raw_ollama.trim_end_matches('/'))
        };
        let email_host = clean_env("EMAIL_HOST", "");
        let email_host_user = clean_env("EMAIL_HOST_USER", "");
        let email_port = clean_env("EMAIL_PORT", "587").parse::<u16>().unwrap_or(587);
        let gdrive_folder_id = clean_env("GDRIVE_FOLDER_ID", "");
        let gdrive_token_file = clean_env("GDRIVE_TOKEN_FILE", "/app/secrets/gdrive_token.json");

        Self {
            port,
            secret_key,
            internal_secret,
            sqlite_path,
            django_upstream_url,
            frontend_url,
            cors_allowed_origins,
            voice_api_url,
            voice_api_key,
            voice_api_connect_timeout_secs,
            voice_api_timeout_secs,
            voice_max_audio_mb,
            remote_gpu_llm_enabled,
            remote_gpu_llm_model,
            local_llm_url,
            local_llm_model,
            bncc_dir,
            media_dir,
            llm_provider,
            gemini_configured,
            ollama_url,
            email_host,
            email_host_user,
            email_port,
            gdrive_folder_id,
            gdrive_token_file,
        }
    }
}
