use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::{
    extract::{Multipart, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use once_cell::sync::Lazy;
use regex::Regex;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{
    auth::{AuthUser, SuperuserAuth},
    bncc::{extract_bncc_codes, BnccIndex},
    llm::chat_completion_gpu_first,
    AppState,
};

const NIVEIS_VALIDOS: &[&str] = &[
    "Fundamental 1",
    "Fundamental 2",
    "Ensino Médio",
    "Ensino Superior",
];

const CATEGORIAS_VALIDAS: &[&str] = &[
    "Plano de Aula",
    "Sequência Didática",
    "Rubrica de Avaliação",
    "Texto de Apoio",
    "Slide / Apresentação",
    "Lista de Exercícios",
    "Quiz / Questões",
    "Imagens / Vídeos",
    "Estudo de Caso",
    "Simulação / Roleplay",
    "Prompt para Alunos",
];

const RECURSOS_PADRAO: &[&str] = &[
    "Projetor",
    "Internet / Wi-Fi",
    "Celulares (BYOD)",
    "Laboratório de Informática",
    "Tablets",
    "Quadro Branco",
    "IA Generativa",
    "Jogos",
    "Livro Didático",
];

const ALLOWED_AUDIO_EXTS: &[&str] = &[
    ".webm", ".ogg", ".oga", ".mp4", ".m4a", ".wav", ".mp3", ".mpeg", ".flac",
];

static JSON_OBJECT_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?s)\{.*\}").unwrap());

#[derive(Deserialize)]
pub struct RefreshQuery {
    pub refresh: Option<String>,
}

/// GET /api/production/voice-status/ (Superusuário)
pub async fn voice_status(
    _admin: SuperuserAuth,
    State(state): State<Arc<AppState>>,
    Query(q): Query<RefreshQuery>,
) -> Response {
    let force_refresh = matches!(
        q.refresh.as_deref().map(|s| s.trim().to_lowercase()).as_deref(),
        Some("1" | "true" | "yes")
    );

    if state.config.voice_api_url.is_empty() || state.config.voice_api_key.is_empty() {
        return (
            StatusCode::OK,
            Json(json!({
                "configured": false,
                "online": false,
                "model": null,
                "device": null,
                "llm_online": false,
                "llm_model": null,
                "max_audio_mb": state.config.voice_max_audio_mb,
                "detail": "Worker de voz ainda não configurado no servidor (.env)."
            })),
        )
            .into_response();
    }

    if !force_refresh {
        let guard = state.voice_status_cache.read().await;
        if let Some((cached_at, ref cached_val)) = *guard {
            if cached_at.elapsed() < Duration::from_secs(20) {
                return (StatusCode::OK, Json(cached_val.clone())).into_response();
            }
        }
    }

    let url = format!("{}/health", state.config.voice_api_url);
    let result = match state
        .http_gpu
        .get(&url)
        .bearer_auth(&state.config.voice_api_key)
        .timeout(Duration::from_secs(4))
        .send()
        .await
    {
        Ok(resp) if resp.status().is_success() => {
            let payload = resp.json::<Value>().await.unwrap_or_else(|_| json!({}));
            let ready = payload
                .get("ready")
                .and_then(|v| v.as_bool())
                .unwrap_or_else(|| payload.get("status").and_then(|v| v.as_str()) == Some("ok"));
            let llm_online = payload
                .get("llm_online")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let detail = if ready && llm_online {
                "Voz GPU + LLM GPU prontos."
            } else if ready {
                "Voz GPU pronta (LLM usando servidor de fallback)."
            } else {
                "Modelo de voz ainda carregando na GPU."
            };
            json!({
                "configured": true,
                "online": ready,
                "model": payload.get("model").cloned().unwrap_or(Value::Null),
                "device": payload.get("device").cloned().unwrap_or(Value::Null),
                "compute_type": payload.get("compute_type").cloned().unwrap_or(Value::Null),
                "llm_online": llm_online,
                "llm_model": payload.get("llm_model").cloned().unwrap_or(Value::Null),
                "max_audio_mb": state.config.voice_max_audio_mb,
                "detail": detail
            })
        }
        Ok(resp) if resp.status() == StatusCode::UNAUTHORIZED || resp.status() == StatusCode::FORBIDDEN => {
            json!({
                "configured": true,
                "online": false,
                "model": null,
                "device": null,
                "llm_online": false,
                "llm_model": null,
                "max_audio_mb": state.config.voice_max_audio_mb,
                "detail": "Falha de autenticação com o worker de voz (verifique VOICE_API_KEY)."
            })
        }
        _ => json!({
            "configured": true,
            "online": false,
            "model": null,
            "device": null,
            "llm_online": false,
            "llm_model": null,
            "max_audio_mb": state.config.voice_max_audio_mb,
            "detail": "PC de transcrição em GPU está offline ou inacessível no momento."
        }),
    };

    {
        let mut guard = state.voice_status_cache.write().await;
        *guard = Some((Instant::now(), result.clone()));
    }

    (StatusCode::OK, Json(result)).into_response()
}

/// POST /api/production/transcribe-audio/ (Superusuário — streaming assíncrono em memória)
pub async fn transcribe_audio(
    _admin: SuperuserAuth,
    State(state): State<Arc<AppState>>,
    mut multipart: Multipart,
) -> Response {
    if state.config.voice_api_url.is_empty() || state.config.voice_api_key.is_empty() {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({
                "erro": "Serviço de transcrição por voz ainda não está configurado no servidor.",
                "offline": true
            })),
        )
            .into_response();
    }

    let max_bytes = state.config.voice_max_audio_mb * 1024 * 1024;
    let mut audio_bytes: Option<Vec<u8>> = None;
    let mut filename = "gravacao.webm".to_string();
    let mut content_type = "audio/webm".to_string();
    let mut language = "pt".to_string();
    let mut prompt = String::new();

    while let Ok(Some(field)) = multipart.next_field().await {
        let name = field.name().unwrap_or("").to_string();
        if name == "audio" || name == "file" {
            if let Some(fname) = field.file_name() {
                let base = std::path::Path::new(fname)
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("gravacao.webm")
                    .trim();
                if !base.is_empty() {
                    filename = base.to_string();
                }
            }
            if let Some(ct) = field.content_type() {
                content_type = ct.split(';').next().unwrap_or("audio/webm").trim().to_lowercase();
            }
            match field.bytes().await {
                Ok(bytes) => {
                    if bytes.len() > max_bytes {
                        return (
                            StatusCode::BAD_REQUEST,
                            Json(json!({
                                "erro": format!("O áudio excede o limite máximo de {} MB.", state.config.voice_max_audio_mb)
                            })),
                        )
                            .into_response();
                    }
                    audio_bytes = Some(bytes.to_vec());
                }
                Err(_) => {
                    return (
                        StatusCode::BAD_REQUEST,
                        Json(json!({ "erro": "Falha ao ler arquivo de áudio enviado." })),
                    )
                        .into_response();
                }
            }
        } else if name == "language" {
            if let Ok(txt) = field.text().await {
                let clean = txt.trim();
                if !clean.is_empty() {
                    language = clean.chars().take(10).collect();
                }
            }
        } else if name == "prompt" {
            if let Ok(txt) = field.text().await {
                prompt = txt.trim().chars().take(1000).collect();
            }
        }
    }

    let Some(bytes) = audio_bytes else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "erro": "Nenhum arquivo de áudio foi enviado." })),
        )
            .into_response();
    };

    if bytes.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "erro": "O áudio gravado está vazio. Tente falar novamente." })),
        )
            .into_response();
    }

    let lower_name = filename.to_lowercase();
    let ext_ok = ALLOWED_AUDIO_EXTS.iter().any(|ext| lower_name.ends_with(ext));
    let mime_ok = content_type.starts_with("audio/")
        || matches!(content_type.as_str(), "video/webm" | "video/mp4" | "application/ogg");
    if !ext_ok && !mime_ok {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "erro": "Arquivo inválido. Envie apenas áudio (webm, ogg, mp4, m4a, wav ou mp3)." })),
        )
            .into_response();
    }

    let part = match reqwest::multipart::Part::bytes(bytes)
        .file_name(filename)
        .mime_str(&content_type)
    {
        Ok(p) => p,
        Err(_) => reqwest::multipart::Part::bytes(Vec::new()),
    };

    let mut form = reqwest::multipart::Form::new()
        .part("file", part)
        .text("language", language.clone());
    if !prompt.is_empty() {
        form = form.text("prompt", prompt);
    }

    let url = format!("{}/v1/audio/transcriptions", state.config.voice_api_url);
    let resp = state
        .http_gpu
        .post(&url)
        .bearer_auth(&state.config.voice_api_key)
        .timeout(Duration::from_secs(state.config.voice_api_timeout_secs))
        .multipart(form)
        .send()
        .await;

    match resp {
        Ok(r) if r.status().is_success() => match r.json::<Value>().await {
            Ok(payload) => (
                StatusCode::OK,
                Json(json!({
                    "text": payload.get("text").and_then(|v| v.as_str()).unwrap_or("").trim(),
                    "language": payload.get("language").and_then(|v| v.as_str()).unwrap_or(&language),
                    "duration_seconds": payload.get("duration_seconds").and_then(|v| v.as_f64()).unwrap_or(0.0),
                    "processing_seconds": payload.get("processing_seconds").and_then(|v| v.as_f64()).unwrap_or(0.0),
                    "model": payload.get("model").and_then(|v| v.as_str()).unwrap_or("whisper")
                })),
            )
                .into_response(),
            Err(_) => (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "erro": "Resposta inválida do serviço de voz." })),
            )
                .into_response(),
        },
        Ok(r) if r.status() == StatusCode::PAYLOAD_TOO_LARGE => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "erro": "O áudio excede o tamanho máximo aceito pelo worker de voz." })),
        )
            .into_response(),
        Ok(r) if r.status() == StatusCode::SERVICE_UNAVAILABLE || r.status() == StatusCode::UNAUTHORIZED || r.status() == StatusCode::FORBIDDEN => {
            *state.voice_status_cache.write().await = None;
            (
                StatusCode::SERVICE_UNAVAILABLE,
                Json(json!({ "erro": "Serviço de voz em GPU temporariamente indisponível.", "offline": true })),
            )
                .into_response()
        }
        Ok(r) => {
            let detail = r
                .json::<Value>()
                .await
                .ok()
                .and_then(|v| v.get("detail").and_then(|d| d.as_str()).map(|s| s.to_string()))
                .unwrap_or_else(|| "Não foi possível transcrever o áudio enviado.".to_string());
            (StatusCode::BAD_GATEWAY, Json(json!({ "erro": detail }))).into_response()
        }
        Err(_) => {
            *state.voice_status_cache.write().await = None;
            (
                StatusCode::SERVICE_UNAVAILABLE,
                Json(json!({
                    "erro": "O computador de transcrição por voz está offline no momento.",
                    "offline": true
                })),
            )
                .into_response()
        }
    }
}

fn heuristic_extract(text: &str, bncc: &BnccIndex) -> Value {
    let lower = text.to_lowercase();

    let nivel = if Regex::new(r"\bensino\s+superior\b|\bfaculdade\b|\buniversidade\b|\bgradua[cç][aã]o\b")
        .unwrap()
        .is_match(&lower)
    {
        "Ensino Superior"
    } else if Regex::new(r"\bensino\s+m[eé]dio\b|\b[123][º°o]?\s*(?:ano\s+do\s+)?m[eé]dio\b")
        .unwrap()
        .is_match(&lower)
    {
        "Ensino Médio"
    } else if Regex::new(r"\bfundamental\s*(?:2|ii)\b|\b[6789][º°o]?\s*ano\b")
        .unwrap()
        .is_match(&lower)
    {
        "Fundamental 2"
    } else if Regex::new(r"\bfundamental\s*(?:1|i)\b|\b[12345][º°o]?\s*ano\b|\banos\s+iniciais\b")
        .unwrap()
        .is_match(&lower)
    {
        "Fundamental 1"
    } else {
        ""
    };

    let disc_rules: &[(&str, &str)] = &[
        ("Língua Portuguesa", r"\bportugu[eê]s\b|\bl[ií]ngua portuguesa\b|\breda[cç][aã]o\b|\bliteratura\b"),
        ("Matemática", r"\bmatem[aá]tica\b|\b[aá]lgebra\b|\bgeometria\b|\bfra[cç][oõ]es\b"),
        ("História", r"\bhist[oó]ria\b"),
        ("Geografia", r"\bgeografia\b"),
        ("Ciências", r"\bci[eê]ncias\b"),
        ("Biologia", r"\bbiologia\b"),
        ("Física", r"\bf[ií]sica\b"),
        ("Química", r"\bqu[ií]mica\b"),
        ("Computação", r"\bcomputa[cç][aã]o\b|\bprograma[cç][aã]o\b|\bpensamento computacional\b|\brob[oó]tica\b"),
        ("Inglês", r"\bingl[eê]s\b|\bl[ií]ngua inglesa\b"),
        ("Arte", r"\barte(?:s)?\b"),
        ("Educação Física", r"\beduca[cç][aã]o f[ií]sica\b"),
        ("Filosofia", r"\bfilosofia\b"),
        ("Sociologia", r"\bsociologia\b"),
    ];
    let mut disciplina = "";
    for (label, pat) in disc_rules {
        if Regex::new(pat).unwrap().is_match(&lower) {
            disciplina = label;
            break;
        }
    }

    let categoria = if Regex::new(r"\bsequ[eê]ncia\s+did[aá]tica\b").unwrap().is_match(&lower) {
        "Sequência Didática"
    } else if Regex::new(r"\br[uú]brica\b").unwrap().is_match(&lower) {
        "Rubrica de Avaliação"
    } else if Regex::new(r"\bquiz\b|\bquest[oõ]es\b").unwrap().is_match(&lower) {
        "Quiz / Questões"
    } else if Regex::new(r"\blista\s+de\s+exerc[ií]cios\b|\bexerc[ií]cios\b").unwrap().is_match(&lower) {
        "Lista de Exercícios"
    } else if Regex::new(r"\bsimula[cç][aã]o\b|\broleplay\b|\bjogo\s+de\s+pap[eé]is\b").unwrap().is_match(&lower) {
        "Simulação / Roleplay"
    } else if Regex::new(r"\bestudo\s+de\s+caso\b").unwrap().is_match(&lower) {
        "Estudo de Caso"
    } else if Regex::new(r"\bslide(?:s)?\b|\bapresenta[cç][aã]o\b").unwrap().is_match(&lower) {
        "Slide / Apresentação"
    } else if Regex::new(r"\btexto\s+de\s+apoio\b").unwrap().is_match(&lower) {
        "Texto de Apoio"
    } else if Regex::new(r"\bprompt(?:s)?\s+para\s+alunos\b").unwrap().is_match(&lower) {
        "Prompt para Alunos"
    } else {
        "Plano de Aula"
    };

    let ia_rules: &[(&str, &str)] = &[
        ("ChatGPT", r"\bchat\s*gpt\b|\bgpt[-\s]?[345]\b"),
        ("Gemini", r"\bgemini\b"),
        ("Claude", r"\bclaude\b"),
        ("Copilot", r"\bcopilot\b"),
        ("Canva IA", r"\bcanva\b"),
        ("Perplexity", r"\bperplexity\b"),
        ("NotebookLM", r"\bnotebook\s*lm\b"),
        ("Midjourney", r"\bmidjourney\b"),
        ("Gamma", r"\bgamma\b"),
        ("Kahoot", r"\bkahoot\b"),
    ];
    let modelos: Vec<&str> = ia_rules
        .iter()
        .filter(|(_, pat)| Regex::new(pat).unwrap().is_match(&lower))
        .map(|(n, _)| *n)
        .collect();

    let dur_re1 = Regex::new(r"\b(\d+\s*(?:aulas?|encontros?|horas?|minutos?|min)\b(?:\s*de\s*\d+\s*(?:minutos?|min|horas?))?)").unwrap();
    let dur_re2 = Regex::new(r"\b((?:uma|duas|tr[eê]s|quatro|cinco)\s+(?:aulas?|encontros?|horas?)(?:\s+de\s+\d+\s*(?:minutos?|min))?)").unwrap();
    let duracao = dur_re1
        .captures(&lower)
        .or_else(|| dur_re2.captures(&lower))
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().trim().to_string())
        .unwrap_or_default();

    let rec_rules: &[(&str, &str)] = &[
        ("Projetor", r"\bprojetor\b|\bdatashow\b|\bdata\s*show\b|\bslides?\b"),
        ("Internet / Wi-Fi", r"\binternet\b|\bwi-?fi\b|\bonline\b"),
        ("Celulares (BYOD)", r"\bcelular(?:es)?\b|\bsmartphone(?:s)?\b|\bbyod\b"),
        ("Laboratório de Informática", r"\blaborat[oó]rio\b|\bcomputador(?:es)?\b|\bnotebook(?:s)?\b|\bchromebook(?:s)?\b"),
        ("Tablets", r"\btablet(?:s)?\b|\bipad(?:s)?\b"),
        ("Quadro Branco", r"\bquadro\b|\blousa\b"),
        ("IA Generativa", r"\bia\b|\bintelig[eê]ncia artificial\b|\bchat\s*gpt\b|\bgemini\b|\bclaude\b|\bcopilot\b"),
        ("Jogos", r"\bjogo(?:s)?\b|\bgamifica[cç][aã]o\b|\bquiz\b|\bkahoot\b"),
        ("Livro Didático", r"\blivro(?:s)?\s+did[aá]tico(?:s)?\b|\bapostila\b"),
    ];
    let recursos: Vec<String> = rec_rules
        .iter()
        .filter(|(_, pat)| Regex::new(pat).unwrap().is_match(&lower))
        .map(|(n, _)| n.to_string())
        .collect();

    let codes = extract_bncc_codes(text);
    let mut bncc_list = Vec::new();
    let mut bncc_comp = Vec::new();
    for code in codes {
        let formatted = match bncc.lookup(&code) {
            Some(s) => format!("{} - {}", s.codigo, s.descricao),
            None => code.clone(),
        };
        if code.len() >= 6 && &code[4..6] == "CO" {
            bncc_comp.push(formatted);
        } else {
            bncc_list.push(formatted);
        }
    }

    json!({
        "titulo": "",
        "disciplina": disciplina,
        "nivel": nivel,
        "categoria": categoria,
        "modelo_ia": modelos.join(", "),
        "duracao": duracao,
        "metodologia": "",
        "recursos": recursos,
        "bncc": bncc_list.join("\n\n"),
        "bncc_computacao": bncc_comp.join("\n\n"),
        "experiencia": text.trim(),
        "resultados": "",
        "prompts_ia": ""
    })
}

fn extract_json_object(raw: &str) -> Result<Value, String> {
    let cleaned = raw
        .trim()
        .trim_start_matches("```json")
        .trim_start_matches("```")
        .trim_end_matches("```")
        .trim();
    let candidate = JSON_OBJECT_RE
        .find(cleaned)
        .map(|m| m.as_str())
        .unwrap_or(cleaned);
    let parsed: Value = serde_json::from_str(candidate).map_err(|e| e.to_string())?;
    if !parsed.is_object() {
        return Err("JSON não é objeto.".to_string());
    }
    Ok(parsed)
}

#[derive(Deserialize)]
pub struct VoiceExtractPayload {
    pub transcript: Option<String>,
    pub current_fields: Option<Value>,
}

/// POST /api/production/voice-extract/ (Superusuário — Rust + BNCC em 0.05ms + GPU-first)
pub async fn voice_extract(
    _admin: SuperuserAuth,
    State(state): State<Arc<AppState>>,
    Json(payload): Json<VoiceExtractPayload>,
) -> Response {
    let started = Instant::now();
    let clean_text = payload.transcript.unwrap_or_default().trim().to_string();
    if clean_text.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "erro": "A transcrição está vazia. Fale sobre sua aula antes de extrair os campos." })),
        )
            .into_response();
    }

    let mut heuristic = heuristic_extract(&clean_text, &state.bncc);
    let explicit_codes = extract_bncc_codes(&clean_text);

    let hint_disc = heuristic["disciplina"]
        .as_str()
        .filter(|s| !s.is_empty())
        .or_else(|| {
            payload
                .current_fields
                .as_ref()
                .and_then(|cf| cf.get("disciplina"))
                .and_then(|v| v.as_str())
        })
        .unwrap_or("");
    let hint_nivel = heuristic["nivel"]
        .as_str()
        .filter(|s| !s.is_empty())
        .or_else(|| {
            payload
                .current_fields
                .as_ref()
                .and_then(|cf| cf.get("nivel"))
                .and_then(|v| v.as_str())
        })
        .unwrap_or("");

    let candidates = state.bncc.search(&clean_text, hint_disc, hint_nivel, 6);
    let bncc_block = if !candidates.is_empty() {
        let lines: Vec<String> = candidates
            .iter()
            .map(|c| format!("- {}: {}", c.codigo, c.descricao))
            .collect();
        format!(
            "\nHABILIDADES OFICIAIS DA BNCC (escolha APENAS códigos desta lista que façam sentido para o relato):\n{}\n",
            lines.join("\n")
        )
    } else {
        String::new()
    };

    let existing_hint = payload
        .current_fields
        .as_ref()
        .and_then(|cf| cf.as_object())
        .map(|obj| {
            let mut filtered = serde_json::Map::new();
            for key in [
                "titulo", "disciplina", "nivel", "categoria", "modelo_ia",
                "duracao", "metodologia", "bncc", "bncc_computacao",
            ] {
                if let Some(v) = obj.get(key) {
                    let is_empty = v.is_null()
                        || v.as_str().map(|s| s.trim().is_empty()).unwrap_or(false)
                        || v.as_array().map(|a| a.is_empty()).unwrap_or(false);
                    if !is_empty {
                        filtered.insert(key.to_string(), v.clone());
                    }
                }
            }
            if filtered.is_empty() {
                String::new()
            } else {
                format!(
                    "\nCAMPOS JÁ PREENCHIDOS (mantenha ou atualize conforme a nova fala):\n{}\n",
                    Value::Object(filtered)
                )
            }
        })
        .unwrap_or_default();

    let system_prompt = "Você organiza relatos falados de professores na plataforma T.E.I.A (UnB). Seja 100% fiel ao que o professor falou, sem inventar etapas inexistentes. Responda APENAS JSON válido, conciso e bem redigido em português.";

    let user_prompt = format!(
        r#"Relato falado do professor:
"""{clean_text}"""
{existing_hint}{bncc_block}
Retorne JSON estrito com estas chaves:
{{
  "titulo": "Título claro e curto sobre a prática relatada",
  "disciplina": "Disciplina principal (ex: História, Matemática, Ciências, Língua Portuguesa, Computação, Biologia, Física, Química, Geografia, Arte, Educação Física, Inglês, Filosofia, Sociologia ou Geral)",
  "nivel": "Um entre: {niveis} (ou vazio se não mencionado)",
  "categoria": "Um entre: {categorias}",
  "modelo_ia": "Ferramenta(s) de IA citadas (ex: ChatGPT, Gemini, Claude) ou vazio",
  "duracao": "Duração citada (ex: 2 aulas de 50 minutos) ou vazio",
  "metodologia": "1 frase clara resumindo a abordagem pedagógica usada",
  "recursos": ["Apenas itens aplicáveis de: {recursos}"],
  "bncc": ["Apenas 1 a 3 códigos oficiais da lista acima, ex: EF06HI07"],
  "bncc_computacao": [],
  "experiencia": "Reescreva o relato em 1 a 3 parágrafos claros em texto corrido, preservando fielmente tudo que o professor contou",
  "resultados": "1 parágrafo claro com os resultados observados/esperados citados (ou vazio se não citou)",
  "prompts_ia": "Prompt(s) citados pelo professor (ou vazio se não citou)"
}}"#,
        niveis = NIVEIS_VALIDOS.join(", "),
        categorias = CATEGORIAS_VALIDAS.join(", "),
        recursos = RECURSOS_PADRAO.join(", "),
    );

    let messages = json!([
        { "role": "system", "content": system_prompt },
        { "role": "user", "content": user_prompt }
    ]);

    match chat_completion_gpu_first(&state, messages, 0.15, 850, 3072).await {
        Ok(llm_res) => match extract_json_object(&llm_res.content) {
            Ok(parsed) => {
                let get_str = |k: &str| {
                    parsed
                        .get(k)
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim()
                        .to_string()
                };

                let raw_nivel = get_str("nivel");
                let nivel = if NIVEIS_VALIDOS.contains(&raw_nivel.as_str()) {
                    raw_nivel
                } else {
                    heuristic["nivel"].as_str().unwrap_or("").to_string()
                };

                let raw_cat = get_str("categoria");
                let categoria = if CATEGORIAS_VALIDAS.contains(&raw_cat.as_str()) {
                    raw_cat
                } else {
                    heuristic["categoria"].as_str().unwrap_or("Plano de Aula").to_string()
                };

                let mut recursos: Vec<String> = parsed
                    .get("recursos")
                    .and_then(|v| v.as_array())
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|i| i.as_str().map(|s| s.trim().to_string()))
                            .filter(|s| !s.is_empty())
                            .collect()
                    })
                    .unwrap_or_default();
                if let Some(h_rec) = heuristic["recursos"].as_array() {
                    for item in h_rec {
                        if let Some(s) = item.as_str() {
                            if !recursos.iter().any(|x| x == s) {
                                recursos.push(s.to_string());
                            }
                        }
                    }
                }

                let experiencia = match parsed.get("experiencia") {
                    Some(Value::Array(arr)) => arr
                        .iter()
                        .filter_map(|p| p.as_str().map(|s| s.trim()))
                        .filter(|s| !s.is_empty())
                        .collect::<Vec<_>>()
                        .join("\n\n"),
                    Some(Value::String(s)) => s.trim().to_string(),
                    _ => String::new(),
                };

                let non_comp_explicit: Vec<String> = explicit_codes
                    .iter()
                    .filter(|c| !(c.len() >= 6 && &c[4..6] == "CO"))
                    .cloned()
                    .collect();
                let bncc_verified = state.bncc.verify_and_format(
                    parsed.get("bncc"),
                    &candidates,
                    &non_comp_explicit,
                    3,
                );
                let bncc_final = if !bncc_verified.is_empty() {
                    bncc_verified
                } else {
                    heuristic["bncc"].as_str().unwrap_or("").to_string()
                };

                let disciplina = {
                    let d = get_str("disciplina");
                    if d.is_empty() {
                        heuristic["disciplina"].as_str().unwrap_or("").to_string()
                    } else {
                        d
                    }
                };
                let modelo_ia = {
                    let m = get_str("modelo_ia");
                    if m.is_empty() {
                        heuristic["modelo_ia"].as_str().unwrap_or("").to_string()
                    } else {
                        m
                    }
                };
                let duracao = {
                    let d = get_str("duracao");
                    if d.is_empty() {
                        heuristic["duracao"].as_str().unwrap_or("").to_string()
                    } else {
                        d
                    }
                };

                let fields = json!({
                    "titulo": get_str("titulo"),
                    "disciplina": disciplina,
                    "nivel": nivel,
                    "categoria": categoria,
                    "modelo_ia": modelo_ia,
                    "duracao": duracao,
                    "metodologia": get_str("metodologia"),
                    "recursos": recursos,
                    "bncc": bncc_final,
                    "bncc_computacao": heuristic["bncc_computacao"],
                    "experiencia": if experiencia.is_empty() { clean_text } else { experiencia },
                    "resultados": get_str("resultados"),
                    "prompts_ia": get_str("prompts_ia")
                });

                return (
                    StatusCode::OK,
                    Json(json!({
                        "fields": fields,
                        "source": "llm",
                        "llm_backend": llm_res.backend,
                        "model": llm_res.model,
                        "processing_seconds": (started.elapsed().as_secs_f64() * 100.0).round() / 100.0
                    })),
                )
                    .into_response();
            }
            Err(e) => {
                tracing::warn!("Fallback heurístico (JSON inválido do LLM): {}", e);
            }
        },
        Err(e) => {
            tracing::warn!("Fallback heurístico na extração por voz: {}", e);
        }
    }

    if heuristic["bncc"].as_str().unwrap_or("").is_empty() && !candidates.is_empty() {
        let verified = state.bncc.verify_and_format(None, &candidates, &[], 2);
        heuristic["bncc"] = Value::String(verified);
    }

    (
        StatusCode::OK,
        Json(json!({
            "fields": heuristic,
            "source": "heuristic",
            "llm_backend": "heuristica",
            "model": "heuristica-local",
            "processing_seconds": (started.elapsed().as_secs_f64() * 100.0).round() / 100.0
        })),
    )
        .into_response()
}

#[derive(Deserialize)]
pub struct GerarPlanoPayload {
    pub prompt: Option<String>,
    pub etapa: Option<String>,
    pub materia: Option<String>,
    pub ano: Option<String>,
}

/// POST /api/production/gerar-plano-qwen/ (Autenticado — 100% assíncrono em Rust, GPU-first)
pub async fn gerar_plano_qwen(
    _user: AuthUser,
    State(state): State<Arc<AppState>>,
    Json(payload): Json<GerarPlanoPayload>,
) -> Response {
    let prompt_livre = payload.prompt.unwrap_or_default().trim().to_string();
    if prompt_livre.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "erro": "O prompt de busca não pode estar vazio." })),
        )
            .into_response();
    }

    let etapa = payload.etapa.unwrap_or_default().trim().to_string();
    let materia = payload.materia.unwrap_or_default().trim().to_string();
    let ano = payload.ano.unwrap_or_default().trim().to_string();

    let nivel_hint = if etapa.eq_ignore_ascii_case("medio") {
        "Ensino Médio"
    } else if etapa.eq_ignore_ascii_case("fundamental") {
        if ano.chars().any(|c| matches!(c, '6' | '7' | '8' | '9')) {
            "Fundamental 2"
        } else {
            "Fundamental 1"
        }
    } else {
        ""
    };

    let search_query = format!("{} {} {}", prompt_livre, materia, ano);
    let candidates = state.bncc.search(&search_query, &materia, nivel_hint, 6);
    let bncc_section = if !candidates.is_empty() {
        let lines: Vec<String> = candidates
            .iter()
            .map(|c| format!("- {}: {}", c.codigo, c.descricao))
            .collect();
        format!("\nCONTEXTO BNCC OFICIAL (priorize códigos desta lista):\n{}\n", lines.join("\n"))
    } else {
        String::new()
    };

    let system_prompt = "Você é um assistente pedagógico especialista na BNCC. Escreva de forma detalhada, fluida e objetiva em texto corrido (estilo ChatGPT/Gemini). Nunca use listas cronometradas ('1. (5 min)') no relato. Nos resultados (campo 'avaliacao'), descreva os resultados alcançados/esperados com base no relato. Responda estritamente em JSON válido.";

    let user_prompt = format!(
        r#"Você é um especialista em educação e BNCC. Desenvolva uma proposta pedagógica completa, detalhada e objetiva a partir do pedido do professor.

Pedido do professor:
"{prompt_livre}"
{bncc_section}
DIRETRIZES DE ESCRITA (ESTILO TEXTO CORRIDO):
1. "bncc": Obrigatório incluir de 2 a 3 habilidades reais da BNCC compatíveis com o tema.
2. "passo_a_passo" (Relato da Experiência): Escreva em TEXTO CORRIDO (3 a 4 parágrafos bem desenvolvidos, detalhados e objetivos, sem listas numeradas de minutos).
3. "avaliacao" (Resultados): Escreva um parágrafo em TEXTO CORRIDO descrevendo os resultados alcançados/esperados com base no relato.
4. "metodologia": Descreva a abordagem pedagógica em uma frase clara.
5. "recursos": Escolha de 2 a 4 recursos reais entre: {recursos}.
6. "nivel": Escolha exatamente um entre: {niveis}.
7. "categoria": Escolha exatamente uma entre: {categorias}.

FORMATO JSON OBRIGATÓRIO (responda APENAS o JSON, sem markdown):
{{
  "titulo": "Título claro e engajador sobre o tema",
  "nivel": "Fundamental 2",
  "categoria": "Plano de Aula",
  "bncc": [{{"codigo": "EF06HI07", "descricao": "Descrição da habilidade"}}],
  "bncc_computacao": [],
  "metodologia": "Descrição da abordagem pedagógica",
  "duracao": "2 aulas de 50 minutos",
  "recursos": ["Projetor", "Quadro Branco"],
  "passo_a_passo": ["Parágrafo 1...", "Parágrafo 2...", "Parágrafo 3..."],
  "avaliacao": "Parágrafo descrevendo os resultados alcançados/esperados.",
  "prompts_ia": "{prompt_livre}"
}}"#,
        recursos = RECURSOS_PADRAO.join(", "),
        niveis = NIVEIS_VALIDOS.join(", "),
        categorias = CATEGORIAS_VALIDAS.join(", "),
    );

    let messages = json!([
        { "role": "system", "content": system_prompt },
        { "role": "user", "content": user_prompt }
    ]);

    let plano = match chat_completion_gpu_first(&state, messages, 0.3, 1400, 4096).await {
        Ok(llm_res) => match extract_json_object(&llm_res.content) {
            Ok(parsed) => {
                let raw_nivel = parsed.get("nivel").and_then(|v| v.as_str()).unwrap_or("");
                let nivel = if NIVEIS_VALIDOS.contains(&raw_nivel) {
                    raw_nivel
                } else if !nivel_hint.is_empty() {
                    nivel_hint
                } else {
                    "Fundamental 2"
                };

                let raw_cat = parsed.get("categoria").and_then(|v| v.as_str()).unwrap_or("");
                let categoria = if CATEGORIAS_VALIDAS.contains(&raw_cat) {
                    raw_cat
                } else {
                    "Plano de Aula"
                };

                let bncc_verified = state.bncc.verify_as_array(parsed.get("bncc"), &candidates, 3);
                let bncc_comp = state.bncc.verify_as_array(parsed.get("bncc_computacao"), &[], 2);

                let passo_a_passo: Vec<String> = match parsed
                    .get("passo_a_passo")
                    .or_else(|| parsed.get("relato_experiencia"))
                    .or_else(|| parsed.get("experiencia"))
                {
                    Some(Value::Array(arr)) => arr
                        .iter()
                        .filter_map(|v| v.as_str().map(|s| s.trim().to_string()))
                        .filter(|s| !s.is_empty())
                        .collect(),
                    Some(Value::String(s)) => s
                        .split('\n')
                        .map(|p| p.trim().to_string())
                        .filter(|p| !p.is_empty())
                        .collect(),
                    _ => Vec::new(),
                };

                let recursos: Vec<String> = parsed
                    .get("recursos")
                    .and_then(|v| v.as_array())
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|v| v.as_str().map(|s| s.trim().to_string()))
                            .filter(|s| !s.is_empty() && !CATEGORIAS_VALIDAS.contains(&s.as_str()))
                            .collect()
                    })
                    .filter(|v: &Vec<String>| !v.is_empty())
                    .unwrap_or_else(|| vec!["Quadro Branco".to_string(), "Projetor".to_string()]);

                let avaliacao_raw = parsed
                    .get("avaliacao")
                    .or_else(|| parsed.get("resultados"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim();
                let avaliacao = if avaliacao_raw.len() < 25 || CATEGORIAS_VALIDAS.contains(&avaliacao_raw) {
                    "A partir das atividades desenvolvidas no relato de experiência, espera-se que os estudantes compreendam os conceitos centrais trabalhados em aula, participem ativamente das discussões propostas e demonstrem a consolidação da aprendizagem por meio das produções e reflexões realizadas."
                } else {
                    avaliacao_raw
                };

                json!({
                    "titulo": parsed.get("titulo").and_then(|v| v.as_str()).unwrap_or("Plano de Aula").trim(),
                    "nivel": nivel,
                    "categoria": categoria,
                    "bncc": bncc_verified,
                    "bncc_computacao": bncc_comp,
                    "metodologia": parsed.get("metodologia").and_then(|v| v.as_str()).unwrap_or("").trim(),
                    "duracao": parsed.get("duracao").and_then(|v| v.as_str()).unwrap_or("2 aulas de 50 min").trim(),
                    "recursos": recursos,
                    "passo_a_passo": passo_a_passo,
                    "avaliacao": avaliacao,
                    "prompts_ia": prompt_livre,
                    "modelo_ia": "IA DA UNB"
                })
            }
            Err(e) => {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({ "detail": format!("Erro ao interpretar resposta da IA: {}", e) })),
                )
                    .into_response();
            }
        },
        Err(e) => {
            return (
                StatusCode::SERVICE_UNAVAILABLE,
                Json(json!({ "detail": format!("IA temporariamente indisponível: {}", e) })),
            )
                .into_response();
        }
    };

    let filtros = json!({
        "etapa": if etapa.is_empty() { "Fundamental" } else { &etapa },
        "materia": if materia.is_empty() { "Geral" } else { &materia },
        "ano": if ano.is_empty() { "Geral" } else { &ano },
    });

    (
        StatusCode::OK,
        Json(json!({
            "plano_aula": plano,
            "filtros_utilizados": filtros
        })),
    )
        .into_response()
}

#[derive(Deserialize)]
pub struct AutoCatalogPayload {
    pub texto: Option<String>,
    pub raw_text: Option<String>,
}

/// POST /api/production/auto-catalog-ai/ (GPU-first + BNCC oficial em memória, zero bloqueio no Django)
pub async fn auto_catalog_ai(
    _user: AuthUser,
    State(state): State<Arc<AppState>>,
    Json(payload): Json<AutoCatalogPayload>,
) -> Response {
    let raw_text = payload
        .texto
        .or(payload.raw_text)
        .unwrap_or_default()
        .trim()
        .to_string();
    if raw_text.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "erro": "Por favor, informe um rascunho ou descrição da aula." })),
        )
            .into_response();
    }

    let heuristic = heuristic_extract(&raw_text, &state.bncc);
    let hint_disc = heuristic["disciplina"].as_str().unwrap_or("");
    let hint_nivel = heuristic["nivel"].as_str().unwrap_or("");
    let candidates = state.bncc.search(&raw_text, hint_disc, hint_nivel, 10);
    let contexto_bncc = candidates
        .iter()
        .map(|c| format!("- {}: {}", c.codigo, c.descricao))
        .collect::<Vec<_>>()
        .join("\n");

    let system_prompt = "Você é um assistente pedagógico especialista na BNCC. Escreva de forma detalhada, fluida e objetiva em texto corrido. Nunca use listas cronometradas ('1. (5 min)') no relato. Nos resultados (campo 'avaliacao'), descreva os resultados alcançados/esperados com base no relato. Responda estritamente em JSON válido.";

    let user_prompt = format!(
        r#"Desenvolva uma proposta pedagógica completa a partir do relato/rascunho do professor:
"{raw_text}"

HABILIDADES OFICIAIS DA BNCC (escolha códigos exatamente desta lista):
{contexto_bncc}

REGRAS:
- "bncc": 2 a 3 habilidades reais da lista acima no formato [{{"codigo":"...","descricao":"..."}}].
- "passo_a_passo": 3 parágrafos de texto corrido detalhando introdução, desenvolvimento e atividade prática.
- "avaliacao": 1 parágrafo de texto corrido sobre resultados alcançados/esperados.
- "recursos": 2 a 4 itens de [{recursos}].
- "nivel": um de [{niveis}].
- "categoria": um de [{categorias}].

Responda APENAS JSON válido com as chaves: titulo, nivel, categoria, bncc, bncc_computacao, metodologia, duracao, recursos, passo_a_passo, avaliacao, prompts_ia."#,
        recursos = RECURSOS_PADRAO.join(", "),
        niveis = NIVEIS_VALIDOS.join(", "),
        categorias = CATEGORIAS_VALIDAS.join(", "),
    );

    let messages = json!([
        { "role": "system", "content": system_prompt },
        { "role": "user", "content": user_prompt }
    ]);

    match chat_completion_gpu_first(&state, messages, 0.3, 1400, 4096).await {
        Ok(llm_res) => match extract_json_object(&llm_res.content) {
            Ok(parsed) => {
                let raw_nivel = parsed.get("nivel").and_then(|v| v.as_str()).unwrap_or("");
                let nivel = if NIVEIS_VALIDOS.contains(&raw_nivel) {
                    raw_nivel
                } else if !hint_nivel.is_empty() {
                    hint_nivel
                } else {
                    "Fundamental 2"
                };

                let raw_cat = parsed.get("categoria").and_then(|v| v.as_str()).unwrap_or("");
                let categoria = if CATEGORIAS_VALIDAS.contains(&raw_cat) {
                    raw_cat
                } else {
                    "Plano de Aula"
                };

                let bncc_verified = state.bncc.verify_as_array(parsed.get("bncc"), &candidates, 3);
                let bncc_comp = state.bncc.verify_as_array(parsed.get("bncc_computacao"), &[], 2);

                let passo_a_passo: Vec<String> = match parsed
                    .get("passo_a_passo")
                    .or_else(|| parsed.get("relato_experiencia"))
                    .or_else(|| parsed.get("experiencia"))
                {
                    Some(Value::Array(arr)) => arr
                        .iter()
                        .filter_map(|v| v.as_str().map(|s| s.trim().to_string()))
                        .filter(|s| !s.is_empty())
                        .collect(),
                    Some(Value::String(s)) => s
                        .split('\n')
                        .map(|p| p.trim().to_string())
                        .filter(|p| !p.is_empty())
                        .collect(),
                    _ => Vec::new(),
                };

                let recursos: Vec<String> = parsed
                    .get("recursos")
                    .and_then(|v| v.as_array())
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|v| v.as_str().map(|s| s.trim().to_string()))
                            .filter(|s| !s.is_empty() && !CATEGORIAS_VALIDAS.contains(&s.as_str()))
                            .collect()
                    })
                    .filter(|v: &Vec<String>| !v.is_empty())
                    .unwrap_or_else(|| vec!["Quadro Branco".to_string(), "Projetor".to_string()]);

                let avaliacao_raw = parsed
                    .get("avaliacao")
                    .or_else(|| parsed.get("resultados"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim();
                let avaliacao = if avaliacao_raw.len() < 25 || CATEGORIAS_VALIDAS.contains(&avaliacao_raw) {
                    "A partir das atividades desenvolvidas no relato de experiência, espera-se que os estudantes compreendam os conceitos centrais trabalhados em aula, participem ativamente das discussões propostas e demonstrem a consolidação da aprendizagem por meio das produções e reflexões realizadas."
                } else {
                    avaliacao_raw
                };

                (
                    StatusCode::OK,
                    Json(json!({
                        "titulo": parsed.get("titulo").and_then(|v| v.as_str()).unwrap_or("Plano de Aula").trim(),
                        "nivel": nivel,
                        "categoria": categoria,
                        "bncc": bncc_verified,
                        "bncc_computacao": bncc_comp,
                        "metodologia": parsed.get("metodologia").and_then(|v| v.as_str()).unwrap_or("").trim(),
                        "duracao": parsed.get("duracao").and_then(|v| v.as_str()).unwrap_or("2 aulas de 50 min").trim(),
                        "recursos": recursos,
                        "passo_a_passo": passo_a_passo,
                        "avaliacao": avaliacao,
                        "prompts_ia": raw_text,
                        "modelo_ia": "IA DA UNB"
                    })),
                )
                    .into_response()
            }
            Err(e) => (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "erro": format!("Falha no processamento da IA: {}", e) })),
            )
                .into_response(),
        },
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "erro": format!("Falha no processamento da IA: {}", e) })),
        )
            .into_response(),
    }
}
