"""Views do domínio: helpers."""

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


def adicionar_xp(perfil, quantidade, descricao):
    """Adiciona XP ao perfil, gera histórico e dispara notificações."""
    if not quantidade or quantidade <= 0:
        return False

    nivel_anterior = perfil.get_nivel()

    perfil.pontos += quantidade
    perfil.save(update_fields=['pontos'])

    RegistroXP.objects.create(
        perfil=perfil,
        quantidade=quantidade,
        descricao=descricao
    )

    Notificacao.objects.create(
        user=perfil.user,
        titulo=f"+{quantidade} XP",
        mensagem=descricao,
        tipo='XP'
    )

    nivel_atual = perfil.get_nivel()
    if nivel_anterior != nivel_atual:
        Notificacao.objects.create(
            user=perfil.user,
            titulo="🎉 Subiu de Nível!",
            mensagem=f"Parabéns! Você alcançou o título de: {nivel_atual}",
            tipo='NIVEL'
        )
        return True
    return False



def enviar_email_notificacao_optin(
    user,
    campo_preferencia,
    assunto,
    mensagem_texto,
    cta_label=None,
    cta_path=None,
    titulo_card=None,
):
    """Envia e-mail transacional multipart (texto + HTML limpo anti-spam)
    apenas se o docente tiver opt-in ativo.
    Nunca propaga erro de SMTP para não bloquear ações da plataforma.
    """
    if not user or not getattr(user, "email", None):
        return False
    profile = getattr(user, "profile", None)
    if not profile or getattr(profile, "in_deletion_limbo", False):
        return False
    if not getattr(profile, campo_preferencia, False):
        return False
    try:
        from_email = settings.DEFAULT_FROM_EMAIL or settings.EMAIL_HOST_USER
        base_url = (getattr(settings, "FRONTEND_URL", "") or "https://teia.cic.unb.br").strip().rstrip("/")
        cta_url = ""
        if cta_path:
            clean_path = str(cta_path).strip()
            cta_url = clean_path if clean_path.startswith("http") else f"{base_url}/{clean_path.lstrip('/')}"
        preferences_url = f"{base_url}/privacidade/preferencias"

        paragrafos = [
            p.strip()
            for p in re.split(r"\n\s*\n|\n", (mensagem_texto or "").strip())
            if p.strip()
        ]
        context = {
            "assunto": assunto,
            "titulo_card": (titulo_card or assunto).strip(),
            "paragrafos": paragrafos,
            "cta_label": cta_label or "Acessar a plataforma T.E.I.A",
            "cta_url": cta_url or f"{base_url}/dashboard",
            "preferences_url": preferences_url,
        }
        plain_body = render_to_string("emails/notification_email.txt", context).strip()
        html_body = render_to_string("emails/notification_email.html", context)

        send_mail(
            assunto,
            plain_body,
            from_email,
            [user.email],
            fail_silently=True,
            html_message=html_body,
        )
        return True
    except Exception:
        logging.getLogger("kipo_playground.views").warning(
            "Falha silenciosa ao enviar e-mail opt-in (%s) para user_id=%s",
            campo_preferencia,
            user.id,
        )
        return False
