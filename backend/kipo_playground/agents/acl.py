"""Protocolo tipado FIPA ACL, modalidades BDI e restrições temporais/bloqueantes AUML."""

from __future__ import annotations

import time
import uuid
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Callable


class ACLPerformative(str, Enum):
    CFP = "cfp"
    PROPOSE = "propose"
    ACCEPT_PROPOSAL = "accept-proposal"
    REJECT_PROPOSAL = "reject-proposal"
    INFORM = "inform"
    INFORM_DONE = "inform-done"
    INFORM_RESULT = "inform-result"
    REQUEST = "request"
    REFUSE = "refuse"
    AGREE = "agree"
    FAILURE = "failure"
    CANCEL = "cancel"


class BDIConditionError(Exception):
    """Levantada quando uma <<Precondition>> ou <<Postcondition>> BDI não é satisfeita."""


class ProtocolTimeoutError(Exception):
    """Levantada quando uma restrição temporal {t..t+timeout} AUML expira."""


@dataclass
class BDICondition:
    """Representa uma condição com modalidade BDI (believe, desire, intend) segundo AUML Fig. 8."""

    modality: str  # "believe" | "desire" | "intend"
    expression: str
    evaluator: Callable[[dict[str, Any]], bool] | None = None

    def format_auml(self, agent_ref: str = "self") -> str:
        return f"{self.modality}({agent_ref}, {self.expression})"

    def verify(self, context: dict[str, Any]) -> bool:
        if self.evaluator is None:
            return True
        return bool(self.evaluator(context))


@dataclass
class ACLMessage:
    """Envelope FIPA ACL sobre JSON-HTTP aderente à especificação AUML (Huget, 2004)."""

    performative: ACLPerformative
    sender: str
    receiver: str
    protocol: str
    content: dict[str, Any] = field(default_factory=dict)
    conversation_id: str = field(default_factory=lambda: uuid.uuid4().hex[:16])
    ontology: str = "TEIA-BNCC-Ontology"
    content_language: str = "TEIA-JSON-SL v1.0"
    blocking: bool = False
    timeout_ms: int | None = None
    created_monotonic: float = field(default_factory=time.monotonic)
    bdi_precondition: str = ""
    bdi_postcondition: str = ""

    def check_timeout(self) -> None:
        if self.timeout_ms is None:
            return
        elapsed_ms = (time.monotonic() - self.created_monotonic) * 1000.0
        if elapsed_ms > self.timeout_ms:
            raise ProtocolTimeoutError(
                f"Restrição temporal AUML expirada em {self.protocol}: "
                f"{elapsed_ms:.1f}ms > {self.timeout_ms}ms."
            )

    def to_dict(self) -> dict[str, Any]:
        return {
            "performative": self.performative.value,
            "sender": self.sender,
            "receiver": self.receiver,
            "conversation_id": self.conversation_id,
            "protocol": self.protocol,
            "ontology": self.ontology,
            "content_language": self.content_language,
            "blocking": self.blocking,
            "timeout_ms": self.timeout_ms,
            "content": self.content,
            "bdi_precondition": self.bdi_precondition,
            "bdi_postcondition": self.bdi_postcondition,
        }


def validate_acl_dict(data: dict[str, Any]) -> dict[str, Any]:
    """Validação determinística em Python (paridade exata com rust-gateway/src/mas_validator.rs)."""
    started = time.perf_counter()
    errors: list[str] = []
    valid_perfs = {p.value for p in ACLPerformative}

    perf = str(data.get("performative") or "").strip().lower()
    if perf not in valid_perfs:
        errors.append(
            f"Performativo FIPA ACL inválido '{perf}'. Permitidos: {', '.join(sorted(valid_perfs))}."
        )
    for req_field in ("sender", "receiver", "conversation_id", "protocol", "ontology"):
        if not str(data.get(req_field) or "").strip():
            errors.append(f"Campo '{req_field}' é obrigatório no envelope FIPA ACL.")
    if data.get("content") is None:
        errors.append("Campo 'content' (payload estruturado) é obrigatório.")
    timeout_ms = data.get("timeout_ms")
    if timeout_ms is not None:
        try:
            t = int(timeout_ms)
            if t <= 0 or t > 600_000:
                errors.append("Campo 'timeout_ms' deve estar entre 1 e 600000 ms.")
        except (TypeError, ValueError):
            errors.append("Campo 'timeout_ms' inválido.")

    elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
    return {
        "valid": len(errors) == 0,
        "engine": "teia-django-fipa-acl-validator",
        "elapsed_ms": elapsed_ms,
        "performative": perf,
        "content_language": data.get("content_language") or "TEIA-JSON-SL v1.0",
        "blocking": bool(data.get("blocking", False)),
        "errors": errors,
    }
