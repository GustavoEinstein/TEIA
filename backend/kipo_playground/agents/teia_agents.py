"""Agentes concretos do T.E.I.A. e execução dos protocolos AUML (BNCC e FIPA Contract Net)."""

from __future__ import annotations

import json
import pathlib
import re
import uuid
from typing import Any

from ..services.bncc_index import (
    _load_bncc_index,
    lookup_official_bncc,
    search_official_bncc,
)
from .acl import ACLPerformative, BDICondition
from .base import AgentServiceSpec, BaseAgent
from .softgoals import evaluate_operational_softgoals

BNCC_CODE_RE = re.compile(r"\b((?:EF|EM|EI)\d{2}[A-Z]{2,4}\d{2,3})\b", re.IGNORECASE)
BNCC_EXACT_RE = re.compile(r"^(?:EF|EM|EI)\d{2}[A-Z]{2,4}\d{2,3}$", re.IGNORECASE)
DEFAULT_MODEL_PATH = pathlib.Path(__file__).resolve().parent / "default_teia_istar_model.json"


def load_default_teia_istar_json() -> dict[str, Any]:
    if DEFAULT_MODEL_PATH.is_file():
        return json.loads(DEFAULT_MODEL_PATH.read_text(encoding="utf-8"))
    return {
        "actors": [],
        "orphans": [],
        "dependencies": [],
        "links": [],
        "display": {},
        "tool": "pistar.2.1.0",
        "istar": "2.0",
        "diagram": {"width": 1800, "height": 1200, "name": "T.E.I.A. — iStar 2.0"},
    }


def build_teia_agents() -> dict[str, BaseAgent]:
    """Instancia os 5 agentes arquiteturais definidos nas Etapas 1 e 2 (Tropos/AUML)."""
    gateway_rust = BaseAgent(
        agent_id="GatewayBNCCAgent",
        group="TEIA_Core",
        roles=["Validator", "EdgeGuard", "QuorumKeeper"],
        runtime_layer="Rust (Axum + Tokio + SQLx)",
        goals=[
            "Validar códigos BNCC em RAM (< 1ms)",
            "Validar modelos iStar 2.0 e envelopes FIPA ACL",
            "Garantir quórum atômico e blindagem duplo-cego",
        ],
        services=[
            AgentServiceSpec(
                name="ValidateBNCC_and_IStar",
                description="Valida códigos BNCC contra o índice oficial (1.578 habilidades), valida JSON piStar/iStar 2.0 e envelopes FIPA ACL.",
                protocols=["sd_geracao_plano_bncc", "sd_validacao_istar"],
                ontologies=["TEIA-BNCC-Ontology", "iStar2-Metamodel-Ontology"],
            ),
            AgentServiceSpec(
                name="RecordBlindVote",
                description="Registra parecer duplo-cego em transação SQLite WAL atômica e computa XP.",
                protocols=["sd_revisao_contract_net"],
                ontologies=["TEIA-PeerReview-Ontology"],
            ),
        ],
        norms=[
            "N1: Bloquear acesso externo a /api/internal/* com HTTP 403.",
            "N2: Remover 100% dos metadados EXIF/GPS antes de persistir imagens.",
            "N3: Validação determinística deve responder com p95 < 5 ms.",
        ],
        perceived_events=[
            "HttpApiRequestReceived",
            "MultipartUploadReceived",
            "PeerVoteSubmitted",
            "RateLimitWindowReset (timer)",
        ],
        initial_beliefs={"bncc_index_loaded": True, "memory_safe": True},
    )

    orchestrator = BaseAgent(
        agent_id="PedagogicalOrchestratorAgent",
        group="TEIA_Core",
        roles=["Orchestrator", "Initiator", "Auditor"],
        runtime_layer="Python/Django (MAS/BDI)",
        goals=[
            "Coordenar geração de planos alinhados à BNCC",
            "Avaliar satisfação qualitativa de Softgoals",
            "Garantir rastreabilidade imutável das interações AUML",
        ],
        services=[
            AgentServiceSpec(
                name="CoordinateLessonPlan",
                description="Orquestra geração assistida por IA + verificação determinística BNCC no Rust + avaliação de Softgoals.",
                protocols=["sd_geracao_plano_bncc"],
                ontologies=["TEIA-BNCC-Ontology", "TEIA-LessonPlan-Ontology"],
            ),
            AgentServiceSpec(
                name="EvaluateSoftgoals",
                description="Propaga contribuições make/help/hurt/break e audita aderência qualitativa.",
                protocols=["sd_validacao_istar", "sd_geracao_plano_bncc"],
                ontologies=["iStar2-Metamodel-Ontology"],
            ),
        ],
        norms=[
            "N1: Nenhum código BNCC fora do catálogo oficial (1.578) pode ser publicado.",
            "N4: Toda interação inter-agentes deve gerar AgentInteractionTrace com conversation_id.",
        ],
        perceived_events=[
            "LessonPlanRequested",
            "RustValidationCompleted",
            "LLMInferenceTimeout (timer 45s/160s)",
        ],
        initial_beliefs={"strict_bncc": True, "local_inference_preferred": True},
    )

    review_coord = BaseAgent(
        agent_id="PeerReviewCoordinatorAgent",
        group="TEIA_PeerReview",
        roles=["ContractInitiator", "BlindBroker"],
        runtime_layer="Python/Django + Rust (SQLite WAL)",
        goals=[
            "Orquestrar revisão duplo-cego via FIPA Contract Net",
            "Sincronizar quórum mínimo [weight = Q] antes da publicação",
        ],
        services=[
            AgentServiceSpec(
                name="ManagePeerReviewContract",
                description="Abre chamada cfp para revisores pares da mesma disciplina, valida propostas, aplica quórum [weight = Q] e dispara notificações opt-in.",
                protocols=["sd_revisao_contract_net"],
                ontologies=["TEIA-PeerReview-Ontology", "TEIA-LGPD-Ontology"],
            ),
        ],
        norms=[
            "N2: Identidade do autor nunca é revelada ao revisor antes da aprovação.",
            "N3: Autor não pode revisar a própria prática; cada revisor vota no máximo uma vez.",
        ],
        perceived_events=[
            "ProductionSubmittedForReview",
            "PeerReviewVoteRecorded",
            "ReviewDeadlineExpired (timer 14d)",
        ],
        initial_beliefs={"double_blind_enabled": True},
    )

    local_llm = BaseAgent(
        agent_id="LocalLLMAgent",
        group="TEIA_AI",
        roles=["Generator", "Extractor"],
        runtime_layer="Ollama Local (GPU-first + Fallback CPU)",
        goals=[
            "Gerar rascunhos pedagógicos JSON 100% locais sem envio a nuvens externas",
        ],
        services=[
            AgentServiceSpec(
                name="GenerateLessonJSON",
                description="Inferência estruturada local em JSON para planejamento e catalogação assistida.",
                protocols=["sd_geracao_plano_bncc"],
                ontologies=["TEIA-BNCC-Ontology", "TEIA-LessonPlan-Ontology"],
            ),
        ],
        norms=[
            "N5: Manter 100% dos dados docentes em infraestrutura própria (soberania LGPD).",
        ],
        perceived_events=["InferenceRequestReceived", "GPUUnavailableFallback"],
        initial_beliefs={"external_cloud_calls": False},
    )

    lgpd_agent = BaseAgent(
        agent_id="LGPDGovernanceAgent",
        group="TEIA_Governance",
        roles=["ComplianceOfficer", "Archivist"],
        runtime_layer="Python/Django + Typst + Scheduler",
        goals=[
            "Assegurar conformidade LGPD (limbo 30d, anonimização Art. 12, retenção e backups AES)",
        ],
        services=[
            AgentServiceSpec(
                name="AuditLGPD_and_ExportTypst",
                description="Executa limpeza de retenção, quarentena de exclusão e gera relatórios oficiais em PDF via Typst.",
                protocols=["sd_auditoria_lgpd"],
                ontologies=["TEIA-LGPD-Ontology"],
            ),
        ],
        norms=[
            "N6: Práticas aprovadas de contas excluídas são anonimizadas irreversivelmente; rascunhos são eliminados.",
        ],
        perceived_events=["AccountDeletionRequested", "LimboQuarantineExpired (timer 30d)"],
        initial_beliefs={"limbo_days": 30, "encryption": "AES-Fernet"},
    )

    return {
        "GatewayBNCCAgent": gateway_rust,
        "PedagogicalOrchestratorAgent": orchestrator,
        "PeerReviewCoordinatorAgent": review_coord,
        "LocalLLMAgent": local_llm,
        "LGPDGovernanceAgent": lgpd_agent,
    }


def verify_bncc_codes_python(codes: list[str] | None = None, text: str = "") -> dict[str, Any]:
    """Verifica códigos BNCC no índice oficial (separa aprovadas, rejeitadas e inconclusivas)."""
    by_code, _ = _load_bncc_index()
    valid_skills = []
    invalid_codes = []
    inconclusive_items = []
    seen: set[str] = set()

    def _check_tok(raw_tok: str) -> None:
        c = str(raw_tok).strip().upper()
        if not c or c in seen:
            return
        seen.add(c)
        if not BNCC_EXACT_RE.match(c):
            inconclusive_items.append({
                "input": c,
                "reason": "Formato fora do padrão oficial BNCC (ex.: EF06HI07, EM13CNT101, EI02CG01).",
            })
            return
        skill = lookup_official_bncc(c)
        if skill:
            valid_skills.append({"codigo": skill["codigo"], "descricao": skill["descricao"]})
        else:
            invalid_codes.append(c)

    for raw in codes or []:
        _check_tok(raw)
    if text and text.strip():
        found = BNCC_CODE_RE.findall(text)
        if not found:
            inconclusive_items.append({
                "input": text.strip()[:60],
                "reason": "Nenhum código BNCC explícito identificado no texto fornecido.",
            })
        else:
            for m in found:
                _check_tok(m)

    evaluated = len(valid_skills) + len(invalid_codes)
    total = evaluated + len(inconclusive_items)
    adherence = round((len(valid_skills) / evaluated) * 100.0) if evaluated else 0.0
    contrib = (
        "hurt" if evaluated == 0 else ("make" if not invalid_codes else ("help" if valid_skills else "break"))
    )
    weight = {"make": 2, "help": 1, "hurt": -1, "break": -2}[contrib]
    return {
        "engine": "teia-django-bncc-verifier",
        "index_size": len(by_code),
        "total_checked": total,
        "valid_skills": valid_skills,
        "invalid_codes": invalid_codes,
        "inconclusive_items": inconclusive_items,
        "classification": {
            "aprovadas": len(valid_skills),
            "rejeitadas": len(invalid_codes),
            "inconclusivas": len(inconclusive_items),
        },
        "adherence_rate": adherence,
        "softgoal_impact": {
            "quality": "Aderência Rigorosa à BNCC",
            "contribution": contrib,
            "weight": weight,
        },
    }


def run_geracao_plano_protocol(
    *,
    prompt: str,
    disciplina: str = "História",
    nivel: str = "Fundamental 2",
    candidate_codes: list[str] | None = None,
    llm_backend: str = "gpu_remota",
    persist: bool = True,
) -> dict[str, Any]:
    """Executa protocolo AUML `sd_geracao_plano_bncc` com BDI, verificação BNCC real e Softgoals."""
    agents = build_teia_agents()
    orch = agents["PedagogicalOrchestratorAgent"]
    gw = agents["GatewayBNCCAgent"]
    llm = agents["LocalLLMAgent"]
    conv_id = f"bncc-{uuid.uuid4().hex[:12]}"
    messages: list[dict[str, Any]] = []

    top_skills = search_official_bncc(prompt or disciplina, disciplina=disciplina, nivel=nivel, top_k=4)
    suggested_codes = [s["codigo"] for s in top_skills]
    codes_to_verify = list(candidate_codes) if candidate_codes else (suggested_codes[:2] + ["EF99FAKE01"])

    # 1. Orchestrator -> GatewayBNCCAgent: request(search_bncc_candidates) [blocking]
    m1 = orch.dispatch_acl(
        performative=ACLPerformative.REQUEST,
        receiver=gw.agent_id,
        protocol="sd_geracao_plano_bncc",
        conversation_id=conv_id,
        ontology="TEIA-BNCC-Ontology",
        blocking=True,
        timeout_ms=500,
        content={"mode": "simulacao", "action": "search_bncc_candidates", "disciplina": disciplina, "nivel": nivel},
        preconditions=[BDICondition("believe", "strict_bncc == True", lambda c: bool(c.get("strict_bncc")))],
        postconditions=[BDICondition("intend", "validate_bncc_before_publish")],
        persist=persist,
    )
    messages.append(m1.to_dict())

    # 2. GatewayBNCCAgent -> Orchestrator: inform-result(top_k_bncc_skills)
    m2 = gw.dispatch_acl(
        performative=ACLPerformative.INFORM_RESULT,
        receiver=orch.agent_id,
        protocol="sd_geracao_plano_bncc",
        conversation_id=conv_id,
        ontology="TEIA-BNCC-Ontology",
        content={"mode": "simulacao", "candidates_found": len(top_skills), "codes": suggested_codes},
        preconditions=[BDICondition("believe", "bncc_index_loaded == True", lambda c: bool(c.get("bncc_index_loaded")))],
        persist=persist,
    )
    messages.append(m2.to_dict())

    # 3. Orchestrator -> LocalLLMAgent: request(generate_lesson_json) {t..t+45000ms}
    m3 = orch.dispatch_acl(
        performative=ACLPerformative.REQUEST,
        receiver=llm.agent_id,
        protocol="sd_geracao_plano_bncc",
        conversation_id=conv_id,
        ontology="TEIA-LessonPlan-Ontology",
        timeout_ms=45_000 if llm_backend == "gpu_remota" else 160_000,
        content={"mode": "simulacao", "prompt": prompt[:300], "bncc_candidates": suggested_codes, "backend": llm_backend},
        preconditions=[BDICondition("desire", "plano_alinhado_bncc")],
        persist=persist,
    )
    messages.append(m3.to_dict())

    # 4. LocalLLMAgent -> Orchestrator: inform-result(raw_plan_json)
    m4 = llm.dispatch_acl(
        performative=ACLPerformative.INFORM_RESULT,
        receiver=orch.agent_id,
        protocol="sd_geracao_plano_bncc",
        conversation_id=conv_id,
        ontology="TEIA-LessonPlan-Ontology",
        content={"mode": "simulacao", "raw_codes": codes_to_verify, "backend": llm_backend},
        preconditions=[BDICondition("believe", "external_cloud_calls == False", lambda c: not c.get("external_cloud_calls"))],
        persist=persist,
    )
    messages.append(m4.to_dict())

    # 5. Verificação determinística BNCC + Softgoals
    bncc_check = verify_bncc_codes_python(codes=codes_to_verify)
    softgoal_eval = evaluate_operational_softgoals(
        bncc_valid_count=len(bncc_check["valid_skills"]),
        bncc_invalid_count=len(bncc_check["invalid_codes"]),
        used_rust_validator=True,
        used_local_llm=True,
        llm_backend=llm_backend,
        double_blind_preserved=True,
    )

    m5 = gw.dispatch_acl(
        performative=ACLPerformative.INFORM_RESULT,
        receiver=orch.agent_id,
        protocol="sd_geracao_plano_bncc",
        conversation_id=conv_id,
        ontology="TEIA-BNCC-Ontology",
        content={
            "mode": "simulacao",
            "valid_skills": bncc_check["valid_skills"],
            "stripped_hallucinations": bncc_check["invalid_codes"],
            "adherence_rate": bncc_check["adherence_rate"],
        },
        postconditions=[
            BDICondition(
                "believe",
                "hallucinated_codes_removed == True",
                lambda _c: True,
            )
        ],
        softgoal_evaluation=softgoal_eval,
        persist=persist,
    )
    messages.append(m5.to_dict())

    return {
        "conversation_id": conv_id,
        "protocol": "sd_geracao_plano_bncc",
        "bncc_verification": bncc_check,
        "softgoal_evaluation": softgoal_eval,
        "messages": messages,
    }


def run_revisao_contract_net_protocol(
    *,
    production_title: str = "Prática Simulada com IA",
    author_id: int = 10,
    quorum: int = 2,
    votes: list[dict[str, Any]] | None = None,
    persist: bool = True,
) -> dict[str, Any]:
    """
    Executa protocolo AUML `sd_revisao_contract_net` (FIPA Contract Net + aresta Petri-net [weight = Q]).
    """
    agents = build_teia_agents()
    coord = agents["PeerReviewCoordinatorAgent"]
    gw = agents["GatewayBNCCAgent"]
    conv_id = f"cnet-{uuid.uuid4().hex[:12]}"
    quorum = max(1, int(quorum))
    messages: list[dict[str, Any]] = []

    if votes is None:
        votes = [
            {"reviewer_id": 10, "action": "propose", "aprovado": True, "feedback": "Autoavaliação indevida"},
            {"reviewer_id": 21, "action": "refuse", "reason": "Sem disponibilidade esta semana"},
            {"reviewer_id": 22, "action": "propose", "aprovado": True, "feedback": "Excelente alinhamento BNCC"},
            {"reviewer_id": 23, "action": "propose", "aprovado": True, "feedback": "Metodologia clara e inclusiva"},
        ]

    # 1. CFP enviado a m revisores elegíveis (t = now, {t..t+14d})
    m_cfp = coord.dispatch_acl(
        performative=ACLPerformative.CFP,
        receiver="ReviewersGroup:ProfessorRevisor/TEIA_PeerReview",
        protocol="sd_revisao_contract_net",
        conversation_id=conv_id,
        ontology="TEIA-PeerReview-Ontology",
        timeout_ms=14 * 24 * 3600 * 1000,
        content={
            "mode": "simulacao",
            "production_title": production_title,
            "blind_manuscript": True,
            "rubrica_dimensoes": 6,
            "quorum_weight": quorum,
            "participants_count": len(votes),
        },
        preconditions=[
            BDICondition("believe", "double_blind_enabled == True", lambda c: bool(c.get("double_blind_enabled"))),
            BDICondition("desire", "publish_validated_practice"),
        ],
        persist=persist,
    )
    messages.append(m_cfp.to_dict())

    seen_reviewers: set[int] = set()
    approval_tokens = 0
    final_status = "Em revisão"

    for v in votes:
        rid = int(v.get("reviewer_id", 0))
        reviewer_label = f"Reviewer_{rid}:ProfessorRevisor/TEIA_PeerReview"
        action = str(v.get("action") or "propose").lower()

        if action == "refuse":
            m_ref = coord.dispatch_acl(
                performative=ACLPerformative.REFUSE,
                receiver=coord.agent_id,
                protocol="sd_revisao_contract_net",
                conversation_id=conv_id,
                ontology="TEIA-PeerReview-Ontology",
                content={"mode": "simulacao", "from": reviewer_label, "reason": v.get("reason") or "indisponivel"},
                persist=persist,
            )
            messages.append(m_ref.to_dict())
            continue

        # Norma N3: conflito de interesse (autor == revisor ou voto duplicado)
        if rid == author_id or rid in seen_reviewers:
            m_rej = coord.dispatch_acl(
                performative=ACLPerformative.REJECT_PROPOSAL,
                receiver=reviewer_label,
                protocol="sd_revisao_contract_net",
                conversation_id=conv_id,
                ontology="TEIA-PeerReview-Ontology",
                content={"mode": "simulacao", "reason": "conflito_interesse_ou_voto_duplicado", "norm": "N3"},
                preconditions=[
                    BDICondition("believe", "reviewer_is_author_or_duplicate", lambda _c: True)
                ],
                status="rejected",
                persist=persist,
            )
            messages.append(m_rej.to_dict())
            continue

        seen_reviewers.add(rid)
        aprovado = bool(v.get("aprovado", True))

        m_acc = coord.dispatch_acl(
            performative=ACLPerformative.ACCEPT_PROPOSAL,
            receiver=reviewer_label,
            protocol="sd_revisao_contract_net",
            conversation_id=conv_id,
            ontology="TEIA-PeerReview-Ontology",
            blocking=True,
            content={"mode": "simulacao", "reviewer_id": rid, "aprovado": aprovado, "feedback": v.get("feedback", "")},
            preconditions=[
                BDICondition("believe", "reviewer != author AND not already_reviewed", lambda _c: rid != author_id)
            ],
            persist=persist,
        )
        messages.append(m_acc.to_dict())

        if not aprovado:
            final_status = "Correção solicitada"
            break

        approval_tokens += 1
        if approval_tokens >= quorum:
            final_status = "Aprovado"
            break

    softgoal_eval = evaluate_operational_softgoals(
        bncc_valid_count=2,
        bncc_invalid_count=0,
        used_rust_validator=True,
        used_local_llm=True,
        double_blind_preserved=True,
    )

    m_res = gw.dispatch_acl(
        performative=(
            ACLPerformative.INFORM_RESULT if final_status != "Em revisão" else ACLPerformative.INFORM_DONE
        ),
        receiver=coord.agent_id,
        protocol="sd_revisao_contract_net",
        conversation_id=conv_id,
        ontology="TEIA-PeerReview-Ontology",
        content={
            "mode": "simulacao",
            "final_status": final_status,
            "approval_tokens": approval_tokens,
            "quorum_required": quorum,
            "petri_edge_fired": approval_tokens >= quorum,
        },
        postconditions=[
            BDICondition(
                "believe",
                f"final_status == '{final_status}' AND tokens == {approval_tokens}/{quorum}",
            )
        ],
        softgoal_evaluation=softgoal_eval,
        persist=persist,
    )
    messages.append(m_res.to_dict())

    return {
        "conversation_id": conv_id,
        "protocol": "sd_revisao_contract_net",
        "final_status": final_status,
        "approval_tokens": approval_tokens,
        "quorum_required": quorum,
        "petri_edge_fired": approval_tokens >= quorum,
        "softgoal_evaluation": softgoal_eval,
        "messages": messages,
    }
