"""Views do domínio: revisao."""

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

import hashlib
import hmac

from django.conf import settings

from .helpers import adicionar_xp, enviar_email_notificacao_optin


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_list_review_queue(request):
    user = request.user
    
    try:
        minha_disciplina = user.profile.disciplina
    except:
        minha_disciplina = 'Outra'

    producoes_para_revisar = Producao.objects.filter(
        disciplina=minha_disciplina,
        status='Em revisão'
    ).exclude(user=user).exclude(user__isnull=True).exclude(
        user__profile__in_deletion_limbo=True
    ).exclude(avaliacoes__revisor=user).order_by('data_criacao')

    config_xp, _ = ConfiguracaoXP.objects.get_or_create(pk=1)
    min_aprovacoes = max(1, config_xp.min_aprovacoes_revisao)

    lista = []
    for p in producoes_para_revisar:
        aprovacoes_atuais = p.avaliacoes.filter(aprovado=True).count()
        lista.append({
            'id': p.id,
            'titulo': p.titulo,
            'disciplina': p.disciplina,
            'nivel': p.nivel,
            'categoria': p.categoria,
            'data': p.data_criacao.strftime('%d/%m/%Y'),
            'modelo_ia': p.modelo_ia,
            'aprovacoes_atuais': aprovacoes_atuais,
            'aprovacoes_necessarias': min_aprovacoes,
        })
    
    return Response(lista)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_submit_review(request, pk):
    try:
        p = Producao.objects.get(id=pk)
        
        if p.user == request.user:
            return Response({'erro': 'Não pode avaliar a sua própria produção.'}, status=403)
            
        if p.status != 'Em revisão':
            return Response({'erro': 'Esta produção não está disponível para avaliação.'}, status=400)
            
        if Avaliacao.objects.filter(producao=p, revisor=request.user).exists():
            return Response({'erro': 'Você já avaliou esta produção.'}, status=400)
        
        data = request.data
        
        aprovado_raw = data.get('aprovado')
        if isinstance(aprovado_raw, str):
            aprovado = aprovado_raw.lower() in ['true', '1', 't', 'y', 'yes']
        else:
            aprovado = bool(aprovado_raw)
            
        pontos_fortes = (data.get('pontos_fortes') or '').strip()
        pontos_melhoria = (data.get('pontos_melhoria') or '').strip()

        nota_campos = (
            'nota_coerencia',
            'nota_qualidade',
            'nota_metodologia',
            'nota_avaliacao',
            'nota_inclusao',
            'nota_inovacao',
        )
        notas_parsed = {}
        for campo in nota_campos:
            raw_val = data.get(campo, 0)
            try:
                val = int(raw_val if raw_val not in (None, '') else 0)
            except (TypeError, ValueError):
                return Response({'erro': f'Nota inválida para {campo}.'}, status=400)
            if val < 0 or val > 5:
                return Response({'erro': 'As notas devem estar entre 1 e 5.'}, status=400)
            notas_parsed[campo] = val

        # Quando todas as 6 notas da rubrica são preenchidas, garante coerência de qualidade
        if all(v > 0 for v in notas_parsed.values()):
            media_notas = sum(notas_parsed.values()) / len(notas_parsed)
            tem_nota_critica = any(v <= 1 for v in notas_parsed.values())
            if aprovado and (tem_nota_critica or media_notas < 3.5):
                return Response(
                    {
                        'erro': (
                            'Para aprovar uma prática na rubrica completa, a média mínima é 3,5 '
                            'e nenhum critério pode receber nota 1 (Insuficiente). Solicite ajustes ao autor.'
                        )
                    },
                    status=400,
                )

        feedback_texto = f"PONTOS FORTES:\n{pontos_fortes}\n\nSUGESTÕES DE MELHORIA:\n{pontos_melhoria}"

        Avaliacao.objects.create(
            producao=p,
            revisor=request.user,
            aprovado=aprovado,
            feedback_revisao=feedback_texto,
            nota_coerencia=notas_parsed['nota_coerencia'],
            nota_qualidade=notas_parsed['nota_qualidade'],
            nota_metodologia=notas_parsed['nota_metodologia'],
            nota_avaliacao=notas_parsed['nota_avaliacao'],
            nota_inclusao=notas_parsed['nota_inclusao'],
            nota_inovacao=notas_parsed['nota_inovacao'],
        )

        config_xp, _ = ConfiguracaoXP.objects.get_or_create(pk=1)

        perfil_revisor = request.user.profile
        adicionar_xp(perfil_revisor, config_xp.xp_revisao, f"Revisão da produção: {p.titulo}")

        min_aprovacoes = max(1, config_xp.min_aprovacoes_revisao)

        if not aprovado:
            p.status = 'Correção solicitada'
            msg_response = f'Sua avaliação foi registrada. Você ganhou +{config_xp.xp_revisao} XP! A produção foi devolvida ao autor para correção.'

            if p.user:
                Notificacao.objects.create(
                    user=p.user,
                    titulo="Correção solicitada na revisão",
                    mensagem=f"Sua prática '{p.titulo}' recebeu sugestões de melhoria na revisão por pares.",
                    tipo='AVALIACAO',
                )
                nome_autor = p.user.first_name.split()[0].title() if p.user.first_name else "Professor(a)"
                enviar_email_notificacao_optin(
                    p.user,
                    'notif_email_revisao_producao',
                    f"Sugestões de melhoria na sua prática no T.E.I.A: {p.titulo}",
                    f"Olá, {nome_autor}.\n\nSua prática '{p.titulo}' recebeu um parecer na revisão por pares com sugestões de melhoria.\n\nAcesse a plataforma T.E.I.A para consultar os comentários dos revisores e reenviar quando desejar.",
                    cta_label="Ver parecer da revisão",
                    cta_path=f"/dashboard/minha-producao/{p.id}",
                    titulo_card="Sugestões de melhoria na revisão",
                )
            total_aprovacoes = p.avaliacoes.filter(aprovado=True).count()
        else:
            total_aprovacoes = p.avaliacoes.filter(aprovado=True).count()

            if total_aprovacoes >= min_aprovacoes:
                p.status = 'Aprovado'
                msg_response = (
                    f'Revisão registrada! Você ganhou +{config_xp.xp_revisao} XP. '
                    f'A produção atingiu {total_aprovacoes}/{min_aprovacoes} aprovações e foi publicada na comunidade.'
                )
                if p.user and hasattr(p.user, 'profile'):
                    Notificacao.objects.create(
                        user=p.user,
                        titulo="Prática aprovada e publicada!",
                        mensagem=f"Sua prática '{p.titulo}' atingiu {total_aprovacoes}/{min_aprovacoes} aprovações e já está publicada na Comunidade T.E.I.A.",
                        tipo='AVALIACAO',
                    )
                    adicionar_xp(p.user.profile, config_xp.xp_aprovacao, f"Produção aprovada pela comunidade: {p.titulo}")
                    nome_autor = p.user.first_name.split()[0].title() if p.user.first_name else "Professor(a)"
                    enviar_email_notificacao_optin(
                        p.user,
                        'notif_email_revisao_producao',
                        f"Prática aprovada na Comunidade T.E.I.A: {p.titulo}",
                        f"Olá, {nome_autor}.\n\nSua prática '{p.titulo}' foi aprovada na revisão por pares e já está publicada na Comunidade T.E.I.A (+{config_xp.xp_aprovacao} XP).\n\nObrigado por compartilhar sua experiência com outros professores.",
                        cta_label="Ver minha prática publicada",
                        cta_path=f"/dashboard/minha-producao/{p.id}",
                        titulo_card="Prática aprovada na Comunidade T.E.I.A",
                    )
            else:
                p.status = 'Em revisão'
                faltam = min_aprovacoes - total_aprovacoes
                msg_response = (
                    f'Revisão registrada! Você ganhou +{config_xp.xp_revisao} XP. '
                    f'A prática agora tem {total_aprovacoes}/{min_aprovacoes} aprovações (falta {faltam} parecer para publicação).'
                )
                if p.user:
                    Notificacao.objects.create(
                        user=p.user,
                        titulo="1ª aprovação recebida!",
                        mensagem=f"Sua prática '{p.titulo}' recebeu aprovação ({total_aprovacoes}/{min_aprovacoes}). Falta {faltam} parecer para publicação.",
                        tipo='AVALIACAO',
                    )

        p.save()
        return Response({
            'mensagem': msg_response,
            'xp_ganho': config_xp.xp_revisao,
            'status': p.status,
            'aprovacoes_atuais': total_aprovacoes,
            'aprovacoes_necessarias': min_aprovacoes,
        })
        
    except Producao.DoesNotExist:
        return Response({'erro': 'Produção não encontrada'}, status=404)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_review_history(request):
    user = request.user
    avaliacoes = Avaliacao.objects.filter(revisor=user).select_related('producao').order_by('-data_avaliacao')
    
    lista = []
    for a in avaliacoes:
        veredito_final = "APROVADO" if a.aprovado else "REJEITADO"
        lista.append({
            'id': a.producao.id,
            'titulo': a.producao.titulo,
            'disciplina': a.producao.disciplina,
            'nivel': a.producao.nivel or '',
            'modelo_ia': a.producao.modelo_ia or '',
            'status_atual': a.producao.status,
            'data_revisao': a.data_avaliacao.strftime('%d/%m/%Y') if a.data_avaliacao else 'Data n/d',
            'meu_veredito': veredito_final,
            'autor_anonimo': f"Prof. de {a.producao.disciplina}"
        })
    
    return Response(lista)


@api_view(['POST'])
@permission_classes([AllowAny])
@authentication_classes([])
def api_internal_review_email(request):
    """
    Gancho interno exclusivo do teia-rust-gateway (rede privada Docker) para
    disparar o e-mail anti-spam HTML+texto em background após revisão gravada em Rust.
    """
    expected = hashlib.sha256(f"teia-internal:{settings.SECRET_KEY}".encode("utf-8")).hexdigest()
    provided = (request.headers.get("X-Internal-Gateway-Secret") or "").strip()
    if not provided or not hmac.compare_digest(provided, expected):
        return Response({"erro": "Acesso negado."}, status=403)

    prod_id = request.data.get("producao_id")
    aprovado = bool(request.data.get("aprovado"))
    xp_aprovacao = int(request.data.get("xp_aprovacao") or 0)

    try:
        p = Producao.objects.select_related("user__profile").get(id=prod_id)
    except Producao.DoesNotExist:
        return Response({"erro": "Produção não encontrada."}, status=404)

    if not p.user:
        return Response({"enviado": False})

    nome_autor = p.user.first_name.split()[0].title() if p.user.first_name else "Professor(a)"
    if aprovado:
        sent = enviar_email_notificacao_optin(
            p.user,
            'notif_email_revisao_producao',
            f"Prática aprovada na Comunidade T.E.I.A: {p.titulo}",
            f"Olá, {nome_autor}.\n\nSua prática '{p.titulo}' foi aprovada na revisão por pares e já está publicada na Comunidade T.E.I.A (+{xp_aprovacao} XP).\n\nObrigado por compartilhar sua experiência com outros professores.",
            cta_label="Ver minha prática publicada",
            cta_path=f"/dashboard/minha-producao/{p.id}",
            titulo_card="Prática aprovada na Comunidade T.E.I.A",
        )
    else:
        sent = enviar_email_notificacao_optin(
            p.user,
            'notif_email_revisao_producao',
            f"Sugestões de melhoria na sua prática no T.E.I.A: {p.titulo}",
            f"Olá, {nome_autor}.\n\nSua prática '{p.titulo}' recebeu um parecer na revisão por pares com sugestões de melhoria.\n\nAcesse a plataforma T.E.I.A para consultar os comentários dos revisores e reenviar quando desejar.",
            cta_label="Ver parecer da revisão",
            cta_path=f"/dashboard/minha-producao/{p.id}",
            titulo_card="Sugestões de melhoria na revisão",
        )
    return Response({"enviado": bool(sent)})

