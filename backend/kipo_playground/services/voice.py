"""
Cliente de integração com o T.E.I.A Voice Worker remoto (faster-whisper via Tailscale).

Conformidade LGPD:
- O áudio enviado pelo navegador é mantido apenas em memória durante o encaminhamento
  ao worker remoto e descartado imediatamente ao fim da requisição.
- Nenhum arquivo de áudio é salvo no disco do servidor Django.
"""

from __future__ import annotations

import logging
import os
from typing import Any

import requests
from django.conf import settings
from django.core.cache import cache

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
            result = {
                "configured": True,
                "online": ready,
                "model": payload.get("model"),
                "device": payload.get("device"),
                "compute_type": payload.get("compute_type"),
                "max_audio_mb": max_mb,
                "detail": "Motor de voz em GPU pronto." if ready else "Modelo de voz ainda carregando na GPU.",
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
