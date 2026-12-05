use std::time::Duration;

use serde_json::{json, Value};

use crate::AppState;

pub struct LlmResult {
    pub content: String,
    pub backend: &'static str,
    pub model: String,
}

/// Tenta primeiro o Ollama na RTX 3050 remota (via voice-worker autenticado)
/// e cai automaticamente para o Ollama CPU local do servidor se o PC Windows estiver offline.
pub async fn chat_completion_gpu_first(
    state: &AppState,
    messages: Value,
    temperature: f32,
    num_predict: u32,
    num_ctx: u32,
) -> Result<LlmResult, String> {
    let remote_model = if !state.config.remote_gpu_llm_model.is_empty() {
        state.config.remote_gpu_llm_model.clone()
    } else {
        state.config.local_llm_model.clone()
    };

    // 1. Tentativa primaria: RTX 3050 remota (connect timeout curto 3s)
    if state.config.remote_gpu_llm_enabled
        && !state.config.voice_api_url.is_empty()
        && !state.config.voice_api_key.is_empty()
    {
        let payload = json!({
            "model": remote_model,
            "messages": messages,
            "temperature": temperature,
            "stream": false,
            "response_format": { "type": "json_object" },
            "keep_alive": -1,
            "options": {
                "num_ctx": num_ctx,
                "num_predict": num_predict
            }
        });

        let url = format!("{}/v1/chat/completions", state.config.voice_api_url);
        let resp = state
            .http_gpu
            .post(&url)
            .bearer_auth(&state.config.voice_api_key)
            .timeout(Duration::from_secs(45))
            .json(&payload)
            .send()
            .await;

        if let Ok(r) = resp {
            if r.status().is_success() {
                if let Ok(body) = r.json::<Value>().await {
                    if let Some(content) = body
                        .pointer("/choices/0/message/content")
                        .and_then(|v| v.as_str())
                    {
                        return Ok(LlmResult {
                            content: content.trim().to_string(),
                            backend: "gpu_remota",
                            model: remote_model,
                        });
                    }
                }
            }
        }
        tracing::info!("GPU remota indisponivel para LLM; acionando fallback Ollama do servidor.");
    }

    // 2. Fallback automatico: Ollama CPU no servidor local
    let local_model = state.config.local_llm_model.clone();
    let payload = json!({
        "model": local_model,
        "messages": messages,
        "temperature": temperature,
        "stream": false,
        "response_format": { "type": "json_object" },
        "keep_alive": -1,
        "options": {
            "num_ctx": num_ctx,
            "num_predict": num_predict
        }
    });

    let local_url = format!("{}/chat/completions", state.config.local_llm_url);
    let resp = state
        .http_proxy
        .post(&local_url)
        .timeout(Duration::from_secs(160))
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Falha ao conectar ao Ollama local: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Ollama local retornou HTTP {}", resp.status()));
    }

    let body = resp
        .json::<Value>()
        .await
        .map_err(|e| format!("Resposta JSON invalida do Ollama local: {}", e))?;

    let content = body
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Resposta do Ollama sem conteudo.".to_string())?;

    Ok(LlmResult {
        content: content.trim().to_string(),
        backend: "servidor_local",
        model: local_model,
    })
}
