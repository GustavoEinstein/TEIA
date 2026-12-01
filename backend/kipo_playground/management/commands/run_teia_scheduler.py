"""
Agendador automático do T.E.I.A (horário de Brasília: America/Sao_Paulo).

Rotinas executadas automaticamente todos os dias:
- 17:00 (BRT): Backup completo (BD + Mídia + Upload automático Google Drive + Rotação)
               + Relatório de Auditoria LGPD (PDF + JSON -> Google Drive)
- 00:00 (BRT): Rotina de Retenção LGPD (limbo >30 dias, notificações, logs >180 dias)
               + Backup completo (BD + Mídia + Upload automático Google Drive + Rotação)
               + Relatório de Auditoria LGPD (PDF + JSON -> Google Drive)

Uso:
    python manage.py run_teia_scheduler            # Roda continuamente em background/Docker
    python manage.py run_teia_scheduler --run-now  # Executa um ciclo completo imediatamente e encerra
"""

import logging
import time
from datetime import datetime
from zoneinfo import ZoneInfo

from django.core.management import call_command
from django.core.management.base import BaseCommand

logger = logging.getLogger('kipo_playground.security')

BRASILIA_TZ = ZoneInfo('America/Sao_Paulo')
SCHEDULED_SLOTS = {(17, 0), (0, 0)}


class Command(BaseCommand):
    help = 'Executa automaticamente backups, retenção LGPD e relatórios de auditoria às 17:00 e 00:00 (Brasília).'

    def add_arguments(self, parser):
        parser.add_argument(
            '--run-now',
            action='store_true',
            help='Executa imediatamente um ciclo completo (retenção + backup + relatório) e encerra.',
        )
        parser.add_argument(
            '--poll-seconds',
            type=int,
            default=25,
            help='Intervalo de checagem do relógio em segundos (padrão: 25).',
        )

    def _run_cycle(self, include_retention: bool, label: str):
        self.stdout.write(self.style.NOTICE(f'\n[{datetime.now(BRASILIA_TZ):%Y-%m-%d %H:%M:%S} BRT] Iniciando ciclo automático ({label})'))

        if include_retention:
            try:
                call_command('process_scheduled_deletions', execute=True, full_retention=True)
            except Exception as exc:
                logger.exception(f'Falha na rotina de retenção LGPD: {exc}')
                self.stderr.write(f'Erro retenção LGPD: {exc}')

            try:
                call_command('cleanup_old_logs', execute=True)
            except Exception as exc:
                logger.exception(f'Falha na limpeza de logs: {exc}')
                self.stderr.write(f'Erro cleanup_old_logs: {exc}')

        try:
            call_command('backup_db', ator='agendador_automatico')
            call_command('backup_db', rotate=True)
        except Exception as exc:
            logger.exception(f'Falha no backup automático: {exc}')
            self.stderr.write(f'Erro backup_db: {exc}')

        try:
            call_command('export_lgpd_audit_report', days=30, ator='agendador_automatico')
        except Exception as exc:
            logger.exception(f'Falha no relatório de auditoria LGPD automático: {exc}')
            self.stderr.write(f'Erro export_lgpd_audit_report: {exc}')

        self.stdout.write(self.style.SUCCESS(f'[{datetime.now(BRASILIA_TZ):%Y-%m-%d %H:%M:%S} BRT] Ciclo ({label}) finalizado.'))

    def handle(self, *args, **options):
        if options['run_now']:
            self._run_cycle(include_retention=True, label='execução imediata')
            return

        poll_seconds = max(5, options['poll_seconds'])
        executed_keys = set()

        self.stdout.write(
            self.style.SUCCESS(
                '⏰ Agendador automático T.E.I.A iniciado (America/Sao_Paulo) — horários: 17:00 e 00:00 diariamente.'
            )
        )

        while True:
            now_br = datetime.now(BRASILIA_TZ)
            slot = (now_br.hour, now_br.minute)
            key = (now_br.strftime('%Y-%m-%d'), slot)

            if slot in SCHEDULED_SLOTS and key not in executed_keys:
                executed_keys.add(key)
                # Mantém o conjunto pequeno (últimos dias)
                if len(executed_keys) > 10:
                    executed_keys = {k for k in executed_keys if k[0] == now_br.strftime('%Y-%m-%d')}

                is_midnight = slot == (0, 0)
                self._run_cycle(
                    include_retention=is_midnight,
                    label='00:00 completo' if is_midnight else '17:00 backup+auditoria',
                )

            time.sleep(poll_seconds)
