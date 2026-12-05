use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

use once_cell::sync::Lazy;
use regex::Regex;
use serde::Serialize;
use unicode_normalization::UnicodeNormalization;

static SKILL_PATTERN: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"\(((?:EF|EM|EI)\d{2}[A-Z]{2,4}\d{2,3})\)\s*([^|\n]+)").unwrap()
});

static NEXT_CODE_PATTERN: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"\(((?:EF|EM|EI)\d{2}[A-Z]{2,4}\d{2,3})\)").unwrap());

static WORD_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"[a-z0-9]{3,}").unwrap());
static GRADE_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"\b([1-9])[º°o]?\s*ano\b").unwrap());
static CODE_INLINE_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)\b((?:EF|EM|EI)\d{2}[A-Z]{2,4}\d{2,3})\b").unwrap());

static STOPWORDS: Lazy<HashSet<&'static str>> = Lazy::new(|| {
    [
        "as", "os", "um", "uma", "uns", "umas", "de", "do", "da", "dos", "das",
        "em", "no", "na", "nos", "nas", "por", "para", "com", "sem", "sob", "sobre",
        "entre", "ate", "apos", "ante", "mas", "que", "ao", "aos", "como", "mais",
        "menos", "muito", "muita", "muitos", "muitas", "tambem", "foi", "eram",
        "foram", "ser", "sao", "esta", "estao", "estava", "fiz", "fizeram", "aula",
        "aulas", "alunos", "aluno", "estudantes", "turma", "professor", "professora",
        "usando", "usei", "usamos", "atraves", "partir", "diferentes", "diversas",
        "diversos", "suas", "seus", "sua", "seu", "isso", "isto", "esse", "essa",
        "este", "esta", "eles", "elas", "nosso", "nossa", "pelo", "pela", "pelos",
        "pelas", "meio", "forma", "formas", "modo", "modos", "relacao", "contexto",
        "processo",
    ]
    .into_iter()
    .collect()
});

#[derive(Debug, Clone, Serialize)]
pub struct BnccSkill {
    pub codigo: String,
    pub descricao: String,
}

#[derive(Debug, Clone)]
struct BnccEntry {
    codigo: String,
    descricao: String,
    rel_path: String,
    stage: String,
    tokens: HashSet<String>,
}

pub struct BnccIndex {
    by_code: HashMap<String, BnccEntry>,
    entries: Vec<BnccEntry>,
}

pub fn normalize_pt(text: &str) -> String {
    text.to_lowercase()
        .nfkd()
        .filter(|c| !unicode_normalization::char::is_combining_mark(*c))
        .collect()
}

fn tokenize(text: &str) -> HashSet<String> {
    let norm = normalize_pt(text);
    WORD_RE
        .find_iter(&norm)
        .map(|m| m.as_str().to_string())
        .filter(|w| !STOPWORDS.contains(w.as_str()))
        .collect()
}

fn disciplina_files(norm_disc: &str) -> &'static [&'static str] {
    match norm_disc {
        "historia" => &["fundamental/historia.md", "medio/ciencias_humanas_e_sociais_aplicadas.md"],
        "geografia" => &["fundamental/geografia.md", "medio/ciencias_humanas_e_sociais_aplicadas.md"],
        "filosofia" | "sociologia" => &["medio/ciencias_humanas_e_sociais_aplicadas.md"],
        "matematica" => &["fundamental/matematica.md", "medio/matematica_e_suas_tecnologias.md"],
        "lingua portuguesa" | "portugues" => &["fundamental/lingua_portuguesa.md", "medio/linguagens_e_suas_tecnologias.md"],
        "ingles" | "lingua inglesa" => &["fundamental/lingua_inglesa.md", "medio/linguagens_e_suas_tecnologias.md"],
        "arte" => &["fundamental/arte.md", "medio/linguagens_e_suas_tecnologias.md"],
        "educacao fisica" => &["fundamental/educacao_fisica.md", "medio/linguagens_e_suas_tecnologias.md"],
        "ciencias" => &["fundamental/ciencias.md", "medio/ciencias_da_natureza_e_suas_tecnologias.md"],
        "biologia" | "fisica" | "quimica" => &["medio/ciencias_da_natureza_e_suas_tecnologias.md", "fundamental/ciencias.md"],
        "ensino religioso" => &["fundamental/ensino_religioso.md"],
        _ => &[],
    }
}

fn walk_md_files(dir: &Path, root: &Path, out: &mut Vec<(String, String)>) {
    let Ok(rd) = fs::read_dir(dir) else {
        return;
    };
    let mut paths: Vec<_> = rd.filter_map(|e| e.ok()).map(|e| e.path()).collect();
    paths.sort();

    for path in paths {
        if path.is_dir() {
            walk_md_files(&path, root, out);
        } else if path.extension().and_then(|s| s.to_str()) == Some("md") {
            if let (Ok(rel), Ok(content)) = (path.strip_prefix(root), fs::read_to_string(&path)) {
                let rel_str = rel.to_string_lossy().replace('\\', "/").to_lowercase();
                out.push((rel_str, content));
            }
        }
    }
}

impl BnccIndex {
    pub fn load_from_dir(dir_path: &str) -> Self {
        let root = Path::new(dir_path);
        let mut files = Vec::new();
        if root.is_dir() {
            walk_md_files(root, root, &mut files);
        }

        let mut by_code = HashMap::new();
        let mut entries = Vec::new();

        for (rel_path, content) in files {
            let stage = rel_path.split('/').next().unwrap_or("").to_string();
            // Divide cada linha em ocorrências individuais de (CODIGO) descricao
            for line in content.lines() {
                let matches: Vec<_> = NEXT_CODE_PATTERN.find_iter(line).collect();
                if matches.is_empty() {
                    continue;
                }
                for idx in 0..matches.len() {
                    let start = matches[idx].start();
                    let end = if idx + 1 < matches.len() {
                        matches[idx + 1].start()
                    } else {
                        line.len()
                    };
                    let slice = &line[start..end];
                    if let Some(cap) = SKILL_PATTERN.captures(slice) {
                        let code = cap[1].trim().to_uppercase();
                        let mut desc: String = cap[2]
                            .split_whitespace()
                            .collect::<Vec<_>>()
                            .join(" ")
                            .trim_matches(|c| matches!(c, ' ' | '.' | ';' | '-' | '|'))
                            .to_string();
                        if code.is_empty() || desc.len() < 15 || by_code.contains_key(&code) {
                            continue;
                        }
                        if !desc.ends_with('.') {
                            desc.push('.');
                        }
                        let entry = BnccEntry {
                            codigo: code.clone(),
                            descricao: desc.clone(),
                            rel_path: rel_path.clone(),
                            stage: stage.clone(),
                            tokens: tokenize(&desc),
                        };
                        by_code.insert(code, entry.clone());
                        entries.push(entry);
                    }
                }
            }
        }

        Self { by_code, entries }
    }

    pub fn len(&self) -> usize {
        self.by_code.len()
    }

    pub fn lookup(&self, code: &str) -> Option<BnccSkill> {
        self.by_code
            .get(&code.trim().to_uppercase())
            .map(|e| BnccSkill {
                codigo: e.codigo.clone(),
                descricao: e.descricao.clone(),
            })
    }

    pub fn search(&self, text: &str, disciplina: &str, nivel: &str, top_k: usize) -> Vec<BnccSkill> {
        let query_tokens = tokenize(text);
        if query_tokens.is_empty() || self.entries.is_empty() {
            return Vec::new();
        }

        let norm_disc = normalize_pt(disciplina);
        let norm_nivel = normalize_pt(nivel);
        let preferred_files: HashSet<&str> = disciplina_files(&norm_disc).iter().copied().collect();
        let grade_digit = GRADE_RE
            .captures(&normalize_pt(text))
            .and_then(|c| c.get(1))
            .map(|m| m.as_str().to_string());

        let want_stage = if norm_nivel.contains("medio") {
            "medio"
        } else if norm_nivel.contains("fundamental") {
            "fundamental"
        } else {
            ""
        };

        let mut pool: Vec<&BnccEntry> = if !preferred_files.is_empty() {
            let f: Vec<_> = self
                .entries
                .iter()
                .filter(|e| preferred_files.contains(e.rel_path.as_str()))
                .collect();
            if !want_stage.is_empty() {
                let sf: Vec<_> = f.iter().copied().filter(|e| e.stage == want_stage).collect();
                if !sf.is_empty() { sf } else { f }
            } else {
                f
            }
        } else if !want_stage.is_empty() {
            self.entries
                .iter()
                .filter(|e| e.stage == want_stage)
                .collect()
        } else {
            self.entries.iter().collect()
        };

        if pool.is_empty() {
            pool = self.entries.iter().collect();
        }

        let mut scored: Vec<(f32, &BnccEntry)> = Vec::new();
        for entry in pool {
            let overlap = query_tokens.intersection(&entry.tokens).count();
            if overlap == 0 {
                continue;
            }
            let mut score = overlap as f32;
            let code = entry.codigo.as_str();
            if let Some(ref g) = grade_digit {
                if code.starts_with(&format!("EF0{}", g)) {
                    score += 2.5;
                }
            } else if norm_nivel.contains("fundamental 1")
                && (code.starts_with("EF01")
                    || code.starts_with("EF02")
                    || code.starts_with("EF03")
                    || code.starts_with("EF04")
                    || code.starts_with("EF05")
                    || code.starts_with("EF15")
                    || code.starts_with("EF35"))
            {
                score += 1.0;
            } else if norm_nivel.contains("fundamental 2")
                && (code.starts_with("EF06")
                    || code.starts_with("EF07")
                    || code.starts_with("EF08")
                    || code.starts_with("EF09")
                    || code.starts_with("EF69"))
            {
                score += 1.0;
            } else if norm_nivel.contains("medio") && code.starts_with("EM") {
                score += 1.0;
            }
            scored.push((score, entry));
        }

        scored.sort_by(|a, b| {
            b.0.partial_cmp(&a.0)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| a.1.codigo.cmp(&b.1.codigo))
        });

        scored
            .into_iter()
            .take(top_k)
            .map(|(_, e)| BnccSkill {
                codigo: e.codigo.clone(),
                descricao: e.descricao.clone(),
            })
            .collect()
    }

    pub fn verify_and_format(
        &self,
        raw_val: Option<&serde_json::Value>,
        fallback_candidates: &[BnccSkill],
        explicit_codes: &[String],
        max_items: usize,
    ) -> String {
        let mut verified: Vec<BnccSkill> = Vec::new();
        let mut seen: HashSet<String> = HashSet::new();

        {
            let mut push_code = |code: &str| {
                let clean = code.trim().to_uppercase();
                if clean.is_empty() || seen.contains(&clean) {
                    return;
                }
                if let Some(official) = self.lookup(&clean) {
                    seen.insert(clean);
                    verified.push(official);
                }
            };

            for c in explicit_codes {
                push_code(c);
            }

            if let Some(val) = raw_val {
                match val {
                    serde_json::Value::String(s) => {
                        for cap in CODE_INLINE_RE.captures_iter(s) {
                            push_code(&cap[1]);
                        }
                    }
                    serde_json::Value::Array(arr) => {
                        for item in arr {
                            if let Some(s) = item.as_str() {
                                if let Some(cap) = CODE_INLINE_RE.captures(s) {
                                    push_code(&cap[1]);
                                }
                            } else if let Some(obj) = item.as_object() {
                                if let Some(c) = obj
                                    .get("codigo")
                                    .or_else(|| obj.get("code"))
                                    .and_then(|v| v.as_str())
                                {
                                    push_code(c);
                                }
                            }
                        }
                    }
                    _ => {}
                }
            }
        }

        if verified.is_empty() {
            for cand in fallback_candidates.iter().take(2) {
                let clean = cand.codigo.trim().to_uppercase();
                if !clean.is_empty() && !seen.contains(&clean) {
                    if let Some(official) = self.lookup(&clean) {
                        seen.insert(clean);
                        verified.push(official);
                    }
                }
            }
        }

        verified
            .into_iter()
            .take(max_items)
            .map(|s| format!("{} - {}", s.codigo, s.descricao))
            .collect::<Vec<_>>()
            .join("\n\n")
    }

    pub fn verify_as_array(
        &self,
        raw_val: Option<&serde_json::Value>,
        fallback_candidates: &[BnccSkill],
        max_items: usize,
    ) -> Vec<BnccSkill> {
        let mut verified = Vec::new();
        let mut seen = HashSet::new();

        {
            let mut push_code = |code: &str, fallback_desc: &str| {
                let clean = code.trim().to_uppercase();
                if clean.is_empty() || seen.contains(&clean) {
                    return;
                }
                if let Some(official) = self.lookup(&clean) {
                    seen.insert(clean);
                    verified.push(official);
                } else if self.by_code.is_empty() && !fallback_desc.is_empty() {
                    seen.insert(clean.clone());
                    verified.push(BnccSkill {
                        codigo: clean,
                        descricao: fallback_desc.to_string(),
                    });
                }
            };

            if let Some(serde_json::Value::Array(arr)) = raw_val {
                for item in arr {
                    if let Some(s) = item.as_str() {
                        if let Some(cap) = CODE_INLINE_RE.captures(s) {
                            push_code(&cap[1], s);
                        }
                    } else if let Some(obj) = item.as_object() {
                        let c = obj
                            .get("codigo")
                            .or_else(|| obj.get("code"))
                            .and_then(|v| v.as_str())
                            .unwrap_or("");
                        let d = obj
                            .get("descricao")
                            .or_else(|| obj.get("description"))
                            .and_then(|v| v.as_str())
                            .unwrap_or("");
                        if !c.is_empty() {
                            push_code(c, d);
                        }
                    }
                }
            }
        }

        if verified.is_empty() {
            for cand in fallback_candidates.iter().take(2) {
                let clean = cand.codigo.trim().to_uppercase();
                if !clean.is_empty() && !seen.contains(&clean) {
                    if let Some(official) = self.lookup(&clean) {
                        seen.insert(clean);
                        verified.push(official);
                    } else if self.by_code.is_empty() && !cand.descricao.is_empty() {
                        seen.insert(clean.clone());
                        verified.push(BnccSkill {
                            codigo: clean,
                            descricao: cand.descricao.clone(),
                        });
                    }
                }
            }
        }
        verified.truncate(max_items);
        verified
    }
}

pub fn extract_bncc_codes(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    for cap in CODE_INLINE_RE.captures_iter(text) {
        let code = cap[1].to_uppercase();
        if !out.contains(&code) {
            out.push(code);
        }
    }
    out
}
