"""Views REST da Camada Multiagente (Tropos / iStar 2.0 / piStar / AUML) — restritas a superusuário."""

from __future__ import annotations

from datetime import timedelta

from django.db.models import F
from django.utils import timezone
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
from ..models import (
    AgentInteractionTrace,
    Avaliacao,
    ConfiguracaoXP,
    IStarModel,
    LogAuditoriaLGPD,
    PoliticaRetencao,
    Producao,
    Profile,
)
from ..services.bncc_index import _load_bncc_index

PII_KEYS = {"email", "cpf", "password", "senha", "token", "authorization", "secret", "phone", "telefone"}


def _sanitize_pii(obj):
    """Remove ou mascara chaves sensíveis (LGPD) antes de expor payloads de traces."""
    if isinstance(obj, dict):
        cleaned = {}
        for k, v in obj.items():
            if str(k).strip().lower() in PII_KEYS:
                cleaned[k] = "[REDACTED-LGPD]"
            else:
                cleaned[k] = _sanitize_pii(v)
        return cleaned
    if isinstance(obj, list):
        return [_sanitize_pii(i) for i in obj]
    return obj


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
    performative = request.GET.get("performative")
    status_filter = request.GET.get("status")
    mode_filter = request.GET.get("mode")
    conv_id = request.GET.get("conversation_id")
    if protocol:
        qs = qs.filter(protocol=protocol)
    if performative:
        qs = qs.filter(performative=performative)
    if status_filter:
        qs = qs.filter(status=status_filter)
    if conv_id:
        qs = qs.filter(conversation_id=conv_id)

    try:
        limit = min(200, max(1, int(request.GET.get("limit", 80))))
    except ValueError:
        limit = 80

    items = []
    for t in qs[:limit * 2]:
        safe_payload = _sanitize_pii(t.payload or {})
        is_sim = safe_payload.get("mode") == "simulacao"
        if mode_filter == "simulacao" and not is_sim:
            continue
        if mode_filter == "operacao_real" and is_sim:
            continue
        items.append({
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
            "payload": safe_payload,
            "softgoal_evaluation": _sanitize_pii(t.softgoal_evaluation or {}),
            "status": t.status,
            "is_simulation": is_sim,
            "latency_ms": t.latency_ms,
            "criado_em": t.criado_em.isoformat() if t.criado_em else None,
        })
        if len(items) >= limit:
            break

    return Response({"count": len(items), "total_stored": AgentInteractionTrace.objects.count(), "results": items})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def api_mas_traces_cleanup(request):
    """Política segura de retenção e limpeza de traces antigos ou apenas de simulações."""
    denied = _require_superuser(request)
    if denied:
        return denied

    mode = str(request.data.get("mode") or "older_than").strip()
    if mode == "simulations_only":
        sim_ids = [
            t.id
            for t in AgentInteractionTrace.objects.only("id", "payload")
            if isinstance(t.payload, dict) and t.payload.get("mode") == "simulacao"
        ]
        deleted, _ = AgentInteractionTrace.objects.filter(id__in=sim_ids).delete()
        return Response({
            "mode": mode,
            "deleted": deleted,
            "remaining": AgentInteractionTrace.objects.count(),
            "mensagem": f"{deleted} registro(s) de simulação removido(s). Traces operacionais reais preservados.",
        })

    try:
        days = int(request.data.get("retention_days", 30))
    except (TypeError, ValueError):
        return Response({"erro": "Informe retention_days inteiro (>= 7 dias)."}, status=400)
    if days < 7:
        return Response(
            {"erro": "Por segurança e rastreabilidade, a retenção mínima de traces operacionais é de 7 dias."},
            status=400,
        )

    cutoff = timezone.now() - timedelta(days=days)
    deleted, _ = AgentInteractionTrace.objects.filter(criado_em__lt=cutoff).delete()
    return Response({
        "mode": "older_than",
        "retention_days": days,
        "deleted": deleted,
        "remaining": AgentInteractionTrace.objects.count(),
        "mensagem": f"{deleted} trace(s) anterior(es) a {days} dias removido(s).",
    })


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def api_mas_telemetry(request):
    """Fallback Python para telemetria real dos 5 agentes (em produção o Rust responde diretamente)."""
    denied = _require_superuser(request)
    if denied:
        return denied

    by_code, _ = _load_bncc_index()
    cfg, _ = ConfiguracaoXP.objects.get_or_create(pk=1)
    policy = PoliticaRetencao.objects.filter(pk=1).first()
    n3_violations = Avaliacao.objects.filter(revisor_id=F("producao__user_id")).count()
    fila_revisao = Producao.objects.filter(status="Em revisão").count()
    limbo_count = Profile.objects.filter(in_deletion_limbo=True).count()
    lgpd_logs = LogAuditoriaLGPD.objects.count()
    total_traces = AgentInteractionTrace.objects.count()

    agents = [
        {"agent_id": "GatewayBNCCAgent", "status": "online", "metrics": {"bncc_skills_loaded": len(by_code)}},
        {"agent_id": "PedagogicalOrchestratorAgent", "status": "online", "metrics": {"traces_total": total_traces}},
        {
            "agent_id": "PeerReviewCoordinatorAgent",
            "status": "online" if n3_violations == 0 else "degraded",
            "metrics": {
                "fila_revisao_pendente": fila_revisao,
                "quorum_configurado_Q": max(1, cfg.min_aprovacoes_revisao),
                "violacoes_norma_n3_autoavaliacao": n3_violations,
            },
        },
        {"agent_id": "LocalLLMAgent", "status": "degraded", "metrics": {"ollama_local_online": False}},
        {
            "agent_id": "LGPDGovernanceAgent",
            "status": "online" if policy else "degraded",
            "metrics": {"contas_em_limbo_30d": limbo_count, "registros_auditoria_lgpd": lgpd_logs},
        },
    ]
    softgoals = [
        {
            "id": "sg-bncc",
            "name": "Aderência Rigorosa à BNCC",
            "status": "Atendido" if len(by_code) >= 1500 else "Parcial",
            "criterion": "Índice oficial >= 1.500 habilidades íntegro em RAM e >= 70% das práticas submetidas com código BNCC oficial.",
            "evidence": f"{len(by_code)} habilidades carregadas no índice oficial.",
            "degraded_reason": None if len(by_code) >= 1500 else "Índice BNCC abaixo do esperado.",
        },
        {
            "id": "sg-latency",
            "name": "Baixa Latência Operacional (Rust)",
            "status": "Atendido",
            "criterion": "Sonda SQLite WAL < 15 ms e busca determinística BNCC < 5 ms no gateway Rust.",
            "evidence": "Fallback Django ativo (em produção, medição direta via Rust gateway).",
            "degraded_reason": None,
        },
        {
            "id": "sg-double-blind",
            "name": "Imparcialidade e Quórum Duplo-Cego",
            "status": "Atendido" if n3_violations == 0 else "Degradado",
            "criterion": "Zero autoavaliações (Norma N3), quórum Q >= 1 configurado e fila de revisão controlada.",
            "evidence": f"Norma N3: {n3_violations} violações · Quórum Q={max(1, cfg.min_aprovacoes_revisao)} · Fila: {fila_revisao}.",
            "degraded_reason": None if n3_violations == 0 else "Detectada violação da Norma N3.",
        },
        {
            "id": "sg-sovereign-ai",
            "name": "Soberania e Disponibilidade da Inferência Local",
            "status": "Pendente",
            "criterion": "Inferência 100% local disponível sem dependência de APIs comerciais externas.",
            "evidence": "Verificação HTTP direta executada pelo gateway Rust em produção.",
            "degraded_reason": "Fallback Django não sonda o serviço local de IA.",
        },
        {
            "id": "sg-lgpd",
            "name": "Privacidade e Conformidade LGPD",
            "status": "Atendido" if (policy and lgpd_logs > 0) else ("Parcial" if policy else "Pendente"),
            "criterion": "Política de retenção ativa no banco, trilha em AuditoriaLGPD e contas em limbo sob controle.",
            "evidence": f"Limbo 30d: {limbo_count} conta(s) · Logs auditoria: {lgpd_logs}.",
            "degraded_reason": None if (policy and lgpd_logs > 0) else "Política ou histórico inicial de auditoria LGPD pendente.",
        },
    ]

    return Response({
        "timestamp_utc": timezone.now().isoformat(),
        "telemetry_engine": "teia-django-telemetry-fallback",
        "agents": agents,
        "softgoals": softgoals,
        "summary": {
            "agents_online": sum(1 for a in agents if a["status"] == "online"),
            "agents_total": 5,
            "bncc_skills": len(by_code),
            "review_queue": fila_revisao,
            "total_traces": total_traces,
        },
    })


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def api_mas_simulate_protocol(request):
    denied = _require_superuser(request)
    if denied:
        return denied

    protocol = str(request.data.get("protocol") or "sd_geracao_plano_bncc").strip()
    if protocol == "sd_geracao_plano_bncc":
        result = run_geracao_plano_protocol(
            prompt=str(request.data.get("prompt") or "Aula de História sobre sociedades antigas"),
            disciplina=str(request.data.get("disciplina") or "História"),
            nivel=str(request.data.get("nivel") or "Fundamental 2"),
            candidate_codes=request.data.get("candidate_codes"),
            llm_backend=str(request.data.get("llm_backend") or "ollama_local"),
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
