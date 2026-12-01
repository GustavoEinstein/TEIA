"""
Serviço de integração com Google Drive API v3 para o T.E.I.A.

Suporta dois modos de autenticação (prioridade para OAuth2 de conta pessoal Gmail):
1. OAuth2 com Refresh Token (GDRIVE_TOKEN_FILE gerado via `python manage.py setup_gdrive_oauth`)
   -> Ideal para contas pessoais Gmail (como a conta de 5TB), usando a cota da própria conta.
2. Service Account JSON (GDRIVE_SERVICE_ACCOUNT_FILE)
   -> Alternativa para Drives Compartilhados do Google Workspace (UnB).
"""

import logging
import mimetypes
import os
from pathlib import Path

from django.conf import settings

logger = logging.getLogger('kipo_playground.security')

DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file']
# Nota: se a pasta já existe e foi criada manualmente no Drive pelo usuário,
# o escopo 'https://www.googleapis.com/auth/drive' garante permissão de escrita e listagem
# em pastas pré-existentes pelo ID.
DRIVE_FULL_SCOPES = ['https://www.googleapis.com/auth/drive']


class GoogleDriveNotConfiguredError(RuntimeError):
    """Lançada quando as credenciais do Google Drive ainda não foram configuradas no servidor."""


def get_drive_config_status() -> dict:
    """Retorna o status atual da configuração do Google Drive sem expor segredos."""
    token_path = Path(getattr(settings, 'GDRIVE_TOKEN_FILE', '') or '')
    client_secret_path = Path(getattr(settings, 'GDRIVE_CLIENT_SECRETS_FILE', '') or '')
    sa_path = Path(getattr(settings, 'GDRIVE_SERVICE_ACCOUNT_FILE', '') or '')

    oauth_ready = bool(str(token_path) and token_path.is_file())
    sa_ready = bool(str(sa_path) and sa_path.is_file())
    configured = oauth_ready or sa_ready

    auth_mode = 'oauth2' if oauth_ready else ('service_account' if sa_ready else 'none')

    return {
        'configured': configured,
        'auth_mode': auth_mode,
        'has_client_secret': bool(str(client_secret_path) and client_secret_path.is_file()),
        'has_oauth_token': oauth_ready,
        'has_service_account': sa_ready,
        'encryption_enabled': bool(getattr(settings, 'BACKUP_ENCRYPTION_KEY', '').strip()),
        'backup_folder_id': getattr(settings, 'GDRIVE_BACKUP_FOLDER_ID', ''),
        'audit_folder_id': getattr(settings, 'GDRIVE_AUDIT_FOLDER_ID', ''),
    }


def _build_drive_service():
    """Constrói cliente autenticado do Google Drive API v3 (OAuth2 ou Service Account)."""
    from google.auth.transport.requests import Request
    from google.oauth2 import service_account
    from google.oauth2.credentials import Credentials
    from googleapiclient.discovery import build

    token_file = getattr(settings, 'GDRIVE_TOKEN_FILE', '')
    sa_file = getattr(settings, 'GDRIVE_SERVICE_ACCOUNT_FILE', '')

    creds = None

    # 1. OAuth2 (conta pessoal Gmail - usa cota da conta do usuário)
    if token_file and os.path.isfile(token_file):
        creds = Credentials.from_authorized_user_file(token_file, DRIVE_FULL_SCOPES)
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
            # Salva token atualizado com permissão restrita
            with open(token_file, 'w', encoding='utf-8') as f:
                f.write(creds.to_json())
            try:
                os.chmod(token_file, 0o600)
            except OSError:
                pass

    # 2. Fallback: Service Account (Google Workspace Shared Drive)
    elif sa_file and os.path.isfile(sa_file):
        creds = service_account.Credentials.from_service_account_file(
            sa_file,
            scopes=DRIVE_FULL_SCOPES,
        )

    if not creds or not creds.valid:
        raise GoogleDriveNotConfiguredError(
            "Google Drive não configurado. Execute 'python manage.py setup_gdrive_oauth' "
            "com o arquivo gdrive_client_secret.json ou configure GDRIVE_SERVICE_ACCOUNT_FILE."
        )

    return build('drive', 'v3', credentials=creds, cache_discovery=False)


def upload_file_to_drive(filepath, folder_id: str, filename: str = None, description: str = None) -> dict:
    """
    Envia um arquivo local para uma pasta específica do Google Drive (suporta arquivos grandes via resumable upload).
    Retorna metadados do arquivo criado (id, name, webViewLink, size).
    """
    from googleapiclient.http import MediaFileUpload

    path = Path(filepath)
    if not path.is_file():
        raise FileNotFoundError(f"Arquivo não encontrado para upload: {path}")

    if not folder_id:
        raise ValueError("folder_id do Google Drive é obrigatório.")

    service = _build_drive_service()
    target_name = filename or path.name
    mime_type, _ = mimetypes.guess_type(str(path))
    if not mime_type:
        mime_type = 'application/octet-stream'

    file_metadata = {
        'name': target_name,
        'parents': [folder_id],
    }
    if description:
        file_metadata['description'] = description

    media = MediaFileUpload(
        str(path),
        mimetype=mime_type,
        resumable=True,
        chunksize=5 * 1024 * 1024,  # Chunks de 5 MB para estabilidade
    )

    request = service.files().create(
        body=file_metadata,
        media_body=media,
        fields='id, name, webViewLink, size, createdTime',
        supportsAllDrives=True,
    )

    response = None
    while response is None:
        _, response = request.next_chunk()

    logger.info(
        f"Arquivo enviado ao Google Drive: {response.get('name')} (id={response.get('id')}, folder={folder_id})"
    )
    return response


def upload_bytes_to_drive(content: bytes, folder_id: str, filename: str, mime_type: str = 'application/octet-stream', description: str = None) -> dict:
    """Envia conteúdo em memória (bytes) diretamente para uma pasta do Google Drive."""
    import io
    from googleapiclient.http import MediaIoBaseUpload

    if not folder_id:
        raise ValueError("folder_id do Google Drive é obrigatório.")

    service = _build_drive_service()
    file_metadata = {
        'name': filename,
        'parents': [folder_id],
    }
    if description:
        file_metadata['description'] = description

    media = MediaIoBaseUpload(
        io.BytesIO(content),
        mimetype=mime_type,
        resumable=True,
    )

    request = service.files().create(
        body=file_metadata,
        media_body=media,
        fields='id, name, webViewLink, size, createdTime',
        supportsAllDrives=True,
    )

    response = None
    while response is None:
        _, response = request.next_chunk()

    logger.info(
        f"Arquivo (bytes) enviado ao Google Drive: {response.get('name')} (id={response.get('id')}, folder={folder_id})"
    )
    return response


def list_drive_folder_files(folder_id: str, prefix: str = '', page_size: int = 100) -> list:
    """Lista arquivos em uma pasta do Google Drive ordenados do mais recente ao mais antigo."""
    service = _build_drive_service()
    query_parts = [f"'{folder_id}' in parents", "trashed = false"]
    if prefix:
        safe_prefix = prefix.replace("'", "\\'")
        query_parts.append(f"name contains '{safe_prefix}'")

    query = " and ".join(query_parts)
    result = service.files().list(
        q=query,
        orderBy='createdTime desc',
        pageSize=page_size,
        fields='files(id, name, size, createdTime, webViewLink)',
        supportsAllDrives=True,
        includeItemsFromAllDrives=True,
    ).execute()

    return result.get('files', [])


def prune_drive_folder(folder_id: str, prefix: str, keep_count: int = 60) -> int:
    """Remove arquivos excedentes mais antigos de uma pasta no Google Drive (mantém os `keep_count` mais recentes)."""
    if keep_count <= 0:
        return 0

    files = list_drive_folder_files(folder_id, prefix=prefix, page_size=200)
    if len(files) <= keep_count:
        return 0

    service = _build_drive_service()
    removed = 0
    for old_file in files[keep_count:]:
        try:
            service.files().delete(fileId=old_file['id'], supportsAllDrives=True).execute()
            removed += 1
        except Exception as exc:
            logger.warning(f"Falha ao remover arquivo antigo no Drive ({old_file.get('name')}): {exc}")
    return removed
