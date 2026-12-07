use std::collections::HashMap;
use std::io::Cursor;
use std::path::{Path as FsPath, PathBuf};
use std::sync::Arc;

use axum::{
    extract::{FromRequest, Multipart, Path, Request, State},
    http::{header, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use chrono::Utc;
use image::{codecs::jpeg::JpegEncoder, ImageFormat};
use serde_json::{json, Value};
use sqlx::Row;
use uuid::Uuid;

use crate::{
    auth::{nivel_por_pontos, AuthUser},
    read_api::build_media_url,
    review::award_xp_tx,
    user_prod::progresso_proximo_nivel,
    AppState,
};

const MAX_FILE_SIZE: usize = 10 * 1024 * 1024; // 10 MB
const MAX_IMAGE_DIM: u32 = 10_000;

const ALLOWED_EXTENSIONS: [&str; 11] = [
    ".pdf", ".doc", ".docx", ".txt", ".ppt", ".pptx", ".xls", ".xlsx", ".jpg", ".jpeg", ".png",
];

struct UploadedFile {
    filename: String,
    bytes: Vec<u8>,
}

struct ParsedPayload {
    fields: HashMap<String, Vec<String>>,
    files: HashMap<String, UploadedFile>,
}

impl ParsedPayload {
    fn get_str(&self, key: &str) -> Option<&str> {
        self.fields.get(key).and_then(|v| v.first()).map(|s| s.as_str())
    }

    fn has_key(&self, key: &str) -> bool {
        self.fields.contains_key(key)
    }

    fn get_all(&self, key: &str) -> Vec<String> {
        self.fields.get(key).cloned().unwrap_or_default()
    }
}

fn parse_bool_str(val: &str) -> bool {
    matches!(
        val.trim().to_lowercase().as_str(),
        "true" | "1" | "t" | "y" | "yes" | "on"
    )
}

fn url_decode_form(raw: &str) -> String {
    let bytes = raw.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b'%' if i + 2 < bytes.len() => {
                if let Ok(hex_str) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                    if let Ok(val) = u8::from_str_radix(hex_str, 16) {
                        out.push(val);
                        i += 3;
                        continue;
                    }
                }
                out.push(b'%');
                i += 1;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Aceita tanto multipart/form-data quanto application/json (paridade total com DRF request.data + request.FILES)
async fn parse_request_payload(req: Request) -> Result<ParsedPayload, (StatusCode, String)> {
    let ct = req
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();

    let mut fields: HashMap<String, Vec<String>> = HashMap::new();
    let mut files: HashMap<String, UploadedFile> = HashMap::new();

    if ct.starts_with("multipart/form-data") {
        let mut multipart = Multipart::from_request(req, &())
            .await
            .map_err(|_| (StatusCode::BAD_REQUEST, "Formulário multipart inválido.".to_string()))?;

        while let Some(field) = multipart
            .next_field()
            .await
            .map_err(|_| (StatusCode::BAD_REQUEST, "Erro ao ler campo do formulário.".to_string()))?
        {
            let name = field.name().unwrap_or("").to_string();
            if name.is_empty() {
                continue;
            }
            if let Some(fname) = field.file_name().map(|s| s.to_string()) {
                let data = field
                    .bytes()
                    .await
                    .map_err(|_| (StatusCode::BAD_REQUEST, "Arquivo excede o limite permitido.".to_string()))?;
                if !fname.trim().is_empty() || !data.is_empty() {
                    files.insert(
                        name,
                        UploadedFile {
                            filename: fname,
                            bytes: data.to_vec(),
                        },
                    );
                }
            } else {
                let text = field.text().await.unwrap_or_default();
                fields.entry(name).or_default().push(text);
            }
        }
    } else if ct.starts_with("application/x-www-form-urlencoded") {
        let body = axum::body::to_bytes(req.into_body(), 2 * 1024 * 1024)
            .await
            .map_err(|_| (StatusCode::PAYLOAD_TOO_LARGE, "Corpo da requisição muito grande.".to_string()))?;
        let text = String::from_utf8_lossy(&body);
        for pair in text.split('&') {
            if pair.is_empty() {
                continue;
            }
            let (raw_k, raw_v) = pair.split_once('=').unwrap_or((pair, ""));
            let k = url_decode_form(raw_k);
            let v = url_decode_form(raw_v);
            if !k.is_empty() {
                fields.entry(k).or_default().push(v);
            }
        }
    } else {
        let body = axum::body::to_bytes(req.into_body(), 2 * 1024 * 1024)
            .await
            .map_err(|_| (StatusCode::PAYLOAD_TOO_LARGE, "Corpo da requisição muito grande.".to_string()))?;
        if !body.is_empty() {
            let val: Value = serde_json::from_slice(&body)
                .map_err(|_| (StatusCode::BAD_REQUEST, "JSON inválido.".to_string()))?;
            if let Some(obj) = val.as_object() {
                for (k, v) in obj {
                    match v {
                        Value::Null => {
                            fields.insert(k.clone(), vec![String::new()]);
                        }
                        Value::String(s) => {
                            fields.insert(k.clone(), vec![s.clone()]);
                        }
                        Value::Bool(b) => {
                            fields.insert(k.clone(), vec![if *b { "true" } else { "false" }.to_string()]);
                        }
                        Value::Number(n) => {
                            fields.insert(k.clone(), vec![n.to_string()]);
                        }
                        Value::Array(arr) => {
                            let list: Vec<String> = arr
                                .iter()
                                .filter_map(|item| match item {
                                    Value::String(s) => Some(s.clone()),
                                    Value::Number(n) => Some(n.to_string()),
                                    _ => None,
                                })
                                .collect();
                            fields.insert(k.clone(), list);
                        }
                        Value::Object(_) => {
                            fields.insert(k.clone(), vec![v.to_string()]);
                        }
                    }
                }
            }
        }
    }

    Ok(ParsedPayload { fields, files })
}

fn extract_ext(filename: &str) -> String {
    FsPath::new(filename)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| format!(".{}", e.to_lowercase()))
        .unwrap_or_default()
}

fn validate_magic_bytes(ext: &str, bytes: &[u8]) -> Result<(), String> {
    if bytes.is_empty() {
        return Err("Arquivo vazio.".to_string());
    }
    let ok = match ext {
        ".pdf" => bytes.starts_with(b"%PDF"),
        ".doc" => {
            bytes.starts_with(b"\xd0\xcf\x11\xe0")
                || bytes.starts_with(b"\x0e\x11\xfc\x0d\xd0\xcf\x11\xe0")
        }
        ".ppt" | ".xls" => bytes.starts_with(b"\xd0\xcf\x11\xe0"),
        ".docx" | ".pptx" | ".xlsx" => {
            bytes.starts_with(b"PK\x03\x04")
                || bytes.starts_with(b"PK\x05\x06")
                || bytes.starts_with(b"PK\x07\x08")
        }
        ".jpg" | ".jpeg" => bytes.starts_with(b"\xff\xd8\xff"),
        ".png" => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
        ".txt" => {
            // Bloqueia binários executáveis disfarçados de .txt
            !bytes.iter().take(8192).any(|&b| b == 0)
        }
        _ => false,
    };
    if !ok {
        return Err(format!(
            "Arquivo não parece ser um {} válido (assinatura inválida).",
            ext.to_uppercase()
        ));
    }
    Ok(())
}

/// Decodifica e recodifica JPEG/PNG em Rust puro: remove 100% dos metadados EXIF/GPS/XMP (LGPD)
/// e neutraliza payloads maliciosos/poliglotas escondidos na imagem.
async fn strip_image_exif(ext: &str, raw_bytes: Vec<u8>) -> Result<Vec<u8>, String> {
    let format = match ext {
        ".jpg" | ".jpeg" => ImageFormat::Jpeg,
        ".png" => ImageFormat::Png,
        _ => return Ok(raw_bytes),
    };

    tokio::task::spawn_blocking(move || -> Result<Vec<u8>, String> {
        let img = image::load_from_memory_with_format(&raw_bytes, format)
            .map_err(|_| "Imagem corrompida ou formato inválido.".to_string())?;
        if img.width() == 0 || img.height() == 0 || img.width() > MAX_IMAGE_DIM || img.height() > MAX_IMAGE_DIM {
            return Err("Dimensões da imagem inválidas ou excessivas.".to_string());
        }
        let mut out = Cursor::new(Vec::with_capacity(raw_bytes.len().min(2 * 1024 * 1024)));
        match format {
            ImageFormat::Jpeg => {
                let rgb = img.to_rgb8();
                let mut enc = JpegEncoder::new_with_quality(&mut out, 88);
                enc.encode_image(&rgb)
                    .map_err(|_| "Erro ao sanitizar imagem JPEG.".to_string())?;
            }
            ImageFormat::Png => {
                img.write_to(&mut out, ImageFormat::Png)
                    .map_err(|_| "Erro ao sanitizar imagem PNG.".to_string())?;
            }
            _ => unreachable!(),
        }
        Ok(out.into_inner())
    })
    .await
    .map_err(|_| "Erro interno ao processar imagem.".to_string())?
}

fn sanitize_stem(filename: &str) -> String {
    let stem = FsPath::new(filename)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("arquivo");
    let clean: String = stem
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .take(40)
        .collect();
    let trimmed = clean.trim_matches('_');
    if trimmed.is_empty() {
        "arquivo".to_string()
    } else {
        trimmed.to_string()
    }
}

/// Valida extensão, tamanho (10 MB), magic bytes, remove EXIF de imagens e grava em /app/media/{subdir}/
async fn validate_and_save_file(
    state: &AppState,
    file: UploadedFile,
    subdir: &str,
    field_name: &str,
    avatar_only: bool,
) -> Result<String, String> {
    let ext = extract_ext(&file.filename);
    if avatar_only {
        if !matches!(ext.as_str(), ".jpg" | ".jpeg" | ".png") {
            return Err("Avatar deve ser uma imagem JPG ou PNG.".to_string());
        }
    } else if !ALLOWED_EXTENSIONS.contains(&ext.as_str()) {
        return Err(format!(
            "{}: Extensão \"{}\" não permitida. Permitidas: {}",
            field_name,
            ext,
            ALLOWED_EXTENSIONS.join(", ")
        ));
    }

    if file.bytes.is_empty() {
        return Err(format!("{}: Arquivo vazio.", field_name));
    }
    if file.bytes.len() > MAX_FILE_SIZE {
        return Err(format!(
            "{}: Arquivo muito grande. Máximo {} MB.",
            field_name,
            MAX_FILE_SIZE / (1024 * 1024)
        ));
    }

    if let Err(msg) = validate_magic_bytes(&ext, &file.bytes) {
        return Err(format!("{}: {}", field_name, msg));
    }

    let final_bytes = if matches!(ext.as_str(), ".jpg" | ".jpeg" | ".png") {
        strip_image_exif(&ext, file.bytes)
            .await
            .map_err(|msg| format!("{}: {}", field_name, msg))?
    } else {
        file.bytes
    };

    let stem = sanitize_stem(&file.filename);
    let suffix = &Uuid::new_v4().simple().to_string()[..8];
    let safe_name = format!("{}_{}{}", stem, suffix, ext);
    let rel_path = format!("{}/{}", subdir.trim_matches('/'), safe_name);

    let target_dir = PathBuf::from(&state.config.media_dir).join(subdir.trim_matches('/'));
    tokio::fs::create_dir_all(&target_dir)
        .await
        .map_err(|_| "Erro ao preparar diretório de mídia.".to_string())?;

    let target_file = target_dir.join(&safe_name);
    tokio::fs::write(&target_file, &final_bytes)
        .await
        .map_err(|_| "Erro ao salvar arquivo em disco.".to_string())?;

    Ok(rel_path)
}

async fn safe_delete_media_file(state: &AppState, rel_path: &str) {
    let clean = rel_path.trim().trim_start_matches('/');
    if clean.is_empty() || clean.contains("..") {
        return;
    }
    let full = PathBuf::from(&state.config.media_dir).join(clean);
    let _ = tokio::fs::remove_file(full).await;
}

/// PUT /api/user/me/ (Atualiza perfil + upload de avatar com limpeza EXIF em Rust)
pub async fn update_user_profile(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Response {
    let mut payload = match parse_request_payload(req).await {
        Ok(p) => p,
        Err((st, msg)) => return (st, Json(json!({ "erro": msg }))).into_response(),
    };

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

    let Some(r) = row else {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "erro": "Perfil não encontrado." })),
        )
            .into_response();
    };

    let profile_id: i64 = r.try_get("id").unwrap_or(0);
    let mut avatar_rel: Option<String> = r.try_get::<Option<String>, _>("avatar").ok().flatten();
    let old_avatar_rel = avatar_rel.clone();
    let mut disciplina: String = r.try_get("disciplina").unwrap_or_default();
    let mut escola: Option<String> = r.try_get::<Option<String>, _>("escola").ok().flatten();
    let pontos: i64 = r.try_get("pontos").unwrap_or(0);
    let mut aparecer_no_ranking: bool = r.try_get("aparecer_no_ranking").unwrap_or(true);
    let mut onboarding_concluido: bool = r.try_get("onboarding_concluido").unwrap_or(false);
    let mut notif_aprov: bool = r.try_get("notif_email_aprovacao_conta").unwrap_or(true);
    let mut notif_rev: bool = r.try_get("notif_email_revisao_producao").unwrap_or(true);
    let mut notif_forum: bool = r.try_get("notif_email_forum_respostas").unwrap_or(true);

    if let Some(v) = payload.get_str("disciplina") {
        let trimmed = v.trim();
        if !trimmed.is_empty() {
            disciplina = trimmed.chars().take(50).collect();
        }
    }
    if payload.has_key("escola") {
        let v = payload.get_str("escola").unwrap_or("").trim();
        escola = Some(v.chars().take(150).collect());
    }
    if let Some(v) = payload.get_str("aparecer_no_ranking") {
        aparecer_no_ranking = parse_bool_str(v);
    }
    if let Some(v) = payload.get_str("onboarding_concluido") {
        onboarding_concluido = parse_bool_str(v);
    }
    if let Some(v) = payload.get_str("notif_email_aprovacao_conta") {
        notif_aprov = parse_bool_str(v);
    }
    if let Some(v) = payload.get_str("notif_email_revisao_producao") {
        notif_rev = parse_bool_str(v);
    }
    if let Some(v) = payload.get_str("notif_email_forum_respostas") {
        notif_forum = parse_bool_str(v);
    }

    let mut replaced_avatar = false;
    if let Some(file) = payload.files.remove("avatar") {
        match validate_and_save_file(&state, file, "avatars", "avatar", true).await {
            Ok(new_rel) => {
                avatar_rel = Some(new_rel);
                replaced_avatar = true;
            }
            Err(err) => {
                return (StatusCode::BAD_REQUEST, Json(json!({ "erro": err }))).into_response();
            }
        }
    }

    let _ = sqlx::query(
        r#"
        UPDATE kipo_playground_profile
        SET avatar = ?, disciplina = ?, escola = ?,
            aparecer_no_ranking = ?, onboarding_concluido = ?,
            notif_email_aprovacao_conta = ?, notif_email_revisao_producao = ?,
            notif_email_forum_respostas = ?
        WHERE id = ?
        "#,
    )
    .bind(&avatar_rel)
    .bind(&disciplina)
    .bind(&escola)
    .bind(aparecer_no_ranking)
    .bind(onboarding_concluido)
    .bind(notif_aprov)
    .bind(notif_rev)
    .bind(notif_forum)
    .bind(profile_id)
    .execute(&state.db)
    .await;

    if replaced_avatar {
        if let Some(old_rel) = old_avatar_rel {
            if Some(old_rel.as_str()) != avatar_rel.as_deref() {
                safe_delete_media_file(&state, &old_rel).await;
            }
        }
    }

    let mut first_name = user.first_name.clone();
    if let Some(v) = payload.get_str("username") {
        let trimmed = v.trim();
        if !trimmed.is_empty() {
            first_name = trimmed.chars().take(150).collect();
            let _ = sqlx::query("UPDATE auth_user SET first_name = ? WHERE id = ?")
                .bind(&first_name)
                .bind(user.id)
                .execute(&state.db)
                .await;
        }
    }

    let nome_exibicao = if !first_name.trim().is_empty() {
        first_name
    } else {
        user.username.clone()
    };

    (
        StatusCode::OK,
        Json(json!({
            "mensagem": "Perfil atualizado com sucesso!",
            "username": nome_exibicao,
            "email": user.email,
            "avatar": build_media_url(&state, avatar_rel),
            "disciplina": disciplina,
            "escola": escola,
            "pontos": pontos,
            "nivel": nivel_por_pontos(pontos),
            "progresso": progresso_proximo_nivel(pontos),
            "aparecer_no_ranking": aparecer_no_ranking,
            "onboarding_concluido": onboarding_concluido,
            "notif_email_aprovacao_conta": notif_aprov,
            "notif_email_revisao_producao": notif_rev,
            "notif_email_forum_respostas": notif_forum,
            "is_superuser": user.is_superuser
        })),
    )
        .into_response()
}

/// POST /api/production/create/ (Upload seguro com magic bytes + EXIF strip em Rust)
pub async fn create_production(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Response {
    let mut payload = match parse_request_payload(req).await {
        Ok(p) => p,
        Err((st, msg)) => return (st, Json(json!({ "erro": msg }))).into_response(),
    };

    let arquivo_rel: Option<String> = if let Some(file) = payload.files.remove("arquivo") {
        match validate_and_save_file(&state, file, "producoes", "arquivo", false).await {
            Ok(rel) => Some(rel),
            Err(err) => {
                return (StatusCode::BAD_REQUEST, Json(json!({ "erro": err }))).into_response();
            }
        }
    } else {
        None
    };

    let recursos_vals = payload.get_all("recursos");
    let recursos_str = recursos_vals
        .into_iter()
        .filter(|s| !s.trim().is_empty())
        .collect::<Vec<_>>()
        .join(", ");

    let is_draft = payload
        .get_str("is_draft")
        .map(parse_bool_str)
        .unwrap_or(false);
    let status_inicial = if is_draft { "Rascunho" } else { "Em revisão" };

    let exibir_autor = if let Some(anon) = payload.get_str("anonimo") {
        !parse_bool_str(anon)
    } else if let Some(ex) = payload.get_str("exibir_autor") {
        parse_bool_str(ex)
    } else {
        false
    };

    let producao_base_id: Option<i64> = match payload
        .get_str("producao_base")
        .and_then(|s| s.trim().parse::<i64>().ok())
    {
        Some(bid) => sqlx::query_scalar::<_, i64>(
            "SELECT id FROM kipo_playground_producao WHERE id = ?",
        )
        .bind(bid)
        .fetch_optional(&state.db)
        .await
        .ok()
        .flatten(),
        None => None,
    };

    let titulo: String = payload.get_str("titulo").unwrap_or("").chars().take(255).collect();
    let disciplina: String = payload.get_str("disciplina").unwrap_or("").chars().take(100).collect();
    let nivel: String = payload
        .get_str("nivel_ensino")
        .or_else(|| payload.get_str("nivel"))
        .unwrap_or("")
        .chars()
        .take(100)
        .collect();
    let modelo_ia: String = payload.get_str("modelo_ia").unwrap_or("").chars().take(100).collect();
    let prompts_ia: String = payload.get_str("prompts_ia").unwrap_or("").to_string();
    let categoria: String = payload.get_str("categoria").unwrap_or("").chars().take(100).collect();
    let bncc: String = payload.get_str("bncc").unwrap_or("").to_string();
    let bncc_comp: String = payload.get_str("bncc_computacao").unwrap_or("").to_string();
    let metodologia: String = payload.get_str("metodologia").unwrap_or("").chars().take(255).collect();
    let duracao: String = payload.get_str("duracao").unwrap_or("").chars().take(100).collect();
    let experiencia: String = payload.get_str("experiencia").unwrap_or("").to_string();
    let resultados: String = payload.get_str("resultados").unwrap_or("").to_string();
    let link_material: String = payload
        .get_str("link_material")
        .unwrap_or("")
        .chars()
        .take(500)
        .collect();
    let escola: Option<String> = if user.escola.trim().is_empty() {
        None
    } else {
        Some(user.escola.chars().take(149).collect())
    };
    let now_str = Utc::now().format("%Y-%m-%d %H:%M:%S%.6f").to_string();

    let res = sqlx::query(
        r#"
        INSERT INTO kipo_playground_producao (
            user_id, escola, titulo, disciplina, nivel, modelo_ia, prompts_ia,
            categoria, bncc, bncc_computacao, metodologia, duracao, recursos,
            experiencia, resultados, arquivo, exibir_autor, is_anonymized,
            link_material, data_criacao, status, producao_base_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
        "#,
    )
    .bind(user.id)
    .bind(escola)
    .bind(titulo)
    .bind(disciplina)
    .bind(nivel)
    .bind(modelo_ia)
    .bind(prompts_ia)
    .bind(categoria)
    .bind(bncc)
    .bind(bncc_comp)
    .bind(metodologia)
    .bind(duracao)
    .bind(recursos_str)
    .bind(experiencia)
    .bind(resultados)
    .bind(arquivo_rel.unwrap_or_default())
    .bind(exibir_autor)
    .bind(link_material)
    .bind(&now_str)
    .bind(status_inicial)
    .bind(producao_base_id)
    .execute(&state.db)
    .await;

    match res {
        Ok(r) => (
            StatusCode::CREATED,
            Json(json!({
                "mensagem": "Produção criada com sucesso!",
                "id": r.last_insert_rowid()
            })),
        )
            .into_response(),
        Err(e) => {
            tracing::error!("Erro ao criar produção em Rust: {}", e);
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "erro": "Erro ao salvar produção." })),
            )
                .into_response()
        }
    }
}

/// PUT /api/production/:pk/update/ (Edita rascunho/correção + upload seguro em Rust)
pub async fn update_production(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    Path(pk): Path<i64>,
    req: Request,
) -> Response {
    let mut payload = match parse_request_payload(req).await {
        Ok(p) => p,
        Err((st, msg)) => return (st, Json(json!({ "erro": msg }))).into_response(),
    };

    let row = sqlx::query(
        r#"
        SELECT
            titulo, disciplina, nivel, modelo_ia, prompts_ia, categoria,
            bncc, bncc_computacao, metodologia, duracao, recursos,
            experiencia, resultados, arquivo, exibir_autor, link_material, status
        FROM kipo_playground_producao
        WHERE id = ? AND user_id = ?
        "#,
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
            Json(json!({ "erro": "Produção não encontrada." })),
        )
            .into_response();
    };

    let current_status: String = r.try_get("status").unwrap_or_default();
    if current_status != "Correção solicitada" && current_status != "Rascunho" {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "erro": "Esta produção não pode ser editada no momento." })),
        )
            .into_response();
    }

    let mut arquivo_rel: String = r.try_get::<Option<String>, _>("arquivo").ok().flatten().unwrap_or_default();
    let remover_arquivo = payload
        .get_str("remover_arquivo")
        .map(parse_bool_str)
        .unwrap_or(false);
    if remover_arquivo {
        arquivo_rel.clear();
    }
    if let Some(file) = payload.files.remove("arquivo") {
        match validate_and_save_file(&state, file, "producoes", "arquivo", false).await {
            Ok(rel) => arquivo_rel = rel,
            Err(err) => {
                return (StatusCode::BAD_REQUEST, Json(json!({ "erro": err }))).into_response();
            }
        }
    }

    let pick = |key: &str, current: String, max_len: usize| -> String {
        match payload.get_str(key) {
            Some(v) => v.chars().take(max_len).collect(),
            None => current,
        }
    };

    let titulo = pick("titulo", r.try_get("titulo").unwrap_or_default(), 255);
    let disciplina = pick("disciplina", r.try_get("disciplina").unwrap_or_default(), 100);
    let nivel: String = if let Some(v) = payload.get_str("nivel_ensino") {
        v.chars().take(100).collect()
    } else if let Some(v) = payload.get_str("nivel") {
        v.chars().take(100).collect()
    } else {
        r.try_get("nivel").unwrap_or_default()
    };
    let modelo_ia = pick("modelo_ia", r.try_get("modelo_ia").unwrap_or_default(), 100);
    let prompts_ia = payload
        .get_str("prompts_ia")
        .map(|s| s.to_string())
        .unwrap_or_else(|| r.try_get::<Option<String>, _>("prompts_ia").ok().flatten().unwrap_or_default());
    let categoria = pick("categoria", r.try_get("categoria").unwrap_or_default(), 100);
    let bncc = payload
        .get_str("bncc")
        .map(|s| s.to_string())
        .unwrap_or_else(|| r.try_get::<Option<String>, _>("bncc").ok().flatten().unwrap_or_default());
    let bncc_comp = payload
        .get_str("bncc_computacao")
        .map(|s| s.to_string())
        .unwrap_or_else(|| r.try_get::<Option<String>, _>("bncc_computacao").ok().flatten().unwrap_or_default());
    let metodologia = pick(
        "metodologia",
        r.try_get::<Option<String>, _>("metodologia").ok().flatten().unwrap_or_default(),
        255,
    );
    let duracao = pick(
        "duracao",
        r.try_get::<Option<String>, _>("duracao").ok().flatten().unwrap_or_default(),
        100,
    );
    let experiencia = payload
        .get_str("experiencia")
        .map(|s| s.to_string())
        .unwrap_or_else(|| r.try_get::<Option<String>, _>("experiencia").ok().flatten().unwrap_or_default());
    let resultados = payload
        .get_str("resultados")
        .map(|s| s.to_string())
        .unwrap_or_else(|| r.try_get::<Option<String>, _>("resultados").ok().flatten().unwrap_or_default());
    let link_material = pick(
        "link_material",
        r.try_get::<Option<String>, _>("link_material").ok().flatten().unwrap_or_default(),
        500,
    );

    let mut exibir_autor: bool = r.try_get("exibir_autor").unwrap_or(false);
    if let Some(anon) = payload.get_str("anonimo") {
        exibir_autor = !parse_bool_str(anon);
    } else if let Some(ex) = payload.get_str("exibir_autor") {
        exibir_autor = parse_bool_str(ex);
    }

    let recursos = if payload.has_key("recursos") {
        payload
            .get_all("recursos")
            .into_iter()
            .filter(|s| !s.trim().is_empty())
            .collect::<Vec<_>>()
            .join(", ")
    } else {
        r.try_get::<Option<String>, _>("recursos").ok().flatten().unwrap_or_default()
    };

    let is_draft = payload.get_str("is_draft").map(parse_bool_str).unwrap_or(false);
    let novo_status = if is_draft {
        if current_status == "Correção solicitada" {
            "Correção solicitada"
        } else {
            "Rascunho"
        }
    } else {
        "Em revisão"
    };

    let mut tx = match state.db.begin().await {
        Ok(t) => t,
        Err(_) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "erro": "Erro interno ao atualizar." })),
            )
                .into_response()
        }
    };

    if let Err(e) = sqlx::query(
        r#"
        UPDATE kipo_playground_producao
        SET titulo = ?, disciplina = ?, nivel = ?, modelo_ia = ?, prompts_ia = ?,
            categoria = ?, bncc = ?, bncc_computacao = ?, metodologia = ?, duracao = ?,
            recursos = ?, experiencia = ?, resultados = ?, arquivo = ?,
            exibir_autor = ?, link_material = ?, status = ?
        WHERE id = ? AND user_id = ?
        "#,
    )
    .bind(titulo)
    .bind(disciplina)
    .bind(nivel)
    .bind(modelo_ia)
    .bind(prompts_ia)
    .bind(categoria)
    .bind(bncc)
    .bind(bncc_comp)
    .bind(metodologia)
    .bind(duracao)
    .bind(recursos)
    .bind(experiencia)
    .bind(resultados)
    .bind(arquivo_rel)
    .bind(exibir_autor)
    .bind(link_material)
    .bind(novo_status)
    .bind(pk)
    .bind(user.id)
    .execute(&mut *tx)
    .await
    {
        tracing::error!("Erro ao atualizar produção {} em Rust: {}", pk, e);
        let _ = tx.rollback().await;
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "erro": "Erro interno ao atualizar." })),
        )
            .into_response();
    }

    if !is_draft {
        let _ = sqlx::query("DELETE FROM kipo_playground_avaliacao WHERE producao_id = ?")
            .bind(pk)
            .execute(&mut *tx)
            .await;
    }

    if tx.commit().await.is_err() {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "erro": "Erro ao confirmar atualização." })),
        )
            .into_response();
    }

    (
        StatusCode::OK,
        Json(json!({ "mensagem": "Produção atualizada com sucesso!" })),
    )
        .into_response()
}

/// POST /api/forum/topicos/ (Cria tópico no fórum + anexo seguro + XP atômico em Rust)
pub async fn create_forum_topic(
    user: AuthUser,
    State(state): State<Arc<AppState>>,
    req: Request,
) -> Response {
    let mut payload = match parse_request_payload(req).await {
        Ok(p) => p,
        Err((st, msg)) => return (st, Json(json!({ "erro": msg }))).into_response(),
    };

    let titulo = payload.get_str("titulo").unwrap_or("").trim().to_string();
    let conteudo = payload.get_str("conteudo").unwrap_or("").trim().to_string();
    if titulo.is_empty() || conteudo.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "erro": "Título e conteúdo são obrigatórios." })),
        )
            .into_response();
    }

    let arquivo_rel: String = if let Some(file) = payload.files.remove("arquivo") {
        match validate_and_save_file(&state, file, "forum_anexos", "arquivo", false).await {
            Ok(rel) => rel,
            Err(err) => {
                return (StatusCode::BAD_REQUEST, Json(json!({ "erro": err }))).into_response();
            }
        }
    } else {
        String::new()
    };

    let categoria: String = payload
        .get_str("categoria")
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("Geral")
        .chars()
        .take(50)
        .collect();

    let producao_base_id: Option<i64> = match payload
        .get_str("producao_base_id")
        .and_then(|s| s.trim().parse::<i64>().ok())
    {
        Some(bid) => sqlx::query_scalar::<_, i64>(
            "SELECT id FROM kipo_playground_producao WHERE id = ? AND status = 'Aprovado'",
        )
        .bind(bid)
        .fetch_optional(&state.db)
        .await
        .ok()
        .flatten(),
        None => None,
    };

    let now_str = Utc::now().format("%Y-%m-%d %H:%M:%S%.6f").to_string();
    let mut tx = match state.db.begin().await {
        Ok(t) => t,
        Err(_) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "erro": "Erro ao criar tópico." })),
            )
                .into_response()
        }
    };

    let titulo_clean: String = titulo.chars().take(255).collect();
    if let Err(e) = sqlx::query(
        r#"
        INSERT INTO kipo_playground_topico (
            titulo, conteudo, categoria, resolvido, arquivo, data_criacao, autor_id, producao_base_id
        ) VALUES (?, ?, ?, 0, ?, ?, ?, ?)
        "#,
    )
    .bind(&titulo_clean)
    .bind(&conteudo)
    .bind(&categoria)
    .bind(&arquivo_rel)
    .bind(&now_str)
    .bind(user.id)
    .bind(producao_base_id)
    .execute(&mut *tx)
    .await
    {
        tracing::error!("Erro ao criar tópico no fórum em Rust: {}", e);
        let _ = tx.rollback().await;
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "erro": "Erro ao criar tópico." })),
        )
            .into_response();
    }

    let xp_topico: i64 = sqlx::query_scalar::<_, i64>(
        "SELECT xp_topico FROM kipo_playground_configuracaoxp WHERE id = 1",
    )
    .fetch_optional(&mut *tx)
    .await
    .ok()
    .flatten()
    .unwrap_or(5);

    if xp_topico > 0 {
        award_xp_tx(
            &mut tx,
            user.id,
            xp_topico,
            &format!("Novo tópico aberto: {}", titulo_clean),
            &now_str,
        )
        .await;
    }

    if tx.commit().await.is_err() {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "erro": "Erro ao confirmar criação do tópico." })),
        )
            .into_response();
    }

    (
        StatusCode::CREATED,
        Json(json!({
            "mensagem": format!("Tópico criado com sucesso! Você ganhou +{} XP.", xp_topico),
            "xp_ganho": xp_topico
        })),
    )
        .into_response()
}
