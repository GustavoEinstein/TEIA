"""
T.E.I.A Voice Worker — Microserviço de Transcrição em GPU (NVIDIA CUDA).

Usa faster-whisper (large-v3-turbo) + BatchedInferencePipeline + Silero VAD
para transcrição rápida e precisa em Português (PT-BR) com foco pedagógico/BNCC.

Conformidade LGPD:
- Nenhum áudio é persistido em disco.
- O processamento ocorre em memória (io.BytesIO) e os bytes são descartados
  imediatamente ao final da requisição.
"""

from __future__ import annotations

import asyncio
import hmac
import io
import json
import logging
import os
import sys
import time
import urllib.error
import urllib.request
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Optional

from dotenv import load_dotenv

load_dotenv()


def _register_windows_cuda_dlls() -> None:
    """
    No Windows, pacotes pip `nvidia-cublas-cu12` e `nvidia-cudnn-cu12` instalam
    DLLs dentro de site-packages/nvidia/*/bin. Registrá-las evita o erro clássico
    'cublas64_12.dll / cudnn_ops64_9.dll not found' ao rodar faster-whisper no Windows.
    """
    if os.name != "nt" or not hasattr(os, "add_dll_directory"):
        return
    for site_dir in sys.path:
        nvidia_root = Path(site_dir) / "nvidia"
        if not nvidia_root.is_dir():
            continue
        for bin_dir in nvidia_root.glob("*/bin"):
            if bin_dir.is_dir():
                try:
                    os.add_dll_directory(str(bin_dir))
                    os.environ["PATH"] = f"{bin_dir};{os.environ.get('PATH', '')}"
                except OSError:
                    pass


_register_windows_cuda_dlls()

import av

# Compatibilidade entre faster-whisper e PyAV 16+ (que removeu metadata_errors de av.open)
_AV_OPEN_ORIG = av.open


def _compat_av_open(*args, **kwargs):
    try:
        return _AV_OPEN_ORIG(*args, **kwargs)
    except TypeError as exc:
        if "metadata_errors" in str(exc) and "metadata_errors" in kwargs:
            kwargs.pop("metadata_errors", None)
            return _AV_OPEN_ORIG(*args, **kwargs)
        raise


av.open = _compat_av_open

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile, status
from fastapi.responses import JSONResponse
from faster_whisper import BatchedInferencePipeline, WhisperModel

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("teia.voice_worker")

# ==============================================================================
# Configurações via ambiente (.env)
# ==============================================================================
WHISPER_MODEL_NAME = os.getenv("WHISPER_MODEL", "large-v3-turbo").strip()
WHISPER_DEVICE = os.getenv("WHISPER_DEVICE", "cuda").strip()
WHISPER_COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "float16").strip()
WHISPER_BATCH_SIZE = max(1, int(os.getenv("WHISPER_BATCH_SIZE", "8")))
WHISPER_DEFAULT_LANGUAGE = os.getenv("WHISPER_LANGUAGE", "pt").strip() or "pt"
WHISPER_CACHE_DIR = os.getenv("WHISPER_CACHE_DIR", "").strip() or None
VOICE_API_KEY = os.getenv("VOICE_API_KEY", "").strip()
MAX_AUDIO_MB = max(1, int(os.getenv("MAX_AUDIO_MB", "20")))
MAX_AUDIO_BYTES = MAX_AUDIO_MB * 1024 * 1024
MAX_CONCURRENT_JOBS = max(1, int(os.getenv("MAX_CONCURRENT_JOBS", "2")))

# Proxy autenticado para o Ollama local no mesmo PC com GPU (zero portas extras abertas)
OLLAMA_LOCAL_URL = os.getenv("OLLAMA_LOCAL_URL", "http://127.0.0.1:11434").strip().rstrip("/")
OLLAMA_DEFAULT_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:7b").strip()
OLLAMA_TIMEOUT = float(os.getenv("OLLAMA_TIMEOUT", "60"))

DEFAULT_PEDAGOGICAL_PROMPT = os.getenv(
    "WHISPER_INITIAL_PROMPT",
    (
        "Relato pedagógico em português do Brasil para a plataforma T.E.I.A da UnB. "
        "Termos comuns: BNCC, habilidade EF06MA01, EM13CNT101, sequência didática, "
        "plano de aula, rubrica de avaliação, metodologias ativas, sala de aula invertida, "
        "ChatGPT, Gemini, Claude, inteligência artificial generativa, prompt, alunos, turma."
    ),
).strip()

# Frases fantasma conhecidas do Whisper quando o áudio contém apenas silêncio/ruído
PHANTOM_HALLUCINATIONS = {
    "obrigado por assistir",
    "obrigada por assistir",
    "obrigado por assistir!",
    "obrigada por assistir!",
    "legendas pela comunidade amara.org",
    "inscreva-se no canal",
    "se inscreva no canal",
    "transcrição por",
    "thank you for watching",
    "thanks for watching",
}


class VoiceEngineState:
    model: Optional[WhisperModel] = None
    batched_pipeline: Optional[BatchedInferencePipeline] = None
    device_active: str = WHISPER_DEVICE
    compute_type_active: str = WHISPER_COMPUTE_TYPE
    loaded_at: Optional[float] = None
    load_seconds: float = 0.0
    semaphore: asyncio.Semaphore = asyncio.Semaphore(MAX_CONCURRENT_JOBS)


engine = VoiceEngineState()


def _load_whisper_model() -> None:
    started = time.perf_counter()
    device = WHISPER_DEVICE
    compute_type = WHISPER_COMPUTE_TYPE

    logger.info(
        "Carregando faster-whisper model=%s device=%s compute_type=%s batch_size=%s",
        WHISPER_MODEL_NAME,
        device,
        compute_type,
        WHISPER_BATCH_SIZE,
    )

    try:
        model = WhisperModel(
            WHISPER_MODEL_NAME,
            device=device,
            compute_type=compute_type,
            download_root=WHISPER_CACHE_DIR,
        )
    except Exception as exc:
        if device == "cuda" and os.getenv("ALLOW_CPU_FALLBACK", "false").lower() == "true":
            logger.warning("CUDA indisponível (%s); usando fallback em CPU int8.", exc)
            device = "cpu"
            compute_type = "int8"
            model = WhisperModel(
                WHISPER_MODEL_NAME,
                device=device,
                compute_type=compute_type,
                download_root=WHISPER_CACHE_DIR,
            )
        else:
            raise

    engine.model = model
    engine.batched_pipeline = BatchedInferencePipeline(model=model)
    engine.device_active = device
    engine.compute_type_active = compute_type
    engine.load_seconds = round(time.perf_counter() - started, 2)
    engine.loaded_at = time.time()
    logger.info(
        "Modelo '%s' pronto em %.2fs (device=%s, compute_type=%s).",
        WHISPER_MODEL_NAME,
        engine.load_seconds,
        engine.device_active,
        engine.compute_type_active,
    )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if not VOICE_API_KEY:
        logger.warning(
            "VOICE_API_KEY não configurada! Defina VOICE_API_KEY no arquivo .env antes de expor este serviço."
        )
    _load_whisper_model()
    yield
    engine.batched_pipeline = None
    engine.model = None


app = FastAPI(
    title="T.E.I.A Voice Worker",
    description="Microserviço privado de transcrição por voz em GPU (faster-whisper + Silero VAD).",
    version="1.0.0",
    docs_url=None,
    redoc_url=None,
    lifespan=lifespan,
)


def verify_api_key(authorization: Optional[str] = Header(default=None)) -> None:
    if not VOICE_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="VOICE_API_KEY não configurada no worker.",
        )
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Cabeçalho Authorization Bearer ausente.",
        )
    token = authorization[len("Bearer "):].strip()
    if not hmac.compare_digest(token, VOICE_API_KEY):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Token de autenticação inválido.",
        )


def _clean_transcript(text: str) -> str:
    cleaned = " ".join((text or "").split()).strip()
    if not cleaned:
        return ""
    if cleaned.lower().rstrip(".") in PHANTOM_HALLUCINATIONS:
        return ""
    return cleaned


def _run_transcription_sync(
    audio_bytes: bytes,
    language: str,
    prompt: str,
) -> tuple[str, float, str]:
    if engine.batched_pipeline is None:
        raise RuntimeError("Modelo de transcrição ainda não carregado.")

    audio_buffer = io.BytesIO(audio_bytes)
    try:
        segments, info = engine.batched_pipeline.transcribe(
            audio_buffer,
            batch_size=WHISPER_BATCH_SIZE,
            language=language or WHISPER_DEFAULT_LANGUAGE,
            task="transcribe",
            beam_size=5,
            vad_filter=True,
            vad_parameters={
                "min_silence_duration_ms": 500,
                "speech_pad_ms": 250,
            },
            initial_prompt=prompt or DEFAULT_PEDAGOGICAL_PROMPT,
            condition_on_previous_text=True,
        )
        parts = [seg.text.strip() for seg in segments if seg.text and seg.text.strip()]
        transcript = _clean_transcript(" ".join(parts))
        duration = round(float(getattr(info, "duration", 0.0) or 0.0), 2)
        detected_lang = getattr(info, "language", language) or language
        return transcript, duration, detected_lang
    finally:
        audio_buffer.close()


def _probe_local_ollama_sync() -> dict[str, Any]:
    """Verifica rapidamente se o Ollama local está ativo neste PC com GPU."""
    try:
        req = urllib.request.Request(f"{OLLAMA_LOCAL_URL}/api/tags", method="GET")
        with urllib.request.urlopen(req, timeout=1.5) as resp:
            if resp.status != 200:
                return {"online": False, "model": OLLAMA_DEFAULT_MODEL, "models": []}
            data = json.loads(resp.read().decode("utf-8", errors="ignore"))
            models = [m.get("name", "") for m in data.get("models", []) if m.get("name")]
            has_default = any(
                m == OLLAMA_DEFAULT_MODEL or m.startswith(f"{OLLAMA_DEFAULT_MODEL}:")
                for m in models
            )
            active_model = OLLAMA_DEFAULT_MODEL if has_default else (models[0] if models else OLLAMA_DEFAULT_MODEL)
            return {
                "online": len(models) > 0,
                "model": active_model,
                "models": models,
            }
    except Exception:
        return {"online": False, "model": OLLAMA_DEFAULT_MODEL, "models": []}


def _proxy_ollama_chat_sync(payload: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    """Encaminha chamada OpenAI-compatível /v1/chat/completions para o Ollama local na GPU."""
    body = dict(payload)
    requested_model = str(body.get("model") or "").strip()
    if not requested_model or requested_model == "default":
        body["model"] = OLLAMA_DEFAULT_MODEL
    body["stream"] = False

    raw = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        f"{OLLAMA_LOCAL_URL}/v1/chat/completions",
        data=raw,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=OLLAMA_TIMEOUT) as resp:
            resp_data = json.loads(resp.read().decode("utf-8", errors="ignore"))
            return resp.status, resp_data
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="ignore")
        try:
            parsed = json.loads(err_body)
        except Exception:
            parsed = {"detail": err_body or f"Ollama retornou HTTP {exc.code}"}
        return exc.code, parsed


@app.get("/health")
async def health_check(_auth: None = Depends(verify_api_key)):
    ready = engine.batched_pipeline is not None
    ollama_info = await asyncio.to_thread(_probe_local_ollama_sync)
    return JSONResponse(
        status_code=status.HTTP_200_OK if ready else status.HTTP_503_SERVICE_UNAVAILABLE,
        content={
            "status": "ok" if ready else "loading",
            "ready": ready,
            "model": WHISPER_MODEL_NAME,
            "device": engine.device_active,
            "compute_type": engine.compute_type_active,
            "batch_size": WHISPER_BATCH_SIZE,
            "load_seconds": engine.load_seconds,
            "llm_online": ollama_info["online"],
            "llm_model": ollama_info["model"],
            "llm_models": ollama_info["models"],
        },
    )


@app.post("/v1/chat/completions")
async def proxy_chat_completions(
    request: Request,
    _auth: None = Depends(verify_api_key),
):
    """Proxy autenticado OpenAI-compatível para o Ollama local na RTX 3050."""
    try:
        payload = await request.json()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Corpo JSON inválido.",
        ) from exc

    started = time.perf_counter()
    try:
        code, data = await asyncio.to_thread(_proxy_ollama_chat_sync, payload)
    except Exception as exc:
        logger.warning("Ollama local indisponível para /v1/chat/completions: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Ollama local não está acessível neste PC com GPU.",
        ) from exc

    elapsed = round(time.perf_counter() - started, 2)
    logger.info("LLM GPU proxy concluído: status=%s tempo=%.2fs model=%s", code, elapsed, payload.get("model"))
    return JSONResponse(status_code=code, content=data)


@app.post("/v1/audio/transcriptions")
async def transcribe_audio(
    file: UploadFile = File(...),
    language: str = Form(default=WHISPER_DEFAULT_LANGUAGE),
    prompt: Optional[str] = Form(default=None),
    _auth: None = Depends(verify_api_key),
):
    if engine.batched_pipeline is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Modelo de voz ainda está inicializando.",
        )

    started = time.perf_counter()
    audio_bytes = await file.read(MAX_AUDIO_BYTES + 1)
    await file.close()

    if not audio_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Arquivo de áudio vazio.",
        )
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Áudio excede o limite de {MAX_AUDIO_MB} MB.",
        )

    effective_lang = (language or WHISPER_DEFAULT_LANGUAGE).strip().lower()[:10]
    effective_prompt = (prompt or DEFAULT_PEDAGOGICAL_PROMPT).strip()[:1000]

    try:
        async with engine.semaphore:
            text, duration_seconds, detected_lang = await asyncio.to_thread(
                _run_transcription_sync,
                audio_bytes,
                effective_lang,
                effective_prompt,
            )
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Falha ao transcrever áudio (%s bytes): %s", len(audio_bytes), exc)
        raise HTTPException(
            status_code=getattr(status, "HTTP_422_UNPROCESSABLE_CONTENT", 422),
            detail="Não foi possível decodificar ou transcrever o áudio enviado.",
        ) from exc
    finally:
        del audio_bytes

    processing_seconds = round(time.perf_counter() - started, 2)
    logger.info(
        "Transcrição concluída: duracao=%.2fs tempo_gpu=%.2fs chars=%d",
        duration_seconds,
        processing_seconds,
        len(text),
    )
    return {
        "text": text,
        "language": detected_lang,
        "duration_seconds": duration_seconds,
        "processing_seconds": processing_seconds,
        "model": WHISPER_MODEL_NAME,
    }
