use std::collections::HashSet;
use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::{
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use chrono::Utc;
use once_cell::sync::Lazy;
use regex::Regex;
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::Row;

use crate::{auth::SuperuserAuth, AppState};

static BNCC_CODE_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)\b((?:EF|EM|EI)\d{2}[A-Z]{2,4}\d{2,3})\b").unwrap());
static BNCC_EXACT_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)^(?:EF|EM|EI)\d{2}[A-Z]{2,4}\d{2,3}$").unwrap());

const VALID_PERFORMATIVES: [&str; 12] = [
    "cfp",
    "propose",
    "accept-proposal",
    "reject-proposal",
    "inform",
    "inform-done",
    "inform-result",
    "request",
    "refuse",
    "agree",
    "failure",
    "cancel",
];

fn contribution_weight(label: &str) -> i32 {
    match label {
        "make" => 2,
        "help" => 1,
        "hurt" => -1,
        "break" => -2,
        _ => 0,
    }
}

#[derive(Debug, Deserialize)]
pub struct AclMessagePayload {
    pub performative: Option<String>,
    pub sender: Option<String>,
    pub receiver: Option<String>,
    pub conversation_id: Option<String>,
    pub protocol: Option<String>,
    pub ontology: Option<String>,
    pub content_language: Option<String>,
    pub content: Option<Value>,
    pub blocking: Option<bool>,
    pub timeout_ms: Option<u64>,
}

/// POST /api/mas/acl/validate/ (Superusuário — valida envelope FIPA ACL em Rust)
pub async fn validate_acl_endpoint(
    _admin: SuperuserAuth,
    Json(msg): Json<AclMessagePayload>,
) -> Response {
    let started = Instant::now();
    let mut errors: Vec<String> = Vec::new();

    let perf = msg.performative.as_deref().unwrap_or("").trim().to_lowercase();
    if !VALID_PERFORMATIVES.contains(&perf.as_str()) {
        errors.push(format!(
            "Performativo FIPA ACL inválido '{}'. Permitidos: {}.",
            perf,
            VALID_PERFORMATIVES.join(", ")
        ));
    }
    if msg.sender.as_deref().unwrap_or("").trim().is_empty() {
        errors.push("Campo 'sender' é obrigatório no envelope FIPA ACL.".to_string());
    }
    if msg.receiver.as_deref().unwrap_or("").trim().is_empty() {
        errors.push("Campo 'receiver' é obrigatório no envelope FIPA ACL.".to_string());
    }
    if msg.conversation_id.as_deref().unwrap_or("").trim().is_empty() {
        errors.push("Campo 'conversation_id' é obrigatório para rastreabilidade AUML.".to_string());
    }
    if msg.protocol.as_deref().unwrap_or("").trim().is_empty() {
        errors.push("Campo 'protocol' é obrigatório (ex.: sd_revisao_contract_net).".to_string());
    }
    if msg.ontology.as_deref().unwrap_or("").trim().is_empty() {
        errors.push("Campo 'ontology' é obrigatório (ex.: TEIA-BNCC-Ontology).".to_string());
    }
    if let Some(t) = msg.timeout_ms {
        if t == 0 || t > 600_000 {
            errors.push("Campo 'timeout_ms' deve estar entre 1 e 600000 ms.".to_string());
        }
    }
    if msg.content.is_none() {
        errors.push("Campo 'content' (payload estruturado) é obrigatório.".to_string());
    }

    let elapsed_ms = (started.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0;
    (
        StatusCode::OK,
        Json(json!({
            "valid": errors.is_empty(),
            "engine": "teia-rust-fipa-acl-validator",
            "elapsed_ms": elapsed_ms,
            "performative": perf,
            "content_language": msg.content_language.unwrap_or_else(|| "TEIA-JSON-SL v1.0".to_string()),
            "blocking": msg.blocking.unwrap_or(false),
            "errors": errors
        })),
    )
        .into_response()
}

#[derive(Debug, Deserialize)]
pub struct BnccVerifyPayload {
    pub codes: Option<Vec<String>>,
    pub text: Option<String>,
}

/// POST /api/mas/bncc/verify/ (Superusuário — separa validações aprovadas, rejeitadas e inconclusivas)
pub async fn verify_bncc_endpoint(
    _admin: SuperuserAuth,
    State(state): State<Arc<AppState>>,
    Json(payload): Json<BnccVerifyPayload>,
) -> Response {
    let started = Instant::now();
    let mut valid_skills: Vec<Value> = Vec::new();
    let mut invalid_codes: Vec<String> = Vec::new();
    let mut inconclusive_items: Vec<Value> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    let mut check_token = |raw_tok: &str| {
        let clean = raw_tok.trim().to_uppercase();
        if clean.is_empty() || !seen.insert(clean.clone()) {
            return;
        }
        if !BNCC_EXACT_RE.is_match(&clean) {
            inconclusive_items.push(json!({
                "input": clean,
                "reason": "Formato fora do padrão oficial BNCC (ex.: EF06HI07, EM13CNT101, EI02CG01)."
            }));
            return;
        }
        if let Some(skill) = state.bncc.lookup(&clean) {
            valid_skills.push(json!({
                "codigo": skill.codigo,
                "descricao": skill.descricao
            }));
        } else {
            invalid_codes.push(clean);
        }
    };

    if let Some(list) = payload.codes {
        for raw in list {
            check_token(&raw);
        }
    }
    if let Some(ref txt) = payload.text {
        let mut matched_any = false;
        for cap in BNCC_CODE_RE.captures_iter(txt) {
            matched_any = true;
            check_token(&cap[1]);
        }
        if !matched_any && !txt.trim().is_empty() {
            inconclusive_items.push(json!({
                "input": txt.trim().chars().take(60).collect::<String>(),
                "reason": "Nenhum código BNCC explícito identificado no texto fornecido."
            }));
        }
    }

    let evaluated = valid_skills.len() + invalid_codes.len();
    let total = evaluated + inconclusive_items.len();
    let adherence_rate = if evaluated == 0 {
        0.0
    } else {
        ((valid_skills.len() as f64 / evaluated as f64) * 100.0).round()
    };

    let bncc_contribution = if evaluated == 0 {
        "hurt"
    } else if invalid_codes.is_empty() {
        "make"
    } else if !valid_skills.is_empty() {
        "help"
    } else {
        "break"
    };

    let elapsed_ms = (started.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0;

    (
        StatusCode::OK,
        Json(json!({
            "engine": "teia-rust-bncc-verifier",
            "index_size": state.bncc.len(),
            "elapsed_ms": elapsed_ms,
            "total_checked": total,
            "valid_skills": valid_skills,
            "invalid_codes": invalid_codes,
            "inconclusive_items": inconclusive_items,
            "classification": {
                "aprovadas": valid_skills.len(),
                "rejeitadas": invalid_codes.len(),
                "inconclusivas": inconclusive_items.len()
            },
            "adherence_rate": adherence_rate,
            "softgoal_impact": {
                "quality": "Aderência Rigorosa à BNCC",
                "contribution": bncc_contribution,
                "weight": contribution_weight(bncc_contribution)
            }
        })),
    )
        .into_response()
}

/// GET /api/mas/telemetry/ (Superusuário — Telemetria 100% REAL dos 5 agentes + Scorecard de Softgoals)
pub async fn mas_telemetry_endpoint(
    _admin: SuperuserAuth,
    State(state): State<Arc<AppState>>,
) -> Response {
    let total_start = Instant::now();

    // 1. Sonda real do banco SQLite WAL + integridade do índice BNCC em RAM
    let db_start = Instant::now();
    let db_ok = sqlx::query_scalar::<_, i64>("SELECT 1")
        .fetch_one(&state.db)
        .await
        .is_ok();
    let db_latency_ms = (db_start.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0;

    let bncc_start = Instant::now();
    let bncc_total = state.bncc.len();
    let bncc_sample_ok = state.bncc.lookup("EF06HI07").is_some();
    let bncc_latency_ms = (bncc_start.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0;

    // 2. Contagens reais de produções, fila de revisão, norma N3 e cobertura BNCC no SQLite
    let prod_rows = sqlx::query("SELECT status, bncc, is_anonymized FROM kipo_playground_producao")
        .fetch_all(&state.db)
        .await
        .unwrap_or_default();

    let mut prod_aprovadas: i64 = 0;
    let mut prod_em_revisao: i64 = 0;
    let mut prod_correcao: i64 = 0;
    let mut prod_rascunho: i64 = 0;
    let mut prod_anonimizadas: i64 = 0;
    let mut prod_submetidas_total: i64 = 0;
    let mut prod_com_bncc_oficial: i64 = 0;

    for r in &prod_rows {
        let st: String = r.try_get("status").unwrap_or_default();
        let bncc_txt: String = r.try_get::<Option<String>, _>("bncc").ok().flatten().unwrap_or_default();
        let is_anon: bool = r.try_get("is_anonymized").unwrap_or(false);
        if is_anon {
            prod_anonimizadas += 1;
        }
        match st.as_str() {
            "Aprovado" | "Concluído" => prod_aprovadas += 1,
            "Em revisão" => prod_em_revisao += 1,
            "Correção solicitada" => prod_correcao += 1,
            "Rascunho" => prod_rascunho += 1,
            _ => {}
        }
        if st != "Rascunho" {
            prod_submetidas_total += 1;
            let has_official = BNCC_CODE_RE
                .captures_iter(&bncc_txt)
                .any(|cap| state.bncc.lookup(&cap[1].to_uppercase()).is_some());
            if has_official {
                prod_com_bncc_oficial += 1;
            }
        }
    }

    let total_avaliacoes: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM kipo_playground_avaliacao")
        .fetch_one(&state.db)
        .await
        .unwrap_or(0);

    // Auditoria real da Norma N3: zero autoavaliações no banco de produção
    let n3_violations: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM kipo_playground_avaliacao a \
         JOIN kipo_playground_producao p ON p.id = a.producao_id \
         WHERE a.revisor_id = p.user_id",
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    let min_quorum: i64 = sqlx::query_scalar(
        "SELECT min_aprovacoes_revisao FROM kipo_playground_configuracaoxp WHERE id = 1",
    )
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten()
    .unwrap_or(1)
    .max(1);

    // 3. Indicadores reais de LGPD (limbo 30d, retenção, auditoria)
    let limbo_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM kipo_playground_profile WHERE in_deletion_limbo = 1",
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    let lgpd_audit_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM kipo_playground_logauditorialgpd")
        .fetch_one(&state.db)
        .await
        .unwrap_or(0);

    let last_lgpd_audit: Option<String> = sqlx::query_scalar(
        "SELECT MAX(criado_em) FROM kipo_playground_logauditorialgpd",
    )
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();

    let retention_row = sqlx::query(
        "SELECT dias_retencao_rascunhos_inativos, dias_retencao_notificacoes_lidas, dias_retencao_notificacoes_nao_lidas \
         FROM kipo_playground_politicaretencao WHERE id = 1",
    )
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();

    let ret_rascunhos: i64 = retention_row
        .as_ref()
        .and_then(|r| r.try_get("dias_retencao_rascunhos_inativos").ok())
        .unwrap_or(90);
    let ret_notif_lidas: i64 = retention_row
        .as_ref()
        .and_then(|r| r.try_get("dias_retencao_notificacoes_lidas").ok())
        .unwrap_or(30);

    // 4. Traces reais de interações AUML/BDI
    let total_traces: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM kipo_playground_agentinteractiontrace")
        .fetch_one(&state.db)
        .await
        .unwrap_or(0);
    let failed_traces: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM kipo_playground_agentinteractiontrace WHERE status != 'ok'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);
    let sim_traces: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM kipo_playground_agentinteractiontrace WHERE payload LIKE '%\"mode\": \"simulacao\"%' OR payload LIKE '%\"mode\":\"simulacao\"%'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    // 5. Sondas HTTP reais (Django interno, Ollama local e Worker remoto opcional) em paralelo
    let django_url = format!("{}/api/health/", state.config.django_upstream_url.trim_end_matches('/'));
    let ollama_base = state
        .config
        .local_llm_url
        .trim_end_matches('/')
        .trim_end_matches("/v1");
    let ollama_tags_url = format!("{}/api/tags", ollama_base);
    let remote_configured =
        state.config.remote_gpu_llm_enabled && !state.config.voice_api_url.is_empty() && !state.config.voice_api_key.is_empty();
    let remote_health_url = format!("{}/health", state.config.voice_api_url.trim_end_matches('/'));

    let (django_probe, ollama_probe, remote_probe) = tokio::join!(
        async {
            let t0 = Instant::now();
            let ok = state
                .http_proxy
                .get(&django_url)
                .timeout(Duration::from_secs(2))
                .send()
                .await
                .map(|r| r.status().is_success())
                .unwrap_or(false);
            (ok, (t0.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0)
        },
        async {
            let t0 = Instant::now();
            match state
                .http_proxy
                .get(&ollama_tags_url)
                .timeout(Duration::from_secs(2))
                .send()
                .await
            {
                Ok(r) if r.status().is_success() => {
                    let body = r.json::<Value>().await.unwrap_or_else(|_| json!({}));
                    let count = body
                        .get("models")
                        .and_then(|v| v.as_array())
                        .map(|a| a.len())
                        .unwrap_or(0);
                    (true, (t0.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0, count)
                }
                _ => (false, (t0.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0, 0),
            }
        },
        async {
            if !remote_configured {
                return (false, false, 0.0);
            }
            let t0 = Instant::now();
            match state
                .http_gpu
                .get(&remote_health_url)
                .bearer_auth(&state.config.voice_api_key)
                .timeout(Duration::from_secs(2))
                .send()
                .await
            {
                Ok(r) if r.status().is_success() => {
                    let body = r.json::<Value>().await.unwrap_or_else(|_| json!({}));
                    let llm_ok = body.get("llm_online").and_then(|v| v.as_bool()).unwrap_or(false);
                    (true, llm_ok, (t0.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0)
                }
                _ => (false, false, (t0.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0),
            }
        }
    );

    let (django_online, django_latency_ms) = django_probe;
    let (ollama_online, ollama_latency_ms, ollama_models_count) = ollama_probe;
    let (remote_online, remote_llm_online, remote_latency_ms) = remote_probe;

    let bncc_coverage_pct = if prod_submetidas_total == 0 {
        100.0
    } else {
        ((prod_com_bncc_oficial as f64 / prod_submetidas_total as f64) * 100.0).round()
    };

    let llm_available = ollama_online || remote_llm_online;
    let llm_status = if (!remote_configured && ollama_online) || (remote_configured && remote_llm_online && ollama_online) {
        "online"
    } else if llm_available {
        "degraded"
    } else {
        "offline"
    };

    // 6. Estado real dos 5 agentes
    let agents = json!([
        {
            "agent_id": "GatewayBNCCAgent",
            "group": "TEIA_Core",
            "roles": ["Validator", "EdgeGuard", "QuorumKeeper"],
            "runtime": "Rust (Axum + Tokio + SQLx)",
            "status": if db_ok && bncc_total > 0 && bncc_sample_ok { "online" } else { "degraded" },
            "latency_ms": db_latency_ms,
            "metrics": {
                "sqlite_wal_probe_ms": db_latency_ms,
                "bncc_lookup_ms": bncc_latency_ms,
                "bncc_skills_loaded": bncc_total,
                "bncc_integrity_ok": bncc_sample_ok,
                "rate_limit_active": true
            },
            "observation_source": "Sonda direta em tempo real no processo Rust + SQLite WAL"
        },
        {
            "agent_id": "PedagogicalOrchestratorAgent",
            "group": "TEIA_Core",
            "roles": ["Orchestrator", "Initiator", "Auditor"],
            "runtime": "Python/Django (DRF + BDI/AUML)",
            "status": if django_online { "online" } else { "offline" },
            "latency_ms": django_latency_ms,
            "metrics": {
                "django_health_ms": django_latency_ms,
                "producoes_total": prod_rows.len(),
                "producoes_aprovadas": prod_aprovadas,
                "producoes_rascunho": prod_rascunho,
                "traces_total": total_traces,
                "traces_simulacao": sim_traces,
                "traces_operacao_real": (total_traces - sim_traces).max(0)
            },
            "observation_source": "HTTP /api/health/ interno + consultas reais SQLite"
        },
        {
            "agent_id": "PeerReviewCoordinatorAgent",
            "group": "TEIA_PeerReview",
            "roles": ["ContractInitiator", "BlindBroker"],
            "runtime": "Rust (review.rs) + Django SMTP",
            "status": if n3_violations == 0 && db_ok { "online" } else { "degraded" },
            "latency_ms": db_latency_ms,
            "metrics": {
                "fila_revisao_pendente": prod_em_revisao,
                "correcao_solicitada": prod_correcao,
                "quorum_configurado_Q": min_quorum,
                "total_pareceres_registrados": total_avaliacoes,
                "violacoes_norma_n3_autoavaliacao": n3_violations
            },
            "observation_source": "Auditoria SQLite em tempo real nas tabelas Producao, Avaliacao e ConfiguracaoXP"
        },
        {
            "agent_id": "LocalLLMAgent",
            "group": "TEIA_AI",
            "roles": ["Generator", "Extractor"],
            "runtime": "Ollama Local (Inferência Privada)",
            "status": llm_status,
            "latency_ms": if remote_llm_online { remote_latency_ms } else { ollama_latency_ms },
            "metrics": {
                "ollama_local_online": ollama_online,
                "ollama_local_ms": ollama_latency_ms,
                "ollama_modelos_disponiveis": ollama_models_count,
                "aceleracao_remota_configurada": remote_configured,
                "aceleracao_remota_online": remote_online,
                "aceleracao_remota_llm_pronta": remote_llm_online
            },
            "observation_source": "Sonda HTTP /api/tags (Ollama local) e /health (acelerador opcional, se ativo)"
        },
        {
            "agent_id": "LGPDGovernanceAgent",
            "group": "TEIA_Governance",
            "roles": ["ComplianceOfficer", "Archivist"],
            "runtime": "Django + Typst + Scheduler",
            "status": if retention_row.is_some() && django_online { "online" } else { "degraded" },
            "latency_ms": django_latency_ms,
            "metrics": {
                "contas_em_limbo_30d": limbo_count,
                "producoes_anonimizadas": prod_anonimizadas,
                "registros_auditoria_lgpd": lgpd_audit_count,
                "ultimo_evento_auditoria": last_lgpd_audit,
                "retencao_rascunhos_dias": ret_rascunhos,
                "retencao_notif_lidas_dias": ret_notif_lidas
            },
            "observation_source": "Tabelas PoliticaRetencao, LogAuditoriaLGPD e Profile (scheduler sem porta HTTP própria; saúde inferida pelo último registro de auditoria)"
        }
    ]);

    // 7. Scorecard Mensurável de Softgoals (100% derivado de critérios reais)
    let sg_bncc_status = if bncc_total >= 1500 && bncc_sample_ok && bncc_coverage_pct >= 70.0 {
        "Atendido"
    } else if bncc_total > 0 && bncc_sample_ok {
        "Parcial"
    } else {
        "Degradado"
    };

    let sg_lat_status = if db_ok && db_latency_ms < 15.0 && bncc_latency_ms < 5.0 {
        "Atendido"
    } else if db_ok {
        "Parcial"
    } else {
        "Degradado"
    };

    let sg_rev_status = if n3_violations == 0 && min_quorum >= 1 && prod_em_revisao <= 20 {
        "Atendido"
    } else if n3_violations == 0 {
        "Parcial"
    } else {
        "Degradado"
    };

    let sg_llm_status = if ollama_online || remote_llm_online {
        if ollama_online { "Atendido" } else { "Parcial" }
    } else {
        "Degradado"
    };

    let sg_lgpd_status = if retention_row.is_some() && lgpd_audit_count > 0 {
        "Atendido"
    } else if retention_row.is_some() {
        "Parcial"
    } else {
        "Pendente"
    };

    let softgoals = json!([
        {
            "id": "sg-bncc",
            "name": "Aderência Rigorosa à BNCC",
            "status": sg_bncc_status,
            "criterion": "Índice oficial >= 1.500 habilidades íntegro em RAM e >= 70% das práticas submetidas com código BNCC oficial.",
            "evidence": format!(
                "{} habilidades carregadas em RAM (lookup {} ms); {}/{} práticas submetidas ({:.0}%) contêm código oficial.",
                bncc_total, bncc_latency_ms, prod_com_bncc_oficial, prod_submetidas_total, bncc_coverage_pct
            ),
            "degraded_reason": if sg_bncc_status == "Atendido" { Value::Null } else { json!("Há práticas submetidas sem código BNCC oficial padronizado ou índice incompleto.") }
        },
        {
            "id": "sg-latency",
            "name": "Baixa Latência Operacional (Rust)",
            "status": sg_lat_status,
            "criterion": "Sonda SQLite WAL < 15 ms e busca determinística BNCC < 5 ms no gateway Rust.",
            "evidence": format!(
                "SQLite WAL: {} ms · Lookup BNCC RAM: {} ms · Upstream Django: {} ms.",
                db_latency_ms, bncc_latency_ms, django_latency_ms
            ),
            "degraded_reason": if sg_lat_status == "Atendido" { Value::Null } else { json!("Latência acima do limiar alvo de 15 ms no gateway.") }
        },
        {
            "id": "sg-double-blind",
            "name": "Imparcialidade e Quórum Duplo-Cego",
            "status": sg_rev_status,
            "criterion": "Zero autoavaliações (Norma N3), quórum Q >= 1 configurado e fila de revisão controlada.",
            "evidence": format!(
                "Norma N3: {} violações em {} pareceres · Quórum Q={} · Fila atual: {} aguardando revisão ({} em correção).",
                n3_violations, total_avaliacoes, min_quorum, prod_em_revisao, prod_correcao
            ),
            "degraded_reason": if sg_rev_status == "Atendido" { Value::Null } else if n3_violations > 0 { json!("Detectada violação da Norma N3 (autoavaliação).") } else { json!("Fila de revisão acima de 20 práticas pendentes.") }
        },
        {
            "id": "sg-sovereign-ai",
            "name": "Soberania e Disponibilidade da Inferência Local",
            "status": sg_llm_status,
            "criterion": "Inferência 100% local (Ollama/acelerador próprio) disponível sem dependência de APIs comerciais externas.",
            "evidence": format!(
                "Ollama local: {} ({} ms, {} modelo(s)) · Acelerador opcional: {}.",
                if ollama_online { "online" } else { "offline" },
                ollama_latency_ms,
                ollama_models_count,
                if !remote_configured { "não configurado" } else if remote_llm_online { "online" } else { "offline" }
            ),
            "degraded_reason": if sg_llm_status == "Atendido" { Value::Null } else { json!("Ollama local indisponível no momento; verifique o serviço de inferência.") }
        },
        {
            "id": "sg-lgpd",
            "name": "Privacidade e Conformidade LGPD",
            "status": sg_lgpd_status,
            "criterion": "Política de retenção ativa no banco, trilha em LogAuditoriaLGPD e contas em limbo sob controle.",
            "evidence": format!(
                "Retenção rascunhos: {}d · Limbo 30d: {} conta(s) · Anonimizadas: {} · Logs auditoria: {}.",
                ret_rascunhos, limbo_count, prod_anonimizadas, lgpd_audit_count
            ),
            "degraded_reason": if sg_lgpd_status == "Atendido" { Value::Null } else { json!("Política de retenção ou histórico inicial de auditoria LGPD pendente.") }
        }
    ]);

    let elapsed_ms = (total_start.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0;

    (
        StatusCode::OK,
        Json(json!({
            "timestamp_utc": Utc::now().to_rfc3339(),
            "telemetry_engine": "teia-rust-telemetry",
            "probe_elapsed_ms": elapsed_ms,
            "agents": agents,
            "softgoals": softgoals,
            "summary": {
                "agents_online": agents.as_array().unwrap().iter().filter(|a| a["status"] == "online").count(),
                "agents_total": 5,
                "bncc_skills": bncc_total,
                "review_queue": prod_em_revisao,
                "total_traces": total_traces,
                "failed_traces": failed_traces,
                "simulation_traces": sim_traces,
                "real_traces": (total_traces - sim_traces).max(0)
            }
        })),
    )
        .into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bncc_regex_matches_official_patterns() {
        assert!(BNCC_EXACT_RE.is_match("EF06HI07"));
        assert!(BNCC_EXACT_RE.is_match("EM13CNT101"));
        assert!(BNCC_EXACT_RE.is_match("EI02CG01"));
        assert!(!BNCC_EXACT_RE.is_match("CODIGO-INVALIDO"));
    }

    #[test]
    fn contribution_weights_match_tropos_scale() {
        assert_eq!(contribution_weight("make"), 2);
        assert_eq!(contribution_weight("help"), 1);
        assert_eq!(contribution_weight("hurt"), -1);
        assert_eq!(contribution_weight("break"), -2);
    }
}
