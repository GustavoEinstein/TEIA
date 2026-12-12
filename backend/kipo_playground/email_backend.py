"""
Backend SMTP resiliente para o T.E.I.A:
- Usa bundle de certificados confiáveis `certifi` (evita erros de SSL em containers slim/Docker).
- Valida credenciais antes da conexão e aplica timeout explícito (evita travar workers Gunicorn).
- Fallback automático para Gmail: se a porta 587 (STARTTLS) estiver bloqueada/timeout pelo firewall
  do servidor, tenta automaticamente a porta 465 (SSL implícito).
- Registra falhas no logger estruturado sem jamais expor senhas.
"""

import logging
import smtplib
import ssl

import certifi
from django.conf import settings
from django.core.mail.backends.smtp import EmailBackend as DjangoEmailBackend

logger = logging.getLogger('kipo_playground.security')


class ResilientSMTPEmailBackend(DjangoEmailBackend):
    def send_messages(self, email_messages):
        """Aplica cabeçalhos transacionais padronizados (anti-spam) antes do envio SMTP."""
        frontend_url = (getattr(settings, 'FRONTEND_URL', '') or '').strip().rstrip('/')
        if email_messages:
            for msg in email_messages:
                if hasattr(msg, 'extra_headers') and isinstance(msg.extra_headers, dict):
                    msg.extra_headers.setdefault('Auto-Submitted', 'auto-generated')
                    msg.extra_headers.setdefault('X-Auto-Response-Suppress', 'OOF, AutoReply')
                    if frontend_url.startswith('https://'):
                        msg.extra_headers.setdefault(
                            'List-Unsubscribe',
                            f'<{frontend_url}/privacidade/preferencias>',
                        )
                if hasattr(msg, 'reply_to') and not msg.reply_to and self.username:
                    msg.reply_to = [self.username]
        return super().send_messages(email_messages)

    def _build_ssl_context(self):
        ctx = ssl.create_default_context(cafile=certifi.where())
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        return ctx

    def _open_direct(self, host, port, use_tls, use_ssl, timeout):
        ssl_context = self._build_ssl_context()
        if use_ssl:
            conn = smtplib.SMTP_SSL(
                host=host,
                port=port,
                timeout=timeout,
                context=ssl_context,
            )
            conn.ehlo()
        else:
            conn = smtplib.SMTP(
                host=host,
                port=port,
                timeout=timeout,
            )
            conn.ehlo()
            if use_tls:
                conn.starttls(context=ssl_context)
                conn.ehlo()

        if self.username and self.password:
            try:
                conn.login(self.username, self.password)
            except smtplib.SMTPServerDisconnected as disc_err:
                raise smtplib.SMTPAuthenticationError(
                    535,
                    b"Conexao encerrada pelo servidor SMTP durante autenticacao "
                    b"(geralmente App Password invalida ou revogada)."
                ) from disc_err

        return conn

    def open(self):
        if self.connection:
            return False

        timeout = self.timeout if self.timeout is not None else 20

        if self.host == 'smtp.gmail.com' and (not self.username or not self.password):
            err_msg = (
                "Credenciais SMTP ausentes: verifique EMAIL_HOST_USER e EMAIL_HOST_PASSWORD "
                "no arquivo backend/.env (ou .env na raiz)."
            )
            logger.error(err_msg)
            if not self.fail_silently:
                raise RuntimeError(err_msg)
            return False

        try:
            self.connection = self._open_direct(
                host=self.host,
                port=self.port,
                use_tls=self.use_tls,
                use_ssl=self.use_ssl,
                timeout=timeout,
            )
            return True
        except smtplib.SMTPAuthenticationError as auth_err:
            logger.error(
                f"Falha de autenticação SMTP ({self.host}:{self.port}, user={self.username}): "
                f"código {auth_err.smtp_code}. Verifique se a App Password do Gmail está válida e ativa."
            )
            if not self.fail_silently:
                raise
            return False
        except Exception as primary_err:
            # Fallback automático Gmail: porta 587 (STARTTLS) -> porta 465 (SSL)
            can_fallback_465 = (
                self.host == 'smtp.gmail.com'
                and int(self.port) == 587
                and not self.use_ssl
            )
            if can_fallback_465:
                logger.warning(
                    f"SMTP {self.host}:587 falhou ({type(primary_err).__name__}: {primary_err}). "
                    "Tentando fallback automático via SSL na porta 465..."
                )
                try:
                    self.connection = self._open_direct(
                        host=self.host,
                        port=465,
                        use_tls=False,
                        use_ssl=True,
                        timeout=timeout,
                    )
                    logger.info(f"Fallback SMTP {self.host}:465 (SSL) conectado com sucesso.")
                    return True
                except Exception as fallback_err:
                    logger.error(
                        f"Fallback SMTP {self.host}:465 também falhou: "
                        f"{type(fallback_err).__name__}: {fallback_err}"
                    )
                    if not self.fail_silently:
                        raise fallback_err
                    return False

            logger.error(f"Erro ao conectar SMTP ({self.host}:{self.port}): {type(primary_err).__name__}: {primary_err}")
            if not self.fail_silently:
                raise
            return False


# Alias de compatibilidade com referências antigas
EmailBackend = ResilientSMTPEmailBackend
