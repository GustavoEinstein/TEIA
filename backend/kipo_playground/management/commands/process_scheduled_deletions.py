"""
Management command para processar contas cujo período de arrependimento (limbo de 30 dias)
expirou e aplicar a Política de Retenção LGPD do T.E.I.A.

Uso:
    python manage.py process_scheduled_deletions              # Dry-run (simulação)
    python manage.py process_scheduled_deletions --execute    # Executa exclusões expiradas
    python manage.py process_scheduled_deletions --execute --full-retention  # Executa toda a política de retenção
"""

from django.core.management.base import BaseCommand

from kipo_playground.services.lgpd import (
    executar_limpeza_retencao,
    processar_limbo_expirado,
)


class Command(BaseCommand):
    help = 'Processa contas expiradas no limbo LGPD (30 dias) e opcionalmente executa limpeza de retenção.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--execute',
            action='store_true',
            help='Executa de fato as exclusões/limpezas (sem esta flag roda apenas em dry-run).',
        )
        parser.add_argument(
            '--full-retention',
            action='store_true',
            help='Além do limbo, aplica limpeza de notificações antigas e logs administrativos.',
        )

    def handle(self, *args, **options):
        dry_run = not options['execute']
        full_retention = options['full_retention']

        modo = 'SIMULAÇÃO (DRY-RUN)' if dry_run else 'EXECUÇÃO REAL'
        self.stdout.write(self.style.NOTICE(f'=== ROTINA LGPD T.E.I.A — {modo} ==='))

        if full_retention:
            resumo = executar_limpeza_retencao(ator='sistema_automatico', dry_run=dry_run)
            self.stdout.write(f"  • Contas expiradas no limbo: {resumo['contas_limbo_processadas']}")
            self.stdout.write(f"  • Notificações lidas expiradas: {resumo['notificacoes_lidas_removidas']}")
            self.stdout.write(f"  • Notificações não lidas expiradas: {resumo['notificacoes_nao_lidas_removidas']}")
            self.stdout.write(f"  • Logs administrativos antigos: {resumo['logs_admin_removidos']}")
        else:
            resultado = processar_limbo_expirado(executado_por='sistema_automatico', dry_run=dry_run)
            self.stdout.write(f"  • Contas elegíveis (prazo vencido): {resultado['total_elegiveis']}")
            self.stdout.write(f"  • Contas processadas: {resultado['total_processadas']}")

        if dry_run:
            self.stdout.write(self.style.WARNING('\n⚠ Simulação concluída. Use --execute para efetivar.'))
        else:
            self.stdout.write(self.style.SUCCESS('\n✅ Rotina LGPD concluída com sucesso.'))
