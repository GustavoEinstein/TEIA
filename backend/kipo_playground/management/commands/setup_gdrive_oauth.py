"""
Management command para configurar a autenticação OAuth2 (conta pessoal Gmail) com o Google Drive.
Basta executar UMA ÚNICA VEZ no servidor ou máquina local para gerar o arquivo `gdrive_token.json`
com refresh_token automático.

Uso:
    python manage.py setup_gdrive_oauth
    python manage.py setup_gdrive_oauth --client-secret /caminho/para/gdrive_client_secret.json
    python manage.py setup_gdrive_oauth --headless   # Para servidor Linux/SSH sem navegador
"""

import os
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from kipo_playground.services.google_drive import DRIVE_FULL_SCOPES, list_drive_folder_files


class Command(BaseCommand):
    help = 'Autoriza a conta Google (Gmail pessoal) para uploads automáticos de backups e relatórios LGPD no Google Drive.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--client-secret',
            type=str,
            default=None,
            help='Caminho para o arquivo JSON de credenciais OAuth2 (Desktop App) baixado do Google Cloud Console.',
        )
        parser.add_argument(
            '--token-out',
            type=str,
            default=None,
            help='Onde salvar o token OAuth2 gerado (padrão: GDRIVE_TOKEN_FILE do settings).',
        )
        parser.add_argument(
            '--headless',
            action='store_true',
            help='Modo servidor SSH sem navegador: imprime a URL para autorizar no seu PC e colar o código.',
        )

    def handle(self, *args, **options):
        from google_auth_oauthlib.flow import InstalledAppFlow

        client_secret = Path(options['client_secret'] or settings.GDRIVE_CLIENT_SECRETS_FILE)
        token_out = Path(options['token_out'] or settings.GDRIVE_TOKEN_FILE)

        if not client_secret.is_file():
            raise CommandError(
                f"Arquivo client_secret não encontrado em: {client_secret}\n"
                "Baixe as credenciais OAuth 2.0 (Tipo: App para computador / Desktop App) no Google Cloud Console "
                "e salve nesse caminho ou informe --client-secret."
            )

        token_out.parent.mkdir(parents=True, exist_ok=True)

        self.stdout.write(self.style.NOTICE('=== CONFIGURAÇÃO GOOGLE DRIVE OAUTH2 (T.E.I.A) ==='))
        self.stdout.write(f'Credenciais: {client_secret}')
        self.stdout.write(f'Destino do token: {token_out}\n')

        flow = InstalledAppFlow.from_client_secrets_file(str(client_secret), DRIVE_FULL_SCOPES)

        if options['headless']:
            flow.redirect_uri = 'http://localhost:8085/'
            auth_url, _ = flow.authorization_url(
                access_type='offline',
                include_granted_scopes='true',
                prompt='consent',
            )
            self.stdout.write('1. Abra este link no navegador do seu computador (logado no Gmail dono das pastas):')
            self.stdout.write(self.style.SUCCESS(f'\n{auth_url}\n'))
            self.stdout.write('2. Após autorizar, o navegador tentará abrir http://localhost:8085/?code=...')
            self.stdout.write('3. Copie a URL completa (ou apenas o valor do parâmetro "code") e cole abaixo:')
            raw_input = input('Cole aqui o código ou URL de retorno: ').strip()
            if 'code=' in raw_input:
                from urllib.parse import parse_qs, urlparse
                parsed = urlparse(raw_input)
                code = parse_qs(parsed.query).get('code', [''])[0]
            else:
                code = raw_input
            if not code:
                raise CommandError('Código de autorização inválido.')
            flow.fetch_token(code=code)
            creds = flow.credentials
        else:
            creds = flow.run_local_server(
                port=8085,
                access_type='offline',
                prompt='consent',
            )

        with open(token_out, 'w', encoding='utf-8') as f:
            f.write(creds.to_json())
        try:
            os.chmod(token_out, 0o600)
        except OSError:
            pass

        self.stdout.write(self.style.SUCCESS(f'\n✅ Token salvo com sucesso em: {token_out}'))

        # Testar acesso às duas pastas configuradas
        for label, folder_id in [
            ('Backups', settings.GDRIVE_BACKUP_FOLDER_ID),
            ('Relatórios de Auditoria LGPD', settings.GDRIVE_AUDIT_FOLDER_ID),
        ]:
            try:
                files = list_drive_folder_files(folder_id, page_size=5)
                self.stdout.write(
                    self.style.SUCCESS(f'  ✓ Pasta {label} ({folder_id}): acessível ({len(files)} arquivo(s) recentes)')
                )
            except Exception as exc:
                self.stdout.write(
                    self.style.WARNING(f'  ⚠ Pasta {label} ({folder_id}): erro ao verificar — {exc}')
                )
