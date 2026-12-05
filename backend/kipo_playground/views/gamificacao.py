"""Views do domínio: gamificacao."""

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
    CuradoriaRanking,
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


def _load_ranking_curadoria_map():
    """Retorna {categoria: (ordem_manual_ids, ocultos_set, obj)}."""
    res = {}
    for c in CuradoriaRanking.objects.all():
        ordem = [int(x) for x in (c.ordem_manual_ids or []) if str(x).isdigit()]
        ocultos = [int(x) for x in (c.ocultos_ids or []) if str(x).isdigit()]
        res[c.categoria] = (ordem, ocultos, c)
    return res


def _apply_curadoria_list(all_eligible_by_id, auto_entries, curadoria_tuple):
    """Aplica ocultação e ordem manual mantendo paridade exata entre Django e Rust."""
    ordem_manual, ocultos_list, _ = curadoria_tuple or ([], [], None)
    ocultos_set = set(ocultos_list)
    auto_filtered = [item for item in auto_entries if item['id'] not in ocultos_set]
    if not ordem_manual:
        return auto_filtered, auto_filtered[:10]

    manual_top = []
    seen = set()
    for uid in ordem_manual:
        if uid in seen or uid in ocultos_set:
            continue
        item = all_eligible_by_id.get(uid)
        if item is not None:
            manual_top.append(item)
            seen.add(uid)
            if len(manual_top) >= 10:
                break

    combined = list(manual_top)
    for item in auto_filtered:
        if item['id'] not in seen:
            combined.append(item)
    return combined, manual_top


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_ranking_gamificacao(request):
    """
    Retorna o Hall da Fama T.E.I.A em 4 categorias:
    - top_xp: Mestres em XP
    - top_autores: Top Autores (práticas aprovadas na comunidade)
    - top_revisores: Top Revisores (avaliações duplo-cego)
    - top_forum: Vozes do Fórum (tópicos + comentários)
    Respeita opt-out LGPD `aparecer_no_ranking` e curadoria administrativa (`CuradoriaRanking`).
    """
    current_user = request.user
    current_profile, _ = Profile.objects.get_or_create(user=current_user)
    curadoria_map = _load_ranking_curadoria_map()

    def _compute_my_rank(ordered_entries, score_key):
        if not current_profile.aparecer_no_ranking:
            return {
                'oculto_lgpd': True,
                'posicao': None,
                'pontuacao': 0,
                'falta_proximo': None,
                'falta_top10': None,
                'total_participantes': len(ordered_entries),
            }
        pos = None
        score = 0
        for idx, item in enumerate(ordered_entries, start=1):
            if item['id'] == current_user.id:
                pos = idx
                score = item[score_key]
                break
        falta_proximo = None
        if pos and pos > 1:
            acima = ordered_entries[pos - 2][score_key]
            falta_proximo = max(1, (acima - score) + 1) if acima >= score else 0
        falta_top10 = None
        if len(ordered_entries) >= 10:
            decimo = ordered_entries[9][score_key]
            if pos is None or pos > 10:
                falta_top10 = max(1, (decimo - score) + 1)
        return {
            'oculto_lgpd': False,
            'posicao': pos,
            'pontuacao': score,
            'falta_proximo': falta_proximo,
            'falta_top10': falta_top10,
            'total_participantes': len(ordered_entries),
        }

    eligible_users = (
        User.objects.select_related('profile')
        .filter(
            is_active=True,
            profile__in_deletion_limbo=False,
            profile__is_frozen=False,
            profile__aparecer_no_ranking=True,
        )
        .annotate(
            total_conquistas=Count('profile__conquistas', distinct=True),
            total_aprovadas=Count(
                'producoes',
                filter=Q(producoes__status__in=APPROVED_STATUSES, producoes__is_anonymized=False),
                distinct=True,
            ),
            total_revisoes=Count('revisoes_feitas', distinct=True),
            total_forum=Count('topicos_forum', distinct=True)
            + Count('comentarios_usuario', distinct=True),
        )
    )

    xp_by_id = {}
    autores_by_id = {}
    revisores_by_id = {}
    forum_by_id = {}
    auto_xp = []
    auto_autores = []
    auto_revisores = []
    auto_forum = []

    for u in eligible_users:
        p = u.profile
        base = {
            'id': u.id,
            'nome': u.first_name or u.username,
            'disciplina': p.disciplina or 'Geral',
            'escola': p.escola or '',
            'nivel': p.get_nivel(),
            'total_conquistas': u.total_conquistas,
            'is_me': u.id == current_user.id,
        }
        item_xp = {**base, 'pontos': p.pontos}
        item_aut = {**base, 'total': u.total_aprovadas}
        item_rev = {**base, 'total': u.total_revisoes}
        item_for = {**base, 'total': u.total_forum}
        xp_by_id[u.id] = item_xp
        autores_by_id[u.id] = item_aut
        revisores_by_id[u.id] = item_rev
        forum_by_id[u.id] = item_for
        if p.pontos > 0:
            auto_xp.append(item_xp)
        if u.total_aprovadas > 0:
            auto_autores.append((u.total_aprovadas, p.pontos, u.id, item_aut))
        if u.total_revisoes > 0:
            auto_revisores.append((u.total_revisoes, p.pontos, u.id, item_rev))
        if u.total_forum > 0:
            auto_forum.append((u.total_forum, p.pontos, u.id, item_for))

    auto_xp.sort(key=lambda x: (-x['pontos'], x['id']))
    auto_autores = [x[3] for x in sorted(auto_autores, key=lambda t: (-t[0], -t[1], t[2]))]
    auto_revisores = [x[3] for x in sorted(auto_revisores, key=lambda t: (-t[0], -t[1], t[2]))]
    auto_forum = [x[3] for x in sorted(auto_forum, key=lambda t: (-t[0], -t[1], t[2]))]

    all_xp, top_xp = _apply_curadoria_list(xp_by_id, auto_xp, curadoria_map.get('xp'))
    all_autores, top_autores = _apply_curadoria_list(autores_by_id, auto_autores, curadoria_map.get('autores'))
    all_revisores, top_revisores = _apply_curadoria_list(revisores_by_id, auto_revisores, curadoria_map.get('revisores'))
    all_forum, top_forum = _apply_curadoria_list(forum_by_id, auto_forum, curadoria_map.get('forum'))

    return Response({
        'top_xp': top_xp,
        'top_autores': top_autores,
        'top_revisores': top_revisores,
        'top_forum': top_forum,
        'meu_perfil': {
            'id': current_user.id,
            'nome': current_user.first_name or current_user.username,
            'disciplina': current_profile.disciplina or 'Geral',
            'escola': current_profile.escola or '',
            'pontos': current_profile.pontos,
            'nivel': current_profile.get_nivel(),
            'aparecer_no_ranking': current_profile.aparecer_no_ranking,
        },
        'minha_posicao': {
            'xp': _compute_my_rank(all_xp, 'pontos'),
            'autores': _compute_my_rank(all_autores, 'total'),
            'revisores': _compute_my_rank(all_revisores, 'total'),
            'forum': _compute_my_rank(all_forum, 'total'),
        },
    })


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def api_admin_gamificacao(request):
    """View para o Administrador gerenciar conquistas e auditar o histórico de XP"""
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso negado'}, status=403)

    if request.method == 'GET':
        conquistas = (
            Conquista.objects.all()
            .annotate(total_concedidas=Count('conquistausuario', distinct=True))
            .order_by('-id')
        )
        lista_conquistas = [{
            'id': c.id,
            'nome': c.nome,
            'descricao': c.descricao,
            'icone': c.icone,
            'xp_bonus': c.xp_bonus,
            'total_concedidas': c.total_concedidas,
        } for c in conquistas]

        historico_recente = RegistroXP.objects.select_related('perfil__user').order_by('-data')[:50]
        lista_historico = [{
            'id': h.id,
            'usuario': h.perfil.user.get_full_name() or h.perfil.user.first_name or h.perfil.user.username,
            'username': h.perfil.user.username,
            'disciplina': h.perfil.disciplina or 'Geral',
            'quantidade': h.quantidade,
            'descricao': h.descricao,
            'data': timezone.localtime(h.data).strftime('%d/%m/%Y %H:%M'),
        } for h in historico_recente]

        total_medalhas_concedidas = ConquistaUsuario.objects.count()

        return Response({
            'conquistas_disponiveis': lista_conquistas,
            'auditoria_xp': lista_historico,
            'total_medalhas_concedidas': total_medalhas_concedidas,
        })

    elif request.method == 'POST':
        data = request.data
        nome = str(data.get('nome', '')).strip()
        descricao = str(data.get('descricao', '')).strip()
        if not nome or not descricao:
            return Response({'erro': 'Informe nome e descrição da medalha.'}, status=400)
        try:
            xp_bonus = max(0, min(5000, int(data.get('xp_bonus', 0))))
            icone = str(data.get('icone', 'trofeu|ouro|circulo')).strip()[:50]
            conquista = Conquista.objects.create(
                nome=nome[:100],
                descricao=descricao,
                icone=icone,
                xp_bonus=xp_bonus,
            )
            return Response({
                'mensagem': 'Conquista criada com sucesso!',
                'id': conquista.id,
            }, status=201)
        except Exception:
            return Response({'erro': 'Erro ao criar conquista.'}, status=400)


@api_view(['PUT', 'PATCH'])
@permission_classes([IsAuthenticated])
def api_admin_update_badge(request, pk):
    """Atualiza nome, descrição, ícone 3D/estilo e XP bônus de uma medalha existente."""
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso negado'}, status=403)

    conquista = get_object_or_404(Conquista, id=pk)
    data = request.data
    if 'nome' in data and str(data['nome']).strip():
        conquista.nome = str(data['nome']).strip()[:100]
    if 'descricao' in data and str(data['descricao']).strip():
        conquista.descricao = str(data['descricao']).strip()
    if 'icone' in data and str(data['icone']).strip():
        conquista.icone = str(data['icone']).strip()[:50]
    if 'xp_bonus' in data:
        try:
            conquista.xp_bonus = max(0, min(5000, int(data['xp_bonus'])))
        except (ValueError, TypeError):
            return Response({'erro': 'XP bônus inválido.'}, status=400)

    conquista.save()
    return Response({'mensagem': 'Medalha atualizada com sucesso!'})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_admin_bonus_xp(request):
    """Concede XP bônus manual (com justificativa auditável) a um docente."""
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso negado'}, status=403)

    user_id = request.data.get('usuario_id')
    motivo = str(request.data.get('motivo', '')).strip()
    try:
        quantidade = int(request.data.get('quantidade', 0))
    except (ValueError, TypeError):
        return Response({'erro': 'Quantidade de XP inválida.'}, status=400)

    if quantidade < 1 or quantidade > 2000:
        return Response({'erro': 'Informe um valor entre 1 e 2000 XP.'}, status=400)
    if not motivo:
        return Response({'erro': 'Informe o motivo da bonificação.'}, status=400)

    try:
        perfil = Profile.objects.get(user__id=user_id)
    except Profile.DoesNotExist:
        return Response({'erro': 'Docente não encontrado.'}, status=404)

    adicionar_xp(perfil, quantidade, f"Bônus Coordenação: {motivo}")
    return Response({'mensagem': f'+{quantidade} XP concedidos a {perfil.user.first_name or perfil.user.username}!'})


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def api_admin_delete_badge(request, pk):
    """Exclui uma badge cadastrada no sistema"""
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso negado'}, status=403)
        
    conquista = get_object_or_404(Conquista, id=pk)
    conquista.delete()
    return Response({'mensagem': 'Badge excluída com sucesso.'})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_admin_atribuir_badge(request):
    """Atribui manualmente uma medalha a um usuário e concede o XP"""
    if not request.user.is_superuser:
        return Response({'erro': 'Acesso negado'}, status=403)
        
    user_id = request.data.get('usuario_id')
    conquista_id = request.data.get('conquista_id')
    
    try:
        perfil = Profile.objects.get(user__id=user_id)
        conquista = Conquista.objects.get(id=conquista_id)
        
        if ConquistaUsuario.objects.filter(perfil=perfil, conquista=conquista).exists():
            return Response({'erro': 'O usuário já possui esta medalha.'}, status=400)
            
        ConquistaUsuario.objects.create(perfil=perfil, conquista=conquista)

        bonus_texto = f" (+{conquista.xp_bonus} XP bônus!)" if conquista.xp_bonus > 0 else ""
        Notificacao.objects.create(
            user=perfil.user,
            titulo=f"🏅 Nova Medalha: {conquista.nome}",
            mensagem=f"Você recebeu a conquista \"{conquista.nome}\": {conquista.descricao}{bonus_texto}",
            tipo='MEDALHA',
        )
        if conquista.xp_bonus > 0:
            adicionar_xp(perfil, conquista.xp_bonus, f"Medalha Atribuída: {conquista.nome}")

        return Response({'mensagem': 'Medalha atribuída com sucesso!'})
    except Exception as e:
        return Response({'erro': 'Erro ao atribuir medalha.'}, status=400)

