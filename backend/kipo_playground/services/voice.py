"""
Cliente de integração com o T.E.I.A Voice Worker remoto (faster-whisper via Tailscale).

Conformidade LGPD:
- O áudio enviado pelo navegador é mantido apenas em memória durante o encaminhamento
  ao worker remoto e descartado imediatamente ao fim da requisição.
- Nenhum arquivo de áudio é salvo no disco do servidor Django.
"""

from __future__ import annotations

import json
import logging
import os
import re
import time
from typing import Any

import requests
from django.conf import settings
from django.core.cache import cache

from .bncc_index import lookup_official_bncc, search_official_bncc, verify_and_enrich_bncc

logger = logging.getLogger(__name__)

VOICE_STATUS_CACHE_KEY = "teia_voice_worker_status_v1"
VOICE_STATUS_CACHE_TTL = 20  # segundos

ALLOWED_AUDIO_EXTENSIONS = {
    ".webm",
    ".ogg",
    ".oga",
    ".mp4",
    ".m4a",
    ".wav",
    ".mp3",
    ".mpeg",
    ".flac",
}

ALLOWED_MIME_EXACT = {
    "video/webm",
    "video/mp4",
    "application/ogg",
    "application/octet-stream",  # fallback apenas quando a extensão é explicitamente válida
}


class VoiceValidationError(Exception):
    """Erro de validação do arquivo de áudio enviado pelo cliente."""


class VoiceServiceUnavailable(Exception):
    """Worker de voz não configurado ou temporariamente inacessível (PC desligado/rede)."""


class VoiceTranscriptionError(Exception):
    """Erro retornado pelo worker remoto durante a transcrição."""


def _get_voice_config() -> tuple[str, str, float, float, int]:
    base_url = (getattr(settings, "VOICE_API_URL", "") or "").strip().rstrip("/")
    api_key = (getattr(settings, "VOICE_API_KEY", "") or "").strip()
    connect_timeout = float(getattr(settings, "VOICE_API_CONNECT_TIMEOUT", 5.0))
    read_timeout = float(getattr(settings, "VOICE_API_TIMEOUT", 45.0))
    max_mb = max(1, int(getattr(settings, "VOICE_MAX_AUDIO_MB", 20)))
    return base_url, api_key, connect_timeout, read_timeout, max_mb


def validate_uploaded_audio(uploaded_file) -> tuple[str, str, bytes]:
    """
    Valida nome, extensão, MIME e tamanho do arquivo de áudio enviado.
    Retorna (filename, content_type, audio_bytes).
    """
    if uploaded_file is None:
        raise VoiceValidationError("Nenhum arquivo de áudio foi enviado.")

    _, _, _, _, max_mb = _get_voice_config()
    max_bytes = max_mb * 1024 * 1024

    raw_name = getattr(uploaded_file, "name", "") or "gravacao.webm"
    safe_name = os.path.basename(raw_name).strip() or "gravacao.webm"
    _, ext = os.path.splitext(safe_name.lower())

    raw_mime = (getattr(uploaded_file, "content_type", "") or "").split(";")[0].strip().lower()

    ext_ok = ext in ALLOWED_AUDIO_EXTENSIONS
    mime_ok = raw_mime.startswith("audio/") or raw_mime in ALLOWED_MIME_EXACT

    if raw_mime == "application/octet-stream" and not ext_ok:
        raise VoiceValidationError(
            "Formato de áudio não suportado. Use gravação do microfone ou arquivo webm, ogg, mp4, m4a, wav ou mp3."
        )

    if not ext_ok and not mime_ok:
        raise VoiceValidationError(
            "Arquivo inválido. Envie apenas áudio (webm, ogg, mp4, m4a, wav ou mp3)."
        )

    if ext and not ext_ok:
        raise VoiceValidationError(
            f"Extensão '{ext}' não permitida. Formatos aceitos: webm, ogg, mp4, m4a, wav, mp3, flac."
        )

    reported_size = getattr(uploaded_file, "size", None)
    if reported_size is not None and reported_size > max_bytes:
        raise VoiceValidationError(f"O áudio excede o limite máximo de {max_mb} MB.")

    audio_bytes = uploaded_file.read(max_bytes + 1)
    if not audio_bytes:
        raise VoiceValidationError("O áudio gravado está vazio. Tente falar novamente.")

    if len(audio_bytes) > max_bytes:
        raise VoiceValidationError(f"O áudio excede o limite máximo de {max_mb} MB.")

    effective_mime = raw_mime if (raw_mime.startswith("audio/") or raw_mime in {"video/webm", "video/mp4", "application/ogg"}) else "audio/webm"
    return safe_name, effective_mime, audio_bytes


def check_voice_worker_status(force_refresh: bool = False) -> dict[str, Any]:
    """
    Consulta o /health do Voice Worker remoto com cache curto (20s)
    para que o frontend saiba rapidamente se a GPU remota está online.
    """
    base_url, api_key, connect_timeout, _, max_mb = _get_voice_config()

    if not base_url or not api_key:
        return {
            "configured": False,
            "online": False,
            "model": None,
            "device": None,
            "max_audio_mb": max_mb,
            "detail": "Worker de voz ainda não configurado no servidor (.env).",
        }

    if not force_refresh:
        cached = cache.get(VOICE_STATUS_CACHE_KEY)
        if cached is not None:
            return cached

    result: dict[str, Any]
    try:
        resp = requests.get(
            f"{base_url}/health",
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=(min(connect_timeout, 3.0), 4.0),
        )
        if resp.status_code == 200:
            payload = resp.json() if resp.content else {}
            ready = bool(payload.get("ready", payload.get("status") == "ok"))
            llm_online = bool(payload.get("llm_online", False))
            llm_model = payload.get("llm_model")
            detail_msg = (
                "Voz GPU + LLM GPU prontos."
                if (ready and llm_online)
                else ("Voz GPU pronta (LLM usando servidor de fallback)." if ready else "Modelo de voz ainda carregando na GPU.")
            )
            result = {
                "configured": True,
                "online": ready,
                "model": payload.get("model"),
                "device": payload.get("device"),
                "compute_type": payload.get("compute_type"),
                "llm_online": llm_online,
                "llm_model": llm_model,
                "max_audio_mb": max_mb,
                "detail": detail_msg,
            }
        elif resp.status_code in (401, 403):
            result = {
                "configured": True,
                "online": False,
                "model": None,
                "device": None,
                "max_audio_mb": max_mb,
                "detail": "Falha de autenticação com o worker de voz (verifique VOICE_API_KEY).",
            }
        else:
            result = {
                "configured": True,
                "online": False,
                "model": None,
                "device": None,
                "max_audio_mb": max_mb,
                "detail": f"Worker de voz retornou status HTTP {resp.status_code}.",
            }
    except requests.RequestException:
        result = {
            "configured": True,
            "online": False,
            "model": None,
            "device": None,
            "max_audio_mb": max_mb,
            "detail": "PC de transcrição em GPU está offline ou inacessível no momento.",
        }

    cache.set(VOICE_STATUS_CACHE_KEY, result, VOICE_STATUS_CACHE_TTL)
    return result


def transcribe_audio_remote(
    uploaded_file,
    language: str = "pt",
    prompt: str = "",
) -> dict[str, Any]:
    """
    Valida o áudio em memória e encaminha ao Voice Worker remoto via HTTP Bearer.
    """
    base_url, api_key, connect_timeout, read_timeout, _ = _get_voice_config()
    if not base_url or not api_key:
        raise VoiceServiceUnavailable(
            "Serviço de transcrição por voz ainda não está configurado no servidor."
        )

    filename, content_type, audio_bytes = validate_uploaded_audio(uploaded_file)

    data: dict[str, str] = {"language": (language or "pt").strip()[:10] or "pt"}
    if prompt and prompt.strip():
        data["prompt"] = prompt.strip()[:1000]

    try:
        resp = requests.post(
            f"{base_url}/v1/audio/transcriptions",
            headers={"Authorization": f"Bearer {api_key}"},
            files={"file": (filename, audio_bytes, content_type)},
            data=data,
            timeout=(connect_timeout, read_timeout),
        )
    except requests.Timeout as exc:
        logger.warning("Timeout ao transcrever áudio no worker remoto: %s", exc)
        cache.delete(VOICE_STATUS_CACHE_KEY)
        raise VoiceServiceUnavailable(
            "O computador de transcrição demorou para responder. Verifique se o worker está ativo ou tente um áudio mais curto."
        ) from exc
    except requests.ConnectionError as exc:
        logger.warning("Worker de voz inacessível: %s", exc)
        cache.delete(VOICE_STATUS_CACHE_KEY)
        raise VoiceServiceUnavailable(
            "O computador de transcrição por voz está offline no momento."
        ) from exc
    except requests.RequestException as exc:
        logger.warning("Erro de rede ao contatar worker de voz: %s", exc)
        cache.delete(VOICE_STATUS_CACHE_KEY)
        raise VoiceServiceUnavailable(
            "Não foi possível conectar ao serviço de transcrição por voz."
        ) from exc
    finally:
        del audio_bytes

    if resp.status_code == 200:
        try:
            payload = resp.json()
        except ValueError as exc:
            raise VoiceTranscriptionError("Resposta inválida do serviço de voz.") from exc
        return {
            "text": (payload.get("text") or "").strip(),
            "language": payload.get("language", data["language"]),
            "duration_seconds": payload.get("duration_seconds", 0.0),
            "processing_seconds": payload.get("processing_seconds", 0.0),
            "model": payload.get("model", "whisper"),
        }

    if resp.status_code in (401, 403):
        logger.error("Worker de voz rejeitou VOICE_API_KEY (HTTP %s).", resp.status_code)
        raise VoiceServiceUnavailable(
            "Erro de autenticação entre o servidor T.E.I.A e o worker de voz."
        )

    if resp.status_code == 413:
        raise VoiceValidationError("O áudio excede o tamanho máximo aceito pelo worker de voz.")

    if resp.status_code == 503:
        raise VoiceServiceUnavailable("O modelo de voz ainda está carregando na GPU. Aguarde alguns segundos.")

    detail = ""
    try:
        detail = resp.json().get("detail", "")
    except ValueError:
        detail = ""
    logger.warning("Worker de voz retornou HTTP %s: %s", resp.status_code, detail)
    raise VoiceTranscriptionError(
        detail or "Não foi possível transcrever o áudio enviado. Tente gravar novamente."
    )


# ==============================================================================
# Extração estruturada dos campos do T.E.I.A a partir da fala do professor
# ==============================================================================
NIVEIS_VALIDOS = [
    "Fundamental 1",
    "Fundamental 2",
    "Ensino Médio",
    "Ensino Superior",
]

CATEGORIAS_VALIDAS = [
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
]

RECURSOS_PADRAO = [
    "Projetor",
    "Internet / Wi-Fi",
    "Celulares (BYOD)",
    "Laboratório de Informática",
    "Tablets",
    "Quadro Branco",
    "IA Generativa",
    "Jogos",
    "Livro Didático",
]

_DISCIPLINAS_PADRAO = [
    ("Língua Portuguesa", [r"\bportugu[eê]s\b", r"\bl[ií]ngua portuguesa\b", r"\breda[cç][aã]o\b", r"\bliteratura\b"]),
    ("Matemática", [r"\bmatem[aá]tica\b", r"\b[aá]lgebra\b", r"\bgeometria\b", r"\bfra[cç][oõ]es\b"]),
    ("História", [r"\bhist[oó]ria\b"]),
    ("Geografia", [r"\bgeografia\b"]),
    ("Ciências", [r"\bci[eê]ncias\b"]),
    ("Biologia", [r"\bbiologia\b"]),
    ("Física", [r"\bf[ií]sica\b"]),
    ("Química", [r"\bqu[ií]mica\b"]),
    ("Computação", [r"\bcomputa[cç][aã]o\b", r"\bprograma[cç][aã]o\b", r"\bpensamento computacional\b", r"\brob[oó]tica\b"]),
    ("Inglês", [r"\bingl[eê]s\b", r"\bl[ií]ngua inglesa\b"]),
    ("Arte", [r"\barte[s]?\b"]),
    ("Educação Física", [r"\beduca[cç][aã]o f[ií]sica\b"]),
    ("Filosofia", [r"\bfilosofia\b"]),
    ("Sociologia", [r"\bsociologia\b"]),
]

_FERRAMENTAS_IA = [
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
]

_RECURSOS_PATTERNS = [
    ("Projetor", r"\bprojetor\b|\bdatashow\b|\bdata\s*show\b|\bslides?\b"),
    ("Internet / Wi-Fi", r"\binternet\b|\bwi-?fi\b|\bonline\b"),
    ("Celulares (BYOD)", r"\bcelular(?:es)?\b|\bsmartphone(?:s)?\b|\bbyod\b"),
    ("Laboratório de Informática", r"\blaborat[oó]rio\b|\bcomputador(?:es)?\b|\bnotebook(?:s)?\b|\bchromebook(?:s)?\b"),
    ("Tablets", r"\btablet(?:s)?\b|\bipad(?:s)?\b"),
    ("Quadro Branco", r"\bquadro\b|\blousa\b"),
    ("IA Generativa", r"\bia\b|\bintelig[eê]ncia artificial\b|\bchat\s*gpt\b|\bgemini\b|\bclaude\b|\bcopilot\b"),
    ("Jogos", r"\bjogo(?:s)?\b|\bgamifica[cç][aã]o\b|\bquiz\b|\bkahoot\b"),
    ("Livro Didático", r"\blivro(?:s)?\s+did[aá]tico(?:s)?\b|\bapostila\b"),
]

_BNCC_CODE_RE = re.compile(r"\b((?:EF|EM|EI)\d{2}[A-Z]{2,3}\d{2,3})\b", re.IGNORECASE)


def extract_fields_heuristic(transcript: str) -> dict[str, Any]:
    """
    Extração determinística instantânea (<1ms) a partir da fala do professor.
    Serve tanto como base segura quanto como fallback se o LLM demorar/falhar.
    """
    text = (transcript or "").strip()
    lower = text.lower()

    # Nível de ensino
    nivel = ""
    if re.search(r"\bensino\s+superior\b|\bfaculdade\b|\buniversidade\b|\bgradua[cç][aã]o\b", lower):
        nivel = "Ensino Superior"
    elif re.search(r"\bensino\s+m[eé]dio\b|\b[123][º°o]?\s*(?:ano\s+do\s+)?m[eé]dio\b", lower):
        nivel = "Ensino Médio"
    elif re.search(r"\bfundamental\s*(?:2|ii)\b|\b[6789][º°o]?\s*ano\b", lower):
        nivel = "Fundamental 2"
    elif re.search(r"\bfundamental\s*(?:1|i)\b|\b[12345][º°o]?\s*ano\b|\banos\s+iniciais\b", lower):
        nivel = "Fundamental 1"

    # Disciplina
    disciplina = ""
    for label, patterns in _DISCIPLINAS_PADRAO:
        if any(re.search(pat, lower) for pat in patterns):
            disciplina = label
            break

    # Categoria
    categoria = "Plano de Aula"
    if re.search(r"\bsequ[eê]ncia\s+did[aá]tica\b", lower):
        categoria = "Sequência Didática"
    elif re.search(r"\br[uú]brica\b", lower):
        categoria = "Rubrica de Avaliação"
    elif re.search(r"\bquiz\b|\bquest[oõ]es\b", lower):
        categoria = "Quiz / Questões"
    elif re.search(r"\blista\s+de\s+exerc[ií]cios\b|\bexerc[ií]cios\b", lower):
        categoria = "Lista de Exercícios"
    elif re.search(r"\bsimula[cç][aã]o\b|\broleplay\b|\bjogo\s+de\s+pap[eé]is\b", lower):
        categoria = "Simulação / Roleplay"
    elif re.search(r"\bestudo\s+de\s+caso\b", lower):
        categoria = "Estudo de Caso"
    elif re.search(r"\bslide(?:s)?\b|\bapresenta[cç][aã]o\b", lower):
        categoria = "Slide / Apresentação"
    elif re.search(r"\btexto\s+de\s+apoio\b", lower):
        categoria = "Texto de Apoio"
    elif re.search(r"\bprompt(?:s)?\s+para\s+alunos\b", lower):
        categoria = "Prompt para Alunos"

    # Ferramenta / Modelo de IA
    modelos_encontrados = [
        name for name, pat in _FERRAMENTAS_IA if re.search(pat, lower)
    ]
    modelo_ia = ", ".join(modelos_encontrados)

    # Duração
    duracao = ""
    m_dur = re.search(
        r"\b(\d+\s*(?:aulas?|encontros?|horas?|minutos?|min)\b(?:\s*de\s*\d+\s*(?:minutos?|min|horas?))?)",
        lower,
    )
    if not m_dur:
        m_dur = re.search(
            r"\b((?:uma|duas|tr[eê]s|quatro|cinco)\s+(?:aulas?|encontros?|horas?)(?:\s+de\s+\d+\s*(?:minutos?|min))?)",
            lower,
        )
    if m_dur:
        duracao = m_dur.group(1).strip()

    # Recursos
    recursos = [
        label for label, pat in _RECURSOS_PATTERNS if re.search(pat, lower)
    ]

    # Códigos BNCC citados explicitamente (enriquecidos com descrição oficial em <1ms)
    bncc_codes = []
    bncc_comp_codes = []
    for code in _BNCC_CODE_RE.findall(text):
        upper = code.upper()
        official = lookup_official_bncc(upper)
        formatted = f"{upper} - {official['descricao']}" if official else upper
        if "CO" in upper[4:6]:
            if formatted not in bncc_comp_codes:
                bncc_comp_codes.append(formatted)
        elif formatted not in bncc_codes:
            bncc_codes.append(formatted)

    return {
        "titulo": "",
        "disciplina": disciplina,
        "nivel": nivel,
        "categoria": categoria,
        "modelo_ia": modelo_ia,
        "duracao": duracao,
        "metodologia": "",
        "recursos": recursos,
        "bncc": "\n\n".join(bncc_codes),
        "bncc_computacao": "\n\n".join(bncc_comp_codes),
        "experiencia": text,
        "resultados": "",
        "prompts_ia": "",
    }


def _format_bncc_field(value: Any) -> str:
    if not value:
        return ""
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, list):
        items = []
        for entry in value:
            if isinstance(entry, str) and entry.strip():
                items.append(entry.strip())
            elif isinstance(entry, dict):
                code = str(entry.get("codigo") or entry.get("code") or "").strip()
                desc = str(entry.get("descricao") or entry.get("description") or "").strip()
                if code and desc:
                    items.append(f"{code} - {desc}")
                elif code or desc:
                    items.append(code or desc)
        return "\n\n".join(items)
    return ""


def extract_fields_from_transcript(
    transcript: str,
    current_fields: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """
    Extrai e organiza fielmente os campos da ficha de catalogação T.E.I.A a partir
    da fala do professor, usando:
    1. Busca oficial em memória (<2ms) na BNCC fatiada (`bncc_index.py`).
    2. LLM preferencialmente na GPU remota (RTX 3050 via worker) com fallback
       automático para o servidor local e fallback final heurístico.
    """
    started = time.perf_counter()
    clean_text = (transcript or "").strip()
    if not clean_text:
        raise VoiceValidationError("A transcrição está vazia. Fale sobre sua prática antes de extrair.")

    heuristic = extract_fields_heuristic(clean_text)
    explicit_codes = [c.upper() for c in _BNCC_CODE_RE.findall(clean_text)]

    # Busca oficial na BNCC local (<2ms) usando disciplina/nível detectados ou já preenchidos
    hint_disciplina = heuristic["disciplina"] or (
        str((current_fields or {}).get("disciplina") or "").strip()
    )
    hint_nivel = heuristic["nivel"] or (
        str((current_fields or {}).get("nivel") or "").strip()
    )
    bncc_candidates = search_official_bncc(
        clean_text,
        disciplina=hint_disciplina,
        nivel=hint_nivel,
        top_k=6,
    )

    bncc_block = ""
    if bncc_candidates:
        lines = [f"- {c['codigo']}: {c['descricao']}" for c in bncc_candidates]
        bncc_block = (
            "\nHABILIDADES OFICIAIS DA BNCC (escolha APENAS códigos desta lista que façam sentido para o relato):\n"
            + "\n".join(lines)
            + "\n"
        )

    existing_hint = ""
    if current_fields and isinstance(current_fields, dict):
        non_empty = {
            k: v for k, v in current_fields.items()
            if v not in (None, "", [])
            and k in {
                "titulo", "disciplina", "nivel", "categoria", "modelo_ia",
                "duracao", "metodologia", "bncc", "bncc_computacao",
            }
        }
        if non_empty:
            existing_hint = f"\nCAMPOS JÁ PREENCHIDOS (mantenha ou atualize conforme a nova fala):\n{json.dumps(non_empty, ensure_ascii=False)}\n"

    system_prompt = (
        "Você organiza relatos falados de professores na plataforma T.E.I.A (UnB). "
        "Seja 100% fiel ao que o professor falou, sem inventar etapas inexistentes. "
        "Responda APENAS JSON válido, conciso e bem redigido em português."
    )

    user_prompt = f"""Relato falado do professor:
\"\"\"{clean_text}\"\"\"
{existing_hint}{bncc_block}
Retorne JSON estrito com estas chaves:
{{
  "titulo": "Título claro e curto sobre a prática relatada",
  "disciplina": "Disciplina principal (ex: História, Matemática, Ciências, Língua Portuguesa, Computação, Biologia, Física, Química, Geografia, Arte, Educação Física, Inglês, Filosofia, Sociologia ou Geral)",
  "nivel": "Um entre: {', '.join(NIVEIS_VALIDOS)} (ou vazio se não mencionado)",
  "categoria": "Um entre: {', '.join(CATEGORIAS_VALIDAS)}",
  "modelo_ia": "Ferramenta(s) de IA citadas (ex: ChatGPT, Gemini, Claude) ou vazio",
  "duracao": "Duração citada (ex: 2 aulas de 50 minutos) ou vazio",
  "metodologia": "1 frase clara resumindo a abordagem pedagógica usada",
  "recursos": ["Apenas itens aplicáveis de: {', '.join(RECURSOS_PADRAO)}"],
  "bncc": ["Apenas 1 a 3 códigos oficiais da lista acima, ex: EF06HI07"],
  "bncc_computacao": [],
  "experiencia": "Reescreva o relato em 1 a 3 parágrafos claros em texto corrido, preservando fielmente tudo que o professor contou",
  "resultados": "1 parágrafo claro com os resultados observados/esperados citados (ou vazio se não citou)",
  "prompts_ia": "Prompt(s) citados pelo professor (ou vazio se não citou)"
}}"""

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt},
    ]

    try:
        from .llm import get_llm_provider

        provider = get_llm_provider()
        if hasattr(provider, "create_chat_completion"):
            raw_content, llm_backend, model_used = provider.create_chat_completion(
                messages=messages,
                temperature=0.15,
                num_predict=850,
                num_ctx=3072,
                json_mode=True,
            )
        else:
            response = provider.client.chat.completions.create(
                model=provider.model_name,
                messages=messages,
                temperature=0.15,
                response_format={"type": "json_object"},
            )
            raw_content = (response.choices[0].message.content or "").strip()
            llm_backend = "provedor_externo"
            model_used = getattr(provider, "model_name", "llm")

        raw_content = re.sub(r"^```(?:json)?|```$", "", raw_content, flags=re.MULTILINE).strip()
        json_match = re.search(r"\{.*\}", raw_content, flags=re.DOTALL)
        if json_match:
            raw_content = json_match.group(0)
        parsed = json.loads(raw_content)
        if not isinstance(parsed, dict):
            raise ValueError("JSON retornado pelo LLM não é um objeto.")

        nivel = str(parsed.get("nivel") or "").strip()
        if nivel not in NIVEIS_VALIDOS:
            nivel = heuristic["nivel"]

        categoria = str(parsed.get("categoria") or "").strip()
        if categoria not in CATEGORIAS_VALIDAS:
            categoria = heuristic["categoria"]

        raw_recursos = parsed.get("recursos")
        if isinstance(raw_recursos, list):
            recursos = [str(r).strip() for r in raw_recursos if str(r).strip()]
        else:
            recursos = []
        for item in heuristic["recursos"]:
            if item not in recursos:
                recursos.append(item)

        experiencia = parsed.get("experiencia")
        if isinstance(experiencia, list):
            experiencia = "\n\n".join(str(p).strip() for p in experiencia if str(p).strip())
        else:
            experiencia = str(experiencia or "").strip()

        # Valida e enriquece BNCC com descrições 100% oficiais do índice local
        bncc_verified = verify_and_enrich_bncc(
            parsed.get("bncc"),
            fallback_candidates=bncc_candidates,
            explicit_codes=[c for c in explicit_codes if "CO" not in c[4:6]],
            max_items=3,
        )
        bncc_comp_formatted = _format_bncc_field(parsed.get("bncc_computacao")) or heuristic["bncc_computacao"]

        fields = {
            "titulo": str(parsed.get("titulo") or "").strip(),
            "disciplina": str(parsed.get("disciplina") or "").strip() or heuristic["disciplina"],
            "nivel": nivel,
            "categoria": categoria,
            "modelo_ia": str(parsed.get("modelo_ia") or "").strip() or heuristic["modelo_ia"],
            "duracao": str(parsed.get("duracao") or "").strip() or heuristic["duracao"],
            "metodologia": str(parsed.get("metodologia") or "").strip(),
            "recursos": recursos,
            "bncc": bncc_verified or heuristic["bncc"],
            "bncc_computacao": bncc_comp_formatted,
            "experiencia": experiencia or clean_text,
            "resultados": str(parsed.get("resultados") or "").strip(),
            "prompts_ia": str(parsed.get("prompts_ia") or "").strip(),
        }
        return {
            "fields": fields,
            "source": "llm",
            "llm_backend": llm_backend,
            "model": model_used,
            "processing_seconds": round(time.perf_counter() - started, 2),
        }
    except Exception as exc:
        logger.warning("Fallback heurístico na extração por voz (erro LLM: %s)", exc)
        # Mesmo no fallback heurístico, já devolve BNCC oficial encontrada em <2ms!
        if not heuristic["bncc"] and bncc_candidates:
            heuristic["bncc"] = verify_and_enrich_bncc([], fallback_candidates=bncc_candidates, max_items=2)
        return {
            "fields": heuristic,
            "source": "heuristic",
            "llm_backend": "heuristica",
            "model": "heuristica-local",
            "processing_seconds": round(time.perf_counter() - started, 2),
        }
