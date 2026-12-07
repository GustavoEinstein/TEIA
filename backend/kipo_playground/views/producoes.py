"""Views do domínio: producoes."""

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

from ..services.pdf_typst import render_producao_pdf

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


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_create_production(request):
    user = request.user
    data = request.data
    arquivo = request.FILES.get('arquivo')

    # Validar upload de arquivo (MIME type, magic bytes, tamanho)
    if arquivo:
        is_valid, error = validate_file_upload(arquivo, 'arquivo')
        if not is_valid:
            return Response({'erro': error}, status=400)

    try:
        recursos_input = data.getlist('recursos') if hasattr(data, 'getlist') else data.get('recursos', '')
        recursos_str = ", ".join(recursos_input) if isinstance(recursos_input, list) else str(recursos_input)

        is_draft_val = data.get('is_draft')
        is_draft = str(is_draft_val).strip().lower() in ['true', '1', 't', 'y', 'yes']
        status_inicial = 'Rascunho' if is_draft else 'Em revisão'

        # --- LÓGICA DE AUTORIA (PADRÃO ANÔNIMO: exibir_autor = False) ---
        if 'anonimo' in data:
            anonimo_val = data.get('anonimo')
            is_anonimo = str(anonimo_val).strip().lower() in ['true', '1', 't', 'y', 'yes']
            exibir_autor = not is_anonimo
        elif 'exibir_autor' in data:
            exibir_autor_val = data.get('exibir_autor')
            exibir_autor = str(exibir_autor_val).strip().lower() in ['true', '1', 't', 'y', 'yes']
        else:
            exibir_autor = False

        # --- LÓGICA DE RELEITURA (HERANÇA) ---
        producao_base_id = data.get('producao_base')
        producao_base = None
        if producao_base_id:
            try:
                producao_base = Producao.objects.get(id=producao_base_id)
            except Producao.DoesNotExist:
                pass

        nova_producao = Producao.objects.create(
            user=user,
            titulo=data.get('titulo', ''),
            exibir_autor=exibir_autor,     # Salva a escolha do anonimato
            producao_base=producao_base,   # Associa à prática que serviu de base
            disciplina=data.get('disciplina', ''),
            nivel=data.get('nivel_ensino', ''),
            modelo_ia=data.get('modelo_ia', ''),
            prompts_ia=data.get('prompts_ia', ''),
            categoria=data.get('categoria', ''),
            bncc=data.get('bncc', ''),
            bncc_computacao=data.get('bncc_computacao', ''),
            metodologia=data.get('metodologia', ''),
            duracao=data.get('duracao', ''),
            recursos=recursos_str,
            experiencia=data.get('experiencia', ''),
            resultados=data.get('resultados', ''),
            arquivo=arquivo,
            link_material=data.get('link_material', ''),
            status=status_inicial
        )
        return Response({'mensagem': 'Produção criada com sucesso!', 'id': nova_producao.id}, status=201)
    
    except Exception as e:
        return Response({'erro': 'Erro ao salvar produção.'}, status=500)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_list_my_productions(request):
    user = request.user
    producoes = Producao.objects.filter(user=user).select_related('producao_base').order_by('-data_criacao')
    config_xp, _ = ConfiguracaoXP.objects.get_or_create(pk=1)
    min_aprovacoes = max(1, config_xp.min_aprovacoes_revisao)

    lista = []
    for p in producoes:
        ultima_avaliacao = p.avaliacoes.order_by('-data_avaliacao').first()
        feedback = ultima_avaliacao.feedback_revisao if ultima_avaliacao else None

        total_aprovacoes = p.avaliacoes.filter(aprovado=True).count()

        # XP ganho com esta produção (busca no histórico de XP)
        xp_ganho = 0
        try:
            from kipo_playground.models import RegistroXP
            registro = RegistroXP.objects.filter(
                perfil=user.profile,
                descricao__icontains=str(p.id)
            ).first()
            if registro:
                xp_ganho = registro.quantidade
        except Exception:
            pass

        lista.append({
            'id': p.id,
            'titulo': p.titulo,
            'disciplina': p.disciplina,
            'nivel': p.nivel,
            'categoria': p.categoria,
            'data': p.data_criacao.strftime('%d/%m/%Y'),
            'status': p.status,
            'modelo_ia': p.modelo_ia,
            'producao_base': {
                'id': p.producao_base.id,
                'titulo': p.producao_base.titulo,
            } if p.producao_base else None,
            'feedback_revisor': feedback,
            'total_aprovacoes': total_aprovacoes,
            'aprovacoes_necessarias': min_aprovacoes,
            'xp_ganho': xp_ganho,
        })

    return Response(lista)


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def api_delete_draft_production(request, pk):
    """Permite ao docente excluir apenas os próprios rascunhos não submetidos."""
    try:
        producao = Producao.objects.get(id=pk, user=request.user)
    except Producao.DoesNotExist:
        return Response({'erro': 'Produção não encontrada.'}, status=404)

    if producao.status != 'Rascunho':
        return Response(
            {'erro': 'Apenas rascunhos podem ser excluídos diretamente pelo autor.'},
            status=400,
        )

    producao.delete()
    return Response({'mensagem': 'Rascunho excluído com sucesso.'})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_duplicate_production(request, pk):
    """Duplica uma produção própria ou adapta uma produção aprovada da comunidade como rascunho."""
    try:
        original = Producao.objects.get(id=pk)
    except Producao.DoesNotExist:
        return Response({'erro': 'Produção não encontrada.'}, status=404)

    is_own = original.user == request.user
    is_public_approved = original.status in APPROVED_STATUSES
    if not (is_own or is_public_approved):
        return Response({'erro': 'Produção não disponível para duplicação.'}, status=403)

    prefixo = 'Cópia de' if is_own else 'Adaptação de'
    nova = Producao.objects.create(
        user=request.user,
        escola=getattr(getattr(request.user, 'profile', None), 'escola', None),
        titulo=f"{prefixo} {original.titulo}"[:255],
        disciplina=original.disciplina,
        nivel=original.nivel,
        modelo_ia=original.modelo_ia,
        prompts_ia=original.prompts_ia,
        categoria=original.categoria,
        bncc=original.bncc,
        bncc_computacao=original.bncc_computacao,
        metodologia=original.metodologia,
        duracao=original.duracao,
        recursos=original.recursos,
        experiencia=original.experiencia,
        resultados=original.resultados,
        arquivo=original.arquivo if is_own else None,
        exibir_autor=original.exibir_autor if is_own else False,
        link_material=original.link_material,
        status='Rascunho',
        producao_base=original,
    )

    return Response({
        'id': nova.id,
        'titulo': nova.titulo,
        'status': nova.status,
        'adapted': not is_own,
        'message': (
            'Produção duplicada como rascunho com sucesso.'
            if is_own
            else 'Prática adaptada para sua turma! Edite o rascunho para personalizar.'
        ),
    }, status=201)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_get_production_details(request, pk):
    try:
        p = Producao.objects.get(id=pk)

        is_dono = p.user == request.user
        is_admin = request.user.is_superuser
        is_aprovado = p.status in ['Aprovado', 'Concluído']
        is_revisor_desta_pratica = p.avaliacoes.filter(revisor=request.user).exists()
        
        minha_disciplina = request.user.profile.disciplina if hasattr(request.user, 'profile') else 'Outra'
        is_potencial_revisor = (p.status == 'Em revisão' and p.disciplina == minha_disciplina and not is_dono)

        if not (is_dono or is_admin or is_aprovado or is_revisor_desta_pratica or is_potencial_revisor):
            return Response({'erro': 'Acesso negado. Esta produção é privada ou ainda está em avaliação.'}, status=403)
        
        arquivo_url = request.build_absolute_uri(p.arquivo.url) if p.arquivo else None

        avaliacoes = p.avaliacoes.all().order_by('data_avaliacao')
        avaliacoes_detalhadas = []
        
        for i, aval in enumerate(avaliacoes):
            raw_feedback = aval.feedback_revisao or ""
            pontos_fortes = ""
            pontos_melhoria = ""
            
            if "SUGESTÕES DE MELHORIA:" in raw_feedback:
                parts = raw_feedback.split("SUGESTÕES DE MELHORIA:")
                pontos_fortes = parts[0].replace("PONTOS FORTES:", "").strip()
                pontos_melhoria = parts[1].strip()
            else:
                pontos_fortes = raw_feedback
                
            avaliacoes_detalhadas.append({
                'ordem': i + 1,
                'revisor_id': aval.revisor.id if aval.revisor else None,
                'aprovado': aval.aprovado,
                'pontos_fortes': pontos_fortes,
                'pontos_melhoria': pontos_melhoria,
                'data': aval.data_avaliacao.strftime('%d/%m/%Y') if aval.data_avaliacao else '',
                'notas': {
                    'coerencia': aval.nota_coerencia,
                    'qualidade': aval.nota_qualidade,
                    'metodologia': aval.nota_metodologia,
                    'avaliacao': aval.nota_avaliacao,
                    'inclusao': aval.nota_inclusao,
                    'inovacao': aval.nota_inovacao
                }
            })

        ultima_avaliacao = avaliacoes.last()
        feedback_texto = ultima_avaliacao.feedback_revisao if ultima_avaliacao else None

        lista_recursos = [r.strip() for r in p.recursos.split(',')] if p.recursos else []

        dados_referencia = None
        if p.producao_base:
            autor_exibicao_original = p.producao_base.get_nome_autor_exibicao()
            
            dados_referencia = {
                'id': p.producao_base.id,
                'titulo': p.producao_base.titulo,
                'autor': autor_exibicao_original
            }

        total_aprovacoes = avaliacoes.filter(aprovado=True).count()

        avaliacoes_filtradas = []
        if is_admin:
            avaliacoes_filtradas = avaliacoes_detalhadas
        elif is_dono:
            # Blindagem duplo-cego: nunca expõe revisor_id ao autor (nem no JSON)
            avaliacoes_filtradas = [
                {k: v for k, v in a.items() if k != 'revisor_id'}
                for a in avaliacoes_detalhadas
            ]
        elif is_revisor_desta_pratica:
            # Revisor vê apenas o próprio parecer (nunca o de outros revisores)
            avaliacoes_filtradas = [
                {k: v for k, v in a.items() if k != 'revisor_id'}
                for a in avaliacoes_detalhadas
                if a['revisor_id'] == request.user.id
            ]

        notas = avaliacoes_filtradas[-1]['notas'] if avaliacoes_filtradas else None

        # Só envia o nome do autor se a prática estiver APROVADA, exibir_autor=True, não anonimizada e fora do limbo
        nome_autor_final = p.get_nome_autor_exibicao()
        mostrar_autor = bool(nome_autor_final)
        exibir_autor_resp = bool(p.exibir_autor) if is_dono else mostrar_autor

        data = {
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
            'recursos': lista_recursos,
            'experiencia': p.experiencia,
            'resultados': p.resultados,
            'arquivo': arquivo_url,
            'link_material': p.link_material,
            'data': p.data_criacao.strftime('%d/%m/%Y'),
            'status': p.status,
            
            # --- LÓGICA DE AUTORIA ESTRITA ---
            'autor': nome_autor_final,
            'exibir_autor': exibir_autor_resp,
            'anonimo': not exibir_autor_resp,
            
            'is_dono': is_dono,
            'is_admin': is_admin,
            'is_revisor': is_revisor_desta_pratica,

            'revisao_realizada': len(avaliacoes_filtradas) > 0,
            'avaliacoes_detalhadas': avaliacoes_filtradas,
            'feedback_texto': feedback_texto if (is_dono or is_admin) else None,
            'notas': notas,
            'total_avaliacoes': avaliacoes.count(),
            'total_aprovacoes': total_aprovacoes,
            'aprovacoes_necessarias': max(1, ConfiguracaoXP.objects.get_or_create(pk=1)[0].min_aprovacoes_revisao),

            'likes': p.curtidas.count(),
            'liked_by_me': p.curtidas.filter(user=request.user).exists(),
            'favorites_count': p.favoritos.count(),
            'favorited_by_me': p.favoritos.filter(user=request.user).exists(),

            'is_aprovado': is_aprovado,
            'producao_base': dados_referencia
        }
        return Response(data)
        
    except Producao.DoesNotExist:
        return Response({'erro': 'Produção não encontrada'}, status=404)


@api_view(['PUT'])
@permission_classes([IsAuthenticated])
def api_update_production(request, pk):
    try:
        p = Producao.objects.get(id=pk, user=request.user)
        
        if p.status not in ['Correção solicitada', 'Rascunho']:
            return Response({'erro': 'Esta produção não pode ser editada no momento.'}, status=403)

        data = request.data
        p.titulo = data.get('titulo', p.titulo)
        p.disciplina = data.get('disciplina', p.disciplina)
        p.nivel = data.get('nivel_ensino', p.nivel)
        p.modelo_ia = data.get('modelo_ia', p.modelo_ia)
        p.prompts_ia = data.get('prompts_ia', p.prompts_ia)
        p.categoria = data.get('categoria', p.categoria)
        p.bncc = data.get('bncc', p.bncc)
        p.bncc_computacao = data.get('bncc_computacao', p.bncc_computacao)
        p.metodologia = data.get('metodologia', p.metodologia)
        p.duracao = data.get('duracao', p.duracao)
        p.experiencia = data.get('experiencia', p.experiencia)
        p.resultados = data.get('resultados', p.resultados)
        p.link_material = data.get('link_material', p.link_material)

        if 'anonimo' in data:
            anonimo_val = data.get('anonimo')
            is_anonimo = str(anonimo_val).strip().lower() in ['true', '1', 't', 'y', 'yes']
            p.exibir_autor = not is_anonimo
        elif 'exibir_autor' in data:
            exibir_autor_val = data.get('exibir_autor')
            p.exibir_autor = str(exibir_autor_val).strip().lower() in ['true', '1', 't', 'y', 'yes']

        if 'recursos' in data:
            recursos_input = data.getlist('recursos') if hasattr(data, 'getlist') else data.get('recursos')
            if isinstance(recursos_input, list):
                p.recursos = ", ".join(r.strip() for r in recursos_input if str(r).strip())
            else:
                p.recursos = str(recursos_input or '').strip()

        remover_arquivo_val = data.get('remover_arquivo')
        if str(remover_arquivo_val).strip().lower() in ['true', '1', 't', 'y', 'yes', 'on']:
            p.arquivo = ''

        novo_arquivo = request.FILES.get('arquivo')
        if novo_arquivo:
            # Validar upload de arquivo (MIME type, magic bytes, tamanho)
            is_valid, error = validate_file_upload(novo_arquivo, 'arquivo')
            if not is_valid:
                return Response({'erro': error}, status=400)
            p.arquivo = novo_arquivo

        is_draft_val = data.get('is_draft')
        is_draft = str(is_draft_val).strip().lower() in ['true', '1', 't', 'y', 'yes', 'on']

        if is_draft:
            p.status = 'Correção solicitada' if p.status == 'Correção solicitada' else 'Rascunho'
        else:
            p.status = 'Em revisão'
            p.avaliacoes.all().delete()
            
        p.save()
        
        return Response({'mensagem': 'Produção atualizada com sucesso!'})

    except Producao.DoesNotExist:
        return Response({'erro': 'Produção não encontrada.'}, status=404)
    except Exception as e:
        return Response({'erro': 'Erro interno ao atualizar.'}, status=500)


@api_view(['PUT'])
@permission_classes([IsAuthenticated])
def api_toggle_author_visibility(request, pk):
    """Permite que apenas o dono da prática ligue/desligue seu nome após aprovada"""
    try:
        p = Producao.objects.get(id=pk, user=request.user)
        p.exibir_autor = not p.exibir_autor
        p.save()
        
        status_msg = "visível" if p.exibir_autor else "oculto"
        nome_autor = (p.user.get_full_name() or p.user.first_name or p.user.username) if p.exibir_autor else None
        
        return Response({
            'mensagem': f'Seu nome agora está {status_msg} na comunidade.',
            'exibir_autor': p.exibir_autor,
            'anonimo': not p.exibir_autor,
            'autor': nome_autor
        })
    except Producao.DoesNotExist:
        return Response({'erro': 'Acesso negado ou prática não encontrada.'}, status=404)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_toggle_like_production(request, pk):
    """Curte ou descurte uma produção aprovada na comunidade."""
    try:
        producao = Producao.objects.get(id=pk, status__in=APPROVED_STATUSES)
    except Producao.DoesNotExist:
        return Response({'erro': 'Produção aprovada não encontrada.'}, status=404)

    existing = CurtidaProducao.objects.filter(user=request.user, producao=producao)
    if existing.exists():
        existing.delete()
        liked = False
    else:
        CurtidaProducao.objects.create(user=request.user, producao=producao)
        liked = True

    return Response({
        'liked': liked,
        'likes_count': producao.curtidas.count(),
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_toggle_favorite_production(request, pk):
    """Salva ou remove uma produção aprovada da coleção 'Salvas para minha aula'."""
    try:
        producao = Producao.objects.get(id=pk, status__in=APPROVED_STATUSES)
    except Producao.DoesNotExist:
        return Response({'erro': 'Produção aprovada não encontrada.'}, status=404)

    existing = FavoritoProducao.objects.filter(user=request.user, producao=producao)
    if existing.exists():
        existing.delete()
        favorited = False
    else:
        FavoritoProducao.objects.create(user=request.user, producao=producao)
        favorited = True

    return Response({
        'favorited': favorited,
        'favorites_count': producao.favoritos.count(),
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_list_public_feed(request):
    """
    Feed da Comunidade com filtros combinados (busca textual, disciplina, nível,
    BNCC, ferramenta de IA, categoria, apenas favoritos), ordenação e paginação real.
    Mantém compatibilidade retornando lista simples se `paginated=1`/`page` não for informado.
    """
    base_qs = (
        Producao.objects.filter(status__in=APPROVED_STATUSES)
        .select_related('producao_base', 'user', 'user__profile')
        .annotate(
            likes_count=Count('curtidas', distinct=True),
            favorites_count_ann=Count('favoritos', distinct=True),
        )
    )

    # Filtros disponíveis no acervo completo (para popular selects no frontend)
    quer_paginado = (
        request.GET.get('paginated') in ('1', 'true', 'True')
        or 'page' in request.GET
    )

    qs = base_qs
    busca = (request.GET.get('q') or request.GET.get('search') or '').strip()
    disciplina = (request.GET.get('disciplina') or '').strip()
    nivel = (request.GET.get('nivel') or '').strip()
    bncc = (request.GET.get('bncc') or '').strip()
    ia = (request.GET.get('ia') or request.GET.get('modelo_ia') or '').strip()
    categoria = (request.GET.get('categoria') or '').strip()
    only_favorites = request.GET.get('only_favorites') in ('1', 'true', 'True')
    order = (request.GET.get('order') or 'populares').strip().lower()

    liked_ids = set(
        CurtidaProducao.objects.filter(user=request.user).values_list('producao_id', flat=True)
    )
    fav_ids = set(
        FavoritoProducao.objects.filter(user=request.user).values_list('producao_id', flat=True)
    )

    if busca:
        qs = qs.filter(
            Q(titulo__icontains=busca)
            | Q(disciplina__icontains=busca)
            | Q(categoria__icontains=busca)
            | Q(bncc__icontains=busca)
            | Q(bncc_computacao__icontains=busca)
            | Q(modelo_ia__icontains=busca)
            | Q(metodologia__icontains=busca)
            | Q(experiencia__icontains=busca)
            | Q(resultados__icontains=busca)
        )
    if disciplina:
        qs = qs.filter(disciplina__iexact=disciplina)
    if nivel:
        qs = qs.filter(nivel__icontains=nivel)
    if bncc:
        qs = qs.filter(Q(bncc__icontains=bncc) | Q(bncc_computacao__icontains=bncc))
    if ia:
        qs = qs.filter(modelo_ia__icontains=ia)
    if categoria:
        qs = qs.filter(categoria__iexact=categoria)
    if only_favorites:
        qs = qs.filter(id__in=fav_ids)

    if order == 'recentes':
        qs = qs.order_by('-data_criacao', '-id')
    elif order == 'salvas':
        qs = qs.order_by('-favorites_count_ann', '-likes_count', '-data_criacao', '-id')
    elif order == 'titulo':
        qs = qs.order_by('titulo', '-data_criacao', '-id')
    else:
        # Padrão ('populares'): mais curtidas -> mais salvas -> mais recentes
        qs = qs.order_by('-likes_count', '-favorites_count_ann', '-data_criacao', '-id')

    if not quer_paginado:
        serializer = ProducaoFeedItemSerializer(
            qs,
            many=True,
            context={'request': request, 'liked_ids': liked_ids, 'fav_ids': fav_ids},
        )
        return Response(serializer.data)

    try:
        page = max(1, int(request.GET.get('page', 1)))
    except (ValueError, TypeError):
        page = 1
    try:
        page_size = min(48, max(1, int(request.GET.get('page_size', 12))))
    except (ValueError, TypeError):
        page_size = 12

    total_count = qs.count()
    total_pages = max(1, (total_count + page_size - 1) // page_size)
    if page > total_pages:
        page = total_pages

    offset = (page - 1) * page_size
    page_items = list(qs[offset : offset + page_size])

    serializer = ProducaoFeedItemSerializer(
        page_items,
        many=True,
        context={'request': request, 'liked_ids': liked_ids, 'fav_ids': fav_ids},
    )

    # Opções distintas para filtros (queries leves indexadas)
    approved_all = Producao.objects.filter(status__in=APPROVED_STATUSES)
    disciplinas_opts = sorted({d for d in approved_all.values_list('disciplina', flat=True) if d})
    niveis_opts = sorted({n for n in approved_all.values_list('nivel', flat=True) if n})
    ias_opts = sorted({m for m in approved_all.values_list('modelo_ia', flat=True) if m})
    categorias_opts = sorted({c for c in approved_all.values_list('categoria', flat=True) if c})

    return Response({
        'results': serializer.data,
        'count': total_count,
        'page': page,
        'page_size': page_size,
        'total_pages': total_pages,
        'favorites_total': len(fav_ids),
        'available_filters': {
            'disciplinas': disciplinas_opts,
            'niveis': niveis_opts,
            'modelos_ia': ias_opts,
            'categorias': categorias_opts,
        },
    })


class AutoCatalogAIView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AICatalogThrottle]

    def post(self, request):
        raw_text = request.data.get('texto', '') or request.data.get('raw_text', '')
        
        if not raw_text or not str(raw_text).strip():
            return Response(
                {'erro': 'Por favor, informe um rascunho ou descrição da aula.'},
                status=400
            )

        try:
            provider = get_llm_provider()
            cataloged_data = provider.catalog_production(str(raw_text))
            return Response(cataloged_data, status=200)
            
        except Exception as e:
            print("\n❌ ERRO NA AUTO-CATALOGAÇÃO COM IA:")
            traceback.print_exc()
            print("=" * 50 + "\n")
            
            return Response(
                {'erro': f'Falha no processamento da IA: {str(e)}'},
                status=500
            )


def extrair_bloco_markdown(etapa: str, materia: str, termo_busca: str) -> str:
    """
    Lê o arquivo Markdown fatiado e retorna apenas a seção relevante para economizar tokens.
    """
    if not etapa or not materia:
        return ""

    caminho = os.path.join(settings.BASE_DIR, 'bncc_fatiada', str(etapa).lower(), f"{str(materia).lower()}.md")

    try:
        with open(caminho, 'r', encoding='utf-8') as f:
            conteudo = f.read()
    except FileNotFoundError:
        return ""

    secoes = re.split(r'(?=\n#{2,4} )', conteudo)
    termo = str(termo_busca).upper() if termo_busca else ""

    blocos_relevantes = [secao for secao in secoes if termo in secao.upper()]

    if blocos_relevantes:
        return "".join(blocos_relevantes)[:4000]

    return conteudo[:4000]


def gerar_plano_aula_ia(prompt_livre: str, contexto_bncc: str = "") -> dict:
    """
    Gera plano de aula usando o provedor LLM configurado (Local/UnB/Gemini).
    Retorna JSON estruturado validado (backend-driven UI).

    Novo contrato de saída:
    {
        "titulo": str,
        "nivel": str,
        "categoria": str,
        "bncc": [{"codigo": str, "descricao": str}],
        "bncc_computacao": [{"codigo": str, "descricao": str}],
        "metodologia": str,
        "duracao": str,
        "recursos": [str],
        "passo_a_passo": [str],      # Substitui relato_experiencia
        "avaliacao": str,
        "prompts_ia": str
    }
    """
    try:
        provider = get_llm_provider()
        return provider.catalog_production(prompt_livre, contexto_bncc)
    except Exception as e:
        print(f"\n❌ Erro no provedor LLM ({type(provider).__name__}): {e}")
        # Fallback gracioso - estrutura esperada pelo frontend
        return {
            "titulo": "Plano de Aula (Erro na IA)",
            "nivel": "Fundamental 2",
            "categoria": "Plano de Aula",
            "bncc": [],
            "bncc_computacao": [],
            "metodologia": "A definir pelo professor",
            "duracao": "1 aula de 50 min",
            "recursos": [],
            "passo_a_passo": [
                "A IA não pôde gerar o plano completo.",
                "Revise o tema e tente novamente.",
                "Estruture manualmente sua aula."
            ],
            "avaliacao": "A definir pelo professor",
            "prompts_ia": prompt_livre,
            "modelo_ia": "IA DA UNB",
            "_error": str(e)
        }


class GeradorPlanoAulaView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AIPlannerThrottle]

    def post(self, request):
        prompt_livre = request.data.get('prompt', '')
        etapa_ui = request.data.get('etapa')
        materia_ui = request.data.get('materia')
        ano_ui = request.data.get('ano')

        if not prompt_livre:
            return Response({'erro': 'O prompt de busca não pode estar vazio.'}, status=400)

        # 1. Filtros UI assumem precedência
        if etapa_ui and materia_ui and ano_ui:
            etapa_final, materia_final, ano_final = etapa_ui, materia_ui, ano_ui

        # 2. Agente Classificador (Roteamento) - usa modelo do settings
        else:
            system_classificador = (
                "Você é um roteador educacional. Analise o tema e devolva APENAS "
                "um JSON válido com a etapa, materia e ano escolar mais adequados segundo a BNCC. "
                "Exemplo: {\"etapa\": \"fundamental\", \"materia\": \"historia\", \"ano\": \"6º ANO\"}"
            )

            # Usa o provedor LLM configurado para classificação também
            try:
                from ..services.llm import get_llm_provider
                provider = get_llm_provider()
                # Chamada simples para classificação
                response = provider.client.chat.completions.create(
                    model=provider.model_name,
                    messages=[
                        {"role": "system", "content": system_classificador},
                        {"role": "user", "content": prompt_livre}
                    ],
                    temperature=0.1,
                    response_format={"type": "json_object"},
                )
                conteudo_json = response.choices[0].message.content
                conteudo_json = re.sub(r'```json|```', '', conteudo_json).strip()
                classificacao = json.loads(conteudo_json)

                etapa_final = classificacao.get('etapa', 'fundamental')
                materia_final = classificacao.get('materia', 'geral')
                ano_final = classificacao.get('ano', '')
            except Exception as e:
                print(f"❌ Erro no Agente Classificador: {e}")
                etapa_final, materia_final, ano_final = "fundamental", "geral", ""

        # 3. Extração do contexto específico baseado na Rota
        contexto_bncc = extrair_bloco_markdown(etapa_final, materia_final, ano_final)

        # 4. Aciona o Agente Gerador Principal (usa provedor configurado)
        plano_aula_dit = gerar_plano_aula_ia(prompt_livre, contexto_bncc)

        return Response({
            'plano_aula': plano_aula_dit,
            'filtros_utilizados': {
                'etapa': etapa_final,
                'materia': materia_final,
                'ano': ano_final
            }
        }, status=200)


class ExportProducaoPDFView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        try:
            producao = Producao.objects.get(pk=pk)
        except Producao.DoesNotExist:
            return HttpResponse("Produção não encontrada.", status=404)

        try:
            docente_param = request.GET.get('docente', '').strip()
            
            autor_nome = docente_param or getattr(producao, 'autor', None)
            if not autor_nome and hasattr(producao, 'user') and producao.user:
                autor_nome = producao.user.first_name or producao.user.username
            
            recursos_raw = getattr(producao, 'recursos', '-')
            recursos_str = (
                ", ".join(recursos_raw)
                if isinstance(recursos_raw, list)
                else str(recursos_raw or '-')
            )

            pdf_bytes = render_producao_pdf(
                producao=producao,
                docente=autor_nome or 'Não informado',
                nivel_ensino=getattr(producao, 'nivel_ensino', None) or getattr(producao, 'nivel', '-'),
                relato=getattr(producao, 'experiencia', None) or getattr(producao, 'relato', 'Não informado.'),
                recursos_str=recursos_str,
            )

            response = HttpResponse(pdf_bytes, content_type='application/pdf')
            response['Content-Disposition'] = f'attachment; filename="plano_de_aula_{pk}_IFB.pdf"'
            return response

        except Exception as e:
            print("\n❌ ERRO NA GERAÇÃO DO PDF:")
            traceback.print_exc()
            return HttpResponse(f"Erro ao gerar PDF: {str(e)}", status=500)

