"""Classe base BaseAgent com estrutura AUML Agent Shell, BDI e rastreabilidade."""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any

from .acl import ACLMessage, ACLPerformative, BDICondition, BDIConditionError


@dataclass
class AgentServiceSpec:
    """Especificação AgentCities / AUML <<service>> (Fig. 5 de AUML.pdf)."""

    name: str
    description: str
    protocols: list[str]
    acl: str = "FIPA ACL / JSON-HTTP"
    content_language: str = "TEIA-JSON-SL v1.0"
    ontologies: list[str] = field(default_factory=lambda: ["TEIA-BNCC-Ontology"])

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "description": self.description,
            "protocols": self.protocols,
            "acl": self.acl,
            "content_language": self.content_language,
            "ontologies": self.ontologies,
        }


class BaseAgent:
    """Agente cognitivo BDI compatível com Agent Shell da notação AUML (Huget, 2004)."""

    def __init__(
        self,
        *,
        agent_id: str,
        group: str,
        roles: list[str],
        runtime_layer: str = "Django/Python",
        goals: list[str] | None = None,
        services: list[AgentServiceSpec] | None = None,
        norms: list[str] | None = None,
        perceived_events: list[str] | None = None,
        initial_beliefs: dict[str, Any] | None = None,
    ) -> None:
        self.agent_id = agent_id
        self.group = group
        self.roles = list(roles)
        self.runtime_layer = runtime_layer
        self.beliefs: dict[str, Any] = dict(initial_beliefs or {})
        self.goals: list[str] = list(goals or [])
        self.services: list[AgentServiceSpec] = list(services or [])
        self.norms: list[str] = list(norms or [])
        self.perceived_events: list[str] = list(perceived_events or [])
        self.intentions: list[str] = []

    def short_notation(self) -> str:
        """Notação curta AUML: Agent id: Roles/Group."""
        return f"{self.agent_id}: {', '.join(self.roles)} / {self.group}"

    def to_auml_shell(self) -> dict[str, Any]:
        """Serializa o Agent Shell completo (notação curta + longa) para visualização."""
        return {
            "agent_id": self.agent_id,
            "short_notation": self.short_notation(),
            "groups_roles": f"{{{self.group}, ({', '.join(self.roles)})}}",
            "group": self.group,
            "roles": self.roles,
            "runtime_layer": self.runtime_layer,
            "goals": self.goals,
            "beliefs": self.beliefs,
            "intentions": self.intentions,
            "services": [s.to_dict() for s in self.services],
            "norms": self.norms,
            "perceived_events": self.perceived_events,
        }

    def update_belief(self, key: str, value: Any) -> None:
        self.beliefs[key] = value

    def assert_bdi_conditions(
        self,
        conditions: list[BDICondition],
        context: dict[str, Any],
        stage: str = "Precondition",
    ) -> str:
        formatted = []
        for cond in conditions:
            formatted.append(cond.format_auml(self.agent_id))
            if not cond.verify(context):
                raise BDIConditionError(
                    f"<<{stage}>> BDI falhou em {self.agent_id}: {cond.format_auml(self.agent_id)}"
                )
        return " AND ".join(formatted)

    def dispatch_acl(
        self,
        *,
        performative: ACLPerformative,
        receiver: str,
        protocol: str,
        content: dict[str, Any],
        conversation_id: str,
        ontology: str = "TEIA-BNCC-Ontology",
        blocking: bool = False,
        timeout_ms: int | None = None,
        preconditions: list[BDICondition] | None = None,
        postconditions: list[BDICondition] | None = None,
        context: dict[str, Any] | None = None,
        softgoal_evaluation: dict[str, Any] | None = None,
        status: str = "ok",
        persist: bool = True,
    ) -> ACLMessage:
        started = time.perf_counter()
        ctx = {**self.beliefs, **(context or {})}
        pre_str = self.assert_bdi_conditions(preconditions or [], ctx, stage="Precondition")

        msg = ACLMessage(
            performative=performative,
            sender=self.agent_id,
            receiver=receiver,
            protocol=protocol,
            content=content,
            conversation_id=conversation_id,
            ontology=ontology,
            blocking=blocking,
            timeout_ms=timeout_ms,
            bdi_precondition=pre_str,
        )
        msg.check_timeout()

        post_str = self.assert_bdi_conditions(postconditions or [], ctx, stage="Postcondition")
        msg.bdi_postcondition = post_str
        latency_ms = round((time.perf_counter() - started) * 1000.0, 2)

        if persist:
            from ..models import AgentInteractionTrace

            AgentInteractionTrace.objects.create(
                conversation_id=msg.conversation_id,
                protocol=msg.protocol,
                performative=msg.performative.value,
                sender_agent=msg.sender,
                receiver_agent=msg.receiver,
                ontology=msg.ontology,
                content_language=msg.content_language,
                blocking=msg.blocking,
                timeout_ms=msg.timeout_ms,
                bdi_precondition=msg.bdi_precondition,
                bdi_postcondition=msg.bdi_postcondition,
                payload=msg.content,
                softgoal_evaluation=softgoal_evaluation or {},
                status=status,
                latency_ms=latency_ms,
            )

        return msg
