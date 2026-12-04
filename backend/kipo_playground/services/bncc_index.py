"""
Índice rápido em memória (<2ms por busca) das habilidades oficiais da BNCC
extraídas dos arquivos fatiados em `backend/bncc_fatiada/`.

Permite:
1. Resolver a descrição oficial exata de qualquer código BNCC falado (ex: EF06HI07).
2. Encontrar as ~6 habilidades oficiais mais aderentes ao relato do professor sem custo de IA.
3. Validar e enriquecer os códigos retornados pelo LLM, impedindo códigos inventados.
"""

from __future__ import annotations

import os
import re
import unicodedata
from functools import lru_cache
from pathlib import Path
from typing import Any

from django.conf import settings

_SKILL_PATTERN = re.compile(
    r"\(((?:EF|EM|EI)\d{2}[A-Z]{2,4}\d{2,3})\)\s*((?:(?!\((?:EF|EM|EI)\d{2}[A-Z]{2,4}\d{2,3}\))[^|\n])+)"
)

_STOPWORDS = {
    "a", "as", "o", "os", "um", "uma", "uns", "umas", "de", "do", "da", "dos", "das",
    "em", "no", "na", "nos", "nas", "por", "para", "com", "sem", "sob", "sobre",
    "entre", "ate", "apos", "ante", "e", "ou", "mas", "que", "se", "ao", "aos",
    "como", "mais", "menos", "muito", "muita", "muitos", "muitas", "tambem", "ja",
    "foi", "eram", "foram", "ser", "sao", "esta", "estao", "estava", "fiz", "fizeram",
    "aula", "aulas", "alunos", "aluno", "estudantes", "turma", "professor", "professora",
    "usando", "usei", "usamos", "atraves", "partir", "diferentes", "diversas", "diversos",
    "suas", "seus", "sua", "seu", "isso", "isto", "esse", "essa", "este", "esta",
    "eles", "elas", "nosso", "nossa", "pelo", "pela", "pelos", "pelas", "meio",
    "forma", "formas", "modo", "modos", "partir", "relacao", "contexto", "processo",
}

_DISCIPLINA_TO_BNCC_FILES = {
    "historia": ("fundamental/historia.md", "medio/ciencias_humanas_e_sociais_aplicadas.md"),
    "geografia": ("fundamental/geografia.md", "medio/ciencias_humanas_e_sociais_aplicadas.md"),
    "filosofia": ("medio/ciencias_humanas_e_sociais_aplicadas.md",),
    "sociologia": ("medio/ciencias_humanas_e_sociais_aplicadas.md",),
    "matematica": ("fundamental/matematica.md", "medio/matematica_e_suas_tecnologias.md"),
    "lingua portuguesa": ("fundamental/lingua_portuguesa.md", "medio/linguagens_e_suas_tecnologias.md"),
    "portugues": ("fundamental/lingua_portuguesa.md", "medio/linguagens_e_suas_tecnologias.md"),
    "ingles": ("fundamental/lingua_inglesa.md", "medio/linguagens_e_suas_tecnologias.md"),
    "lingua inglesa": ("fundamental/lingua_inglesa.md", "medio/linguagens_e_suas_tecnologias.md"),
    "arte": ("fundamental/arte.md", "medio/linguagens_e_suas_tecnologias.md"),
    "educacao fisica": ("fundamental/educacao_fisica.md", "medio/linguagens_e_suas_tecnologias.md"),
    "ciencias": ("fundamental/ciencias.md", "medio/ciencias_da_natureza_e_suas_tecnologias.md"),
    "biologia": ("medio/ciencias_da_natureza_e_suas_tecnologias.md", "fundamental/ciencias.md"),
    "fisica": ("medio/ciencias_da_natureza_e_suas_tecnologias.md", "fundamental/ciencias.md"),
    "quimica": ("medio/ciencias_da_natureza_e_suas_tecnologias.md", "fundamental/ciencias.md"),
    "ensino religioso": ("fundamental/ensino_religioso.md",),
}


def _normalize(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", (text or "").lower())
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch))


def _tokenize(text: str) -> set[str]:
    norm = _normalize(text)
    words = re.findall(r"[a-z0-9]{3,}", norm)
    return {w for w in words if w not in _STOPWORDS}


@lru_cache(maxsize=1)
def _load_bncc_index() -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]]]:
    """
    Carrega e indexa uma única vez todas as habilidades oficiais dos arquivos
    `backend/bncc_fatiada/**/*.md`.
    """
    base_dir = Path(getattr(settings, "BASE_DIR", Path(__file__).resolve().parents[2])) / "bncc_fatiada"
    by_code: dict[str, dict[str, Any]] = {}
    all_entries: list[dict[str, Any]] = []

    if not base_dir.is_dir():
        return by_code, all_entries

    for root, _, files in os.walk(base_dir):
        for fname in sorted(files):
            if not fname.endswith(".md"):
                continue
            fpath = Path(root) / fname
            rel_path = fpath.relative_to(base_dir).as_posix().lower()
            stage = rel_path.split("/", 1)[0]

            try:
                content = fpath.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                continue

            for match in _SKILL_PATTERN.finditer(content):
                code = match.group(1).upper().strip()
                desc = " ".join(match.group(2).split()).strip(" .;-|")
                if not code or len(desc) < 15:
                    continue
                if not desc.endswith("."):
                    desc = f"{desc}."

                if code in by_code:
                    continue

                entry = {
                    "codigo": code,
                    "descricao": desc,
                    "rel_path": rel_path,
                    "stage": stage,
                    "tokens": _tokenize(desc),
                }
                by_code[code] = entry
                all_entries.append(entry)

    return by_code, all_entries


def lookup_official_bncc(code: str) -> dict[str, str] | None:
    """Retorna {'codigo', 'descricao'} oficiais se o código existir na BNCC local."""
    if not code:
        return None
    by_code, _ = _load_bncc_index()
    entry = by_code.get(code.strip().upper())
    if not entry:
        return None
    return {"codigo": entry["codigo"], "descricao": entry["descricao"]}


def _detect_grade_digit(text: str) -> str | None:
    m = re.search(r"\b([1-9])[º°o]?\s*ano\b", _normalize(text))
    return m.group(1) if m else None


def search_official_bncc(
    text: str,
    disciplina: str = "",
    nivel: str = "",
    top_k: int = 6,
) -> list[dict[str, str]]:
    """
    Busca em <2ms as habilidades oficiais da BNCC mais relevantes ao relato do professor.
    """
    _, all_entries = _load_bncc_index()
    if not all_entries or not (text or "").strip():
        return []

    query_tokens = _tokenize(text)
    if not query_tokens:
        return []

    norm_disc = _normalize(disciplina)
    norm_nivel = _normalize(nivel)
    preferred_files = set(_DISCIPLINA_TO_BNCC_FILES.get(norm_disc, ()))
    grade_digit = _detect_grade_digit(text)

    want_stage = ""
    if "medio" in norm_nivel:
        want_stage = "medio"
    elif "fundamental" in norm_nivel:
        want_stage = "fundamental"

    # Primeiro filtra candidatos por disciplina/etapa quando disponível
    pool = all_entries
    if preferred_files:
        filtered = [e for e in all_entries if e["rel_path"] in preferred_files]
        if want_stage:
            stage_filtered = [e for e in filtered if e["stage"] == want_stage]
            if stage_filtered:
                filtered = stage_filtered
        if filtered:
            pool = filtered
    elif want_stage:
        stage_filtered = [e for e in all_entries if e["stage"] == want_stage]
        if stage_filtered:
            pool = stage_filtered

    scored: list[tuple[float, dict[str, Any]]] = []
    for entry in pool:
        overlap = query_tokens & entry["tokens"]
        if not overlap:
            continue
        score = float(len(overlap))
        code = entry["codigo"]

        # Bônus se bater exatamente o ano escolar citado (ex: EF06... para "6º ano")
        if grade_digit and code.startswith(f"EF0{grade_digit}"):
            score += 2.5
        elif "fundamental 1" in norm_nivel and code.startswith(("EF01", "EF02", "EF03", "EF04", "EF05", "EF15", "EF12", "EF35")):
            score += 1.0
        elif "fundamental 2" in norm_nivel and code.startswith(("EF06", "EF07", "EF08", "EF09", "EF69", "EF67", "EF89")):
            score += 1.0
        elif "medio" in norm_nivel and code.startswith("EM"):
            score += 1.0

        scored.append((score, entry))

    scored.sort(key=lambda item: (-item[0], item[1]["codigo"]))
    return [
        {"codigo": entry["codigo"], "descricao": entry["descricao"]}
        for _, entry in scored[:top_k]
    ]


def verify_and_enrich_bncc(
    raw_items: Any,
    fallback_candidates: list[dict[str, str]] | None = None,
    explicit_codes: list[str] | None = None,
    max_items: int = 3,
) -> str:
    """
    Valida códigos BNCC contra o índice oficial:
    - Sempre inclui códigos explicitamente citados na fala (com descrição oficial!).
    - Para códigos sugeridos pela IA, substitui pela descrição oficial exata se o código existir.
    - Descarta códigos alucinados que não existem na BNCC oficial (substituindo pelos melhores candidatos reais).
    """
    by_code, _ = _load_bncc_index()
    verified: list[dict[str, str]] = []
    seen: set[str] = set()

    def _add_code(code: str, fallback_desc: str = "") -> None:
        clean_code = (code or "").strip().upper()
        if not clean_code or clean_code in seen:
            return
        official = by_code.get(clean_code)
        if official:
            seen.add(clean_code)
            verified.append({"codigo": clean_code, "descricao": official["descricao"]})
        elif not by_code and fallback_desc:
            # Apenas se os arquivos bncc_fatiada não existirem no ambiente de teste
            seen.add(clean_code)
            verified.append({"codigo": clean_code, "descricao": fallback_desc.strip()})

    # 1. Prioridade absoluta: códigos que o próprio professor falou
    for code in explicit_codes or []:
        _add_code(code)

    # 2. Códigos escolhidos pela IA (validados contra o índice oficial)
    if isinstance(raw_items, str):
        for code in re.findall(r"\b((?:EF|EM|EI)\d{2}[A-Z]{2,4}\d{2,3})\b", raw_items, re.IGNORECASE):
            _add_code(code)
    elif isinstance(raw_items, list):
        for item in raw_items:
            if isinstance(item, str):
                m = re.search(r"\b((?:EF|EM|EI)\d{2}[A-Z]{2,4}\d{2,3})\b", item, re.IGNORECASE)
                if m:
                    _add_code(m.group(1), item)
            elif isinstance(item, dict):
                code = str(item.get("codigo") or item.get("code") or "").strip()
                desc = str(item.get("descricao") or item.get("description") or "").strip()
                if code:
                    _add_code(code, desc)

    # 3. Se a IA não acertou nenhum código oficial, usa os melhores candidatos reais da busca local
    if not verified and fallback_candidates:
        for cand in fallback_candidates[:2]:
            _add_code(cand.get("codigo", ""), cand.get("descricao", ""))

    return "\n\n".join(
        f"{item['codigo']} - {item['descricao']}" for item in verified[:max_items]
    )
