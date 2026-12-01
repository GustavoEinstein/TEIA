"""
Serviço de Analytics do Dashboard de Impacto Pedagógico (T.E.I.A • UnB).

Calcula indicadores agregados (100% anonimizados — sem PII, em conformidade com a LGPD)
para relatórios institucionais de extensão, GDF/SEEDF, CNPq/FAPDF e artigos acadêmicos.
Totalmente otimizado para SQLite3 (evita funções específicas de PostgreSQL).
"""

import csv
import io
import re
from collections import Counter, defaultdict
from datetime import timedelta

from django.contrib.auth.models import User
from django.db.models import Avg, Count, Q
from django.utils import timezone

from ..models import (
    Avaliacao,
    Comentario,
    CurtidaProducao,
    FavoritoProducao,
    Producao,
    Profile,
    Topico,
)
from .lgpd import APPROVED_STATUSES

BNCC_CODE_REGEX = re.compile(
    r'\b(?:EF\d{2}[A-Z]{2}\d{2}|EM\d{2}[A-Z]{2,3}\d{3}|EI\d{2}[A-Z]{2}\d{2})\b'
)

PERIOD_DAYS_MAP = {
    '30d': 30,
    '90d': 90,
    '180d': 180,
    '365d': 365,
    'all': None,
}

PERIOD_LABELS = {
    '30d': 'Últimos 30 dias',
    '90d': 'Últimos 90 dias',
    '180d': 'Últimos 6 meses',
    '365d': 'Últimos 12 meses',
    'all': 'Todo o histórico',
}

MONTH_NAMES_PT = [
    '', 'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
    'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
]


def _normalize_label(val, default='Não informado'):
    text = (val or '').strip()
    return text if text else default


def _build_month_keys(now, months_back=6):
    """Retorna lista ordenada de tuplas (year, month) dos últimos N meses incluindo o atual."""
    keys = []
    year, month = now.year, now.month
    for _ in range(months_back):
        keys.append((year, month))
        month -= 1
        if month == 0:
            month = 12
            year -= 1
    keys.reverse()
    return keys


def build_pedagogical_impact_data(period='all'):
    """Compila todos os indicadores agregados de impacto pedagógico (sem PII)."""
    period_key = period if period in PERIOD_DAYS_MAP else 'all'
    days = PERIOD_DAYS_MAP[period_key]
    now = timezone.now()
    cutoff = (now - timedelta(days=days)) if days is not None else None

    # Querysets base
    prods_qs = Producao.objects.all()
    avals_qs = Avaliacao.objects.all()
    users_qs = User.objects.select_related('profile').filter(
        profile__status_conta='Aprovado',
        profile__in_deletion_limbo=False,
        profile__is_frozen=False,
    )
    topicos_qs = Topico.objects.all()
    comentarios_qs = Comentario.objects.all()
    curtidas_qs = CurtidaProducao.objects.all()
    favoritos_qs = FavoritoProducao.objects.all()

    if cutoff is not None:
        prods_qs = prods_qs.filter(data_criacao__gte=cutoff)
        avals_qs = avals_qs.filter(data_avaliacao__gte=cutoff)
        users_qs = users_qs.filter(date_joined__gte=cutoff)
        topicos_qs = topicos_qs.filter(data_criacao__gte=cutoff)
        comentarios_qs = comentarios_qs.filter(data_criacao__gte=cutoff)
        curtidas_qs = curtidas_qs.filter(criado_em__gte=cutoff)
        favoritos_qs = favoritos_qs.filter(criado_em__gte=cutoff)

    # 1. KPIs PRINCIPAIS
    total_producoes = prods_qs.count()
    producoes_aprovadas_qs = prods_qs.filter(status__in=APPROVED_STATUSES)
    total_aprovadas = producoes_aprovadas_qs.count()
    total_em_revisao = prods_qs.filter(status='Em revisão').count()
    total_correcao = prods_qs.filter(status='Correção solicitada').count()
    total_rascunhos = prods_qs.filter(status='Rascunho').count()
    total_releituras = prods_qs.filter(producao_base__isnull=False).count()

    # Taxa de aprovação sobre produções finalizadas (aprovadas + correção solicitada)
    decididas = total_aprovadas + total_correcao
    taxa_aprovacao = round((total_aprovadas / decididas) * 100, 1) if decididas > 0 else 0.0
    taxa_reuso = round((total_releituras / total_producoes) * 100, 1) if total_producoes > 0 else 0.0

    total_docentes_ativos = users_qs.count()
    escolas_validas = set()
    for esc in users_qs.values_list('profile__escola', flat=True):
        esc_clean = (esc or '').strip()
        if esc_clean and esc_clean.lower() not in ('escola não informada', 'não informada', 'nenhuma', '-'):
            escolas_validas.add(esc_clean)
    for esc in prods_qs.values_list('escola', flat=True):
        esc_clean = (esc or '').strip()
        if esc_clean and esc_clean.lower() not in ('escola não informada', 'não informada', 'nenhuma', '-'):
            escolas_validas.add(esc_clean)

    total_escolas_atendidas = len(escolas_validas)
    total_avaliacoes = avals_qs.count()
    total_curtidas = curtidas_qs.count()
    total_favoritos = favoritos_qs.count()
    total_topicos = topicos_qs.count()
    total_comentarios = comentarios_qs.count()

    # 2. QUALIDADE PEDAGÓGICA (6 DIMENSÕES DO DUPLO-CEGO)
    avals_medias = avals_qs.aggregate(
        coerencia=Avg('nota_coerencia'),
        qualidade=Avg('nota_qualidade'),
        metodologia=Avg('nota_metodologia'),
        avaliacao=Avg('nota_avaliacao'),
        inclusao=Avg('nota_inclusao'),
        inovacao=Avg('nota_inovacao'),
    )
    dimensoes_meta = [
        ('coerencia', 'Coerência Pedagógica'),
        ('qualidade', 'Qualidade do Prompt'),
        ('metodologia', 'Metodologia Ativa'),
        ('avaliacao', 'Critérios de Avaliação'),
        ('inclusao', 'Inclusão e Acessibilidade'),
        ('inovacao', 'Inovação com IA'),
    ]
    qualidade_dimensoes = []
    soma_dim = 0.0
    count_dim = 0
    for key, label in dimensoes_meta:
        val = round(float(avals_medias.get(key) or 0.0), 2)
        qualidade_dimensoes.append({
            'chave': key,
            'label': label,
            'media': val,
            'percentual': min(100, round((val / 5.0) * 100, 1)) if val > 0 else 0,
        })
        if val > 0:
            soma_dim += val
            count_dim += 1
    media_qualidade_geral = round(soma_dim / count_dim, 2) if count_dim > 0 else 0.0

    # 3. EVOLUÇÃO MENSAL (6 ou 12 meses)
    months_window = 12 if period_key in ('365d', 'all') else 6
    month_keys = _build_month_keys(now, months_back=months_window)
    monthly_buckets = {
        ym: {'producoes': 0, 'aprovadas': 0, 'docentes': 0}
        for ym in month_keys
    }
    for dt, st in Producao.objects.values_list('data_criacao', 'status'):
        if not dt:
            continue
        local_dt = timezone.localtime(dt)
        ym = (local_dt.year, local_dt.month)
        if ym in monthly_buckets:
            monthly_buckets[ym]['producoes'] += 1
            if st in APPROVED_STATUSES:
                monthly_buckets[ym]['aprovadas'] += 1
    for dt in User.objects.filter(
        profile__status_conta='Aprovado',
        profile__in_deletion_limbo=False,
    ).values_list('date_joined', flat=True):
        if not dt:
            continue
        local_dt = timezone.localtime(dt)
        ym = (local_dt.year, local_dt.month)
        if ym in monthly_buckets:
            monthly_buckets[ym]['docentes'] += 1

    evolucao_mensal = [
        {
            'chave': f"{y}-{m:02d}",
            'label': f"{MONTH_NAMES_PT[m]}/{str(y)[-2:]}",
            'producoes': monthly_buckets[(y, m)]['producoes'],
            'aprovadas': monthly_buckets[(y, m)]['aprovadas'],
            'docentes': monthly_buckets[(y, m)]['docentes'],
        }
        for (y, m) in month_keys
    ]

    # 4. COBERTURA CURRICULAR (DISCIPLINAS, NÍVEIS E CÓDIGOS BNCC)
    disc_counts = defaultdict(lambda: {'total': 0, 'aprovadas': 0, 'em_revisao': 0})
    nivel_counter = Counter()
    ia_counter = Counter()
    categoria_counter = Counter()
    bncc_counter = Counter()
    escola_stats = defaultdict(lambda: {'docentes': 0, 'producoes': 0, 'aprovadas': 0})

    for prod in prods_qs.values(
        'disciplina', 'nivel', 'modelo_ia', 'categoria',
        'bncc', 'bncc_computacao', 'status', 'escola', 'user__profile__escola'
    ):
        d = _normalize_label(prod['disciplina'], 'Geral')
        disc_counts[d]['total'] += 1
        if prod['status'] in APPROVED_STATUSES:
            disc_counts[d]['aprovadas'] += 1
        elif prod['status'] == 'Em revisão':
            disc_counts[d]['em_revisao'] += 1

        nivel_counter[_normalize_label(prod['nivel'], 'Não informado')] += 1
        ia_counter[_normalize_label(prod['modelo_ia'], 'Não informado')] += 1
        categoria_counter[_normalize_label(prod['categoria'], 'Outros')] += 1

        texto_bncc = f"{prod.get('bncc') or ''} {prod.get('bncc_computacao') or ''}".upper()
        codigos_encontrados = set(BNCC_CODE_REGEX.findall(texto_bncc))
        for cod in codigos_encontrados:
            bncc_counter[cod] += 1

        esc = (prod.get('escola') or prod.get('user__profile__escola') or '').strip()
        if esc and esc.lower() not in ('escola não informada', 'não informada', 'nenhuma', '-'):
            escola_stats[esc]['producoes'] += 1
            if prod['status'] in APPROVED_STATUSES:
                escola_stats[esc]['aprovadas'] += 1

    for esc in users_qs.values_list('profile__escola', flat=True):
        esc_clean = (esc or '').strip()
        if esc_clean and esc_clean.lower() not in ('escola não informada', 'não informada', 'nenhuma', '-'):
            escola_stats[esc_clean]['docentes'] += 1

    por_disciplina = sorted(
        [
            {
                'disciplina': k,
                'total': v['total'],
                'aprovadas': v['aprovadas'],
                'em_revisao': v['em_revisao'],
            }
            for k, v in disc_counts.items()
        ],
        key=lambda x: (-x['total'], x['disciplina']),
    )[:12]

    por_nivel = [
        {
            'nivel': k,
            'total': v,
            'percentual': round((v / total_producoes) * 100, 1) if total_producoes > 0 else 0,
        }
        for k, v in nivel_counter.most_common(8)
    ]

    top_bncc = [
        {'codigo': cod, 'ocorrencias': cnt}
        for cod, cnt in bncc_counter.most_common(15)
    ]

    # 5. MAPA DE USO DE IA E CATEGORIAS
    por_modelo_ia = [
        {
            'modelo': k,
            'total': v,
            'percentual': round((v / total_producoes) * 100, 1) if total_producoes > 0 else 0,
        }
        for k, v in ia_counter.most_common(10)
    ]

    por_categoria = [
        {
            'categoria': k,
            'total': v,
            'percentual': round((v / total_producoes) * 100, 1) if total_producoes > 0 else 0,
        }
        for k, v in categoria_counter.most_common(10)
    ]

    # 6. ALCANCE POR ESCOLA (TOP 10)
    top_escolas = sorted(
        [
            {
                'escola': k,
                'docentes': v['docentes'],
                'producoes': v['producoes'],
                'aprovadas': v['aprovadas'],
            }
            for k, v in escola_stats.items()
        ],
        key=lambda x: (-x['aprovadas'], -x['producoes'], -x['docentes'], x['escola']),
    )[:10]

    # 7. SAÚDE DA REVISÃO DUPLO-CEGO (TEMPO MÉDIO E GARGALOS)
    tempos_horas = []
    prods_com_aval = (
        prods_qs.filter(avaliacoes__isnull=False)
        .prefetch_related('avaliacoes')
        .distinct()
    )
    for prod in prods_com_aval:
        primeira_aval = prod.avaliacoes.order_by('data_avaliacao').first()
        if primeira_aval and primeira_aval.data_avaliacao and prod.data_criacao:
            diff_h = (primeira_aval.data_avaliacao - prod.data_criacao).total_seconds() / 3600.0
            if diff_h >= 0:
                tempos_horas.append(diff_h)

    tempo_medio_revisao_horas = (
        round(sum(tempos_horas) / len(tempos_horas), 1) if tempos_horas else 0.0
    )

    gargalos_revisao = sorted(
        [
            {'disciplina': k, 'pendentes': v['em_revisao']}
            for k, v in disc_counts.items()
            if v['em_revisao'] > 0
        ],
        key=lambda x: (-x['pendentes'], x['disciplina']),
    )[:8]

    return {
        'gerado_em': now.isoformat(),
        'periodo': period_key,
        'periodo_label': PERIOD_LABELS[period_key],
        'kpis': {
            'escolas_atendidas': total_escolas_atendidas,
            'docentes_ativos': total_docentes_ativos,
            'total_producoes': total_producoes,
            'producoes_aprovadas': total_aprovadas,
            'producoes_em_revisao': total_em_revisao,
            'producoes_correcao': total_correcao,
            'producoes_rascunho': total_rascunhos,
            'taxa_aprovacao': taxa_aprovacao,
            'total_releituras': total_releituras,
            'taxa_reuso': taxa_reuso,
            'total_avaliacoes': total_avaliacoes,
            'media_qualidade_geral': media_qualidade_geral,
            'total_curtidas': total_curtidas,
            'total_favoritos': total_favoritos,
            'total_topicos_forum': total_topicos,
            'total_comentarios_forum': total_comentarios,
            'total_codigos_bncc_unicos': len(bncc_counter),
        },
        'qualidade_dimensoes': qualidade_dimensoes,
        'evolucao_mensal': evolucao_mensal,
        'por_disciplina': por_disciplina,
        'por_nivel': por_nivel,
        'top_bncc': top_bncc,
        'por_modelo_ia': por_modelo_ia,
        'por_categoria': por_categoria,
        'top_escolas': top_escolas,
        'saude_revisao': {
            'tempo_medio_horas': tempo_medio_revisao_horas,
            'tempo_medio_dias': round(tempo_medio_revisao_horas / 24.0, 1) if tempo_medio_revisao_horas else 0.0,
            'fila_atual': total_em_revisao,
            'gargalos_por_disciplina': gargalos_revisao,
        },
    }


def generate_impact_csv_bytes(data):
    """Gera CSV UTF-8 (com BOM para Excel) 100% anonimizado (zero PII) para pesquisa."""
    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=';')

    writer.writerow(['RELATORIO DE IMPACTO PEDAGOGICO - T.E.I.A / UnB (DADOS AGREGADOS ANONIMIZADOS - LGPD)'])
    writer.writerow(['Periodo', data['periodo_label']])
    writer.writerow(['Gerado em', data['gerado_em']])
    writer.writerow([])

    writer.writerow(['SECAO 1: INDICADORES GERAIS (KPIs)'])
    writer.writerow(['Indicador', 'Valor'])
    kpis = data['kpis']
    kpi_rows = [
        ('Escolas atendidas', kpis['escolas_atendidas']),
        ('Docentes ativos aprovados', kpis['docentes_ativos']),
        ('Total de producoes catalogadas', kpis['total_producoes']),
        ('Producoes aprovadas na comunidade', kpis['producoes_aprovadas']),
        ('Producoes em revisao duplo-cego', kpis['producoes_em_revisao']),
        ('Taxa de aprovacao (%)', kpis['taxa_aprovacao']),
        ('Releituras / Adaptacoes (Reuso pedagogico)', kpis['total_releituras']),
        ('Taxa de reuso pedagogico (%)', kpis['taxa_reuso']),
        ('Avaliacoes duplo-cego concluidas', kpis['total_avaliacoes']),
        ('Media geral de qualidade pedagogica (0-5)', kpis['media_qualidade_geral']),
        ('Curtidas na comunidade', kpis['total_curtidas']),
        ('Praticas salvas para aula (Favoritos)', kpis['total_favoritos']),
        ('Topicos no Forum', kpis['total_topicos_forum']),
        ('Comentarios no Forum', kpis['total_comentarios_forum']),
        ('Codigos BNCC unicos trabalhados', kpis['total_codigos_bncc_unicos']),
        ('Tempo medio ate 1a revisao (horas)', data['saude_revisao']['tempo_medio_horas']),
    ]
    for label, val in kpi_rows:
        writer.writerow([label, val])

    writer.writerow([])
    writer.writerow(['SECAO 2: QUALIDADE PEDAGOGICA (6 DIMENSOES DUPLO-CEGO)'])
    writer.writerow(['Dimensao', 'Nota Media (0-5)', 'Percentual (%)'])
    for d in data['qualidade_dimensoes']:
        writer.writerow([d['label'], d['media'], d['percentual']])

    writer.writerow([])
    writer.writerow(['SECAO 3: EVOLUCAO MENSAL'])
    writer.writerow(['Mes', 'Novas Producoes', 'Aprovadas', 'Novos Docentes'])
    for m in data['evolucao_mensal']:
        writer.writerow([m['label'], m['producoes'], m['aprovadas'], m['docentes']])

    writer.writerow([])
    writer.writerow(['SECAO 4: DISTRIBUICAO POR DISCIPLINA'])
    writer.writerow(['Disciplina', 'Total', 'Aprovadas', 'Em Revisao'])
    for item in data['por_disciplina']:
        writer.writerow([item['disciplina'], item['total'], item['aprovadas'], item['em_revisao']])

    writer.writerow([])
    writer.writerow(['SECAO 5: CODIGOS BNCC MAIS TRABALHADOS'])
    writer.writerow(['Codigo BNCC', 'Ocorrencias'])
    for item in data['top_bncc']:
        writer.writerow([item['codigo'], item['ocorrencias']])

    writer.writerow([])
    writer.writerow(['SECAO 6: MODELOS DE IA MAIS UTILIZADOS'])
    writer.writerow(['Modelo / Ferramenta de IA', 'Total', 'Percentual (%)'])
    for item in data['por_modelo_ia']:
        writer.writerow([item['modelo'], item['total'], item['percentual']])

    writer.writerow([])
    writer.writerow(['SECAO 7: ALCANCE POR ESCOLA (TOP 10)'])
    writer.writerow(['Escola', 'Docentes Ativos', 'Total Producoes', 'Producoes Aprovadas'])
    for item in data['top_escolas']:
        writer.writerow([item['escola'], item['docentes'], item['producoes'], item['aprovadas']])

    return buffer.getvalue().encode('utf-8-sig')
