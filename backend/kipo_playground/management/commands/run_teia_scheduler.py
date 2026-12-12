"""
Agendador automático do T.E.I.A (horário de Brasília: America/Sao_Paulo).

Rotinas executadas automaticamente todos os dias:
- 17:00 (BRT): Verificação de saúde (disco >80%, SSL <15 dias, /api/health/)
               + Backup completo (BD + Mídia + Criptografia AES + Verificação de integridade
                 + Upload automático Google Drive + Rotação local e no Drive)
- 00:00 (BRT): Verificação de saúde (disco, SSL, /api/health/)
               + Rotina de Retenção LGPD (limbo >30 dias, notificações, logs >180 dias)
               + Backup completo (BD + Mídia + Criptografia AES + Verificação de integridade
                 + Upload automático Google Drive + Rotação local e no Drive)
               + Relatório de Auditoria LGPD diário (PDF + JSON -> Google Drive + Rotação)

Em caso de falha crítica ou alerta de infraestrutura (disco >=80%, SSL <15d, API offline,
erro de backup/integridade/Drive), envia alerta automático por e-mail aos administradores.

Uso:
    python manage.py run_teia_scheduler               # Roda continuamente em background/Docker
    python manage.py run_teia_scheduler --run-now     # Executa um ciclo completo imediatamente
    python manage.py run_teia_scheduler --check-health # Valida disco, SSL e /api/health/ agora
"""

import json
import logging
import shutil
import socket
import ssl
import time
import urllib.request
from datetime import datetime, timezone as dt_timezone
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

import certifi
from django.conf import settings
from django.contrib.auth.models import User
from django.core.mail import EmailMultiAlternatives
from django.core.management import call_command
from django.core.management.base import BaseCommand

from kipo_playground.management.commands.backup_db import run_backup_programmatic
from kipo_playground.services.lgpd_report import generate_and_upload_audit_report

logger = logging.getLogger('kipo_playground.security')

BRASILIA_TZ = ZoneInfo('America/Sao_Paulo')
SCHEDULED_SLOTS = {(17, 0), (0, 0)}

DISK_ALERT_THRESHOLD_PCT = 80.0
SSL_ALERT_MIN_DAYS = 15


def _check_system_health() -> tuple[list[str], dict]:
    """Verifica uso de disco, validade do certificado SSL e saúde do backend (/api/health/)."""
    alerts: list[str] = []
    summary: dict = {}

    # 1. Espaço em disco
    try:
        usage = shutil.disk_usage('/app')
        used_pct = (usage.used / usage.total) * 100 if usage.total else 0.0
        free_gb = usage.free / (1024 ** 3)
        total_gb = usage.total / (1024 ** 3)
        summary['disk'] = {
            'used_pct': round(used_pct, 1),
            'free_gb': round(free_gb, 2),
            'total_gb': round(total_gb, 2),
        }
        if used_pct >= DISK_ALERT_THRESHOLD_PCT:
            alerts.append(
                f"Uso de disco alto: {used_pct:.1f}% utilizado ({free_gb:.1f} GB livres de {total_gb:.1f} GB)."
            )
    except Exception as exc:
        alerts.append(f"Falha ao verificar uso de disco: {exc}")

    # 2. Certificado SSL do domínio público (se FRONTEND_URL usar HTTPS)
    frontend_url = getattr(settings, 'FRONTEND_URL', '') or ''
    parsed = urlparse(frontend_url)
    if parsed.scheme == 'https' and parsed.hostname:
        host = parsed.hostname
        port = parsed.port or 443
        try:
            ctx = ssl.create_default_context(cafile=certifi.where())
            with socket.create_connection((host, port), timeout=10) as sock:
                with ctx.wrap_socket(sock, server_hostname=host) as tls_sock:
                    cert = tls_sock.getpeercert()
            not_after = datetime.strptime(cert['notAfter'], '%b %d %H:%M:%S %Y %Z').replace(tzinfo=dt_timezone.utc)
            days_left = (not_after - datetime.now(dt_timezone.utc)).days
            summary['ssl'] = {
                'host': host,
                'expires_at': not_after.isoformat(),
                'days_left': days_left,
            }
            if days_left < SSL_ALERT_MIN_DAYS:
                alerts.append(
                    f"Certificado SSL de {host} expira em {days_left} dia(s) ({not_after:%d/%m/%Y}). Verifique o Certbot!"
                )
        except Exception as exc:
            summary['ssl'] = {'host': host, 'error': str(exc)}
            alerts.append(f"Falha ao verificar certificado SSL de {host}: {exc}")

    # 3. Saúde da API (/api/health/)
    health_urls = ['http://teia-backend:8000/api/health/']
    if parsed.scheme in ('http', 'https') and parsed.netloc:
        health_urls.append(f"{parsed.scheme}://{parsed.netloc}/api/health/")

    health_ok = False
    last_health_err = None
    for url in health_urls:
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'TEIA-HealthMonitor/1.0'})
            ctx = None
            if url.startswith('https://'):
                ctx = ssl.create_default_context(cafile=certifi.where())
                ctx.minimum_version = ssl.TLSVersion.TLSv1_2
            with urllib.request.urlopen(req, timeout=10, context=ctx) as resp:
                data = json.loads(resp.read().decode('utf-8'))
                if resp.status == 200 and data.get('status') == 'healthy':
                    health_ok = True
                    summary['api_health'] = {'url': url, 'status': 'healthy'}
                    break
                last_health_err = f"{url} respondeu status={resp.status}, body={data}"
        except Exception as exc:
            last_health_err = f"{url}: {exc}"

    if not health_ok:
        summary['api_health'] = {'status': 'unhealthy', 'error': last_health_err}
        alerts.append(f"Endpoint de saúde /api/health/ falhou ({last_health_err}).")

    return alerts, summary


def _notify_admin_failure(label: str, errors: list[str]) -> None:
    """Envia e-mail de alerta aos administradores em caso de falha nas rotinas automáticas."""
    if not errors:
        return

    recipients = []
    alert_email = getattr(settings, 'ADMIN_ALERT_EMAIL', '').strip()
    if alert_email:
        recipients.extend([e.strip() for e in alert_email.split(',') if e.strip()])

    if not recipients:
        recipients = list(
            User.objects.filter(is_superuser=True, is_active=True)
            .exclude(email='')
            .values_list('email', flat=True)
        )

    if not recipients and getattr(settings, 'EMAIL_HOST_USER', ''):
        recipients = [settings.EMAIL_HOST_USER]

    if not recipients:
        logger.warning('Nenhum destinatário configurado para alerta de falha do agendador.')
        return

    timestamp_str = datetime.now(BRASILIA_TZ).strftime('%d/%m/%Y %H:%M:%S BRT')
    body = (
        f"Alerta automático do servidor T.E.I.A ({timestamp_str})\n\n"
        f"Foram detectadas falhas ou alertas durante '{label}':\n\n"
        + "\n".join(f"- {err}" for err in errors)
        + "\n\nVerifique os logs do container 'teia-lgpd-scheduler' e o Painel LGPD.\n"
    )
    try:
        from_email = settings.DEFAULT_FROM_EMAIL or settings.EMAIL_HOST_USER
        reply_to = [settings.EMAIL_HOST_USER] if settings.EMAIL_HOST_USER else None
        msg = EmailMultiAlternatives(
            subject=f"[ALERTA T.E.I.A] Falha/alerta no servidor ({label})",
            body=body,
            from_email=from_email,
            to=recipients,
            reply_to=reply_to,
            headers={
                'Auto-Submitted': 'auto-generated',
                'X-Auto-Response-Suppress': 'OOF, AutoReply',
            },
        )
        msg.send(fail_silently=False)
        logger.info(f"Alerta enviado para {len(recipients)} administrador(es).")
    except Exception as mail_exc:
        logger.error(f"Não foi possível enviar e-mail de alerta: {mail_exc}")


class Command(BaseCommand):
    help = 'Executa automaticamente monitoramento, backups (17h/00h), retenção LGPD e relatórios (00h Brasília).'

    def add_arguments(self, parser):
        parser.add_argument(
            '--run-now',
            action='store_true',
            help='Executa imediatamente um ciclo completo (saúde + retenção + backup + verificação + relatório) e encerra.',
        )
        parser.add_argument(
            '--check-health',
            action='store_true',
            help='Executa apenas a checagem de saúde (disco, SSL e /api/health/) e encerra.',
        )
        parser.add_argument(
            '--poll-seconds',
            type=int,
            default=25,
            help='Intervalo de checagem do relógio em segundos (padrão: 25).',
        )

    def _run_cycle(self, include_retention: bool, include_audit_report: bool, label: str):
        self.stdout.write(
            self.style.NOTICE(
                f'\n[{datetime.now(BRASILIA_TZ):%Y-%m-%d %H:%M:%S} BRT] Iniciando ciclo automático ({label})'
            )
        )
        errors: list[str] = []

        # 0. Monitoramento de saúde do servidor (disco, SSL, API)
        health_alerts, health_summary = _check_system_health()
        self.stdout.write(f'  🩺 Saúde do servidor: {json.dumps(health_summary, ensure_ascii=False)}')
        errors.extend(health_alerts)

        if include_retention:
            try:
                call_command('process_scheduled_deletions', execute=True, full_retention=True)
            except Exception as exc:
                logger.exception(f'Falha na rotina de retenção LGPD: {exc}')
                self.stderr.write(f'Erro retenção LGPD: {exc}')
                errors.append(f'Retenção LGPD: {exc}')

            try:
                call_command('cleanup_old_logs', execute=True)
            except Exception as exc:
                logger.exception(f'Falha na limpeza de logs: {exc}')
                self.stderr.write(f'Erro cleanup_old_logs: {exc}')
                errors.append(f'Limpeza de logs: {exc}')

            # Otimização leve e não bloqueante do SQLite (índices + checkpoint WAL passivo)
            try:
                from django.db import connection
                if connection.vendor == 'sqlite':
                    with connection.cursor() as cursor:
                        cursor.execute('PRAGMA optimize;')
                        cursor.execute('PRAGMA wal_checkpoint(PASSIVE);')
                    self.stdout.write('  ⚡ SQLite otimizado (PRAGMA optimize + wal_checkpoint PASSIVE).')
            except Exception as exc:
                logger.warning(f'Falha na otimização periódica do SQLite: {exc}')

        try:
            backup_res = run_backup_programmatic(
                db_only=False,
                media_only=False,
                upload_drive=True,
                rotate_after=True,
                ator='agendador_automatico',
            )
            entry = backup_res.get('backup', {})
            if entry.get('drive_error'):
                errors.append(f"Upload do backup ao Google Drive: {entry['drive_error']}")

            db_files = [
                f for f in entry.get('files', [])
                if any(s in f for s in ('.sqlite3', '.dump'))
            ]
            if db_files:
                call_command('backup_db', test_restore=db_files[0])
        except Exception as exc:
            logger.exception(f'Falha no backup automático ou verificação de integridade: {exc}')
            self.stderr.write(f'Erro backup_db: {exc}')
            errors.append(f'Backup/Verificação: {exc}')

        if include_audit_report:
            try:
                audit_res = generate_and_upload_audit_report(
                    days=30,
                    upload_drive=True,
                    ator='agendador_automatico',
                )
                if audit_res.get('drive_error'):
                    errors.append(f"Upload do relatório LGPD ao Google Drive: {audit_res['drive_error']}")
            except Exception as exc:
                logger.exception(f'Falha no relatório de auditoria LGPD automático: {exc}')
                self.stderr.write(f'Erro export_lgpd_audit_report: {exc}')
                errors.append(f'Relatório LGPD: {exc}')

        if errors:
            _notify_admin_failure(label, errors)
            self.stdout.write(
                self.style.WARNING(
                    f'[{datetime.now(BRASILIA_TZ):%Y-%m-%d %H:%M:%S} BRT] Ciclo ({label}) finalizado com {len(errors)} alerta(s).'
                )
            )
        else:
            self.stdout.write(
                self.style.SUCCESS(
                    f'[{datetime.now(BRASILIA_TZ):%Y-%m-%d %H:%M:%S} BRT] Ciclo ({label}) finalizado sem erros.'
                )
            )

    def handle(self, *args, **options):
        if options['check_health']:
            alerts, summary = _check_system_health()
            self.stdout.write(self.style.NOTICE('=== MONITORAMENTO DE SAÚDE T.E.I.A ==='))
            self.stdout.write(json.dumps(summary, indent=2, ensure_ascii=False))
            if alerts:
                for a in alerts:
                    self.stdout.write(self.style.ERROR(f'  ⚠ {a}'))
                _notify_admin_failure('checagem manual de saúde', alerts)
            else:
                self.stdout.write(self.style.SUCCESS('✅ Disco, SSL e API saudáveis!'))
            return

        if options['run_now']:
            self._run_cycle(
                include_retention=True,
                include_audit_report=True,
                label='execução imediata',
            )
            return

        poll_seconds = max(5, options['poll_seconds'])
        executed_keys = set()

        self.stdout.write(
            self.style.SUCCESS(
                '⏰ Agendador automático T.E.I.A iniciado (America/Sao_Paulo) — '
                '17:00 (saúde + backup + verificação) e 00:00 (saúde + retenção + backup + verificação + relatório LGPD).'
            )
        )

        while True:
            now_br = datetime.now(BRASILIA_TZ)
            slot = (now_br.hour, now_br.minute)
            key = (now_br.strftime('%Y-%m-%d'), slot)

            if slot in SCHEDULED_SLOTS and key not in executed_keys:
                executed_keys.add(key)
                if len(executed_keys) > 10:
                    executed_keys = {k for k in executed_keys if k[0] == now_br.strftime('%Y-%m-%d')}

                is_midnight = slot == (0, 0)
                self._run_cycle(
                    include_retention=is_midnight,
                    include_audit_report=is_midnight,
                    label='00:00 completo (saúde + retenção + backup + LGPD)' if is_midnight else '17:00 saúde + backup',
                )

            time.sleep(poll_seconds)
