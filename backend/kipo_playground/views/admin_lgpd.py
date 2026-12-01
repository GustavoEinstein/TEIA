"""Views do domínio: admin_lgpd."""

import json
import logging
import os
import re
import traceback
import requests

from django.conf import settings
from django.contrib.auth.models import User
from django.contrib.auth.tokens import default_token_generator
from django.core.cache import cache
from django.core.mail import EmailMultiAlternatives, send_mail
from django.db.models import Count, Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.template.loader import render_to_string
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.html import strip_tags
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from django.views.decorators.csrf import csrf_exempt

from rest_framework import status
from rest_framework.decorators import (
    api_view,
    authentication_classes,
    permission_classes,
    throttle_classes,
)
from rest_framework.exceptions import APIException, AuthenticationFailed
from rest_framework.permissions import AllowAny, IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.serializers import (
    TokenObtainPairSerializer,
    TokenRefreshSerializer,
)
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from weasyprint import HTML

from ..models import (
    Avaliacao,
    Comentario,
    ConfiguracaoXP,
    Conquista,
    ConquistaUsuario,
    CurtidaProducao,
    DiarioOperacao,
    Disciplina,
    Escola,
    FavoritoProducao,
    LogAuditoriaLGPD,
    NotaDiario,
    Notificacao,
    PoliticaRetencao,
    Producao,
    Profile,
    RegistroXP,
    SolicitacaoExclusao,
    Topico,
)
from ..security import (
    ALLOWED_EXTENSIONS,
    AICatalogThrottle,
    AIPlannerThrottle,
    PasswordResetConfirmThrottle,
    PasswordResetRequestThrottle,
    RegisterThrottle,
    consume_password_reset_token,
    get_ollama_url,
    mask_email,
    mask_phone,
    sanitize_crm_data,
    store_password_reset_token,
    validate_file_upload,
    validate_multiple_files,
    validate_ollama_url,
)
from ..serializers import (
    ConfiguracaoXPSerializer,
    DisciplinaSerializer,
    EscolaSerializer,
    NotificacaoSerializer,
    NotificationPreferencesSerializer,
    ProducaoFeedItemSerializer,
)
from ..services.google_drive import get_drive_config_status
from ..services.lgpd import (
    APPROVED_STATUSES,
    cancelar_exclusao_limbo,
    colocar_conta_em_limbo,
    executar_exclusao_definitiva,
    executar_limpeza_retencao,
    get_client_ip,
    get_retention_policy,
    processar_limbo_expirado,
    registrar_auditoria_lgpd,
)
from ..services.lgpd_report import (
    generate_and_upload_audit_report,
    generate_lgpd_audit_pdf_and_json,
)
from ..services.llm import get_llm_provider

from .helpers import adicionar_xp, enviar_email_notificacao_optin


def _serialize_politica_retencao(policy: PoliticaRetencao) -> dict:
    return {
        'dias_limbo_exclusao': policy.dias_limbo_exclusao,
        'dias_retencao_logs_acesso': policy.dias_retencao_logs_acesso,
        'dias_retencao_notificacoes_lidas': policy.dias_retencao_notificacoes_lidas,
        'dias_retencao_notificacoes_nao_lidas': policy.dias_retencao_notificacoes_nao_lidas,
        'dias_retencao_rascunhos_inativos': policy.dias_retencao_rascunhos_inativos,
        'anos_retencao_consentimentos': policy.anos_retencao_consentimentos,
        'anos_retencao_auditoria_admin': policy.anos_retencao_auditoria_admin,
        'anos_retencao_crm_diario': policy.anos_retencao_crm_diario,
        'ultima_limpeza_em': policy.ultima_limpeza_em.isoformat() if policy.ultima_limpeza_em else None,
        'atualizado_em': policy.atualizado_em.isoformat() if policy.atualizado_em else None,
        'atualizado_por': policy.atualizado_por,
        'tabela_regras': [
            {
                'categoria': 'Conta em Exclusão (Período de Arrependimento / Limbo)',
                'dados': 'auth_user, profile, avatar, gamificação',
                'prazo': f'{policy.dias_limbo_exclusao} dias em quarentena',
                'base_legal': 'Art. 7º, V e Art. 18 LGPD',
                'acao': 'Eliminação definitiva após prazo (ou restauração se o titular retornar)',
            },
            {
                'categoria': 'Produções Didáticas Aprovadas',
                'dados': 'producao (status Aprovado / Concluído)',
                'prazo': 'Permanente no acervo comunitário',
                'base_legal': 'Art. 7º, V + Art. 12 LGPD (Anonimização)',
                'acao': 'Anonimização irreversível (user=NULL, exibir_autor=False, escola generalizada)',
            },
            {
                'categoria': 'Produções Não Aprovadas (Rascunhos / Em Revisão)',
                'dados': 'producao não publicada + arquivos anexos',
                'prazo': f'Conta ativa / {policy.dias_retencao_rascunhos_inativos} dias inatividade',
                'base_legal': 'Art. 15 e Art. 16 LGPD (Minimização)',
                'acao': 'Eliminação definitiva junto com anexos do disco ao concluir exclusão',
            },
            {
                'categoria': 'Logs de Acesso e Segurança',
                'dados': 'IP, timestamp, endpoint, django_admin_log',
                'prazo': f'{policy.dias_retencao_logs_acesso} dias (mín. 6 meses)',
                'base_legal': 'Art. 15 Marco Civil da Internet + Art. 7º, II LGPD',
                'acao': 'Eliminação automática após prazo legal',
            },
            {
                'categoria': 'Notificações da Plataforma',
                'dados': 'notificacao (lidas e não lidas)',
                'prazo': f'{policy.dias_retencao_notificacoes_lidas}d lidas / {policy.dias_retencao_notificacoes_nao_lidas}d não lidas',
                'base_legal': 'Art. 7º, IX LGPD (Legítimo interesse)',
                'acao': 'Eliminação automática periódica',
            },
            {
                'categoria': 'Registros de Consentimento',
                'dados': 'Versão termos/privacidade, timestamps, cookies',
                'prazo': f'{policy.anos_retencao_consentimentos} anos',
                'base_legal': 'Art. 8º LGPD (Comprovação de consentimento)',
                'acao': 'Arquivamento auditável -> Eliminação',
            },
            {
                'categoria': 'Auditoria LGPD & Administrativa',
                'dados': 'LogAuditoriaLGPD, protocolos sem PII',
                'prazo': f'{policy.anos_retencao_auditoria_admin} anos',
                'base_legal': 'Art. 37 LGPD (Prestação de contas)',
                'acao': 'Retenção sem dados pessoais diretos',
            },
            {
                'categoria': 'Diário de Operações (CRM UnB)',
                'dados': 'diariooperacao, notadiario (PII mascarado p/ não-master)',
                'prazo': f'{policy.anos_retencao_crm_diario} anos',
                'base_legal': 'Art. 7º, II LGPD (Obrigação institucional UnB)',
                'acao': 'Arquivamento frio -> Eliminação',
            },
        ],
    }


@api_view(['GET'])
@permission_classes([AllowAny])
@authentication_classes([])
def api_public_retention_policy(request):
    """Retorna a Política de Retenção vigente para exibição pública na página /retencao (sem dados internos)."""
    policy = get_retention_policy()
    payload = _serialize_politica_retencao(policy)
    payload.pop('atualizado_por', None)
    payload.pop('ultima_limpeza_em', None)
    return Response(payload)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_admin_lgpd_overview(request):
    """
    Painel completo LGPD exclusivo do Administrador Master (is_superuser):
    - Pedidos de exclusão (todos os status)
    - Contas no Limbo (quarentena de 30 dias com contagem regressiva)
    - Política de Retenção configurável + métricas reais
    - Trilha de Auditoria LGPD
    """
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso restrito ao administrador Master.'}, status=403)

    policy = get_retention_policy()
    agora = timezone.now()

    solicitacoes = SolicitacaoExclusao.objects.select_related('user', 'user__profile').all()[:200]
    pedidos = []
    limbo = []

    for sol in solicitacoes:
        is_limbo = sol.status == 'em_limbo'
        delta = sol.expira_em - agora
        expirado = is_limbo and sol.expira_em <= agora
        dias_restantes = 0 if expirado else max(0, delta.days + (1 if delta.seconds > 0 and delta.days >= 0 else 0))

        # Dados do usuário só existem enquanto não foi excluído definitivamente
        user_info = None
        if sol.user:
            prof = getattr(sol.user, 'profile', None)
            qtd_aprovadas = Producao.objects.filter(user=sol.user, status__in=APPROVED_STATUSES).count()
            qtd_nao_aprovadas = Producao.objects.filter(user=sol.user).exclude(status__in=APPROVED_STATUSES).count()
            user_info = {
                'id': sol.user.id,
                'nome': sol.user.get_full_name() or sol.user.first_name or sol.user.username,
                'username': sol.user.username,
                'email': sol.user.email,
                'disciplina': prof.disciplina if prof else 'Não informada',
                'escola': prof.escola if prof else 'Não informada',
                'pontos': prof.pontos if prof else 0,
                'producoes_aprovadas': qtd_aprovadas,
                'producoes_nao_aprovadas': qtd_nao_aprovadas,
            }

        item = {
            'id': sol.id,
            'protocolo': sol.protocolo,
            'status': sol.status,
            'user_hash_curto': sol.user_hash[:12],
            'usuario': user_info,
            'motivo': sol.motivo or 'Não informado',
            'solicitado_em': sol.solicitado_em.isoformat() if sol.solicitado_em else None,
            'expira_em': sol.expira_em.isoformat() if sol.expira_em else None,
            'cancelado_em': sol.cancelado_em.isoformat() if sol.cancelado_em else None,
            'concluido_em': sol.concluido_em.isoformat() if sol.concluido_em else None,
            'cancelado_por': sol.cancelado_por,
            'executado_por': sol.executado_por,
            'dias_restantes': dias_restantes if is_limbo else None,
            'expirado': expirado,
            'producoes_aprovadas_anonimizadas': (
                user_info['producoes_aprovadas'] if (is_limbo and user_info) else sol.producoes_aprovadas_anonimizadas
            ),
            'producoes_nao_aprovadas_excluidas': (
                user_info['producoes_nao_aprovadas'] if (is_limbo and user_info) else sol.producoes_nao_aprovadas_excluidas
            ),
            'avaliacoes_anonimizadas': sol.avaliacoes_anonimizadas,
            'topicos_anonimizados': sol.topicos_anonimizados,
            'comentarios_anonimizados': sol.comentarios_anonimizados,
        }
        pedidos.append(item)
        if is_limbo:
            limbo.append(item)

    from datetime import timedelta
    cutoff_lidas = agora - timedelta(days=policy.dias_retencao_notificacoes_lidas)
    cutoff_nao_lidas = agora - timedelta(days=policy.dias_retencao_notificacoes_nao_lidas)

    metricas = {
        'total_em_limbo': len(limbo),
        'limbo_expirados': sum(1 for x in limbo if x['expirado']),
        'total_concluidas': SolicitacaoExclusao.objects.filter(status='concluida').count(),
        'total_canceladas': SolicitacaoExclusao.objects.filter(status='cancelada').count(),
        'producoes_anonimizadas': Producao.objects.filter(Q(is_anonymized=True) | Q(user__isnull=True)).count(),
        'notificacoes_expiradas': (
            Notificacao.objects.filter(lida=True, data_criacao__lt=cutoff_lidas).count()
            + Notificacao.objects.filter(lida=False, data_criacao__lt=cutoff_nao_lidas).count()
        ),
    }

    auditoria = [
        {
            'id': log.id,
            'acao': log.acao,
            'acao_label': log.get_acao_display(),
            'protocolo': log.protocolo,
            'ator': log.ator,
            'detalhes': log.detalhes,
            'metadados': log.metadados,
            'criado_em': log.criado_em.isoformat() if log.criado_em else None,
        }
        for log in LogAuditoriaLGPD.objects.all()[:60]
    ]

    return Response({
        'pedidos': pedidos,
        'limbo': limbo,
        'politica': _serialize_politica_retencao(policy),
        'metricas': metricas,
        'auditoria': auditoria,
        'gdrive_status': get_drive_config_status(),
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_admin_lgpd_restore_limbo(request, pk):
    """Restaura uma conta que está no limbo de 30 dias (ação exclusiva Master)."""
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso restrito ao administrador Master.'}, status=403)

    solicitacao = get_object_or_404(SolicitacaoExclusao, pk=pk)
    if solicitacao.status != 'em_limbo' or not solicitacao.user:
        return Response({'erro': 'Esta solicitação não está ativa no limbo.'}, status=400)

    cancelar_exclusao_limbo(
        solicitacao.user,
        cancelado_por='admin',
        admin_username=request.user.username,
    )
    return Response({
        'mensagem': f'Conta restaurada com sucesso (Protocolo {solicitacao.protocolo}). O docente voltou a ter acesso normal.'
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_admin_lgpd_execute_deletion(request, pk):
    """Efetiva a exclusão definitiva e anonimização irreversível de uma conta no limbo (ação Master)."""
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso restrito ao administrador Master.'}, status=403)

    if request.data.get('confirm') is not True:
        return Response({'erro': 'Confirmação explícita obrigatória (confirm: true).'}, status=400)

    solicitacao = get_object_or_404(SolicitacaoExclusao, pk=pk)
    if solicitacao.status != 'em_limbo' or not solicitacao.user:
        return Response({'erro': 'Esta solicitação não está ativa no limbo.'}, status=400)

    if solicitacao.user.id == request.user.id:
        return Response({'erro': 'Você não pode executar a exclusão definitiva da própria conta por aqui.'}, status=400)

    stats = executar_exclusao_definitiva(
        user=solicitacao.user,
        executado_por=request.user.username,
        solicitacao=solicitacao,
        acao_auditoria='EXCLUSAO_DEFINITIVA',
    )
    return Response({
        'mensagem': (
            f"Exclusão definitiva concluída (Protocolo {stats['protocolo']}). "
            f"{stats['producoes_aprovadas_anonimizadas']} produção(ões) aprovada(s) mantida(s) na comunidade "
            f"com anonimização permanente e {stats['producoes_nao_aprovadas_excluidas']} rascunho(s) removido(s)."
        ),
        'stats': stats,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_admin_lgpd_process_expired(request):
    """Processa em lote todas as contas cujo prazo de quarentena (30 dias) já expirou."""
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso restrito ao administrador Master.'}, status=403)

    dry_run = bool(request.data.get('dry_run', False))
    resultado = processar_limbo_expirado(executado_por=request.user.username, dry_run=dry_run)
    return Response({
        'mensagem': (
            f"Simulação concluída: {resultado['total_elegiveis']} conta(s) elegível(is) para expurgo."
            if dry_run
            else f"Processamento concluído: {resultado['total_processadas']} conta(s) expirada(s) excluída(s) com anonimização."
        ),
        'resultado': resultado,
    })


@api_view(['GET', 'PUT'])
@permission_classes([IsAuthenticated])
def api_admin_lgpd_retention_policy(request):
    """Consulta ou atualiza os parâmetros da Política de Retenção LGPD (exclusivo Master)."""
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso restrito ao administrador Master.'}, status=403)

    policy = get_retention_policy()

    if request.method == 'GET':
        return Response(_serialize_politica_retencao(policy))

    data = request.data
    try:
        dias_limbo = int(data.get('dias_limbo_exclusao', policy.dias_limbo_exclusao))
        dias_logs = int(data.get('dias_retencao_logs_acesso', policy.dias_retencao_logs_acesso))
        dias_notif_lidas = int(data.get('dias_retencao_notificacoes_lidas', policy.dias_retencao_notificacoes_lidas))
        dias_notif_nao_lidas = int(data.get('dias_retencao_notificacoes_nao_lidas', policy.dias_retencao_notificacoes_nao_lidas))
        dias_rascunhos = int(data.get('dias_retencao_rascunhos_inativos', policy.dias_retencao_rascunhos_inativos))
        anos_cons = int(data.get('anos_retencao_consentimentos', policy.anos_retencao_consentimentos))
        anos_audit = int(data.get('anos_retencao_auditoria_admin', policy.anos_retencao_auditoria_admin))
        anos_crm = int(data.get('anos_retencao_crm_diario', policy.anos_retencao_crm_diario))
    except (TypeError, ValueError):
        return Response({'erro': 'Todos os prazos devem ser números inteiros válidos.'}, status=400)

    if not (1 <= dias_limbo <= 90):
        return Response({'erro': 'O prazo de quarentena (limbo) deve ficar entre 1 e 90 dias.'}, status=400)
    if dias_logs < 180:
        return Response({'erro': 'Logs de acesso devem ter retenção mínima de 180 dias (Art. 15 do Marco Civil da Internet).'}, status=400)
    if dias_notif_lidas < 7 or dias_notif_nao_lidas < 30 or dias_rascunhos < 30:
        return Response({'erro': 'Informe prazos mínimos válidos para notificações (>=7d/30d) e rascunhos (>=30d).'}, status=400)
    if anos_cons < 1 or anos_audit < 1 or anos_crm < 1:
        return Response({'erro': 'Prazos em anos devem ser de pelo menos 1 ano.'}, status=400)

    policy.dias_limbo_exclusao = dias_limbo
    policy.dias_retencao_logs_acesso = dias_logs
    policy.dias_retencao_notificacoes_lidas = dias_notif_lidas
    policy.dias_retencao_notificacoes_nao_lidas = dias_notif_nao_lidas
    policy.dias_retencao_rascunhos_inativos = dias_rascunhos
    policy.anos_retencao_consentimentos = anos_cons
    policy.anos_retencao_auditoria_admin = anos_audit
    policy.anos_retencao_crm_diario = anos_crm
    policy.atualizado_por = request.user.username
    policy.save()

    registrar_auditoria_lgpd(
        acao='ATUALIZACAO_POLITICA',
        ator=request.user.username,
        detalhes=(
            f"Política de Retenção atualizada: limbo={dias_limbo}d, logs={dias_logs}d, "
            f"notificações={dias_notif_lidas}d/{dias_notif_nao_lidas}d, consentimentos={anos_cons}a."
        ),
        metadados={
            'dias_limbo_exclusao': dias_limbo,
            'dias_retencao_logs_acesso': dias_logs,
            'dias_retencao_notificacoes_lidas': dias_notif_lidas,
            'dias_retencao_notificacoes_nao_lidas': dias_notif_nao_lidas,
            'dias_retencao_rascunhos_inativos': dias_rascunhos,
            'anos_retencao_consentimentos': anos_cons,
            'anos_retencao_auditoria_admin': anos_audit,
            'anos_retencao_crm_diario': anos_crm,
        },
    )

    return Response({
        'mensagem': 'Política de Retenção atualizada com sucesso!',
        'politica': _serialize_politica_retencao(policy),
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_admin_lgpd_run_cleanup(request):
    """Executa (ou simula via dry_run) a rotina da Política de Retenção."""
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso restrito ao administrador Master.'}, status=403)

    dry_run = bool(request.data.get('dry_run', False))
    resumo = executar_limpeza_retencao(ator=request.user.username, dry_run=dry_run)
    return Response({
        'mensagem': (
            'Simulação (dry-run) da política de retenção concluída.'
            if dry_run
            else 'Rotina de retenção e eliminação executada com sucesso!'
        ),
        'resumo': resumo,
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_admin_lgpd_audit_report_pdf(request):
    """Gera e retorna para download o Relatório de Auditoria LGPD em PDF (exclusivo Master)."""
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso restrito ao administrador Master.'}, status=403)

    try:
        days = max(1, min(365, int(request.GET.get('days', 30))))
    except (TypeError, ValueError):
        days = 30

    pdf_bytes, _, payload = generate_lgpd_audit_pdf_and_json(days=days)
    ts = timezone.localtime(timezone.now()).strftime('%Y%m%d_%H%M')
    registrar_auditoria_lgpd(
        acao='RELATORIO_AUDITORIA',
        ator=request.user.username,
        detalhes=f"Download manual do Relatório de Auditoria LGPD em PDF (últimos {days} dias).",
        metadados={'periodo_dias': days, 'sha256': payload['sha256_integridade']},
    )
    response = HttpResponse(pdf_bytes, content_type='application/pdf')
    response['Content-Disposition'] = f'attachment; filename="teia_auditoria_lgpd_{ts}.pdf"'
    return response


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_admin_lgpd_audit_report_send_drive(request):
    """Gera Relatório de Auditoria LGPD (PDF + JSON) e envia automaticamente à pasta do Drive (Master)."""
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso restrito ao administrador Master.'}, status=403)

    try:
        days = max(1, min(365, int(request.data.get('days', 30))))
    except (TypeError, ValueError):
        days = 30

    result = generate_and_upload_audit_report(
        days=days,
        upload_drive=True,
        ator=request.user.username,
    )

    if not result['drive_uploaded']:
        return Response(
            {
                'erro': result['drive_error'] or 'Não foi possível enviar o relatório ao Google Drive.',
                'resultado': result,
            },
            status=400,
        )

    return Response({
        'mensagem': f"Relatório de Auditoria LGPD (PDF + JSON) enviado com sucesso ao Google Drive! (SHA-256: {result['sha256'][:12]}…)",
        'resultado': result,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_admin_lgpd_run_backup(request):
    """Aciona backup completo (BD + Mídia) + envio automático ao Google Drive + rotação (Master)."""
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso restrito ao administrador Master.'}, status=403)

    from ..management.commands.backup_db import run_backup_programmatic

    db_only = bool(request.data.get('db_only', False))
    try:
        res = run_backup_programmatic(
            db_only=db_only,
            upload_drive=True,
            rotate_after=True,
            ator=request.user.username,
        )
        entry = res['backup']
        size_mb = entry['total_size'] / 1024 / 1024
        if entry['drive_uploaded']:
            msg = f"Backup concluído ({size_mb:.2f} MB) e enviado automaticamente ao Google Drive ({len(entry['drive_files'])} arquivo(s))!"
        else:
            msg = f"Backup local concluído ({size_mb:.2f} MB). Envio ao Drive pendente: {entry.get('drive_error') or 'credenciais não configuradas.'}"
        return Response({'mensagem': msg, 'resultado': res})
    except Exception as exc:
        return Response({'erro': f'Falha ao executar backup: {str(exc)}'}, status=500)

