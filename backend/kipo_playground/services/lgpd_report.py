"""
Serviço de geração e envio de Relatórios de Auditoria LGPD (PDF institucional + JSON) do T.E.I.A.

Gera relatórios completos de conformidade (Art. 12, 18, 37 LGPD e Art. 15 MCI) sem expor PII
de titulares excluídos e mascarando e-mails ativos no relatório externo.
"""

import hashlib
import json
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.models import User
from django.db.models import Q
from django.template.loader import render_to_string
from django.utils import timezone
from weasyprint import HTML

from ..models import (
    LogAuditoriaLGPD,
    Notificacao,
    Producao,
    Profile,
    SolicitacaoExclusao,
)
from ..security import mask_email
from .google_drive import (
    GoogleDriveNotConfiguredError,
    ensure_drive_hierarchy,
    format_month_folder_name,
    prune_drive_daily_folders,
    upload_bytes_to_drive,
)
from .lgpd import APPROVED_STATUSES, get_retention_policy, registrar_auditoria_lgpd


def build_lgpd_audit_payload(days: int = 30) -> dict:
    """Coleta métricas, fila do limbo, histórico de exclusões, política de retenção e trilha LGPD."""
    agora = timezone.now()
    agora_local = timezone.localtime(agora)
    inicio_periodo = agora - timedelta(days=days)
    policy = get_retention_policy()

    cutoff_lidas = agora - timedelta(days=policy.dias_retencao_notificacoes_lidas)
    cutoff_nao_lidas = agora - timedelta(days=policy.dias_retencao_notificacoes_nao_lidas)

    solicitacoes = SolicitacaoExclusao.objects.select_related('user', 'user__profile').all()[:200]
    limbo_lista = []
    historico_exclusoes = []

    for sol in solicitacoes:
        is_limbo = sol.status == 'em_limbo'
        delta = sol.expira_em - agora
        expirado = is_limbo and sol.expira_em <= agora
        dias_restantes = 0 if expirado else max(0, delta.days + (1 if delta.seconds > 0 and delta.days >= 0 else 0))

        email_mascarado = mask_email(sol.user.email) if (sol.user and sol.user.email) else 'Eliminado (sem PII)'
        qtd_aprovadas = (
            Producao.objects.filter(user=sol.user, status__in=APPROVED_STATUSES).count()
            if (is_limbo and sol.user)
            else sol.producoes_aprovadas_anonimizadas
        )
        qtd_nao_aprovadas = (
            Producao.objects.filter(user=sol.user).exclude(status__in=APPROVED_STATUSES).count()
            if (is_limbo and sol.user)
            else sol.producoes_nao_aprovadas_excluidas
        )

        entry = {
            'protocolo': sol.protocolo,
            'status': sol.status,
            'status_label': sol.get_status_display(),
            'user_hash': sol.user_hash[:12],
            'contato_mascarado': email_mascarado,
            'motivo': (sol.motivo or 'Não informado')[:200],
            'solicitado_em': timezone.localtime(sol.solicitado_em).strftime('%d/%m/%Y %H:%M'),
            'expira_em': timezone.localtime(sol.expira_em).strftime('%d/%m/%Y'),
            'concluido_em': timezone.localtime(sol.concluido_em).strftime('%d/%m/%Y %H:%M') if sol.concluido_em else None,
            'cancelado_em': timezone.localtime(sol.cancelado_em).strftime('%d/%m/%Y %H:%M') if sol.cancelado_em else None,
            'dias_restantes': dias_restantes if is_limbo else None,
            'expirado': expirado,
            'producoes_aprovadas': qtd_aprovadas,
            'producoes_nao_aprovadas': qtd_nao_aprovadas,
            'executado_por': sol.executado_por or '-',
            'cancelado_por': sol.cancelado_por or '-',
        }
        historico_exclusoes.append(entry)
        if is_limbo:
            limbo_lista.append(entry)

    logs_qs = LogAuditoriaLGPD.objects.filter(criado_em__gte=inicio_periodo)
    total_eventos_periodo = logs_qs.count()
    logs_periodo = logs_qs[:150]
    auditoria_lista = [
        {
            'data': timezone.localtime(log.criado_em).strftime('%d/%m/%Y %H:%M'),
            'acao': log.get_acao_display(),
            'protocolo': log.protocolo or '-',
            'ator': log.ator,
            'detalhes': log.detalhes,
        }
        for log in logs_periodo
    ]
    trilha_truncada = total_eventos_periodo > len(auditoria_lista)

    metricas = {
        'usuarios_ativos': User.objects.filter(is_active=True).count(),
        'usuarios_opt_out_ranking': Profile.objects.filter(aparecer_no_ranking=False).count(),
        'contas_em_limbo': len(limbo_lista),
        'limbo_expirados': sum(1 for x in limbo_lista if x['expirado']),
        'exclusoes_concluidas': SolicitacaoExclusao.objects.filter(status='concluida').count(),
        'desistencias_retorno': SolicitacaoExclusao.objects.filter(status='cancelada').count(),
        'producoes_aprovadas_total': Producao.objects.filter(status__in=APPROVED_STATUSES).count(),
        'producoes_anonimizadas': Producao.objects.filter(Q(is_anonymized=True) | Q(user__isnull=True)).count(),
        'notificacoes_expiradas': (
            Notificacao.objects.filter(lida=True, data_criacao__lt=cutoff_lidas).count()
            + Notificacao.objects.filter(lida=False, data_criacao__lt=cutoff_nao_lidas).count()
        ),
        'eventos_auditoria_periodo': total_eventos_periodo,
        'eventos_auditoria_exibidos': len(auditoria_lista),
        'trilha_auditoria_truncada': trilha_truncada,
    }

    politica = {
        'dias_limbo_exclusao': policy.dias_limbo_exclusao,
        'dias_retencao_logs_acesso': policy.dias_retencao_logs_acesso,
        'dias_retencao_notificacoes_lidas': policy.dias_retencao_notificacoes_lidas,
        'dias_retencao_notificacoes_nao_lidas': policy.dias_retencao_notificacoes_nao_lidas,
        'dias_retencao_rascunhos_inativos': policy.dias_retencao_rascunhos_inativos,
        'anos_retencao_consentimentos': policy.anos_retencao_consentimentos,
        'anos_retencao_auditoria_admin': policy.anos_retencao_auditoria_admin,
        'anos_retencao_crm_diario': policy.anos_retencao_crm_diario,
        'ultima_limpeza_em': (
            timezone.localtime(policy.ultima_limpeza_em).strftime('%d/%m/%Y %H:%M')
            if policy.ultima_limpeza_em
            else 'Ainda não executada'
        ),
    }

    payload = {
        'sistema': 'T.E.I.A — Tecendo a Educação com Inteligência Artificial (UnB)',
        'dpo': 'Prof. Edison Ishikawa (ishikawa@unb.br)',
        'emitido_em': agora_local.strftime('%d/%m/%Y %H:%M:%S'),
        'emitido_em_iso': agora.isoformat(),
        'periodo_dias': days,
        'metricas': metricas,
        'politica_retencao': politica,
        'limbo_ativo': limbo_lista,
        'historico_exclusoes': historico_exclusoes[:50],
        'trilha_auditoria': auditoria_lista,
    }

    canonical_json = json.dumps(payload, ensure_ascii=False, sort_keys=True).encode('utf-8')
    payload['sha256_integridade'] = hashlib.sha256(canonical_json).hexdigest()
    return payload


def generate_lgpd_audit_pdf_and_json(days: int = 30) -> tuple[bytes, bytes, dict]:
    """Gera PDF institucional (WeasyPrint, base_url=None) e JSON estruturado do Relatório LGPD."""
    payload = build_lgpd_audit_payload(days=days)
    html_string = render_to_string('relatorio_auditoria_lgpd.html', {'relatorio': payload})
    pdf_bytes = HTML(string=html_string, base_url=None).write_pdf()
    json_bytes = json.dumps(payload, ensure_ascii=False, indent=2).encode('utf-8')
    return pdf_bytes, json_bytes, payload


def generate_and_upload_audit_report(
    days: int = 30,
    upload_drive: bool = True,
    ator: str = 'sistema_automatico',
) -> dict:
    """
    Gera Relatório de Auditoria LGPD (PDF + JSON) e envia automaticamente para a pasta
    de Auditoria no Google Drive (GDRIVE_AUDIT_FOLDER_ID).
    """
    pdf_bytes, json_bytes, payload = generate_lgpd_audit_pdf_and_json(days=days)
    now_local = timezone.localtime(timezone.now())
    date_br = now_local.strftime('%d-%m-%Y')
    time_br = now_local.strftime('%Hh%M')
    month_folder = format_month_folder_name(now_local)
    day_folder = f'Auditoria LGPD {date_br}'
    is_auto = ator in ('sistema_automatico', 'agendador_automatico')
    slot_folder = f"{time_br} - Relatorio {'LGPD' if is_auto else 'Manual'}"
    drive_path_parts = [month_folder, day_folder, slot_folder]

    pdf_name = f'TEIA_Relatorio_Auditoria_LGPD_{date_br}_{time_br}.pdf'
    json_name = f'TEIA_Dados_Auditoria_LGPD_{date_br}_{time_br}.json'

    folder_id = getattr(settings, 'GDRIVE_AUDIT_FOLDER_ID', '')
    drive_uploads = []
    drive_error = None

    if upload_drive and folder_id:
        try:
            target_folder_id = ensure_drive_hierarchy(folder_id, drive_path_parts)
            pdf_up = upload_bytes_to_drive(
                pdf_bytes,
                folder_id=target_folder_id,
                filename=pdf_name,
                mime_type='application/pdf',
                description=f"Relatório de Auditoria LGPD T.E.I.A ({date_br} {time_br} BRT, últimos {days} dias) — SHA256: {payload['sha256_integridade'][:16]}",
            )
            json_up = upload_bytes_to_drive(
                json_bytes,
                folder_id=target_folder_id,
                filename=json_name,
                mime_type='application/json',
                description=f"Dados estruturados da Auditoria LGPD T.E.I.A ({date_br} {time_br} BRT, últimos {days} dias)",
            )
            drive_uploads = [
                {'type': 'pdf', 'id': pdf_up.get('id'), 'name': pdf_up.get('name'), 'link': pdf_up.get('webViewLink'), 'folder': ' / '.join(drive_path_parts)},
                {'type': 'json', 'id': json_up.get('id'), 'name': json_up.get('name'), 'link': json_up.get('webViewLink'), 'folder': ' / '.join(drive_path_parts)},
            ]
            keep_days = getattr(settings, 'AUDIT_DRIVE_KEEP_DAYS', 60)
            prune_drive_daily_folders(folder_id, day_folder_prefix='Auditoria LGPD ', keep_days=keep_days)
        except GoogleDriveNotConfiguredError as exc:
            drive_error = str(exc)
        except Exception as exc:
            drive_error = str(exc)

    registrar_auditoria_lgpd(
        acao='RELATORIO_AUDITORIA',
        ator=ator,
        detalhes=(
            f"Relatório de Auditoria LGPD gerado (últimos {days} dias, SHA-256: {payload['sha256_integridade'][:12]}…). "
            + (
                f"Enviado automaticamente ao Google Drive ({len(drive_uploads)} arquivo(s))."
                if drive_uploads
                else (f"Falha/pendente envio ao Drive: {drive_error}" if drive_error else "Emissão local.")
            )
        ),
        metadados={
            'periodo_dias': days,
            'pdf_name': pdf_name,
            'json_name': json_name,
            'sha256': payload['sha256_integridade'],
            'drive_uploaded': len(drive_uploads) > 0,
            'drive_files': drive_uploads,
            'drive_error': drive_error,
        },
    )

    return {
        'pdf_name': pdf_name,
        'json_name': json_name,
        'pdf_size': len(pdf_bytes),
        'json_size': len(json_bytes),
        'sha256': payload['sha256_integridade'],
        'drive_uploaded': len(drive_uploads) > 0,
        'drive_files': drive_uploads,
        'drive_error': drive_error,
        'metricas': payload['metricas'],
    }
