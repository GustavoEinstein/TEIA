# =============================================================================
# TEIA Backend - Multi-stage Dockerfile (Enxuto + Production Hardened)
# =============================================================================
# Stage 1: Builder - Instala wheels Python pré-compilados sem bloat de PostgreSQL
# Stage 2: Runtime - Imagem enxuta com libs runtime (WeasyPrint/Pillow/Magic) e appuser
# =============================================================================

# -----------------------------------------------------------------------------
# STAGE 1: Builder
# -----------------------------------------------------------------------------
FROM python:3.11-slim AS builder

WORKDIR /app

# Copiar apenas requirements primeiro (máximo aproveitamento de cache de layer)
COPY requirements.txt .

# Instalar dependências Python globalmente (evita problemas de PATH entre root e appuser)
RUN pip install --no-cache-dir --prefer-binary -r requirements.txt

# Copiar código da aplicação
COPY . .

# -----------------------------------------------------------------------------
# STAGE 2: Runtime
# -----------------------------------------------------------------------------
FROM python:3.11-slim AS runtime

# Apenas bibliotecas runtime necessárias (WeasyPrint, Pillow, python-magic, curl, tzdata)
RUN apt-get update && apt-get install -y --no-install-recommends \
    libglib2.0-0 \
    libpango-1.0-0 \
    libpangoft2-1.0-0 \
    libharfbuzz0b \
    libharfbuzz-subset0 \
    libffi8 \
    libjpeg62-turbo \
    libopenjp2-7 \
    libmagic1 \
    curl \
    tzdata \
    && rm -rf /var/lib/apt/lists/* \
    && apt-get clean

# Criar usuário não-root com UID/GID fixos e diretório home válido
RUN groupadd --gid 1000 appgroup && \
    useradd --create-home --uid 1000 --gid 1000 --shell /bin/bash appuser

WORKDIR /app

# Copiar dependências Python instaladas globalmente do builder
COPY --from=builder /usr/local/lib/python3.11/site-packages /usr/local/lib/python3.11/site-packages
COPY --from=builder /usr/local/bin /usr/local/bin

# Copiar código da aplicação
COPY --from=builder /app /app

# Criar diretórios necessários com permissões corretas
RUN mkdir -p /app/staticfiles /app/kipo_playground/media /app/database /app/backups /app/secrets && \
    chown -R appuser:appgroup /app /home/appuser

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    HOME=/home/appuser

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=15s --start-period=60s --retries=5 \
    CMD curl -f http://localhost:8000/api/health/ || exit 1

# Gunicorn gthread: 3 workers x 4 threads = 12 requisições simultâneas
CMD ["python", "-m", "gunicorn", "--bind", "0.0.0.0:8000", "--workers", "3", "--worker-class", "gthread", "--threads", "4", "--timeout", "120", "TCC_DjangoScrumKipo.wsgi:application"]
