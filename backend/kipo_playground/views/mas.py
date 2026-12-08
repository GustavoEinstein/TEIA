"""Views REST da Camada Multiagente (Tropos / iStar 2.0 / piStar / AUML) — restritas a superusuário."""

from __future__ import annotations

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from ..agents import (
    build_teia_agents,
    load_default_teia_istar_json,
    run_geracao_plano_protocol,
    run_revisao_contract_net_protocol,
    validate_acl_dict,
    validate_istar_model_python,
    verify_bncc_codes_python,
)
from ..models import AgentInteractionTrace, ConfiguracaoXP, IStarModel


def _require_superuser(request):
    if not request.user or not request.user.is_superuser:
        return Response(
            {"erro": "Acesso restrito a superusuários (Arquitetura MAS / iStar 2.0)."},
            status=403,
        )
    return None


def _ensure_default_istar_model(user=None) -> IStarModel:
    existing = IStarModel.objects.filter(padrao_sistema=True).first()
    if existing:
        return existing
    return IStarModel.objects.create(
        nome="T.E.I.A. — Arquitetura Multiagente (To-Be)",
        descricao="Modelo oficial iStar 2.0 (SD/SR) da plataforma T.E.I.A. combinando Rust, Django, Ollama e React.",
        versao="2.0",
        pistar_json=load_default_teia_istar_json(),
        padrao_sistema=True,
        criado_por=user if (user and user.is_authenticated) else None,
    )


def _serialize_model(obj: IStarModel, include_json: bool = False) -> dict:
    data = {
        "id": obj.id,
        "nome": obj.nome,
        "descricao": obj.descricao,
        "versao": obj.versao,
        "padrao_sistema": obj.padrao_sistema,
        "criado_em": obj.criado_em.isoformat() if obj.criado_em else None,
        "atualizado_em": obj.atualizado_em.isoformat() if obj.atualizado_em else None,
    }
    if include_json:
        data["pistar_json"] = obj.pistar_json
    return data


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def api_mas_models(request):
    denied = _require_superuser(request)
    if denied:
        return denied

    if request.method == "GET":
        _ensure_default_istar_model(request.user)
        include_json = str(request.GET.get("include_json", "1")).lower() in ("1", "true", "yes")
        models_qs = IStarModel.objects.all()
        return Response([_serialize_model(m, include_json=include_json) for m in models_qs])

    nome = str(request.data.get("nome") or "").strip()
    pistar_json = request.data.get("pistar_json")
    if not nome:
        return Response({"erro": "Informe o nome do modelo iStar 2.0."}, status=400)
    if not isinstance(pistar_json, dict) or "actors" not in pistar_json:
        return Response({"erro": "JSON piStar inválido (campo 'actors' obrigatório)."}, status=400)

    obj = IStarModel.objects.create(
        nome=nome[:200],
        descricao=str(request.data.get("descricao") or "").strip(),
        versao=str(request.data.get("versao") or "2.0").strip()[:20],
        pistar_json=pistar_json,
        padrao_sistema=False,
        criado_por=request.user,
    )
    return Response(_serialize_model(obj, include_json=True), status=201)


@api_view(["GET", "PUT", "DELETE"])
@permission_classes([IsAuthenticated])
def api_mas_model_detail(request, pk: int):
    denied = _require_superuser(request)
    if denied:
        return denied

    obj = IStarModel.objects.filter(pk=pk).first()
    if not obj:
        return Response({"erro": "Modelo iStar não encontrado."}, status=404)

    if request.method == "GET":
        return Response(_serialize_model(obj, include_json=True))

    if request.method == "PUT":
        if "nome" in request.data and str(request.data["nome"]).strip():
            obj.nome = str(request.data["nome"]).strip()[:200]
        if "descricao" in request.data:
            obj.descricao = str(request.data["descricao"] or "").strip()
        if "versao" in request.data and str(request.data["versao"]).strip():
            obj.versao = str(request.data["versao"]).strip()[:20]
        if "pistar_json" in request.data:
            pj = request.data["pistar_json"]
            if not isinstance(pj, dict) or "actors" not in pj:
                return Response({"erro": "JSON piStar inválido (campo 'actors' obrigatório)."}, status=400)
            obj.pistar_json = pj
        obj.save()
        return Response(_serialize_model(obj, include_json=True))

    if obj.padrao_sistema:
        return Response({"erro": "O modelo padrão do sistema não pode ser excluído."}, status=400)
    obj.delete()
    return Response({"mensagem": "Modelo iStar excluído com sucesso."})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def api_mas_agents(request):
    denied = _require_superuser(request)
    if denied:
        return denied

    agents = build_teia_agents()
    return Response({
        "agents": [ag.to_auml_shell() for ag in agents.values()],
        "protocols": [
            {
                "id": "sd_geracao_plano_bncc",
                "name": "Geração Assistida + Verificação BNCC (Rust + Ollama)",
                "ontology": "TEIA-BNCC-Ontology",
                "acl": "FIPA ACL / JSON-HTTP",
            },
            {
                "id": "sd_revisao_contract_net",
                "name": "Revisão Duplo-Cego (FIPA Contract Net + Quórum [weight = Q])",
                "ontology": "TEIA-PeerReview-Ontology",
                "acl": "FIPA ACL / JSON-HTTP",
            },
        ],
    })


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def api_mas_traces(request):
    denied = _require_superuser(request)
    if denied:
        return denied

    qs = AgentInteractionTrace.objects.all()
    protocol = request.GET.get("protocol")
    conv_id = request.GET.get("conversation_id")
    if protocol:
        qs = qs.filter(protocol=protocol)
    if conv_id:
        qs = qs.filter(conversation_id=conv_id)

    try:
        limit = min(200, max(1, int(request.GET.get("limit", 60))))
    except ValueError:
        limit = 60

    items = [
        {
            "id": t.id,
            "conversation_id": t.conversation_id,
            "protocol": t.protocol,
            "performative": t.performative,
            "sender_agent": t.sender_agent,
            "receiver_agent": t.receiver_agent,
            "ontology": t.ontology,
            "content_language": t.content_language,
            "blocking": t.blocking,
            "timeout_ms": t.timeout_ms,
            "bdi_precondition": t.bdi_precondition,
            "bdi_postcondition": t.bdi_postcondition,
            "payload": t.payload,
            "softgoal_evaluation": t.softgoal_evaluation,
            "status": t.status,
            "latency_ms": t.latency_ms,
            "criado_em": t.criado_em.isoformat() if t.criado_em else None,
        }
        for t in qs[:limit]
    ]
    return Response({"count": len(items), "results": items})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def api_mas_simulate_protocol(request):
    denied = _require_superuser(request)
    if denied:
        return denied

    protocol = str(request.data.get("protocol") or "sd_geracao_plano_bncc").strip()
    if protocol == "sd_geracao_plano_bncc":
        result = run_geracao_plano_protocol(
            prompt=str(request.data.get("prompt") or "Aula de História sobre Egito Antigo com ChatGPT"),
            disciplina=str(request.data.get("disciplina") or "História"),
            nivel=str(request.data.get("nivel") or "Fundamental 2"),
            candidate_codes=request.data.get("candidate_codes"),
            llm_backend=str(request.data.get("llm_backend") or "gpu_remota"),
            persist=True,
        )
        return Response(result, status=201)

    if protocol == "sd_revisao_contract_net":
        cfg, _ = ConfiguracaoXP.objects.get_or_create(pk=1)
        quorum = int(request.data.get("quorum") or max(1, cfg.min_aprovacoes_revisao))
        result = run_revisao_contract_net_protocol(
            production_title=str(request.data.get("production_title") or "Prática Interdisciplinar com IA"),
            author_id=int(request.data.get("author_id") or request.user.id),
            quorum=quorum,
            votes=request.data.get("votes"),
            persist=True,
        )
        return Response(result, status=201)

    return Response(
        {"erro": f"Protocolo AUML '{protocol}' desconhecido. Use 'sd_geracao_plano_bncc' ou 'sd_revisao_contract_net'."},
        status=400,
    )


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def api_mas_validate_istar(request):
    """Fallback Python com paridade total ao motor Rust (/api/mas/istar/validate/)."""
    denied = _require_superuser(request)
    if denied:
        return denied
    payload = request.data.get("model") if isinstance(request.data, dict) and "model" in request.data else request.data
    if not isinstance(payload, dict):
        return Response({"erro": "Payload JSON inválido."}, status=400)
    return Response(validate_istar_model_python(payload))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def api_mas_validate_acl(request):
    """Fallback Python com paridade total ao motor Rust (/api/mas/acl/validate/)."""
    denied = _require_superuser(request)
    if denied:
        return denied
    if not isinstance(request.data, dict):
        return Response({"erro": "Payload JSON inválido."}, status=400)
    return Response(validate_acl_dict(request.data))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def api_mas_verify_bncc(request):
    """Fallback Python com paridade total ao motor Rust (/api/mas/bncc/verify/)."""
    denied = _require_superuser(request)
    if denied:
        return denied
    return Response(
        verify_bncc_codes_python(
            codes=request.data.get("codes"),
            text=str(request.data.get("text") or ""),
        )
    )
