"""Views do domínio: forum."""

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


@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def api_forum_detalhe_comentarios(request, pk):
    try:
        topico = Topico.objects.get(id=pk)
    except Topico.DoesNotExist:
        return Response({'erro': 'Tópico não encontrado'}, status=404)

    config_xp, _ = ConfiguracaoXP.objects.get_or_create(pk=1)

    if request.method == 'GET':
        comentarios_db = topico.comentarios.all().order_by('data_criacao')
        lista_comentarios = []
        for c in comentarios_db:
            autor_c = (c.autor.first_name or c.autor.username) if c.autor else 'Usuário anonimizado'
            lista_comentarios.append({
                'id': c.id,
                'autor': autor_c,
                'is_autor_topico': bool(c.autor and topico.autor and c.autor == topico.autor),
                'conteudo': c.conteudo,
                'data': timezone.localtime(c.data_criacao).strftime('%d/%m/%Y %H:%M')
            })

        arquivo_url = request.build_absolute_uri(topico.arquivo.url) if topico.arquivo else None
        
        dados_base = None
        if topico.producao_base:
            autor_base = topico.producao_base.get_nome_autor_exibicao()
            dados_base = {
                'id': topico.producao_base.id,
                'titulo': topico.producao_base.titulo,
                'disciplina': topico.producao_base.disciplina,
                'autor': autor_base
            }

        autor_topico = (topico.autor.first_name or topico.autor.username) if topico.autor else 'Usuário anonimizado'
        dados_topico = {
            'id': topico.id,
            'titulo': topico.titulo,
            'conteudo': topico.conteudo,
            'categoria': topico.categoria,
            'resolvido': topico.resolvido,
            'autor': autor_topico,
            'is_dono_topico': bool(topico.autor and topico.autor == request.user),
            'data': timezone.localtime(topico.data_criacao).strftime('%d/%m/%Y %H:%M'),
            'arquivo': arquivo_url,
            'producao_base': dados_base,
            'comentarios': lista_comentarios
        }
        return Response(dados_topico)

    elif request.method == 'POST':
        if topico.resolvido:
            return Response({'erro': 'Este tópico já está resolvido e fechado.'}, status=400)
            
        conteudo = request.data.get('conteudo')
        if not conteudo:
            return Response({'erro': 'O comentário não pode ser vazio.'}, status=400)
            
        Comentario.objects.create(
            topico=topico,
            autor=request.user,
            conteudo=conteudo
        )

        perfil_comentarista = request.user.profile
        adicionar_xp(perfil_comentarista, config_xp.xp_comentario, f"Comentário no tópico: {topico.titulo}")

        # Notifica autor do tópico (in-app + e-mail opt-in) quando outro docente responde
        if topico.autor and topico.autor != request.user:
            autor_resposta = request.user.first_name or request.user.username
            Notificacao.objects.create(
                user=topico.autor,
                titulo="Nova resposta no Fórum",
                mensagem=f"{autor_resposta} respondeu ao seu tópico '{topico.titulo}'.",
                tipo='SISTEMA',
            )
            nome_dono = topico.autor.first_name.split()[0].title() if topico.autor.first_name else "Professor(a)"
            enviar_email_notificacao_optin(
                topico.autor,
                'notif_email_forum_respostas',
                f"Nova resposta no seu tópico no T.E.I.A: {topico.titulo}",
                f"Olá, {nome_dono}.\n\n{autor_resposta} comentou no seu tópico '{topico.titulo}' no Fórum da Comunidade T.E.I.A.\n\nAcesse a plataforma para ler a resposta e continuar a conversa.",
                cta_label="Abrir tópico no Fórum",
                cta_path=f"/dashboard/forum/{topico.id}",
                titulo_card="Nova resposta no Fórum T.E.I.A",
            )

        return Response({
            'mensagem': f'Comentário adicionado com sucesso! Você ganhou +{config_xp.xp_comentario} XP.',
            'xp_ganho': config_xp.xp_comentario
        })

    elif request.method == 'PUT':
        if topico.autor != request.user:
            return Response({'erro': 'Apenas o autor pode fechar o tópico.'}, status=403)
            
        topico.resolvido = True
        topico.save()
        return Response({'mensagem': 'Tópico marcado como resolvido!'})

    elif request.method == 'DELETE':
        if topico.autor != request.user and not request.user.is_superuser:
            return Response({'erro': 'Você não tem permissão para excluir este tópico.'}, status=403)
        
        topico.delete()
        return Response({'mensagem': 'Tópico excluído com sucesso!'}, status=200)


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def api_forum_topicos(request):
    if request.method == 'GET':
        topicos = Topico.objects.all().order_by('-data_criacao')
        
        lista = []
        for t in topicos:
            if t.autor:
                disciplina = t.autor.profile.disciplina if hasattr(t.autor, 'profile') else 'Geral'
                autor_nome = t.autor.first_name or t.autor.username
            else:
                disciplina = 'Comunidade'
                autor_nome = 'Usuário anonimizado'
            
            lista.append({
                'id': t.id,
                'titulo': t.titulo,
                'categoria': t.categoria,
                'autor': autor_nome,
                'disciplina_autor': disciplina,
                'data': timezone.localtime(t.data_criacao).strftime('%d/%m/%Y %H:%M'),
                'resolvido': t.resolvido,
                'total_comentarios': t.comentarios.count()
            })

        return Response(lista)

    elif request.method == 'POST':
        titulo = request.data.get('titulo')
        conteudo = request.data.get('conteudo')
        categoria = request.data.get('categoria', 'Geral')
        producao_base_id = request.data.get('producao_base_id')

        arquivo_enviado = request.FILES.get('arquivo')

        if not titulo or not conteudo:
            return Response({'erro': 'Título e conteúdo são obrigatórios.'}, status=400)

        # Validar upload de arquivo (MIME type, magic bytes, tamanho)
        if arquivo_enviado:
            is_valid, error = validate_file_upload(arquivo_enviado, 'arquivo')
            if not is_valid:
                return Response({'erro': error}, status=400)

        producao_base = None
        if producao_base_id:
            try:
                producao_base = Producao.objects.get(id=producao_base_id, status='Aprovado')
            except Producao.DoesNotExist:
                pass

        Topico.objects.create(
            titulo=titulo,
            conteudo=conteudo,
            categoria=categoria,
            autor=request.user,
            arquivo=arquivo_enviado,
            producao_base=producao_base
        )

        config_xp, _ = ConfiguracaoXP.objects.get_or_create(pk=1)
        perfil_autor = request.user.profile
        adicionar_xp(perfil_autor, config_xp.xp_topico, f"Novo tópico aberto: {titulo}")

        return Response({
            'mensagem': f'Tópico criado com sucesso! Você ganhou +{config_xp.xp_topico} XP.',
            'xp_ganho': config_xp.xp_topico
        }, status=201)


@api_view(['POST'])
@permission_classes([AllowAny])
@authentication_classes([])
def api_internal_forum_email(request):
    """
    Gancho interno exclusivo do teia-rust-gateway (rede privada Docker) para
    disparar o e-mail anti-spam HTML+texto em background após novo comentário gravado em Rust.
    """
    import hashlib
    import hmac

    expected = hashlib.sha256(f"teia-internal:{settings.SECRET_KEY}".encode("utf-8")).hexdigest()
    provided = (request.headers.get("X-Internal-Gateway-Secret") or "").strip()
    if not provided or not hmac.compare_digest(provided, expected):
        return Response({"erro": "Acesso negado."}, status=403)

    topico_id = request.data.get("topico_id")
    autor_resposta = str(request.data.get("autor_resposta") or "Um docente").strip()[:150]

    try:
        topico = Topico.objects.select_related("autor__profile").get(id=topico_id)
    except Topico.DoesNotExist:
        return Response({"erro": "Tópico não encontrado."}, status=404)

    if not topico.autor:
        return Response({"enviado": False})

    nome_dono = topico.autor.first_name.split()[0].title() if topico.autor.first_name else "Professor(a)"
    sent = enviar_email_notificacao_optin(
        topico.autor,
        'notif_email_forum_respostas',
        f"Nova resposta no seu tópico no T.E.I.A: {topico.titulo}",
        f"Olá, {nome_dono}.\n\n{autor_resposta} comentou no seu tópico '{topico.titulo}' no Fórum da Comunidade T.E.I.A.\n\nAcesse a plataforma para ler a resposta e continuar a conversa.",
        cta_label="Abrir tópico no Fórum",
        cta_path=f"/dashboard/forum/{topico.id}",
        titulo_card="Nova resposta no Fórum T.E.I.A",
    )
    return Response({"enviado": bool(sent)})


