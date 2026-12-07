"""Views do domínio: helpers."""

import logging
import re

from django.conf import settings
from django.core.mail import send_mail
from django.template.loader import render_to_string

from ..models import Notificacao, RegistroXP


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
