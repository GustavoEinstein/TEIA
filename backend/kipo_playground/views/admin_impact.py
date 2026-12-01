"""Views do domínio: Dashboard de Impacto Pedagógico (Exclusivo Master / Coordenação UnB)."""

from django.http import HttpResponse
from django.template.loader import render_to_string
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from weasyprint import HTML

from ..services.impact_analytics import (
    build_pedagogical_impact_data,
    generate_impact_csv_bytes,
)


def _require_master(request):
    if not (request.user and request.user.is_authenticated and request.user.is_superuser):
        return Response(
            {'erro': 'Acesso restrito ao Administrador Master / Coordenação.'},
            status=403,
        )
    return None


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_admin_impact_overview(request):
    """Retorna indicadores agregados e anonimizados do Dashboard de Impacto Pedagógico."""
    denied = _require_master(request)
    if denied:
        return denied

    period = request.GET.get('period', 'all')
    data = build_pedagogical_impact_data(period=period)
    return Response(data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_admin_impact_export_csv(request):
    """Exporta CSV UTF-8 (com BOM para Excel) 100% anonimizado para artigos e relatórios."""
    denied = _require_master(request)
    if denied:
        return denied

    period = request.GET.get('period', 'all')
    data = build_pedagogical_impact_data(period=period)
    csv_bytes = generate_impact_csv_bytes(data)

    stamp = timezone.localtime(timezone.now()).strftime('%Y%m%d_%H%M')
    filename = f"relatorio_impacto_teia_{period}_{stamp}.csv"

    response = HttpResponse(csv_bytes, content_type='text/csv; charset=utf-8')
    response['Content-Disposition'] = f'attachment; filename="{filename}"'
    return response


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_admin_impact_export_pdf(request):
    """Gera Relatório Institucional de Impacto Pedagógico em PDF (WeasyPrint) pronto para UnB/GDF."""
    denied = _require_master(request)
    if denied:
        return denied

    period = request.GET.get('period', 'all')
    data = build_pedagogical_impact_data(period=period)
    gerado_fmt = timezone.localtime(timezone.now()).strftime('%d/%m/%Y às %H:%M')

    html_string = render_to_string(
        'relatorio_impacto_pedagogico.html',
        {
            'data': data,
            'kpis': data['kpis'],
            'gerado_fmt': gerado_fmt,
            'solicitante': request.user.get_full_name() or request.user.username,
        },
    )

    pdf_bytes = HTML(string=html_string, base_url=request.build_absolute_uri('/')).write_pdf()
    stamp = timezone.localtime(timezone.now()).strftime('%Y%m%d_%H%M')
    filename = f"Relatorio_Impacto_Pedagogico_TEIA_{period}_{stamp}.pdf"

    response = HttpResponse(pdf_bytes, content_type='application/pdf')
    response['Content-Disposition'] = f'attachment; filename="{filename}"'
    return response
