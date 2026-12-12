"""Views do domínio: auth."""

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


class AccountInLimboException(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_code = 'ACCOUNT_IN_LIMBO'

    def __init__(self, payload):
        self.detail = payload


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        data = super().validate(attrs)
        user = self.user
        request = self.context.get('request')

        if not hasattr(user, 'profile') and not user.is_superuser:
            raise AuthenticationFailed('Perfil não encontrado. Acesso negado.')

        profile = getattr(user, 'profile', None)

        if not user.is_superuser and profile:
            if profile.status_conta == 'Em análise':
                raise AuthenticationFailed('Sua conta está em análise. Aguarde a aprovação do administrador.')
            elif profile.status_conta == 'Rejeitado':
                raise AuthenticationFailed('Sua conta foi rejeitada e não tem acesso ao sistema.')
            elif profile.is_frozen:
                raise AuthenticationFailed(
                    'Sua conta está congelada. '
                    'Entre em contato com o suporte para reativar: suporte.ianaeducacaobasica.unb@gmail.com'
                )

        # Verifica se a conta está no Limbo (período de arrependimento de 30 dias)
        if profile and profile.in_deletion_limbo:
            cancel_deletion = False
            if request is not None:
                raw_cancel = request.data.get('cancel_deletion', False)
                cancel_deletion = raw_cancel is True or str(raw_cancel).lower() in ('true', '1', 'yes')

            if cancel_deletion:
                cancelar_exclusao_limbo(user, cancelado_por='titular')
                data['deletion_cancelled'] = True
                return data

            solicitacao = SolicitacaoExclusao.objects.filter(user=user, status='em_limbo').first()
            expira_em = (
                solicitacao.expira_em
                if solicitacao
                else (profile.deletion_scheduled_for or timezone.now())
            )
            delta = expira_em - timezone.now()
            dias_restantes = max(0, delta.days + (1 if delta.seconds > 0 and delta.days >= 0 else 0))

            raise AccountInLimboException({
                'code': 'ACCOUNT_IN_LIMBO',
                'detail': 'Você solicitou a exclusão da sua conta. Ela está no período de arrependimento.',
                'protocolo': solicitacao.protocolo if solicitacao else None,
                'solicitado_em': (
                    solicitacao.solicitado_em.isoformat()
                    if solicitacao
                    else (profile.deletion_requested_at.isoformat() if profile.deletion_requested_at else None)
                ),
                'expira_em': expira_em.isoformat() if expira_em else None,
                'dias_restantes': dias_restantes,
                'nome': user.first_name or user.username,
            })

        return data


REFRESH_COOKIE_NAME = 'refresh_token'
LEGACY_REFRESH_COOKIE_PATH = '/api/token/refresh/'


def _get_refresh_cookie_path():
    return settings.SIMPLE_JWT.get('AUTH_COOKIE_PATH', '/api/')


def _get_refresh_cookie_samesite():
    return 'Lax' if settings.DEBUG else 'Strict'


def _set_refresh_cookie(response, token_value):
    response.set_cookie(
        REFRESH_COOKIE_NAME,
        token_value,
        httponly=True,
        secure=not settings.DEBUG,
        samesite=_get_refresh_cookie_samesite(),
        path=_get_refresh_cookie_path(),
        max_age=60 * 60 * 24 * 7,
    )


def _clear_refresh_cookie(response, request=None):
    # Se a requisição não trouxe o cookie no path atual (/api/), tenta limpar
    # eventual cookie legado criado antes da migração em /api/token/refresh/.
    path = _get_refresh_cookie_path()
    if request is not None and REFRESH_COOKIE_NAME not in request.COOKIES:
        path = LEGACY_REFRESH_COOKIE_PATH
    response.delete_cookie(
        REFRESH_COOKIE_NAME,
        path=path,
        samesite=_get_refresh_cookie_samesite(),
    )


def _blacklist_request_refresh_cookie(request):
    refresh_cookie = request.COOKIES.get(REFRESH_COOKIE_NAME)
    if refresh_cookie:
        try:
            RefreshToken(refresh_cookie).blacklist()
            return True
        except Exception:
            pass
    return False


class CustomTokenObtainPairView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'login_attempts'

    def post(self, request, *args, **kwargs):
        response = super().post(request, *args, **kwargs)

        if response.status_code == 200:
            refresh_token = response.data.get('refresh')
            if refresh_token:
                _set_refresh_cookie(response, refresh_token)
                del response.data['refresh']

        return response


class CookieTokenRefreshView(TokenRefreshView):
    """
    View personalizada para refresh de token via HttpOnly Cookie.
    """
    serializer_class = TokenRefreshSerializer
    authentication_classes = []
    permission_classes = [AllowAny]

    def _extract_candidate_tokens(self, request):
        """
        Extrai todos os valores de refresh_token do cabeçalho Cookie (priorizando o mais recente).
        Garante transição suave caso um navegador ainda possua cookie legado em /api/token/refresh/
        ao lado do novo cookie em /api/.
        """
        candidates = []
        raw_cookie = request.META.get('HTTP_COOKIE', '')
        for chunk in raw_cookie.split(';'):
            if '=' not in chunk:
                continue
            k, v = chunk.split('=', 1)
            if k.strip() == REFRESH_COOKIE_NAME:
                val = v.strip().strip('"')
                if val and val not in candidates:
                    candidates.append(val)
        # RFC 6265 envia paths mais longos primeiro (/api/token/refresh/ antes de /api/),
        # então invertemos para testar /api/ primeiro e usar legado apenas como fallback.
        candidates.reverse()
        primary = request.COOKIES.get(REFRESH_COOKIE_NAME)
        if primary and primary not in candidates:
            candidates.insert(0, primary)
        return candidates

    def post(self, request, *args, **kwargs):
        candidates = self._extract_candidate_tokens(request)

        if not candidates:
            return Response(
                {'detail': 'Refresh token não encontrado no cookie.'},
                status=status.HTTP_401_UNAUTHORIZED
            )

        last_error = None
        for refresh_token in candidates:
            serializer = self.get_serializer(data={'refresh': refresh_token})
            try:
                serializer.is_valid(raise_exception=True)
                data = dict(serializer.validated_data)
                new_refresh = data.pop('refresh', None)

                response = Response(data, status=status.HTTP_200_OK)

                if new_refresh:
                    _set_refresh_cookie(response, new_refresh)

                return response
            except TokenError as e:
                last_error = e

        response = Response(
            {'detail': str(last_error) if last_error else 'Refresh token inválido.'},
            status=status.HTTP_401_UNAUTHORIZED
        )
        _clear_refresh_cookie(response, request=request)
        return response


@api_view(['GET'])
@authentication_classes([])
@permission_classes([AllowAny])
def api_get_register_options(request):
    escolas = list(Escola.objects.values_list('nome', flat=True).order_by('nome'))
    disciplinas = list(Disciplina.objects.values_list('nome', flat=True).order_by('nome'))
    
    if "Outra" not in disciplinas:
        disciplinas.append("Outra")

    return Response({
        'escolas': escolas,
        'disciplinas': disciplinas
    })


@csrf_exempt
@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([RegisterThrottle])
def api_register_user(request):
    data = request.data

    username = str(data.get('username') or '').strip()
    email = str(data.get('email') or '').strip()
    password = data.get('password') or ''
    name = str(data.get('name') or '').strip()
    disciplina = str(data.get('disciplina') or '').strip()
    escola = str(data.get('escola') or '').strip()
    # Campos de consentimento LGPD (enviados pelo frontend)
    terms_version = data.get('terms_version', '4.1')
    terms_accepted = data.get('terms_accepted', False)
    privacy_version = data.get('privacy_version', '1.1')
    privacy_accepted = data.get('privacy_accepted', False)
    cookies_consent = data.get('cookies_consent', False)
    analytics_consent = data.get('analytics_consent', False)
    marketing_consent = data.get('marketing_consent', False)

    if not name or not username or not password or not email:
        return Response({'erro': 'Preencha todos os campos obrigatórios.'}, status=400)

    if ' ' in username:
        return Response({'erro': 'O nome de usuário não pode conter espaços.'}, status=400)

    if not escola:
        return Response({'erro': 'Selecione a sua escola.'}, status=400)

    if not disciplina:
        return Response({'erro': 'Selecione a sua disciplina / área de atuação.'}, status=400)

    if User.objects.filter(username=username).exists():
        return Response({'erro': 'Este nome de usuário já está em uso.'}, status=400)

    if User.objects.filter(email=email).exists():
        return Response({'erro': 'Este e-mail já possui uma conta cadastrada.'}, status=400)

    if len(password) < 8:
        return Response({'erro': 'A senha precisa ter no mínimo 8 caracteres.'}, status=400)

    if not terms_accepted or not privacy_accepted:
        return Response({'erro': 'É necessário aceitar os Termos de Uso e a Política de Privacidade.'}, status=400)

    try:
        user = User.objects.create_user(
            username=username,
            email=email,
            password=password,
            first_name=name
        )

        profile, created = Profile.objects.get_or_create(user=user)
        profile.disciplina = disciplina
        profile.escola = escola
        profile.status_conta = 'Em análise'
        # Gravar consentimento LGPD (Art. 8º) - granular
        client_ip = get_client_ip(request)
        user_agent = request.META.get('HTTP_USER_AGENT', '')

        profile.terms_version = terms_version
        profile.terms_accepted_at = timezone.now()
        profile.privacy_version = privacy_version
        profile.privacy_accepted_at = timezone.now()
        profile.cookies_consent = cookies_consent
        profile.analytics_consent = analytics_consent
        profile.marketing_consent = marketing_consent
        profile.cookies_accepted_at = timezone.now() if cookies_consent else None
        profile.consent_ip = client_ip
        profile.consent_user_agent = user_agent
        profile.save()

        # Notifica administradores Master sobre o novo cadastro pendente
        admins = User.objects.filter(is_superuser=True, is_active=True)
        nome_exibicao = (name or username).strip()
        escola_exibicao = (escola or 'Escola não informada').strip()
        notifs_admin = [
            Notificacao(
                user=admin,
                titulo="Novo cadastro aguardando aprovação",
                mensagem=f"{nome_exibicao} ({escola_exibicao} • {disciplina}) solicitou acesso à plataforma.",
                tipo='SISTEMA',
            )
            for admin in admins
        ]
        if notifs_admin:
            Notificacao.objects.bulk_create(notifs_admin)

        return Response({'mensagem': 'Conta criada com sucesso! Aguarde aprovação.'}, status=201)

    except Exception as e:
        return Response({'erro': 'Erro interno ao criar conta.'}, status=500)


@api_view(['GET', 'PATCH'])
@permission_classes([IsAuthenticated])
def api_user_consent(request):
    """
    GET: Retorna status de consentimentos do usuário
    PATCH: Atualiza consentimentos granulares (cookies essenciais, analytics, marketing,
           re-aceite de termos/privacidade quando versão muda)
    """
    profile, _ = Profile.objects.get_or_create(user=request.user)

    if request.method == 'GET':
        # Garante que contas pré-existentes já exibam aceite ativo
        needs_backfill = False
        if not profile.terms_version:
            profile.terms_version = '4.1'
            needs_backfill = True
        if not profile.privacy_version:
            profile.privacy_version = '1.1'
            needs_backfill = True
        if not profile.cookies_consent and profile.cookies_accepted_at is None:
            profile.cookies_consent = True
            needs_backfill = True
        if needs_backfill:
            profile.save(update_fields=['terms_version', 'privacy_version', 'cookies_consent'])

        return Response({
            'terms_accepted': bool(profile.terms_version),
            'terms_version': profile.terms_version,
            'terms_accepted_at': profile.terms_accepted_at,
            'privacy_accepted': bool(profile.privacy_version),
            'privacy_version': profile.privacy_version,
            'privacy_accepted_at': profile.privacy_accepted_at,
            'cookies_accepted_at': profile.cookies_accepted_at,
            'cookies_consent': profile.cookies_consent,
            'analytics_consent': profile.analytics_consent,
            'marketing_consent': profile.marketing_consent,
            'aparecer_no_ranking': profile.aparecer_no_ranking,
            'consent_ip': profile.consent_ip,
            'consent_user_agent': profile.consent_user_agent,
            'current_terms_version': '4.1',  # Versão atual dos termos
            'current_privacy_version': '1.1',  # Versão atual da privacidade
        })

    elif request.method == 'PATCH':
        data = request.data
        updated = False
        client_ip = get_client_ip(request)
        user_agent = request.META.get('HTTP_USER_AGENT', '')

        # Consentimento de cookies essenciais (sempre true se enviado)
        if 'cookies_consent' in data:
            profile.cookies_consent = bool(data['cookies_consent'])
            profile.cookies_accepted_at = timezone.now()
            profile.consent_ip = client_ip
            profile.consent_user_agent = user_agent
            updated = True

        # Consentimento de analytics
        if 'analytics_consent' in data:
            profile.analytics_consent = bool(data['analytics_consent'])
            profile.cookies_accepted_at = timezone.now()
            profile.consent_ip = client_ip
            profile.consent_user_agent = user_agent
            updated = True

        # Consentimento de marketing
        if 'marketing_consent' in data:
            profile.marketing_consent = bool(data['marketing_consent'])
            profile.cookies_accepted_at = timezone.now()
            profile.consent_ip = client_ip
            profile.consent_user_agent = user_agent
            updated = True

        # Opt-out do ranking público (Direito de oposição ao perfilamento - Art. 18 LGPD)
        if 'aparecer_no_ranking' in data:
            profile.aparecer_no_ranking = bool(data['aparecer_no_ranking'])
            updated = True

        # Re-aceite de termos (quando versão muda)
        if 'terms_version' in data and data['terms_version'] != profile.terms_version:
            profile.terms_version = data['terms_version']
            profile.terms_accepted_at = timezone.now()
            profile.consent_ip = client_ip
            profile.consent_user_agent = user_agent
            updated = True

        # Re-aceite de privacidade (quando versão muda)
        if 'privacy_version' in data and data['privacy_version'] != profile.privacy_version:
            profile.privacy_version = data['privacy_version']
            profile.privacy_accepted_at = timezone.now()
            profile.consent_ip = client_ip
            profile.consent_user_agent = user_agent
            updated = True

        if updated:
            profile.save()
            return Response({'mensagem': 'Consentimentos atualizados com sucesso.'})

        return Response({'mensagem': 'Nenhuma alteração realizada.'})


@api_view(['GET', 'PUT'])
@permission_classes([IsAuthenticated])
def api_user_profile(request):
    user = request.user
    profile, created = Profile.objects.get_or_create(user=user)

    if request.method == 'GET':
        avatar_url = None
        try:
            if profile.avatar:
                avatar_url = request.build_absolute_uri(profile.avatar.url)
        except:
            pass

        nome_exibicao = user.first_name if user.first_name else user.username
        progresso = profile.get_progresso_proximo_nivel()

        conquistas_usuario = profile.conquistas.all().select_related('conquista')
        lista_conquistas = [{
            'id': c.conquista.id,
            'nome': c.conquista.nome,
            'descricao': c.conquista.descricao,
            'icone': c.conquista.icone,
            'data': c.data_conquista.strftime('%d/%m/%Y')
        } for c in conquistas_usuario]

        return Response({
            'id': user.id,
            'username': nome_exibicao,
            'email': user.email,
            'disciplina': profile.disciplina,
            'escola': profile.escola,
            'avatar': avatar_url,
            'is_superuser': user.is_superuser,
            'pontos': profile.pontos,
            'nivel': profile.get_nivel(),
            'progresso': progresso,
            'conquistas': lista_conquistas,
            'aparecer_no_ranking': profile.aparecer_no_ranking,
            'onboarding_concluido': profile.onboarding_concluido,
            'notif_email_aprovacao_conta': profile.notif_email_aprovacao_conta,
            'notif_email_revisao_producao': profile.notif_email_revisao_producao,
            'notif_email_forum_respostas': profile.notif_email_forum_respostas,
            'total_favoritos': FavoritoProducao.objects.filter(user=user).count(),
            'total_curtidas': CurtidaProducao.objects.filter(user=user).count(),
        })

    elif request.method == 'PUT':
        data = request.data
        
        if 'disciplina' in data and str(data['disciplina']).strip():
            profile.disciplina = str(data['disciplina']).strip()[:50]
            
        if 'escola' in data:
            profile.escola = str(data['escola'] or '').strip()[:150]

        def _parse_bool(val):
            return val if isinstance(val, bool) else str(val).strip().lower() in ('true', '1', 'yes', 'on')

        if 'aparecer_no_ranking' in data:
            profile.aparecer_no_ranking = _parse_bool(data['aparecer_no_ranking'])

        if 'onboarding_concluido' in data:
            profile.onboarding_concluido = _parse_bool(data['onboarding_concluido'])

        for campo_notif in (
            'notif_email_aprovacao_conta',
            'notif_email_revisao_producao',
            'notif_email_forum_respostas',
        ):
            if campo_notif in data:
                setattr(profile, campo_notif, _parse_bool(data[campo_notif]))

        file = request.FILES.get('avatar')
        if file:
            ext = os.path.splitext(file.name)[1].lower()
            if ext not in ('.jpg', '.jpeg', '.png'):
                return Response(
                    {'erro': 'Avatar deve ser uma imagem JPG ou PNG.'},
                    status=400,
                )
            is_valid, error = validate_file_upload(file, 'avatar')
            if not is_valid:
                return Response({'erro': error}, status=400)

            old_avatar = profile.avatar
            profile.avatar = file
            profile.save()
            if old_avatar and old_avatar.name and old_avatar.name != profile.avatar.name:
                try:
                    if old_avatar.storage.exists(old_avatar.name):
                        old_avatar.storage.delete(old_avatar.name)
                except Exception:
                    pass
        else:
            profile.save()

        if 'username' in data and str(data['username']).strip():
            user.first_name = str(data['username']).strip()[:150]
            user.save(update_fields=['first_name'])
        
        avatar_url = request.build_absolute_uri(profile.avatar.url) if profile.avatar else None
        nome_exibicao = user.first_name if user.first_name else user.username

        return Response({
            'mensagem': 'Perfil atualizado com sucesso!',
            'username': nome_exibicao,
            'email': user.email,
            'avatar': avatar_url,
            'disciplina': profile.disciplina,
            'escola': profile.escola,
            'pontos': profile.pontos,
            'nivel': profile.get_nivel(),
            'progresso': profile.get_progresso_proximo_nivel(),
            'aparecer_no_ranking': profile.aparecer_no_ranking,
            'onboarding_concluido': profile.onboarding_concluido,
            'notif_email_aprovacao_conta': profile.notif_email_aprovacao_conta,
            'notif_email_revisao_producao': profile.notif_email_revisao_producao,
            'notif_email_forum_respostas': profile.notif_email_forum_respostas,
            'is_superuser': user.is_superuser,
        })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_complete_onboarding(request):
    """Marca o guia de boas-vindas (onboarding) como concluído ou reiniciado."""
    profile, _ = Profile.objects.get_or_create(user=request.user)
    reset = bool(request.data.get('reset', False))
    profile.onboarding_concluido = not reset
    profile.save(update_fields=['onboarding_concluido'])
    return Response({
        'onboarding_concluido': profile.onboarding_concluido,
        'mensagem': 'Tour reiniciado.' if reset else 'Onboarding concluído com sucesso!',
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_freeze_account(request):
    """
    Congela a conta do usuário (pausa temporária).
    O usuário não consegue fazer login enquanto a conta estiver congelada.
    """
    user = request.user
    profile = getattr(user, 'profile', None)

    if not profile:
        return Response({'erro': 'Perfil não encontrado.'}, status=404)

    if profile.is_frozen:
        return Response({'erro': 'A conta já está congelada.'}, status=400)

    reason = request.data.get('reason', '').strip()
    if not reason:
        return Response({'erro': 'Informe o motivo do congelamento.'}, status=400)

    profile.is_frozen = True
    profile.frozen_at = timezone.now()
    profile.freeze_reason = reason
    profile.save()

    # Fazer logout imediato (invalidar refresh token na blacklist + limpar cookie)
    _blacklist_request_refresh_cookie(request)
    response = Response({
        'mensagem': 'Conta congelada com sucesso. Você será desconectado.',
        'frozen_at': profile.frozen_at.isoformat()
    })
    _clear_refresh_cookie(response, request=request)
    return response


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_unfreeze_account(request):
    """
    Descongela a conta do usuário.
    Requer autenticação (o usuário consegue fazer login normalmente se a conta não estiver congelada).
    """
    user = request.user
    profile = getattr(user, 'profile', None)

    if not profile:
        return Response({'erro': 'Perfil não encontrado.'}, status=404)

    if not profile.is_frozen:
        return Response({'erro': 'A conta não está congelada.'}, status=400)

    profile.is_frozen = False
    profile.frozen_at = None
    profile.freeze_reason = ''
    profile.save()

    return Response({'mensagem': 'Conta descongelada com sucesso. Você pode acessar normalmente.'})


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def api_delete_my_account(request):
    """
    Registra o pedido de exclusão da conta do usuário autenticado e coloca a conta
    em quarentena ("Limbo" de 30 dias) antes da eliminação definitiva e anonimização
    irreversível das produções aprovadas (Art. 12 e 18 LGPD).

    Requer confirmação via parâmetro 'confirm': true
    Aceita 'reason' opcional para registro do motivo da exclusão.
    """
    if request.data.get('confirm') is not True:
        return Response(
            {'erro': 'Confirmação obrigatória. Envie {"confirm": true}.'},
            status=400
        )

    user = request.user

    # Impedir que o único superusuário Master deixe o sistema sem administrador
    if user.is_superuser and User.objects.filter(is_superuser=True, is_active=True).exclude(pk=user.pk).count() == 0:
        return Response(
            {'erro': 'Não é possível excluir o único administrador Master ativo do sistema.'},
            status=400
        )

    deletion_reason = request.data.get('reason', '').strip()
    policy = get_retention_policy()
    solicitacao = colocar_conta_em_limbo(user, motivo=deletion_reason)

    # Invalidar refresh token do cookie (blacklist) para encerrar sessão com segurança
    _blacklist_request_refresh_cookie(request)

    data_fmt = timezone.localtime(solicitacao.expira_em).strftime('%d/%m/%Y')
    response = Response({
        'mensagem': (
            f'Seu pedido de exclusão foi registrado (Protocolo {solicitacao.protocolo}). '
            f'Sua conta ficará em período de arrependimento por {policy.dias_limbo_exclusao} dias (até {data_fmt}). '
            f'Se mudar de ideia antes dessa data, basta fazer login novamente para cancelar a exclusão.'
        ),
        'protocolo': solicitacao.protocolo,
        'expira_em': solicitacao.expira_em.isoformat(),
        'dias_limbo': policy.dias_limbo_exclusao,
        'status': solicitacao.status,
    })
    _clear_refresh_cookie(response, request=request)
    return response


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_account_status(request):
    """
    Retorna o status da conta (congelada/em limbo/ativa) e informações relacionadas.
    """
    user = request.user
    profile = getattr(user, 'profile', None)

    if not profile:
        return Response({'erro': 'Perfil não encontrado.'}, status=404)

    policy = get_retention_policy()
    return Response({
        'is_frozen': profile.is_frozen,
        'frozen_at': profile.frozen_at.isoformat() if profile.frozen_at else None,
        'freeze_reason': profile.freeze_reason,
        'in_deletion_limbo': profile.in_deletion_limbo,
        'deletion_requested_at': profile.deletion_requested_at.isoformat() if profile.deletion_requested_at else None,
        'deletion_scheduled_for': profile.deletion_scheduled_for.isoformat() if profile.deletion_scheduled_for else None,
        'dias_limbo_padrao': policy.dias_limbo_exclusao,
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_export_my_data(request):
    """
    Exporta todos os dados do usuário autenticado em formato JSON
    para cumprimento do direito à portabilidade (Art. 18 LGPD).
    """
    user = request.user
    profile = getattr(user, 'profile', None)

    # User data
    user_data = {
        'id': user.id,
        'username': user.username,
        'email': user.email,
        'first_name': user.first_name,
        'last_name': user.last_name,
        'date_joined': user.date_joined.isoformat() if user.date_joined else None,
        'last_login': user.last_login.isoformat() if user.last_login else None,
    }

    # Profile data
    profile_data = {}
    if profile:
        profile_data = {
            'disciplina': profile.disciplina,
            'escola': profile.escola,
            'pontos': profile.pontos,
            'nivel': profile.get_nivel(),
            'status_conta': profile.status_conta,
            'progresso': profile.get_progresso_proximo_nivel(),
            # Consentimentos LGPD (granular)
            'terms_version': profile.terms_version,
            'terms_accepted_at': profile.terms_accepted_at.isoformat() if profile.terms_accepted_at else None,
            'privacy_version': profile.privacy_version,
            'privacy_accepted_at': profile.privacy_accepted_at.isoformat() if profile.privacy_accepted_at else None,
            'cookies_accepted_at': profile.cookies_accepted_at.isoformat() if profile.cookies_accepted_at else None,
            'cookies_consent': profile.cookies_consent,
            'analytics_consent': profile.analytics_consent,
            'marketing_consent': profile.marketing_consent,
            'aparecer_no_ranking': profile.aparecer_no_ranking,
            'consent_ip': profile.consent_ip,
            'consent_user_agent': profile.consent_user_agent,
        }

    # Produções didáticas
    producoes = Producao.objects.filter(user=user).order_by('-data_criacao')
    producoes_data = []
    for p in producoes:
        producoes_data.append({
            'id': p.id,
            'titulo': p.titulo,
            'disciplina': p.disciplina,
            'nivel': p.nivel,
            'modelo_ia': p.modelo_ia,
            'prompts_ia': p.prompts_ia,
            'categoria': p.categoria,
            'bncc': p.bncc,
            'bncc_computacao': p.bncc_computacao,
            'metodologia': p.metodologia,
            'duracao': p.duracao,
            'recursos': p.recursos,
            'experiencia': p.experiencia,
            'resultados': p.resultados,
            'link_material': p.link_material,
            'exibir_autor': p.exibir_autor,
            'status': p.status,
            'data_criacao': p.data_criacao.isoformat() if p.data_criacao else None,
            'producao_base_id': p.producao_base_id,
        })

    # Avaliações recebidas (nas produções do usuário — mantém sigilo duplo-cego e privacidade de terceiros)
    avaliacoes_recebidas = []
    for p in producoes:
        for av in p.avaliacoes.all():
            avaliacoes_recebidas.append({
                'id': av.id,
                'producao_id': p.id,
                'producao_titulo': p.titulo,
                'revisor': 'Avaliador(a) Anônimo(a) (Revisão Duplo-Cego)',
                'data_avaliacao': av.data_avaliacao.isoformat() if av.data_avaliacao else None,
                'aprovado': av.aprovado,
                'feedback_revisao': av.feedback_revisao,
                'notas': {
                    'coerencia': av.nota_coerencia,
                    'qualidade': av.nota_qualidade,
                    'metodologia': av.nota_metodologia,
                    'avaliacao': av.nota_avaliacao,
                    'inclusao': av.nota_inclusao,
                    'inovacao': av.nota_inovacao,
                }
            })

    # Avaliações feitas pelo usuário
    avaliacoes_feitas = Avaliacao.objects.filter(revisor=user).select_related('producao')
    avaliacoes_feitas_data = []
    for av in avaliacoes_feitas:
        avaliacoes_feitas_data.append({
            'id': av.id,
            'producao_id': av.producao_id,
            'producao_titulo': av.producao.titulo if av.producao else 'Removida',
            'data_avaliacao': av.data_avaliacao.isoformat() if av.data_avaliacao else None,
            'aprovado': av.aprovado,
            'feedback_revisao': av.feedback_revisao,
            'notas': {
                'coerencia': av.nota_coerencia,
                'qualidade': av.nota_qualidade,
                'metodologia': av.nota_metodologia,
                'avaliacao': av.nota_avaliacao,
                'inclusao': av.nota_inclusao,
                'inovacao': av.nota_inovacao,
            }
        })

    # Tópicos do fórum
    topicos = Topico.objects.filter(autor=user).order_by('-data_criacao')
    topicos_data = []
    for t in topicos:
        topicos_data.append({
            'id': t.id,
            'titulo': t.titulo,
            'conteudo': t.conteudo,
            'categoria': t.categoria,
            'resolvido': t.resolvido,
            'data_criacao': t.data_criacao.isoformat() if t.data_criacao else None,
            'producao_base_id': t.producao_base_id,
        })

    # Comentários do fórum
    comentarios = Comentario.objects.filter(autor=user).select_related('topico').order_by('-data_criacao')
    comentarios_data = []
    for c in comentarios:
        comentarios_data.append({
            'id': c.id,
            'topico_id': c.topico_id,
            'topico_titulo': c.topico.titulo if c.topico else 'Removido',
            'conteudo': c.conteudo,
            'data_criacao': c.data_criacao.isoformat() if c.data_criacao else None,
        })

    # Histórico de XP
    historico_xp = RegistroXP.objects.filter(perfil=profile).order_by('-data') if profile else []
    historico_xp_data = []
    for h in historico_xp:
        historico_xp_data.append({
            'quantidade': h.quantidade,
            'descricao': h.descricao,
            'data': h.data.isoformat() if h.data else None,
        })

    # Conquistas
    conquistas = ConquistaUsuario.objects.filter(perfil=profile).select_related('conquista') if profile else []
    conquistas_data = []
    for c in conquistas:
        conquistas_data.append({
            'id': c.conquista.id,
            'nome': c.conquista.nome,
            'descricao': c.conquista.descricao,
            'icone': c.conquista.icone,
            'xp_bonus': c.conquista.xp_bonus,
            'data_conquista': c.data_conquista.isoformat() if c.data_conquista else None,
        })

    # Notificações
    notificacoes = Notificacao.objects.filter(user=user).order_by('-data_criacao')
    notificacoes_data = []
    for n in notificacoes:
        notificacoes_data.append({
            'id': n.id,
            'titulo': n.titulo,
            'mensagem': n.mensagem,
            'tipo': n.tipo,
            'lida': n.lida,
            'data_criacao': n.data_criacao.isoformat() if n.data_criacao else None,
        })

    # Curtidas e Favoritos (portabilidade LGPD)
    curtidas_data = [
        {
            'producao_id': c.producao_id,
            'producao_titulo': c.producao.titulo if c.producao else None,
            'criado_em': c.criado_em.isoformat() if c.criado_em else None,
        }
        for c in CurtidaProducao.objects.filter(user=user).select_related('producao').order_by('-criado_em')
    ]
    favoritos_data = [
        {
            'producao_id': f.producao_id,
            'producao_titulo': f.producao.titulo if f.producao else None,
            'criado_em': f.criado_em.isoformat() if f.criado_em else None,
        }
        for f in FavoritoProducao.objects.filter(user=user).select_related('producao').order_by('-criado_em')
    ]

    registrar_auditoria_lgpd(
        acao='EXPORTACAO_DADOS',
        ator='titular',
        detalhes="Titular realizou exportação completa de seus dados pessoais (Portabilidade — Art. 18, V LGPD).",
        metadados={
            'producoes': len(producoes_data),
            'avaliacoes_feitas': len(avaliacoes_feitas_data),
            'topicos_forum': len(topicos_data),
            'curtidas': len(curtidas_data),
            'favoritos': len(favoritos_data),
        },
    )

    return Response({
        'exportado_em': timezone.now().isoformat(),
        'usuario': user_data,
        'perfil': profile_data,
        'producoes': producoes_data,
        'avaliacoes_recebidas': avaliacoes_recebidas,
        'avaliacoes_feitas': avaliacoes_feitas_data,
        'topicos_forum': topicos_data,
        'comentarios_forum': comentarios_data,
        'curtidas': curtidas_data,
        'favoritos': favoritos_data,
        'historico_xp': historico_xp_data,
        'conquistas': conquistas_data,
        'notificacoes': notificacoes_data,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_logout(request):
    """
    Endpoint de logout que invalida (blacklist) e limpa o cookie HttpOnly do refresh_token.
    O access_token em memória é limpo pelo frontend.
    """
    _blacklist_request_refresh_cookie(request)

    response = Response({'mensagem': 'Logout realizado com sucesso.'})
    _clear_refresh_cookie(response, request=request)
    return response


@csrf_exempt
@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([PasswordResetRequestThrottle])
def api_password_reset_request(request):
    import logging
    views_logger = logging.getLogger('kipo_playground.views')

    email = (request.data.get('email') or '').strip()
    if not email:
        return Response({'erro': 'E-mail é obrigatório.'}, status=400)

    # Busca case-insensitive e segura contra múltiplos registros com mesmo e-mail
    user = User.objects.filter(email__iexact=email).order_by('-is_active', '-date_joined').first()
    if not user:
        return Response({'mensagem': 'Se o e-mail existir, um link foi enviado.'})

    token = default_token_generator.make_token(user)
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:5173').rstrip('/')
    reset_link = f"{frontend_url}/reset-password/{uid}/{token}"

    # Armazenar token no cache compartilhado (FileBasedCache) para uso único
    store_password_reset_token(user, token)

    subject = "Redefinição de Senha - T.E.I.A"
    from_email = settings.DEFAULT_FROM_EMAIL or settings.EMAIL_HOST_USER
    to = [user.email or email]

    try:
        logo_url = request.build_absolute_uri(settings.STATIC_URL + 'assets/unb.png')
        
        nome_usuario = (user.first_name or user.username or 'Docente').strip()
        context = {
            'nome': nome_usuario.split()[0].title(),
            'link': reset_link,
            'logo_url': logo_url
        }

        html_content = render_to_string('emails/password_reset_email.html', context)
        text_content = render_to_string('emails/password_reset_email.txt', context)

        reply_to = [settings.EMAIL_HOST_USER] if settings.EMAIL_HOST_USER else None
        msg = EmailMultiAlternatives(
            subject,
            text_content,
            from_email,
            to,
            reply_to=reply_to,
            headers={
                'Auto-Submitted': 'auto-generated',
                'X-Auto-Response-Suppress': 'OOF, AutoReply',
            },
        )
        msg.attach_alternative(html_content, "text/html")
        msg.send(fail_silently=False)

        views_logger.info(f"E-mail de redefinição de senha enviado com sucesso para user_id={user.id}")
        return Response({'mensagem': 'E-mail enviado com sucesso!'})
        
    except Exception as e:
        views_logger.error(
            f"ERRO AO ENVIAR E-MAIL DE RESET (host={settings.EMAIL_HOST}:{settings.EMAIL_PORT}, "
            f"user_set={bool(settings.EMAIL_HOST_USER)}): {type(e).__name__}: {e}",
            exc_info=True,
        )
        return Response(
            {'erro': 'Não foi possível enviar o e-mail de recuperação no momento. Tente novamente em instantes.'},
            status=500,
        )


@csrf_exempt
@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([PasswordResetConfirmThrottle])
def api_password_reset_confirm(request, uidb64, token):
    new_password = request.data.get('password')

    if not new_password:
        return Response({'erro': 'Nova senha é obrigatória.'}, status=400)

    try:
        uid = force_str(urlsafe_base64_decode(uidb64))
        user = User.objects.get(pk=uid)
    except (TypeError, ValueError, OverflowError, User.DoesNotExist):
        return Response({'erro': 'Link inválido.'}, status=400)

    # Verificar e consumir token do cache (single-use)
    if not consume_password_reset_token(user, token):
        return Response({'erro': 'Link expirado ou inválido.'}, status=400)

    if default_token_generator.check_token(user, token):
        user.set_password(new_password)
        user.save()
        return Response({'mensagem': 'Senha alterada com sucesso!'})
    else:
        return Response({'erro': 'Link expirado ou inválido.'}, status=400)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_list_notifications(request):
    """Retorna as 30 notificações mais recentes do usuário."""
    notificacoes = request.user.notificacoes.all()[:30]
    lista = [{
        'id': n.id,
        'titulo': n.titulo,
        'mensagem': n.mensagem,
        'tipo': n.tipo,
        'lida': n.lida,
        'data': timezone.localtime(n.data_criacao).strftime('%d/%m %H:%M'),
        'data_completa': timezone.localtime(n.data_criacao).strftime('%d/%m/%Y %H:%M'),
    } for n in notificacoes]

    return Response(lista)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_mark_notifications_read(request):
    """Marca todas as notificações não lidas como lidas."""
    updated = request.user.notificacoes.filter(lida=False).update(lida=True)
    return Response({'mensagem': 'Notificações marcadas como lidas.', 'atualizadas': updated})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_mark_single_notification_read(request, pk):
    """Marca uma notificação específica do usuário autenticado como lida."""
    notif = get_object_or_404(Notificacao, id=pk, user=request.user)
    if not notif.lida:
        notif.lida = True
        notif.save(update_fields=['lida'])
    return Response({'mensagem': 'Notificação marcada como lida.', 'id': notif.id})


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def api_clear_read_notifications(request):
    """Remove as notificações já lidas do usuário autenticado, preservando as não lidas."""
    deleted_count, _ = request.user.notificacoes.filter(lida=True).delete()
    return Response({'mensagem': 'Notificações lidas removidas.', 'removidas': deleted_count})


@api_view(['GET'])
@permission_classes([AllowAny])
@authentication_classes([])
def api_health_check(request):
    """
    Health check endpoint para Docker/load balancer.
    Não requer autenticação.
    """
    from django.db import connection
    from django.core.cache import cache

    health = {
        'status': 'healthy',
        'database': 'ok',
        'cache': 'ok',
    }

    # Verificar banco de dados
    try:
        connection.ensure_connection()
    except Exception:
        health['database'] = 'error'
        health['status'] = 'unhealthy'

    # Verificar cache
    try:
        cache.set('health_check', 'ok', 10)
        if cache.get('health_check') != 'ok':
            health['cache'] = 'error'
            health['status'] = 'unhealthy'
    except Exception:
        health['cache'] = 'error'
        health['status'] = 'unhealthy'

    status_code = 200 if health['status'] == 'healthy' else 503
    return Response(health, status=status_code)

