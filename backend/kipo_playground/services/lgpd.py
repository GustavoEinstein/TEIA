"""
Serviço centralizado de conformidade LGPD (Lei nº 13.709/2018) para o T.E.I.A.

Responsabilidades:
- Período de arrependimento ("limbo") configurável (padrão: 30 dias)
- Cancelamento do pedido pelo titular (no login) ou restauração pelo Master
- Exclusão definitiva de dados pessoais + anonimização irreversível de produções aprovadas (Art. 12 & 18)
- Exclusão de produções não aprovadas (rascunhos/em revisão) e arquivos pessoais do disco
- Política de retenção e limpeza periódica compatível com SQLite e PostgreSQL
- Trilha de auditoria LGPD sem retenção de PII após exclusão (Art. 37)
"""

import hashlib
import ipaddress
import logging
import secrets
from datetime import timedelta

from django.conf import settings
from django.core.mail import send_mail
from django.db import connection, transaction
from django.utils import timezone

from ..models import (
    Avaliacao,
    Comentario,
    ConquistaUsuario,
    LogAuditoriaLGPD,
    Notificacao,
    PoliticaRetencao,
    Producao,
    Profile,
    RegistroXP,
    SolicitacaoExclusao,
    Topico,
)

logger = logging.getLogger('kipo_playground.security')

APPROVED_STATUSES = ('Aprovado', 'Concluído')


def get_client_ip(request):
    """Extrai de forma segura o primeiro IP válido do cliente (compatível com GenericIPAddressField)."""
    forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
    candidate = forwarded.split(',')[0].strip() if forwarded else request.META.get('REMOTE_ADDR', '').strip()
    if not candidate:
        return None
    try:
        ipaddress.ip_address(candidate)
        return candidate
    except ValueError:
        return None


def get_retention_policy() -> PoliticaRetencao:
    """Retorna a instância singleton de PoliticaRetencao."""
    policy, _ = PoliticaRetencao.objects.get_or_create(pk=1)
    return policy


def gerar_protocolo() -> str:
    """Gera protocolo único de atendimento LGPD (ex: LGPD-20261129-A1B2C3)."""
    data_str = timezone.now().strftime('%Y%m%d')
    sufixo = secrets.token_hex(3).upper()
    return f"LGPD-{data_str}-{sufixo}"


def gerar_user_hash(user) -> str:
    """Gera hash SHA-256 irreversível para correlação de auditoria sem armazenar PII."""
    raw = f"{user.pk}:{user.username}:{settings.SECRET_KEY}"
    return hashlib.sha256(raw.encode('utf-8')).hexdigest()


def registrar_auditoria_lgpd(acao: str, ator: str, detalhes: str, protocolo: str = None, metadados: dict = None):
    """Registra evento de auditoria LGPD sem dados pessoais sensíveis."""
    return LogAuditoriaLGPD.objects.create(
        acao=acao,
        protocolo=protocolo,
        ator=ator,
        detalhes=detalhes,
        metadados=metadados or {},
    )


def _safe_delete_file(file_field):
    """Remove arquivo físico do storage com segurança, sem interromper o fluxo se já não existir."""
    if not file_field:
        return
    try:
        storage = file_field.storage
        name = file_field.name
        if name and storage.exists(name):
            storage.delete(name)
    except Exception as exc:
        logger.warning(f"Não foi possível remover arquivo do disco ({getattr(file_field, 'name', '')}): {exc}")


@transaction.atomic
def colocar_conta_em_limbo(user, motivo: str = '') -> SolicitacaoExclusao:
    """
    Coloca a conta do docente em quarentena (limbo) pelo prazo definido na PoliticaRetencao (padrão 30 dias).
    Não exclui os dados imediatamente, permitindo arrependimento e retorno pelo login ou via Master.
    """
    profile, _ = Profile.objects.get_or_create(user=user)
    policy = get_retention_policy()
    agora = timezone.now()

    # Se já existe uma solicitação ativa em limbo, reutiliza
    solicitacao_ativa = SolicitacaoExclusao.objects.filter(user=user, status='em_limbo').first()
    if solicitacao_ativa:
        if motivo and not solicitacao_ativa.motivo:
            solicitacao_ativa.motivo = motivo
            solicitacao_ativa.save(update_fields=['motivo'])
        return solicitacao_ativa

    expira_em = agora + timedelta(days=policy.dias_limbo_exclusao)

    # Backup das produções que exibiam nome do autor e ocultação preventiva durante o limbo
    ids_exibir_autor = list(
        Producao.objects.filter(user=user, exibir_autor=True).values_list('id', flat=True)
    )
    if ids_exibir_autor:
        Producao.objects.filter(id__in=ids_exibir_autor).update(exibir_autor=False)

    # Atualiza perfil
    profile.in_deletion_limbo = True
    profile.deletion_requested_at = agora
    profile.deletion_scheduled_for = expira_em
    profile.deletion_reason = (motivo or '').strip()[:1000]
    profile.save()

    protocolo = gerar_protocolo()
    solicitacao = SolicitacaoExclusao.objects.create(
        protocolo=protocolo,
        user=user,
        user_hash=gerar_user_hash(user),
        status='em_limbo',
        motivo=(motivo or '').strip()[:1000],
        expira_em=expira_em,
        exibir_autor_backup=ids_exibir_autor,
    )

    registrar_auditoria_lgpd(
        acao='SOLICITACAO_EXCLUSAO',
        ator='titular',
        protocolo=protocolo,
        detalhes=(
            f"Solicitação de exclusão registrada. Conta colocada em quarentena (limbo) por "
            f"{policy.dias_limbo_exclusao} dias (expira em {timezone.localtime(expira_em).strftime('%d/%m/%Y')})."
        ),
        metadados={
            'dias_limbo': policy.dias_limbo_exclusao,
            'expira_em': expira_em.isoformat(),
            'producoes_aprovadas': Producao.objects.filter(user=user, status__in=APPROVED_STATUSES).count(),
            'producoes_nao_aprovadas': Producao.objects.filter(user=user).exclude(status__in=APPROVED_STATUSES).count(),
        },
    )

    # E-mail informativo ao titular (fail silently para não bloquear fluxo)
    if user.email:
        try:
            data_fmt = timezone.localtime(expira_em).strftime('%d/%m/%Y')
            nome = user.first_name or user.username
            send_mail(
                subject=f"T.E.I.A — Pedido de exclusão registrado (Protocolo {protocolo})",
                message=(
                    f"Olá, {nome}.\n\n"
                    f"Recebemos seu pedido de exclusão de conta na plataforma T.E.I.A (Protocolo: {protocolo}).\n"
                    f"Sua conta entrou em período de arrependimento de {policy.dias_limbo_exclusao} dias e "
                    f"será excluída definitivamente a partir de {data_fmt}.\n\n"
                    f"Mudou de ideia? Basta fazer login normalmente antes de {data_fmt} e confirmar o cancelamento "
                    f"do pedido para recuperar todos os seus acessos imediatamente.\n\n"
                    f"Após a exclusão definitiva, seus dados pessoais serão eliminados e suas produções aprovadas "
                    f"na comunidade permanecerão disponíveis de forma permanentemente anonimizada (Art. 12 da LGPD).\n\n"
                    f"Equipe T.E.I.A — UnB"
                ),
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[user.email],
                fail_silently=True,
            )
        except Exception:
            pass

    return solicitacao


@transaction.atomic
def cancelar_exclusao_limbo(user, cancelado_por: str = 'titular', admin_username: str = None):
    """
    Cancela um pedido de exclusão em andamento (tira a conta do limbo e restaura todos os acessos).
    """
    profile, _ = Profile.objects.get_or_create(user=user)
    solicitacao = SolicitacaoExclusao.objects.filter(user=user, status='em_limbo').first()
    agora = timezone.now()

    # Restaura preferência anterior de exibição de autor nas produções
    if solicitacao and solicitacao.exibir_autor_backup:
        Producao.objects.filter(
            id__in=solicitacao.exibir_autor_backup,
            user=user,
            is_anonymized=False,
        ).update(exibir_autor=True)

    profile.in_deletion_limbo = False
    profile.deletion_requested_at = None
    profile.deletion_scheduled_for = None
    profile.deletion_reason = ''
    profile.save()

    protocolo = None
    if solicitacao:
        solicitacao.status = 'cancelada'
        solicitacao.cancelado_em = agora
        solicitacao.cancelado_por = f"admin:{admin_username}" if admin_username else cancelado_por
        solicitacao.exibir_autor_backup = []
        solicitacao.save()
        protocolo = solicitacao.protocolo

    acao = 'RESTAURACAO_ADMIN' if admin_username else 'CANCELAMENTO_EXCLUSAO'
    ator = admin_username or 'titular'
    detalhes = (
        f"Conta restaurada do limbo pelo administrador Master ({admin_username})."
        if admin_username
        else "Titular cancelou o pedido de exclusão ao realizar login durante o período de arrependimento."
    )
    registrar_auditoria_lgpd(acao=acao, ator=ator, protocolo=protocolo, detalhes=detalhes)

    Notificacao.objects.create(
        user=user,
        titulo="Bem-vindo(a) de volta ao T.E.I.A!",
        mensagem="Seu pedido de exclusão de conta foi cancelado e todos os seus acessos foram restabelecidos.",
        tipo='SISTEMA',
    )

    return solicitacao


@transaction.atomic
def executar_exclusao_definitiva(
    user,
    executado_por: str = 'sistema_automatico',
    solicitacao: SolicitacaoExclusao = None,
    acao_auditoria: str = 'EXCLUSAO_DEFINITIVA',
) -> dict:
    """
    Executa a exclusão definitiva da conta e anonimização irreversível (Art. 12 e Art. 18 LGPD):
    - Produções APROVADAS: permanecem na comunidade, permanentemente anonimizadas (user=None, exibir_autor=False, escola generalizada).
    - Produções NÃO aprovadas (rascunhos, em revisão, correção): removidas definitivamente com seus arquivos anexos.
    - Avaliações, Tópicos e Comentários: dissociados do titular (revisor/autor = None).
    - Dados pessoais, avatar no disco, XP, conquistas, notificações, Profile e User: eliminados definitivamente.
    """
    profile = getattr(user, 'profile', None)
    agora = timezone.now()
    user_hash = gerar_user_hash(user)

    if solicitacao is None:
        solicitacao = SolicitacaoExclusao.objects.filter(user=user, status='em_limbo').first()

    # 1. Produções APROVADAS -> Anonimização irreversível (permanecem na comunidade)
    prods_aprovadas = list(Producao.objects.filter(user=user, status__in=APPROVED_STATUSES))
    qtd_aprovadas = 0
    for prod in prods_aprovadas:
        prod.user = None
        prod.exibir_autor = False
        prod.escola = 'Escola não informada'
        prod.is_anonymized = True
        prod.save(update_fields=['user', 'exibir_autor', 'escola', 'is_anonymized'])
        qtd_aprovadas += 1

    # 2. Produções NÃO aprovadas -> Exclusão permanente (inclusive anexos)
    prods_nao_aprovadas = list(Producao.objects.filter(user=user).exclude(status__in=APPROVED_STATUSES))
    qtd_nao_aprovadas = 0
    for prod in prods_nao_aprovadas:
        _safe_delete_file(prod.arquivo)
        prod.delete()
        qtd_nao_aprovadas += 1

    # 3. Avaliações feitas pelo titular -> Anonimização (revisor=None)
    qtd_avaliacoes = Avaliacao.objects.filter(revisor=user).update(revisor=None)

    # 4. Fórum (tópicos e comentários) -> Anonimização (autor=None)
    qtd_topicos = Topico.objects.filter(autor=user).update(autor=None)
    qtd_comentarios = Comentario.objects.filter(autor=user).update(autor=None)

    # 5. Remover avatar físico e dados pessoais/gamificação
    if profile:
        _safe_delete_file(profile.avatar)
        ConquistaUsuario.objects.filter(perfil=profile).delete()
        RegistroXP.objects.filter(perfil=profile).delete()

    Notificacao.objects.filter(user=user).delete()

    # 6. Registrar/atualizar protocolo de solicitação concluída (SEM PII)
    if solicitacao is None:
        protocolo = gerar_protocolo()
        solicitacao = SolicitacaoExclusao.objects.create(
            protocolo=protocolo,
            user=None,
            user_hash=user_hash,
            status='concluida',
            motivo='Exclusão administrativa',
            expira_em=agora,
            concluido_em=agora,
            executado_por=executado_por,
            producoes_aprovadas_anonimizadas=qtd_aprovadas,
            producoes_nao_aprovadas_excluidas=qtd_nao_aprovadas,
            avaliacoes_anonimizadas=qtd_avaliacoes,
            topicos_anonimizados=qtd_topicos,
            comentarios_anonimizados=qtd_comentarios,
            exibir_autor_backup=[],
        )
    else:
        protocolo = solicitacao.protocolo
        solicitacao.user = None
        solicitacao.user_hash = user_hash
        solicitacao.status = 'concluida'
        solicitacao.concluido_em = agora
        solicitacao.executado_por = executado_por
        solicitacao.producoes_aprovadas_anonimizadas = qtd_aprovadas
        solicitacao.producoes_nao_aprovadas_excluidas = qtd_nao_aprovadas
        solicitacao.avaliacoes_anonimizadas = qtd_avaliacoes
        solicitacao.topicos_anonimizados = qtd_topicos
        solicitacao.comentarios_anonimizados = qtd_comentarios
        solicitacao.exibir_autor_backup = []
        solicitacao.save()

    # Garantir que outras solicitações antigas (ex: canceladas) também dissociem o user
    SolicitacaoExclusao.objects.filter(user=user).update(user=None, exibir_autor_backup=[])

    # 7. Deletar Profile e User definitivamente
    if profile:
        profile.delete()
    user.delete()

    stats = {
        'protocolo': protocolo,
        'producoes_aprovadas_anonimizadas': qtd_aprovadas,
        'producoes_nao_aprovadas_excluidas': qtd_nao_aprovadas,
        'avaliacoes_anonimizadas': qtd_avaliacoes,
        'topicos_anonimizados': qtd_topicos,
        'comentarios_anonimizados': qtd_comentarios,
    }

    registrar_auditoria_lgpd(
        acao=acao_auditoria,
        ator=executado_por,
        protocolo=protocolo,
        detalhes=(
            f"Exclusão definitiva concluída. {qtd_aprovadas} produção(ões) aprovada(s) "
            f"anonimizada(s) permanentemente; {qtd_nao_aprovadas} rascunho(s)/não aprovada(s) excluída(s)."
        ),
        metadados=stats,
    )

    return stats


def processar_limbo_expirado(executado_por: str = 'sistema_automatico', dry_run: bool = False) -> dict:
    """Processa todas as contas cujo período de quarentena (limbo) já expirou."""
    agora = timezone.now()
    expiradas = list(
        SolicitacaoExclusao.objects.select_related('user').filter(
            status='em_limbo',
            expira_em__lte=agora,
        )
    )

    processadas = []
    for sol in expiradas:
        if not sol.user:
            if not dry_run:
                sol.status = 'concluida'
                sol.concluido_em = agora
                sol.executado_por = executado_por
                sol.save(update_fields=['status', 'concluido_em', 'executado_por'])
            continue

        if dry_run:
            processadas.append({
                'protocolo': sol.protocolo,
                'expira_em': sol.expira_em.isoformat(),
            })
        else:
            stats = executar_exclusao_definitiva(
                user=sol.user,
                executado_por=executado_por,
                solicitacao=sol,
            )
            processadas.append(stats)

    if not dry_run and processadas:
        policy = get_retention_policy()
        policy.ultima_limpeza_em = agora
        policy.save(update_fields=['ultima_limpeza_em'])

    return {
        'dry_run': dry_run,
        'total_elegiveis': len(expiradas),
        'total_processadas': len(processadas),
        'detalhes': processadas,
    }


def _limpar_django_admin_log(cutoff_date, dry_run: bool = False) -> int:
    """Remove registros antigos do django_admin_log de forma compatível com SQLite e PostgreSQL."""
    with connection.cursor() as cursor:
        existing_tables = connection.introspection.table_names(cursor)
        if 'django_admin_log' not in existing_tables:
            return 0
        cursor.execute(
            "SELECT COUNT(*) FROM django_admin_log WHERE action_time < %s",
            [cutoff_date],
        )
        count = cursor.fetchone()[0]
        if count > 0 and not dry_run:
            cursor.execute(
                "DELETE FROM django_admin_log WHERE action_time < %s",
                [cutoff_date],
            )
        return count


def executar_limpeza_retencao(ator: str = 'sistema_automatico', dry_run: bool = False) -> dict:
    """
    Aplica a Política de Retenção vigente:
    1. Contas com prazo de limbo expirado -> exclusão definitiva + anonimização
    2. Notificações lidas (> dias_retencao_notificacoes_lidas) e não lidas (> dias_retencao_notificacoes_nao_lidas)
    3. Logs antigos do django_admin_log (> dias_retencao_logs_acesso)
    """
    policy = get_retention_policy()
    agora = timezone.now()

    limbo_result = processar_limbo_expirado(executado_por=ator, dry_run=dry_run)

    cutoff_lidas = agora - timedelta(days=policy.dias_retencao_notificacoes_lidas)
    cutoff_nao_lidas = agora - timedelta(days=policy.dias_retencao_notificacoes_nao_lidas)
    cutoff_logs = agora - timedelta(days=policy.dias_retencao_logs_acesso)

    qs_lidas = Notificacao.objects.filter(lida=True, data_criacao__lt=cutoff_lidas)
    qs_nao_lidas = Notificacao.objects.filter(lida=False, data_criacao__lt=cutoff_nao_lidas)

    qtd_notifs_lidas = qs_lidas.count()
    qtd_notifs_nao_lidas = qs_nao_lidas.count()

    if not dry_run:
        qs_lidas.delete()
        qs_nao_lidas.delete()

    qtd_admin_logs = _limpar_django_admin_log(cutoff_logs, dry_run=dry_run)

    resumo = {
        'dry_run': dry_run,
        'contas_limbo_processadas': limbo_result['total_processadas'],
        'notificacoes_lidas_removidas': qtd_notifs_lidas,
        'notificacoes_nao_lidas_removidas': qtd_notifs_nao_lidas,
        'logs_admin_removidos': qtd_admin_logs,
        'executado_em': agora.isoformat(),
    }

    if not dry_run:
        policy.ultima_limpeza_em = agora
        policy.save(update_fields=['ultima_limpeza_em'])
        registrar_auditoria_lgpd(
            acao='LIMPEZA_RETENCAO',
            ator=ator,
            detalhes=(
                f"Limpeza de retenção executada: {limbo_result['total_processadas']} conta(s) expiradas no limbo, "
                f"{qtd_notifs_lidas + qtd_notifs_nao_lidas} notificação(ões) antiga(s) e "
                f"{qtd_admin_logs} log(s) administrativo(s) removidos."
            ),
            metadados=resumo,
        )

    return resumo
