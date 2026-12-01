"""
Management command para diagnosticar e testar o envio real de e-mails SMTP no servidor T.E.I.A.

Uso:
    python manage.py test_email destinatario@exemplo.com
"""

import smtplib
import socket

from django.conf import settings
from django.core.mail import send_mail
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = 'Diagnostica configurações SMTP (portas 587/465, credenciais e SSL) e envia um e-mail de teste.'

    def add_arguments(self, parser):
        parser.add_argument('to_email', type=str, help='E-mail de destino para o teste')

    def _check_tcp(self, host: str, port: int, timeout: int = 5) -> tuple[bool, str]:
        try:
            with socket.create_connection((host, port), timeout=timeout):
                return True, 'OK (porta acessível)'
        except Exception as exc:
            return False, f'FALHA ({type(exc).__name__}: {exc})'

    def handle(self, *args, **options):
        to_email = options['to_email'].strip()

        self.stdout.write(self.style.NOTICE('=== DIAGNÓSTICO DE E-MAIL T.E.I.A ==='))
        self.stdout.write(f'  • EMAIL_BACKEND:      {settings.EMAIL_BACKEND}')
        self.stdout.write(f'  • EMAIL_HOST:         {settings.EMAIL_HOST}')
        self.stdout.write(f'  • EMAIL_PORT:         {settings.EMAIL_PORT} (TLS={settings.EMAIL_USE_TLS}, SSL={settings.EMAIL_USE_SSL})')
        self.stdout.write(f'  • EMAIL_HOST_USER:    {settings.EMAIL_HOST_USER or "(NÃO DEFINIDO!)"}')
        self.stdout.write(f'  • EMAIL_HOST_PASSWORD:{"(definida, len=" + str(len(settings.EMAIL_HOST_PASSWORD)) + ")" if settings.EMAIL_HOST_PASSWORD else "(NÃO DEFINIDA!)"}')
        self.stdout.write(f'  • DEFAULT_FROM_EMAIL: {settings.DEFAULT_FROM_EMAIL}')

        if not settings.EMAIL_HOST_USER or not settings.EMAIL_HOST_PASSWORD:
            raise CommandError(
                'EMAIL_HOST_USER ou EMAIL_HOST_PASSWORD estão vazios! '
                'Verifique o arquivo backend/.env (ou .env na raiz do projeto).'
            )

        self.stdout.write('\n🔌 Testando conectividade TCP:')
        for port in (587, 465):
            ok, msg = self._check_tcp(settings.EMAIL_HOST, port)
            style = self.style.SUCCESS if ok else self.style.WARNING
            self.stdout.write(style(f'  • {settings.EMAIL_HOST}:{port} -> {msg}'))

        self.stdout.write(f'\n📧 Enviando e-mail de teste para {to_email}...')
        try:
            send_mail(
                subject='Teste de Envio SMTP — T.E.I.A (UnB)',
                message='Se você recebeu esta mensagem, o envio de e-mails do servidor T.E.I.A está funcionando perfeitamente!',
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[to_email],
                fail_silently=False,
            )
            self.stdout.write(self.style.SUCCESS('\n✅ E-mail de teste enviado com sucesso!'))
        except smtplib.SMTPAuthenticationError as exc:
            raise CommandError(
                f'Falha de autenticação SMTP (código {exc.smtp_code}): a senha de app (App Password) do Gmail '
                'está incorreta ou foi revogada. Gere uma nova Senha de App em https://myaccount.google.com/apppasswords '
                'e atualize EMAIL_HOST_PASSWORD no .env.'
            )
        except Exception as exc:
            raise CommandError(
                f'Erro ao enviar e-mail ({type(exc).__name__}): {exc}\n'
                'Dica: se ambas as portas 587 e 465 falharem por timeout, o firewall do servidor/rede pode estar bloqueando saída SMTP.'
            )
