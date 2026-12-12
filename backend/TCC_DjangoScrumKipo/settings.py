"""
Django settings for TCC_DjangoScrumKipo project.
"""

import os
from pathlib import Path
from datetime import timedelta
from dotenv import load_dotenv

# Constrói os caminhos base do projeto. BASE_DIR = .../TEIA/backend
BASE_DIR = Path(__file__).resolve().parent.parent

# Carrega variáveis de ambiente garantindo leitura independente do diretório de execução (CWD):
# 1) backend/.env (prioritário) e 2) raiz do projeto (.env)
load_dotenv(BASE_DIR / '.env')
load_dotenv(BASE_DIR.parent / '.env')

# SECURITY WARNING: keep the secret key used in production secret!
SECRET_KEY = os.environ.get('SECRET_KEY', 'django-insecure-substitua-esta-chave-em-producao')

# LLM Provider: 'local' (Ollama), 'unb' (LiteLLM UnB), ou 'gemini'
LLM_PROVIDER = os.getenv('LLM_PROVIDER', 'local')
GEMINI_API_KEY = os.getenv('GEMINI_API_KEY', '')

# SECURITY WARNING: don't run with debug turned on in production!
# Puxa o valor do .env (Se não achar, o padrão é False para segurança)
DEBUG = os.environ.get('DEBUG', 'False') == 'True'

# Lê do .env (Ex: 164.41.76.34/28,localhost,127.0.0.1) e transforma em lista
# Padrão seguro para desenvolvimento local
ALLOWED_HOSTS = os.environ.get('ALLOWED_HOSTS', 'localhost,127.0.0.1').split(',')


# Application definition
INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',

    # Bibliotecas de Terceiros
    'rest_framework',
    'rest_framework_simplejwt',
    'rest_framework_simplejwt.token_blacklist',  # Para blacklist de refresh tokens rotacionados
    'corsheaders',

    # O seu App
    'kipo_playground',
]

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware', # CORS DEVE VIR NO TOPO PARA O REACT
    'django.middleware.security.SecurityMiddleware',
    'kipo_playground.security_middleware.SecurityHeadersMiddleware',  # Headers de segurança customizados
    'kipo_playground.security_middleware.CORSSecurityMiddleware',    # Validação CORS adicional
    'kipo_playground.security_middleware.StructuredLoggingMiddleware', # Structured logging (request_id, user_id)
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'TCC_DjangoScrumKipo.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'TCC_DjangoScrumKipo.wsgi.application'


# Database
# Suporta PostgreSQL em produção (via DB_ENGINE=postgresql) e SQLite por padrão em dev
DB_ENGINE = os.environ.get('DB_ENGINE', 'sqlite').lower()
if DB_ENGINE in ('postgres', 'postgresql'):
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.postgresql',
            'NAME': os.environ.get('POSTGRES_DB', 'teia'),
            'USER': os.environ.get('POSTGRES_USER', 'teia'),
            'PASSWORD': os.environ.get('POSTGRES_PASSWORD', ''),
            'HOST': os.environ.get('POSTGRES_HOST', 'localhost'),
            'PORT': os.environ.get('POSTGRES_PORT', '5432'),
            'CONN_MAX_AGE': 60,
        }
    }
else:
    _sqlite_path = os.environ.get('SQLITE_PATH')
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.sqlite3',
            'NAME': Path(_sqlite_path) if _sqlite_path else (BASE_DIR / 'db.sqlite3'),
            'OPTIONS': {
                'timeout': 30,
                'transaction_mode': 'IMMEDIATE',
                'init_command': (
                    'PRAGMA journal_mode=WAL;'
                    'PRAGMA synchronous=NORMAL;'
                    'PRAGMA busy_timeout=15000;'
                    'PRAGMA temp_store=MEMORY;'
                    'PRAGMA cache_size=-16000;'
                    'PRAGMA mmap_size=67108864;'
                ),
            },
        }
    }


# Password validation
AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]


# Internationalization
LANGUAGE_CODE = 'pt-br'
TIME_ZONE = 'America/Sao_Paulo'
USE_I18N = True
USE_TZ = True


# ============================================================================
# ARQUIVOS ESTÁTICOS (CSS, JS, Imagens, Logo da UnB)
# ============================================================================
STATIC_URL = 'static/'
STATIC_ROOT = os.path.join(BASE_DIR, 'staticfiles')
STATICFILES_DIRS = [
    os.path.join(BASE_DIR, 'kipo_playground', 'static')
]

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'


# ============================================================================
# 1. CONFIGURAÇÕES DO REST FRAMEWORK E AUTENTICAÇÃO JWT
# ============================================================================
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': (
        'rest_framework_simplejwt.authentication.JWTAuthentication',
    ),
    'DEFAULT_THROTTLE_RATES': {
        'login_attempts': '10/m',
        'ai_catalog': '20/h',           # Catálogo IA: 20 req/hora por usuário
        'ai_planner': '10/h',           # Planejador IA: 10 req/hora por usuário
        'password_reset_request': '3/h', # Reset senha request: 3/hora por IP
        'password_reset_confirm': '5/h', # Reset senha confirm: 5/hora por IP
        'register': '5/h',              # Registro: 5/hora por IP
    }
}

SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(minutes=45),      # 45 minutos
    'REFRESH_TOKEN_LIFETIME': timedelta(days=7),         # 7 dias
    'ROTATE_REFRESH_TOKENS': True,                       # Rotaciona a cada uso
    'BLACKLIST_AFTER_ROTATION': True,                    # Invalida refresh tokens antigos
    'AUTH_HEADER_TYPES': ('Bearer',),

    # HttpOnly Cookie para Refresh Token (segurança máxima)
    # O refresh_token fica em cookie HttpOnly, inacessível a JavaScript/XSS
    'AUTH_COOKIE': 'refresh_token',
    'AUTH_COOKIE_HTTP_ONLY': True,
    'AUTH_COOKIE_SECURE': not DEBUG,          # True em produção (HTTPS), False em dev (HTTP)
    'AUTH_COOKIE_SAMESITE': 'Strict' if not DEBUG else 'Lax',  # CSRF protection
    'AUTH_COOKIE_PATH': '/api/',               # Cookie enviado apenas nas rotas /api/ (refresh, logout, conta)
    'AUTH_COOKIE_DOMAIN': None,                # None = domínio atual
}


# ============================================================================
# 2. CONFIGURAÇÕES DO CORS (Para o React conseguir consumir a API)
# ============================================================================
# CORS_ALLOW_ALL_ORIGINS = True  # REMOVIDO: inseguro para produção
# Origens permitidas (Lê do .env, ex: http://localhost:5173,https://teia.unb.br)
CORS_ALLOWED_ORIGINS = os.environ.get('CORS_ALLOWED_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173').split(',')

# Permitir credenciais (Authorization header, cookies) em requisições cross-origin
# OBRIGATÓRIO para JWT Bearer token funcionar no frontend
CORS_ALLOW_CREDENTIALS = True

# Headers permitidos em requisições CORS
CORS_ALLOW_HEADERS = [
    'accept',
    'accept-encoding',
    'authorization',
    'content-type',
    'dnt',
    'origin',
    'user-agent',
    'x-csrftoken',
    'x-requested-with',
    'x-request-id',
]

# Métodos permitidos
CORS_ALLOW_METHODS = [
    'DELETE',
    'GET',
    'OPTIONS',
    'PATCH',
    'POST',
    'PUT',
]

# Origens confiáveis para CSRF (Lê do .env, ex: https://teia.unb.br,http://localhost:8000)
# IMPORTANTE: Incluir o frontend para CSRF funcionar com cookies cross-origin
CSRF_TRUSTED_ORIGINS = os.environ.get('CSRF_TRUSTED_ORIGINS', 'http://localhost:8000,http://127.0.0.1:8000,http://localhost:5173,http://127.0.0.1:5173').split(',')


# ============================================================================
# 5. CONFIGURAÇÕES DE SEGURANÇA DE COOKIES E HTTPS
# ============================================================================
# Em produção (DEBUG=False): cookies seguros, SameSite=Strict, HSTS
# Em desenvolvimento (DEBUG=True): cookies lax para funcionar em localhost HTTP
if not DEBUG:
    SESSION_COOKIE_SECURE = True
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = 'Strict'
    CSRF_COOKIE_SECURE = True
    CSRF_COOKIE_HTTPONLY = True
    CSRF_COOKIE_SAMESITE = 'Strict'
    # Proxy reverso Nginx já realiza o redirect HTTP (80) -> HTTPS (443)
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    SECURE_SSL_REDIRECT = os.environ.get('SECURE_SSL_REDIRECT', 'False').strip().lower() in ('true', '1', 'yes')
    SECURE_REDIRECT_EXEMPT = [r'^api/health/$']
    SECURE_HSTS_SECONDS = 31536000  # 1 ano
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    SECURE_CONTENT_TYPE_NOSNIFF = True
    SECURE_REFERRER_POLICY = 'strict-origin-when-cross-origin'
else:
    # Desenvolvimento local: cookies funcionam em HTTP localhost
    SESSION_COOKIE_SECURE = False
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = 'Lax'
    CSRF_COOKIE_SECURE = False
    CSRF_COOKIE_HTTPONLY = True
    CSRF_COOKIE_SAMESITE = 'Lax'


# ============================================================================
# 3. CONFIGURAÇÕES DE ARQUIVOS (MEDIA FILES: Uploads de PDF, Docs, etc)
# ============================================================================
# A URL pública pelo qual o navegador e o React vão acessar o arquivo
MEDIA_URL = '/media/'

# O caminho FÍSICO exato no seu servidor/Docker
# Vai gerar exatamente: .../backend/kipo_playground/media
MEDIA_ROOT = os.path.join(BASE_DIR, 'kipo_playground', 'media')


# ============================================================================
# 4. CONFIGURAÇÕES DE E-MAIL (Recuperação de Senha e Notificações LGPD)
# ============================================================================
def _clean_env_str(key, default=''):
    val = os.environ.get(key)
    if val is None:
        return default
    return str(val).strip().strip('"').strip("'")

EMAIL_BACKEND = _clean_env_str('EMAIL_BACKEND', 'kipo_playground.email_backend.ResilientSMTPEmailBackend')
EMAIL_HOST = _clean_env_str('EMAIL_HOST', 'smtp.gmail.com')
EMAIL_PORT = int(_clean_env_str('EMAIL_PORT', '587'))
EMAIL_USE_TLS = _clean_env_str('EMAIL_USE_TLS', 'True').lower() in ('true', '1', 'yes')
EMAIL_USE_SSL = _clean_env_str('EMAIL_USE_SSL', 'False').lower() in ('true', '1', 'yes')
EMAIL_TIMEOUT = int(_clean_env_str('EMAIL_TIMEOUT', '20'))

# Puxando as credenciais de forma segura do .env (remove aspas acidentais e espaços de App Password Gmail)
EMAIL_HOST_USER = _clean_env_str('EMAIL_HOST_USER', '')
_raw_email_password = _clean_env_str('EMAIL_HOST_PASSWORD', '')
if EMAIL_HOST == 'smtp.gmail.com' and len(_raw_email_password.replace(' ', '')) == 16:
    EMAIL_HOST_PASSWORD = _raw_email_password.replace(' ', '')
else:
    EMAIL_HOST_PASSWORD = _raw_email_password

DEFAULT_FROM_EMAIL = _clean_env_str('DEFAULT_FROM_EMAIL', '') or EMAIL_HOST_USER or 'noreply@teia.unb.br'

# ============================================================================
# 4B. CACHE COMPARTILHADO ENTRE WORKERS GUNICORN (Tokens de Reset & Throttling)
# ============================================================================
# FileBasedCache garante que tokens salvos no Worker 1 sejam lidos no Worker 2/3
_cache_dir = Path(os.environ.get('DJANGO_CACHE_DIR', '/tmp/teia_django_cache'))
_cache_dir.mkdir(parents=True, exist_ok=True)
CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.filebased.FileBasedCache',
        'LOCATION': str(_cache_dir),
        'TIMEOUT': 3600,
    }
}

# Configurações do modelo local (Ollama)
LOCAL_LLM_URL = os.getenv('LOCAL_LLM_URL', 'http://127.0.0.1:11434/v1')
LOCAL_LLM_MODEL = os.getenv('LOCAL_LLM_MODEL', 'qwen3:8b')
LOCAL_LLM_TIMEOUT = 90

# Configurações do provedor UnB (LiteLLM)
UNB_LLM_URL = os.getenv('UNB_LLM_URL', 'https://ia-router.unb.br/v1/')
UNB_LLM_MODEL = os.getenv('UNB_LLM_MODEL', 'UnB-Llama-3.3-70B-Instruct')
UNB_API_KEY = os.getenv('UNB_API_KEY', '')

# Configurações do Worker de Voz + LLM remoto (faster-whisper + Ollama em GPU via Tailscale)
VOICE_API_URL = _clean_env_str('VOICE_API_URL', '').rstrip('/')
VOICE_API_KEY = _clean_env_str('VOICE_API_KEY', '')
VOICE_API_CONNECT_TIMEOUT = float(_clean_env_str('VOICE_API_CONNECT_TIMEOUT', '5'))
VOICE_API_TIMEOUT = float(_clean_env_str('VOICE_API_TIMEOUT', '45'))
VOICE_MAX_AUDIO_MB = int(_clean_env_str('VOICE_MAX_AUDIO_MB', '20'))
REMOTE_GPU_LLM_ENABLED = _clean_env_str('REMOTE_GPU_LLM_ENABLED', 'True').lower() in ('true', '1', 'yes')
REMOTE_GPU_LLM_MODEL = _clean_env_str('REMOTE_GPU_LLM_MODEL', '')

# Frontend URL (para links de reset de senha, etc.)
FRONTEND_URL = os.getenv('FRONTEND_URL', 'http://localhost:5173')

# ============================================================================
# 5B. BACKUP, CRIPTOGRAFIA E INTEGRAÇÃO GOOGLE DRIVE (LGPD Art. 46)
# ============================================================================
# Pastas de destino no Google Drive
GDRIVE_BACKUP_FOLDER_ID = os.getenv('GDRIVE_BACKUP_FOLDER_ID', '14KJuhNB8JyTFWoYbzX5him4TlwAvPOgB')
GDRIVE_AUDIT_FOLDER_ID = os.getenv('GDRIVE_AUDIT_FOLDER_ID', '1YsrGgA8im-SUP0YzQ8A9mP91uU0TKQiq')

# Autenticação OAuth2 (conta pessoal Gmail - recomendado) ou Service Account (Workspace)
GDRIVE_CLIENT_SECRETS_FILE = os.getenv('GDRIVE_CLIENT_SECRETS_FILE', str(BASE_DIR.parent / 'secrets' / 'gdrive_client_secret.json'))
GDRIVE_TOKEN_FILE = os.getenv('GDRIVE_TOKEN_FILE', str(BASE_DIR.parent / 'secrets' / 'gdrive_token.json'))
GDRIVE_SERVICE_ACCOUNT_FILE = os.getenv('GDRIVE_SERVICE_ACCOUNT_FILE', '')

# Chave Fernet (AES) para criptografar backups antes de enviar ao Google Drive (opcional, altamente recomendado)
# Gerar com: python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
BACKUP_ENCRYPTION_KEY = os.getenv('BACKUP_ENCRYPTION_KEY', '')
BACKUP_AUTO_UPLOAD_DRIVE = os.getenv('BACKUP_AUTO_UPLOAD_DRIVE', 'True') == 'True'
BACKUP_DRIVE_MAX_FILES = int(os.getenv('BACKUP_DRIVE_MAX_FILES', '180'))
AUDIT_DRIVE_MAX_FILES = int(os.getenv('AUDIT_DRIVE_MAX_FILES', '60'))
BACKUP_DRIVE_KEEP_DAYS = int(os.getenv('BACKUP_DRIVE_KEEP_DAYS', '60'))
AUDIT_DRIVE_KEEP_DAYS = int(os.getenv('AUDIT_DRIVE_KEEP_DAYS', '60'))
ADMIN_ALERT_EMAIL = _clean_env_str('ADMIN_ALERT_EMAIL', '')


# ============================================================================
# 6. LOGGING ESTRUTURADO JSON (para Loki, ELK, Graylog, Datadog)
# ============================================================================
# Configuração de logging em JSON estruturado para observabilidade
# Compatível com: Grafana Loki, ELK Stack (Logstash/Elasticsearch), Graylog, Datadog

# Importações necessárias para o JsonFormatter
import logging
import json
from datetime import datetime

# Formato JSON customizado com campos padronizados
class JsonFormatter(logging.Formatter):
    """
    Formatter JSON que adiciona campos padrão para observabilidade:
    - timestamp: ISO 8601 UTC
    - level: nível do log (INFO, ERROR, etc.)
    - logger: nome do logger
    - message: mensagem do log
    - module, function, line: origem do código
    - request_id: ID da requisição (se disponível via middleware)
    - user_id: ID do usuário autenticado (se disponível)
    - trace_id / span_id: para distributed tracing (OpenTelemetry)
    """

    def format(self, record):
        # Base log entry
        log_entry = {
            'timestamp': datetime.utcnow().isoformat() + 'Z',
            'level': record.levelname,
            'logger': record.name,
            'message': record.getMessage(),
            'module': record.module,
            'function': record.funcName,
            'line': record.lineno,
        }

        # Adicionar campos extras do record (ex: request_id, user_id)
        for key, value in record.__dict__.items():
            if key not in ['name', 'msg', 'args', 'created', 'filename', 'funcName',
                          'levelname', 'levelno', 'lineno', 'module', 'msecs',
                          'message', 'msg', 'name', 'pathname', 'process',
                          'processName', 'relativeCreated', 'thread', 'threadName',
                          'exc_info', 'exc_text', 'stack_info', 'getMessage']:
                # Serializar valores não-serializáveis
                try:
                    json.dumps(value)
                    log_entry[key] = value
                except (TypeError, ValueError):
                    log_entry[key] = str(value)

        # Exception info
        if record.exc_info:
            log_entry['exception'] = self.formatException(record.exc_info)

        return json.dumps(log_entry, ensure_ascii=False)


# Configuração de logging baseada em ambiente
# Determinar se deve usar file handler (apenas se LOG_FILE explícito ou dir existe)
_log_file = os.environ.get('LOG_FILE')
_use_file_handler = False
if _log_file:
    _use_file_handler = True
else:
    _default_log_dir = BASE_DIR / 'logs'
    if _default_log_dir.exists():
        _use_file_handler = True

LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,

    'formatters': {
        'json': {
            '()': 'TCC_DjangoScrumKipo.settings.JsonFormatter',
        },
        'console': {
            'format': '%(asctime)s [%(levelname)s] %(name)s: %(message)s',
            'datefmt': '%Y-%m-%d %H:%M:%S',
        },
    },

    'filters': {
        'require_debug_true': {
            '()': 'django.utils.log.RequireDebugTrue',
        },
        'require_debug_false': {
            '()': 'django.utils.log.RequireDebugFalse',
        },
    },

    'handlers': {
        # Console (desenvolvimento) - formato legível
        'console': {
            'level': 'DEBUG' if DEBUG else 'INFO',
            'class': 'logging.StreamHandler',
            'formatter': 'console',
            'filters': ['require_debug_true'],
        },
        # Console JSON (produção) - para Loki/ELK/Graylog via stdout
        'console_json': {
            'level': 'INFO',
            'class': 'logging.StreamHandler',
            'formatter': 'json',
            'filters': ['require_debug_false'],
        },
    } | ({
        'file_json': {
            'level': 'INFO',
            'class': 'logging.handlers.RotatingFileHandler',
            'formatter': 'json',
            'filename': _log_file or (BASE_DIR / 'logs' / 'teia.json.log'),
            'maxBytes': 10 * 1024 * 1024,  # 10 MB
            'backupCount': 10,
            'encoding': 'utf-8',
        },
    } if _use_file_handler else {}),

    'loggers': {
        # Django core
        'django': {
            'handlers': ['console', 'console_json'] + (['file_json'] if _use_file_handler else []),
            'level': 'INFO',
            'propagate': False,
        },
        'django.request': {
            'handlers': ['console', 'console_json'] + (['file_json'] if _use_file_handler else []),
            'level': 'WARNING',
            'propagate': False,
        },
        'django.security': {
            'handlers': ['console', 'console_json'] + (['file_json'] if _use_file_handler else []),
            'level': 'INFO',
            'propagate': False,
        },
        'django.db.backends': {
            'handlers': ['console', 'console_json'],
            'level': 'WARNING',  # DEBUG para ver SQL queries
            'propagate': False,
        },

        # App T.E.I.A.
        'kipo_playground': {
            'handlers': ['console', 'console_json'] + (['file_json'] if _use_file_handler else []),
            'level': 'DEBUG' if DEBUG else 'INFO',
            'propagate': False,
        },
        'kipo_playground.security': {
            'handlers': ['console', 'console_json'] + (['file_json'] if _use_file_handler else []),
            'level': 'INFO',
            'propagate': False,
        },
        'kipo_playground.views': {
            'handlers': ['console', 'console_json'] + (['file_json'] if _use_file_handler else []),
            'level': 'INFO',
            'propagate': False,
        },

        # Third-party
        'rest_framework': {
            'handlers': ['console', 'console_json'] + (['file_json'] if _use_file_handler else []),
            'level': 'INFO',
            'propagate': False,
        },
        'rest_framework_simplejwt': {
            'handlers': ['console', 'console_json'] + (['file_json'] if _use_file_handler else []),
            'level': 'INFO',
            'propagate': False,
        },
    },

    'root': {
        'handlers': ['console', 'console_json'] + (['file_json'] if _use_file_handler else []),
        'level': 'INFO',
    },
}

# Criar diretório de logs se não existir
if not DEBUG:
    log_dir = BASE_DIR / 'logs'
    log_dir.mkdir(exist_ok=True)