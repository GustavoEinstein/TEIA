# =============================================================================
# TEIA Backend - Multi-stage Dockerfile (Enxuto + Rebuild Instantâneo)
# =============================================================================
# Stage 1: Builder - Compila/instala APENAS requirements.txt (100% cacheado)
# Stage 2: Runtime - Libs mínimas + código copiado em camada única com --chown
# =============================================================================

FROM python:3.11-slim AS builder

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir --prefer-binary -r requirements.txt

FROM python:3.11-slim AS runtime

# Apenas libs runtime mínimas (Pillow, python-magic, curl, tzdata)
RUN apt-get update && apt-get install -y --no-install-recommends \
    libjpeg62-turbo \
    libopenjp2-7 \
    libmagic1 \
    curl \
    tzdata \
    && rm -rf /var/lib/apt/lists/* \
    && apt-get clean \
    && groupadd --gid 1000 appgroup \
    && useradd --create-home --uid 1000 --gid 1000 --shell /bin/bash appuser \
    && mkdir -p /app/staticfiles /app/kipo_playground/media /app/database /app/backups /app/secrets \
    && chown -R appuser:appgroup /app /home/appuser

WORKDIR /app

# Dependências Python pré-instaladas do builder (cacheado enquanto requirements.txt não mudar)
COPY --from=builder /usr/local/lib/python3.11/site-packages /usr/local/lib/python3.11/site-packages
COPY --from=builder /usr/local/bin /usr/local/bin

# Código copiado diretamente com owner final (sem cópia dupla nem chown -R lento!)
COPY --chown=appuser:appgroup . /app

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    HOME=/home/appuser

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=5 \
    CMD curl -fsS http://localhost:8000/api/health/ || exit 1

CMD ["python", "-m", "gunicorn", "--bind", "0.0.0.0:8000", "--workers", "3", "--worker-class", "gthread", "--threads", "4", "--timeout", "120", "TCC_DjangoScrumKipo.wsgi:application"]
