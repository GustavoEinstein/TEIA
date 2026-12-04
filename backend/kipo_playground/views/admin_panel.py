"""Views do domínio: admin_panel."""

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


def _serialize_approval_profile(p):
    nome_completo = p.user.get_full_name() or p.user.first_name or p.user.username
    joined_local = timezone.localtime(p.user.date_joined)
    return {
        'id': p.user.id,
        'nome': nome_completo,
        'username': p.user.username,
        'email': p.user.email,
        'escola': p.escola or 'Não informada',
        'disciplina': p.disciplina or 'Não informada',
        'status_conta': p.status_conta,
        'data_cadastro': joined_local.strftime('%d/%m/%Y'),
        'data_hora_cadastro': joined_local.strftime('%d/%m/%Y %H:%M'),
        'terms_accepted': bool(p.terms_version),
        'privacy_accepted': bool(p.privacy_version),
        'is_frozen': bool(p.is_frozen),
    }


def _apply_account_decision(user_target, acao, motivo=''):
    profile, _ = Profile.objects.get_or_create(user=user_target)
    profile.status_conta = acao
    profile.save(update_fields=['status_conta'])

    nome_user = (
        user_target.first_name.split()[0].title()
        if user_target.first_name
        else user_target.username
    )
    if acao == 'Aprovado':
        Notificacao.objects.create(
            user=user_target,
            titulo="Bem-vindo(a) ao T.E.I.A!",
            mensagem="Sua conta foi aprovada pela coordenação. Explore a comunidade, revise práticas e compartilhe seus planos de aula!",
            tipo='SISTEMA',
        )
        enviar_email_notificacao_optin(
            user_target,
            'notif_email_aprovacao_conta',
            "Sua conta na Comunidade T.E.I.A foi aprovada",
            f"Olá, {nome_user}.\n\nSua conta na plataforma T.E.I.A (UnB) foi aprovada pela coordenação. Você já pode acessar a comunidade, catalogar suas práticas com IA e colaborar com outros docentes.",
            cta_label="Acessar o T.E.I.A",
            cta_path="/login",
            titulo_card="Conta aprovada na Comunidade T.E.I.A",
        )
    elif acao == 'Rejeitado':
        motivo_txt = f"\n\nMotivo informado pela coordenação: {motivo}" if motivo else ""
        enviar_email_notificacao_optin(
            user_target,
            'notif_email_aprovacao_conta',
            "Atualização sobre seu cadastro na Comunidade T.E.I.A",
            f"Olá, {nome_user}.\n\nNo momento, sua solicitação de cadastro na plataforma T.E.I.A (UnB) não pôde ser aprovada.{motivo_txt}\n\nEm caso de dúvidas, responda a este e-mail para falar com a coordenação do projeto.",
            cta_label="Visitar o T.E.I.A",
            cta_path="/",
            titulo_card="Atualização sobre seu cadastro",
        )


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_list_pending_users(request):
    if not (request.user.is_superuser or request.user.is_staff):
        return Response({'erro': 'Acesso negado'}, status=403)

    if request.query_params.get('full') == '1':
        pendentes_qs = Profile.objects.filter(
            status_conta='Em análise',
            in_deletion_limbo=False,
        ).select_related('user').order_by('-user__date_joined')
        rejeitados_qs = Profile.objects.filter(
            status_conta='Rejeitado',
            in_deletion_limbo=False,
        ).select_related('user').order_by('-user__date_joined')[:50]
        aprovados_qs = Profile.objects.filter(
            status_conta='Aprovado',
            in_deletion_limbo=False,
        ).select_related('user').order_by('-user__date_joined')[:30]

        pendentes = [_serialize_approval_profile(p) for p in pendentes_qs]
        rejeitados = [_serialize_approval_profile(p) for p in rejeitados_qs]
        aprovados_recentes = [_serialize_approval_profile(p) for p in aprovados_qs]

        return Response({
            'counts': {
                'pendentes': len(pendentes),
                'rejeitados': Profile.objects.filter(status_conta='Rejeitado', in_deletion_limbo=False).count(),
                'aprovados': Profile.objects.filter(status_conta='Aprovado', in_deletion_limbo=False).count(),
            },
            'pendentes': pendentes,
            'rejeitados': rejeitados,
            'aprovados_recentes': aprovados_recentes,
        })

    profiles = Profile.objects.filter(
        status_conta='Em análise',
        in_deletion_limbo=False,
    ).select_related('user').order_by('-user__date_joined')
    return Response([_serialize_approval_profile(p) for p in profiles])


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_approve_reject_user(request, user_id):
    if not (request.user.is_superuser or request.user.is_staff):
        return Response({'erro': 'Acesso negado'}, status=403)

    acao = request.data.get('acao')
    motivo = str(request.data.get('motivo', '')).strip()[:500]
    if acao not in ['Aprovado', 'Rejeitado']:
        return Response({'erro': 'Ação inválida'}, status=400)

    try:
        user_target = User.objects.get(id=user_id)
        _apply_account_decision(user_target, acao, motivo=motivo)
        mensagem = f"Usuário {user_target.username} foi {acao.lower()} com sucesso."
        return Response({'mensagem': mensagem, 'status_conta': acao})
    except User.DoesNotExist:
        return Response({'erro': 'Usuário não encontrado'}, status=404)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_bulk_approve_reject_users(request):
    """Aprova ou rejeita várias contas em lote (útil após oficinas presenciais)."""
    if not (request.user.is_superuser or request.user.is_staff):
        return Response({'erro': 'Acesso negado'}, status=403)

    acao = request.data.get('acao')
    motivo = str(request.data.get('motivo', '')).strip()[:500]
    user_ids = request.data.get('user_ids', [])

    if acao not in ['Aprovado', 'Rejeitado']:
        return Response({'erro': 'Ação inválida.'}, status=400)
    if not isinstance(user_ids, list) or not user_ids:
        return Response({'erro': 'Selecione ao menos uma conta.'}, status=400)

    targets = User.objects.filter(id__in=user_ids).select_related('profile')
    processados = 0
    for u in targets:
        _apply_account_decision(u, acao, motivo=motivo)
        processados += 1

    return Response({
        'mensagem': f"{processados} conta(s) marcada(s) como {acao.lower()} com sucesso.",
        'processados': processados,
        'acao': acao,
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_admin_list_users(request):
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso negado'}, status=403)

    users = (
        User.objects.all()
        .select_related('profile')
        .annotate(
            total_producoes=Count('producoes', distinct=True),
            total_revisoes=Count('revisoes_feitas', distinct=True),
            total_conquistas=Count('profile__conquistas', distinct=True),
        )
        .order_by('-date_joined')
    )
    lista = []
    for u in users:
        profile = getattr(u, 'profile', None)
        disciplina = profile.disciplina if profile else 'Não informada'
        escola = profile.escola if profile else 'Não informada'
        nome_completo = u.get_full_name() or u.first_name or u.username

        lista.append({
            'id': u.id,
            'nome': nome_completo,
            'username': u.username,
            'email': u.email,
            'escola': escola or 'Não informada',
            'disciplina': disciplina or 'Não informada',
            'is_superuser': u.is_superuser,
            'status_conta': profile.status_conta if profile else 'Aprovado',
            'is_frozen': bool(profile and profile.is_frozen),
            'freeze_reason': (profile.freeze_reason or '') if profile else '',
            'in_deletion_limbo': bool(profile and profile.in_deletion_limbo),
            'pontos': profile.pontos if profile else 0,
            'nivel': profile.get_nivel() if profile else '',
            'data_cadastro': timezone.localtime(u.date_joined).strftime('%d/%m/%Y'),
            'total_producoes': u.total_producoes,
            'total_revisoes': u.total_revisoes,
            'total_conquistas': u.total_conquistas,
        })
    return Response(lista)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_admin_toggle_freeze_user(request, pk):
    """Congela ou descongela a conta de um docente diretamente pelo painel de Auditoria."""
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso negado'}, status=403)
    if request.user.id == pk:
        return Response({'erro': 'Você não pode congelar a própria conta.'}, status=400)

    target = get_object_or_404(User, id=pk)
    if target.is_superuser:
        return Response({'erro': 'Não é possível congelar outro Administrador Master.'}, status=400)

    profile, _ = Profile.objects.get_or_create(user=target)
    if profile.is_frozen:
        profile.is_frozen = False
        profile.frozen_at = None
        profile.freeze_reason = ''
        profile.save(update_fields=['is_frozen', 'frozen_at', 'freeze_reason'])
        return Response({'mensagem': f'Conta de {target.username} descongelada com sucesso.', 'is_frozen': False})

    reason = str(request.data.get('reason', '')).strip() or 'Congelamento administrativo temporário.'
    profile.is_frozen = True
    profile.frozen_at = timezone.now()
    profile.freeze_reason = reason
    profile.save(update_fields=['is_frozen', 'frozen_at', 'freeze_reason'])
    return Response({'mensagem': f'Conta de {target.username} congelada.', 'is_frozen': True})


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def api_admin_delete_user(request, pk):
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso negado'}, status=403)
        
    if request.user.id == pk:
        return Response({'erro': 'Você não pode excluir a si mesmo.'}, status=400)
        
    user_to_delete = get_object_or_404(User, id=pk)
    stats = executar_exclusao_definitiva(
        user=user_to_delete,
        executado_por=request.user.username,
        acao_auditoria='EXCLUSAO_ADMIN_DIRETA',
    )
    return Response({
        'mensagem': (
            f"Usuário excluído com conformidade LGPD (Protocolo {stats['protocolo']}). "
            f"{stats['producoes_aprovadas_anonimizadas']} produção(ões) aprovada(s) anonimizada(s) permanentemente."
        ),
        'stats': stats,
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_admin_list_productions(request):
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso negado'}, status=403)

    prods = (
        Producao.objects.select_related('user')
        .annotate(
            total_avaliacoes=Count('avaliacoes', distinct=True),
            total_aprovacoes=Count('avaliacoes', filter=Q(avaliacoes__aprovado=True), distinct=True),
            total_curtidas=Count('curtidas', distinct=True),
        )
        .order_by('-data_criacao')
    )
    lista = [{
        'id': p.id,
        'titulo': p.titulo,
        'autor': (p.user.get_full_name() or p.user.first_name or p.user.username) if p.user else 'Autor Anonimizado (LGPD)',
        'autor_username': p.user.username if p.user else None,
        'is_anonymized': p.is_anonymized or (p.user is None),
        'disciplina': p.disciplina or 'Geral',
        'nivel': p.nivel or 'Não informado',
        'modelo_ia': p.modelo_ia or 'Não informado',
        'categoria': p.categoria or 'Geral',
        'status': p.status,
        'arquivo': request.build_absolute_uri(p.arquivo.url) if p.arquivo else None,
        'total_avaliacoes': p.total_avaliacoes,
        'total_aprovacoes': p.total_aprovacoes,
        'likes': p.total_curtidas,
        'data': timezone.localtime(p.data_criacao).strftime('%d/%m/%Y'),
    } for p in prods]

    return Response(lista)


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def api_admin_update_production_status(request, pk):
    """Permite ao Administrador moderar o status de uma produção."""
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso negado'}, status=403)

    novo_status = str(request.data.get('status', '')).strip()
    allowed = ('Aprovado', 'Em revisão', 'Correção solicitada', 'Rascunho')
    if novo_status not in allowed:
        return Response({'erro': f'Status inválido. Use um de: {", ".join(allowed)}.'}, status=400)

    prod = get_object_or_404(Producao, id=pk)
    status_anterior = prod.status
    prod.status = novo_status
    prod.save(update_fields=['status'])

    if prod.user:
        Notificacao.objects.create(
            user=prod.user,
            titulo=f'Status da prática atualizado: {novo_status}',
            mensagem=f'A coordenação atualizou o status da prática "{prod.titulo}" para "{novo_status}".',
            tipo='AVALIACAO',
        )
        if status_anterior != novo_status and novo_status in ('Aprovado', 'Correção solicitada'):
            nome_autor = prod.user.first_name.split()[0].title() if prod.user.first_name else "Professor(a)"
            if novo_status == 'Aprovado':
                enviar_email_notificacao_optin(
                    prod.user,
                    'notif_email_revisao_producao',
                    f"Prática aprovada na Comunidade T.E.I.A: {prod.titulo}",
                    f"Olá, {nome_autor}.\n\nSua prática '{prod.titulo}' foi aprovada pela coordenação e já está publicada na Comunidade T.E.I.A.\n\nAcesse a plataforma para visualizar sua publicação.",
                    cta_label="Ver minha prática",
                    cta_path=f"/dashboard/minha-producao/{prod.id}",
                    titulo_card="Sua prática foi aprovada",
                )
            else:
                enviar_email_notificacao_optin(
                    prod.user,
                    'notif_email_revisao_producao',
                    f"Sugestões de ajuste na sua prática no T.E.I.A: {prod.titulo}",
                    f"Olá, {nome_autor}.\n\nA coordenação atualizou o status da sua prática '{prod.titulo}' para 'Correção solicitada'.\n\nAcesse o T.E.I.A para revisar os detalhes e reenviar quando desejar.",
                    cta_label="Revisar minha prática",
                    cta_path=f"/dashboard/minha-producao/{prod.id}",
                    titulo_card="Ajustes solicitados na sua prática",
                )

    return Response({'mensagem': f'Status alterado para "{novo_status}".', 'status': prod.status})


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def api_admin_delete_production(request, pk):
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso negado'}, status=403)
        
    prod = get_object_or_404(Producao, id=pk)
    prod.delete()
    return Response({'mensagem': 'Produção excluída com sucesso.'})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_admin_list_forum(request):
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso negado'}, status=403)

    topicos = (
        Topico.objects.select_related('autor')
        .annotate(total_comentarios=Count('comentarios', distinct=True))
        .order_by('-data_criacao')
    )
    lista = [{
        'id': t.id,
        'titulo': t.titulo,
        'autor': (t.autor.get_full_name() or t.autor.first_name or t.autor.username) if t.autor else 'Usuário Anonimizado (LGPD)',
        'categoria': t.categoria,
        'resolvido': t.resolvido,
        'total_comentarios': t.total_comentarios,
        'data': timezone.localtime(t.data_criacao).strftime('%d/%m/%Y'),
    } for t in topicos]

    return Response(lista)


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def api_admin_toggle_forum_resolved(request, pk):
    """Alterna o estado resolvido/aberto de um tópico do fórum na moderação admin."""
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso negado'}, status=403)

    topico = get_object_or_404(Topico, id=pk)
    topico.resolvido = not topico.resolvido
    topico.save(update_fields=['resolvido'])
    return Response({
        'mensagem': 'Tópico marcado como resolvido.' if topico.resolvido else 'Tópico reaberto.',
        'resolvido': topico.resolvido,
    })


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def api_admin_delete_forum(request, pk):
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso negado'}, status=403)
        
    topico = get_object_or_404(Topico, id=pk)
    topico.delete()
    return Response({'mensagem': 'Tópico excluído com sucesso.'})


def _serialize_diario_log(log, request):
    docente_escola = ''
    if log.docente and hasattr(log.docente, 'profile'):
        docente_escola = log.docente.profile.escola or ''
    log_data = {
        'id': log.id,
        'titulo': log.titulo,
        'tipo': log.tipo,
        'status': log.status,
        'contato': log.contato or (log.docente.first_name if log.docente else 'Não informado'),
        'docente_id': log.docente.id if log.docente else None,
        'docente_escola': docente_escola,
        'data_evento': log.data_evento.strftime('%Y-%m-%d') if log.data_evento else None,
        'data_evento_br': log.data_evento.strftime('%d/%m/%Y') if log.data_evento else '',
        'descricao': log.descricao,
        'proximos_passos': log.proximos_passos or '',
        'tags': log.tags or '',
        'participantes': log.participantes or 1,
        'total_notas': getattr(log, 'total_notas', log.notas.count()),
        'foto': request.build_absolute_uri(log.foto.url) if log.foto else None,
        'criado_em': timezone.localtime(log.criado_em).strftime('%d/%m/%Y %H:%M') if log.criado_em else '',
    }
    return sanitize_crm_data(log_data, request.user)


class DiarioOperacaoView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        logs = (
            DiarioOperacao.objects.all()
            .select_related('docente', 'docente__profile')
            .annotate(total_notas=Count('notas', distinct=True))
        )
        dados = [_serialize_diario_log(log, request) for log in logs]
        return Response(dados)

    def post(self, request):
        titulo = request.data.get('titulo')
        tipo = request.data.get('tipo')
        status_registro = request.data.get('status', 'Resolvido')
        docente_id = request.data.get('docente_id')
        contato = request.data.get('contato')
        data_evento = request.data.get('data_evento')
        descricao = request.data.get('descricao')
        proximos_passos = request.data.get('proximos_passos')
        tags = request.data.get('tags')
        try:
            participantes = max(1, int(request.data.get('participantes', 1) or 1))
        except (ValueError, TypeError):
            participantes = 1

        foto = request.FILES.get('foto')

        if not all([titulo, tipo, data_evento, descricao]):
            return Response({'erro': 'Campos obrigatórios faltando.'}, status=status.HTTP_400_BAD_REQUEST)

        if foto:
            is_valid, error = validate_file_upload(foto, 'foto')
            if not is_valid:
                return Response({'erro': error}, status=400)

        docente = None
        if docente_id:
            try:
                docente = User.objects.get(id=docente_id)
            except User.DoesNotExist:
                pass

        novo_log = DiarioOperacao.objects.create(
            titulo=titulo,
            tipo=tipo,
            status=status_registro,
            docente=docente,
            contato=contato,
            data_evento=data_evento,
            descricao=descricao,
            proximos_passos=proximos_passos,
            tags=tags,
            participantes=participantes,
            foto=foto
        )
        # Rebusca para garantir data_evento como date object no serializer
        novo_log.refresh_from_db()
        return Response(_serialize_diario_log(novo_log, request), status=status.HTTP_201_CREATED)


class DiarioOperacaoUpdateView(APIView):
    """Permite editar qualquer campo ou mudar status rápido no Kanban do Diário de Operações."""
    permission_classes = [IsAdminUser]

    def put(self, request, pk):
        return self._update(request, pk)

    def patch(self, request, pk):
        return self._update(request, pk)

    def _update(self, request, pk):
        log = get_object_or_404(DiarioOperacao, pk=pk)
        data = request.data

        if 'titulo' in data and str(data['titulo']).strip():
            log.titulo = str(data['titulo']).strip()
        if 'tipo' in data and str(data['tipo']).strip():
            log.tipo = str(data['tipo']).strip()
        if 'status' in data and data['status'] in ('Pendente', 'Em andamento', 'Resolvido'):
            log.status = data['status']
        if 'contato' in data:
            log.contato = data.get('contato') or ''
        if 'data_evento' in data and data.get('data_evento'):
            log.data_evento = data.get('data_evento')
        if 'descricao' in data and str(data['descricao']).strip():
            log.descricao = str(data['descricao']).strip()
        if 'proximos_passos' in data:
            log.proximos_passos = data.get('proximos_passos') or ''
        if 'tags' in data:
            log.tags = data.get('tags') or ''
        if 'participantes' in data:
            try:
                log.participantes = max(1, int(data.get('participantes') or 1))
            except (ValueError, TypeError):
                pass
        if 'docente_id' in data:
            doc_id = data.get('docente_id')
            if doc_id:
                try:
                    log.docente = User.objects.get(id=doc_id)
                except User.DoesNotExist:
                    pass
            else:
                log.docente = None

        remover_foto = str(data.get('remover_foto', '')).lower() in ('true', '1', 'yes')
        if remover_foto and log.foto:
            log.foto.delete(save=False)
            log.foto = None

        foto = request.FILES.get('foto')
        if foto:
            is_valid, error = validate_file_upload(foto, 'foto')
            if not is_valid:
                return Response({'erro': error}, status=400)
            log.foto = foto

        log.save()
        log.refresh_from_db()
        return Response(_serialize_diario_log(log, request))


class DiarioOperacaoDeleteView(APIView):
    permission_classes = [IsAdminUser]

    def delete(self, request, pk):
        try:
            log = DiarioOperacao.objects.get(pk=pk)
            log.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        except DiarioOperacao.DoesNotExist:
            return Response({'erro': 'Registro não encontrado'}, status=status.HTTP_404_NOT_FOUND)


class DiarioNotaView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request, pk):
        try:
            diario = DiarioOperacao.objects.get(pk=pk)
        except DiarioOperacao.DoesNotExist:
            return Response({'erro': 'Registro não encontrado'}, status=status.HTTP_404_NOT_FOUND)
        
        notas = diario.notas.all()
        lista_notas = [{
            'id': n.id,
            'autor': n.autor.first_name or n.autor.username if n.autor else 'Sistema',
            'texto': n.texto,
            'criado_em': timezone.localtime(n.criado_em).strftime('%d/%m/%Y %H:%M')
        } for n in notas]

        dados_diario = {
            'id': diario.id,
            'titulo': diario.titulo,
            'tipo': diario.tipo,
            'status': diario.status,
            'contato': diario.contato or (diario.docente.first_name if diario.docente else 'Não informado'),
            'data_evento': diario.data_evento.strftime('%Y-%m-%d') if diario.data_evento else None,
            'descricao': diario.descricao,
            'proximos_passos': diario.proximos_passos,
            'tags': diario.tags,
            'participantes': diario.participantes,
            'foto': request.build_absolute_uri(diario.foto.url) if diario.foto else None,
        }
        # Sanitizar PII para não-superusers
        dados_diario = sanitize_crm_data(dados_diario, request.user)

        return Response({'diario': dados_diario, 'notas': lista_notas})

    def post(self, request, pk):
        try:
            diario = DiarioOperacao.objects.get(pk=pk)
        except DiarioOperacao.DoesNotExist:
            return Response({'erro': 'Registro não encontrado'}, status=status.HTTP_404_NOT_FOUND)
        
        texto = request.data.get('texto')
        novo_status = request.data.get('status')

        if novo_status and novo_status != diario.status:
            diario.status = novo_status
            diario.save()

        if texto:
            NotaDiario.objects.create(
                diario=diario,
                autor=request.user,
                texto=texto
            )
        
        return Response({'mensagem': 'Ticket atualizado com sucesso!'})


def _build_system_diagnostics():
    """Coleta métricas somente-leitura de saúde do ambiente (sem expor segredos)."""
    from django.db import connection

    db_ok = True
    db_engine = settings.DATABASES.get('default', {}).get('ENGINE', '').split('.')[-1]
    journal_mode = None
    try:
        connection.ensure_connection()
        if 'sqlite' in db_engine.lower():
            with connection.cursor() as cur:
                cur.execute('PRAGMA journal_mode;')
                row = cur.fetchone()
                journal_mode = row[0] if row else None
    except Exception:
        db_ok = False

    cache_ok = True
    try:
        cache.set('_teia_diag_ping', '1', 5)
        cache_ok = cache.get('_teia_diag_ping') == '1'
    except Exception:
        cache_ok = False

    llm_provider = (getattr(settings, 'LLM_PROVIDER', None) or os.getenv('LLM_PROVIDER', 'local')).strip().lower()
    email_host = getattr(settings, 'EMAIL_HOST', '') or ''
    email_port = getattr(settings, 'EMAIL_PORT', 587)
    email_configured = bool(email_host and getattr(settings, 'EMAIL_HOST_USER', ''))

    drive_info = {}
    try:
        drive_info = get_drive_config_status()
    except Exception:
        drive_info = {'configured': False}

    return {
        'database': {
            'ok': db_ok,
            'engine': db_engine,
            'journal_mode': journal_mode,
        },
        'cache': {'ok': cache_ok},
        'ia': {
            'provider': llm_provider,
            'gemini_configured': bool(getattr(settings, 'GEMINI_API_KEY', None) or os.getenv('GEMINI_API_KEY')),
            'ollama_url': get_ollama_url() if llm_provider == 'local' else None,
        },
        'email': {
            'configured': email_configured,
            'host': email_host or 'Não configurado',
            'port': email_port,
        },
        'google_drive': {
            'configured': bool(drive_info.get('configured')),
            'folder_id_set': bool(drive_info.get('folder_id')),
        },
        'totais': {
            'docentes_ativos': Profile.objects.filter(status_conta='Aprovado', in_deletion_limbo=False).count(),
            'contas_pendentes': Profile.objects.filter(status_conta='Em análise', in_deletion_limbo=False).count(),
            'producoes_aprovadas': Producao.objects.filter(status__in=APPROVED_STATUSES).count(),
            'notificacoes_nao_lidas': Notificacao.objects.filter(lida=False).count(),
        },
    }


class ConfiguracoesGeraisView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        config_xp, _ = ConfiguracaoXP.objects.get_or_create(pk=1)
        escolas_qs = Escola.objects.all().order_by('nome')
        disciplinas_qs = Disciplina.objects.all().order_by('nome')

        escola_counts = dict(
            Profile.objects.exclude(escola__isnull=True)
            .exclude(escola='')
            .values('escola')
            .annotate(total=Count('id'))
            .values_list('escola', 'total')
        )
        disciplina_counts = dict(
            Profile.objects.exclude(disciplina__isnull=True)
            .exclude(disciplina='')
            .values('disciplina')
            .annotate(total=Count('id'))
            .values_list('disciplina', 'total')
        )

        escolas_data = [
            {'id': e.id, 'nome': e.nome, 'total_docentes': escola_counts.get(e.nome, 0)}
            for e in escolas_qs
        ]
        disciplinas_data = [
            {'id': d.id, 'nome': d.nome, 'total_docentes': disciplina_counts.get(d.nome, 0)}
            for d in disciplinas_qs
        ]

        return Response({
            'xp': ConfiguracaoXPSerializer(config_xp).data,
            'escolas': escolas_data,
            'disciplinas': disciplinas_data,
            'diagnostico': _build_system_diagnostics(),
        })

    def post(self, request):
        acao = request.data.get('acao')

        if acao == 'atualizar_xp':
            config_xp, _ = ConfiguracaoXP.objects.get_or_create(pk=1)
            serializer = ConfiguracaoXPSerializer(config_xp, data=request.data, partial=True)
            if not serializer.is_valid():
                return Response({'erro': serializer.errors}, status=400)
            serializer.save()
            return Response({
                'mensagem': 'Configurações de XP e revisão atualizadas!',
                'xp': serializer.data,
            })

        elif acao == 'adicionar_escola':
            nome = str(request.data.get('nome', '')).strip()[:255]
            if not nome:
                return Response({'erro': 'Nome inválido.'}, status=400)
            if Escola.objects.filter(nome__iexact=nome).exists():
                return Response({'erro': 'Esta escola já está cadastrada.'}, status=400)
            Escola.objects.create(nome=nome)
            return Response({'mensagem': 'Escola adicionada com sucesso!'})

        elif acao == 'adicionar_escolas_lote':
            nomes = request.data.get('nomes', [])
            if not isinstance(nomes, list):
                return Response({'erro': 'Envie uma lista de escolas.'}, status=400)
            adicionadas = 0
            ignoradas = 0
            for raw in nomes:
                nome = str(raw).strip()[:255]
                if not nome:
                    continue
                if Escola.objects.filter(nome__iexact=nome).exists():
                    ignoradas += 1
                else:
                    Escola.objects.create(nome=nome)
                    adicionadas += 1
            return Response({
                'mensagem': f'{adicionadas} escola(s) adicionada(s), {ignoradas} ignorada(s).',
                'adicionadas': adicionadas,
                'ignoradas': ignoradas,
            })

        elif acao == 'editar_escola':
            escola_id = request.data.get('id')
            novo_nome = str(request.data.get('nome', '')).strip()[:255]
            atualizar_perfis = bool(request.data.get('atualizar_perfis', True))
            if not novo_nome:
                return Response({'erro': 'Informe um nome válido.'}, status=400)
            escola = get_object_or_404(Escola, id=escola_id)
            if Escola.objects.filter(nome__iexact=novo_nome).exclude(id=escola.id).exists():
                return Response({'erro': 'Já existe outra escola com esse nome.'}, status=400)
            nome_antigo = escola.nome
            escola.nome = novo_nome
            escola.save(update_fields=['nome'])
            atualizados = 0
            if atualizar_perfis and nome_antigo != novo_nome:
                atualizados = Profile.objects.filter(escola=nome_antigo).update(escola=novo_nome)
                Producao.objects.filter(escola=nome_antigo).update(escola=novo_nome)
            return Response({
                'mensagem': f'Escola renomeada para "{novo_nome}".',
                'perfis_atualizados': atualizados,
            })

        elif acao == 'remover_escola':
            escola_id = request.data.get('id')
            Escola.objects.filter(id=escola_id).delete()
            return Response({'mensagem': 'Escola removida!'})

        elif acao == 'adicionar_disciplina':
            nome = str(request.data.get('nome', '')).strip()[:255]
            if not nome:
                return Response({'erro': 'Nome inválido.'}, status=400)
            if Disciplina.objects.filter(nome__iexact=nome).exists():
                return Response({'erro': 'Esta disciplina já está cadastrada.'}, status=400)
            Disciplina.objects.create(nome=nome)
            return Response({'mensagem': 'Disciplina adicionada com sucesso!'})

        elif acao == 'adicionar_disciplinas_lote':
            nomes = request.data.get('nomes', [])
            if not isinstance(nomes, list):
                return Response({'erro': 'Envie uma lista de disciplinas.'}, status=400)
            adicionadas = 0
            ignoradas = 0
            for raw in nomes:
                nome = str(raw).strip()[:255]
                if not nome:
                    continue
                if Disciplina.objects.filter(nome__iexact=nome).exists():
                    ignoradas += 1
                else:
                    Disciplina.objects.create(nome=nome)
                    adicionadas += 1
            return Response({
                'mensagem': f'{adicionadas} disciplina(s) adicionada(s), {ignoradas} ignorada(s).',
                'adicionadas': adicionadas,
                'ignoradas': ignoradas,
            })

        elif acao == 'editar_disciplina':
            disciplina_id = request.data.get('id')
            novo_nome = str(request.data.get('nome', '')).strip()[:255]
            atualizar_perfis = bool(request.data.get('atualizar_perfis', True))
            if not novo_nome:
                return Response({'erro': 'Informe um nome válido.'}, status=400)
            disciplina = get_object_or_404(Disciplina, id=disciplina_id)
            if Disciplina.objects.filter(nome__iexact=novo_nome).exclude(id=disciplina.id).exists():
                return Response({'erro': 'Já existe outra disciplina com esse nome.'}, status=400)
            nome_antigo = disciplina.nome
            disciplina.nome = novo_nome
            disciplina.save(update_fields=['nome'])
            atualizados = 0
            if atualizar_perfis and nome_antigo != novo_nome:
                atualizados = Profile.objects.filter(disciplina=nome_antigo).update(disciplina=novo_nome)
                Producao.objects.filter(disciplina=nome_antigo).update(disciplina=novo_nome)
            return Response({
                'mensagem': f'Disciplina renomeada para "{novo_nome}".',
                'perfis_atualizados': atualizados,
            })

        elif acao == 'remover_disciplina':
            disciplina_id = request.data.get('id')
            Disciplina.objects.filter(id=disciplina_id).delete()
            return Response({'mensagem': 'Disciplina removida!'})

        elif acao == 'enviar_comunicado':
            titulo = str(request.data.get('titulo', '')).strip()[:200]
            mensagem = str(request.data.get('mensagem', '')).strip()[:1000]
            filtro_escola = str(request.data.get('filtro_escola', '')).strip()
            filtro_disciplina = str(request.data.get('filtro_disciplina', '')).strip()

            if not titulo or not mensagem:
                return Response({'erro': 'Informe título e mensagem do comunicado.'}, status=400)

            destinatarios = User.objects.filter(
                is_active=True,
                profile__status_conta='Aprovado',
                profile__in_deletion_limbo=False,
            )
            if filtro_escola:
                destinatarios = destinatarios.filter(profile__escola=filtro_escola)
            if filtro_disciplina:
                destinatarios = destinatarios.filter(profile__disciplina=filtro_disciplina)

            notifs = [
                Notificacao(
                    user=u,
                    titulo=f"📢 {titulo}",
                    mensagem=mensagem,
                    tipo='SISTEMA',
                )
                for u in destinatarios.distinct()
            ]
            if not notifs:
                return Response({'erro': 'Nenhum docente ativo encontrado para esse filtro.'}, status=400)

            Notificacao.objects.bulk_create(notifs)
            return Response({
                'mensagem': f'Comunicado enviado no sininho para {len(notifs)} docente(s)!',
                'total_enviadas': len(notifs),
            })

        return Response({'erro': 'Ação desconhecida'}, status=400)

