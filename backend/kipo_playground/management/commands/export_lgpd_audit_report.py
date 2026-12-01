"""
Management command para gerar o Relatório de Auditoria de Dados LGPD (PDF + JSON)
e enviá-lo automaticamente para a pasta de auditoria no Google Drive.

Uso:
    python manage.py export_lgpd_audit_report               # Gera (30 dias) e envia automaticamente ao Drive
    python manage.py export_lgpd_audit_report --days 7      # Últimos 7 dias
    python manage.py export_lgpd_audit_report --no-upload --output-dir ./relatorios  # Apenas local
"""

from pathlib import Path

from django.core.management.base import BaseCommand

from kipo_playground.services.lgpd_report import (
    generate_and_upload_audit_report,
    generate_lgpd_audit_pdf_and_json,
)


class Command(BaseCommand):
    help = 'Gera Relatório de Auditoria LGPD (PDF + JSON) e envia automaticamente ao Google Drive.'

    def add_arguments(self, parser):
        parser.add_argument('--days', type=int, default=30, help='Janela de dias da trilha de auditoria (padrão: 30)')
        parser.add_argument('--no-upload', action='store_true', help='Não envia para o Google Drive')
        parser.add_argument('--output-dir', type=str, default=None, help='Opcional: salva cópia local neste diretório')
        parser.add_argument('--ator', type=str, default='sistema_automatico', help='Identificação do ator para auditoria')

    def handle(self, *args, **options):
        days = max(1, options['days'])
        upload_drive = not options['no_upload']
        output_dir = options['output_dir']
        ator = options['ator']

        self.stdout.write(self.style.NOTICE(f'=== RELATÓRIO DE AUDITORIA LGPD (últimos {days} dias) ==='))

        if output_dir:
            pdf_bytes, json_bytes, _ = generate_lgpd_audit_pdf_and_json(days=days)
            out = Path(output_dir)
            out.mkdir(parents=True, exist_ok=True)
            (out / 'teia_auditoria_lgpd_latest.pdf').write_bytes(pdf_bytes)
            (out / 'teia_auditoria_lgpd_latest.json').write_bytes(json_bytes)
            self.stdout.write(self.style.SUCCESS(f'  ✓ Cópia local salva em: {out}'))

        result = generate_and_upload_audit_report(days=days, upload_drive=upload_drive, ator=ator)
        self.stdout.write(f"  • PDF: {result['pdf_name']} ({result['pdf_size'] / 1024:.1f} KB)")
        self.stdout.write(f"  • JSON: {result['json_name']} ({result['json_size'] / 1024:.1f} KB)")
        self.stdout.write(f"  • SHA-256: {result['sha256']}")

        if result['drive_uploaded']:
            self.stdout.write(self.style.SUCCESS('  ☁️  Enviado automaticamente ao Google Drive com sucesso!'))
        elif result['drive_error']:
            self.stdout.write(self.style.WARNING(f"  ⚠ Envio ao Drive pendente: {result['drive_error']}"))
        else:
            self.stdout.write('  💾 Modo local (--no-upload).')
