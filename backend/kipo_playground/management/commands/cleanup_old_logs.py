"""
Management command para limpeza automática de logs antigos.
Conforme Art. 15 Marco Civil da Internet (6 meses) e Política de Retenção T.E.I.A.
Compatível com SQLite e PostgreSQL.

Uso:
    python manage.py cleanup_old_logs           # Dry-run (padrão)
    python manage.py cleanup_old_logs --execute # Executa de fato
    python manage.py cleanup_old_logs --days 180 # Personaliza retenção (mínimo 180 dias)
"""
import glob
import logging
import os
from datetime import datetime, timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connection
from django.utils import timezone

from kipo_playground.services.lgpd import registrar_auditoria_lgpd

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = 'Remove logs antigos (padrão: > 180 dias / 6 meses per Art. 15 MCI). Compatível com SQLite e PostgreSQL.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--execute',
            action='store_true',
            help='Executa a eliminação (padrão: dry-run apenas mostra o que seria deletado)',
        )
        parser.add_argument(
            '--days',
            type=int,
            default=180,
            help='Dias de retenção (mínimo legal: 180 = 6 meses per Art. 15 MCI)',
        )

    def handle(self, *args, **options):
        execute = options['execute']
        retention_days = options['days']

        if retention_days < 180:
            raise CommandError('A retenção mínima legal de logs de acesso é de 180 dias (Art. 15 do Marco Civil da Internet).')

        cutoff_date = timezone.now() - timedelta(days=retention_days)

        self.stdout.write(self.style.NOTICE('=== LIMPEZA DE LOGS (LGPD / MCI) ==='))
        self.stdout.write(f'Data corte: {cutoff_date.strftime("%Y-%m-%d %H:%M:%S")}')
        self.stdout.write(f'Retenção: {retention_days} dias')
        self.stdout.write(f'Modo: {"EXECUÇÃO REAL" if execute else "DRY-RUN (simulação)"}')

        log_tables = [
            ('django_admin_log', 'action_time'),
        ]

        total_deleted = 0

        with connection.cursor() as cursor:
            existing_tables = set(connection.introspection.table_names(cursor))

            for table, date_column in log_tables:
                if table not in existing_tables:
                    self.stdout.write(f'  ⊘ Tabela {table} não existe — pulando')
                    continue

                cursor.execute(
                    f'SELECT COUNT(*) FROM {table} WHERE {date_column} < %s',
                    [cutoff_date]
                )
                count = cursor.fetchone()[0]

                if count == 0:
                    self.stdout.write(f'  ✓ {table}: 0 registros antigos')
                    continue

                self.stdout.write(f'  → {table}: {count} registros antigos (>{retention_days} dias)')

                if execute:
                    cursor.execute(
                        f'DELETE FROM {table} WHERE {date_column} < %s',
                        [cutoff_date]
                    )
                    deleted = cursor.rowcount
                    self.stdout.write(self.style.SUCCESS(f'     ✓ DELETADOS: {deleted} registros'))
                    total_deleted += deleted
                else:
                    self.stdout.write(f'     [DRY-RUN] Seriam deletados: {count}')

        physical_removed = self._cleanup_physical_logs(retention_days, execute)

        if execute:
            registrar_auditoria_lgpd(
                acao='LIMPEZA_RETENCAO',
                ator='sistema_automatico',
                detalhes=(
                    f'Limpeza automática de logs (>{retention_days} dias): '
                    f'{total_deleted} registro(s) de banco e {physical_removed} arquivo(s) físico(s) removidos.'
                ),
                metadados={
                    'retention_days': retention_days,
                    'db_rows_deleted': total_deleted,
                    'physical_files_deleted': physical_removed,
                },
            )
            self.stdout.write(self.style.SUCCESS(f'\n✓ CONCLUÍDO: {total_deleted} registros e {physical_removed} arquivos removidos'))
            logger.info(f'Cleanup logs executado: {total_deleted} registros e {physical_removed} arquivos removidos (>{retention_days} dias)')
        else:
            self.stdout.write(self.style.WARNING('\n⚠ DRY-RUN concluído. Use --execute para efetivar.'))

    def _cleanup_physical_logs(self, retention_days, execute):
        """Limpa arquivos .log físicos rotacionados mais antigos que o prazo configurado."""
        log_dirs = [
            str(settings.BASE_DIR / 'logs'),
            '/var/log/teia/',
            '/var/log/nginx/',
        ]

        cutoff_ts = (timezone.now() - timedelta(days=retention_days)).timestamp()
        removed = 0

        for log_dir in log_dirs:
            if not os.path.isdir(log_dir):
                continue

            self.stdout.write(f'\n  📁 Verificando logs físicos em: {log_dir}')
            for log_file in glob.glob(os.path.join(log_dir, '*.log.*')):
                try:
                    mtime = os.path.getmtime(log_file)
                    if mtime < cutoff_ts:
                        size = os.path.getsize(log_file)
                        self.stdout.write(
                            f'     → {os.path.basename(log_file)}: {size} bytes, modificado em '
                            f'{datetime.fromtimestamp(mtime).strftime("%Y-%m-%d")}'
                        )
                        if execute:
                            os.remove(log_file)
                            removed += 1
                            self.stdout.write('        ✓ REMOVIDO')
                except Exception as exc:
                    self.stdout.write(self.style.ERROR(f'     ✗ Erro em {log_file}: {exc}'))

        return removed
