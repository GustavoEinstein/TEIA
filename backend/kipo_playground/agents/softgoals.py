"""Avaliador explícito de Qualities (Softgoals) operacionais do T.E.I.A."""

from __future__ import annotations

from typing import Any

CONTRIBUTION_WEIGHTS: dict[str, int] = {
    "make": 2,
    "help": 1,
    "hurt": -1,
    "break": -2,
}


def classify_softgoal_status(score: int, has_break: bool, has_make: bool) -> str:
    if has_break and not has_make:
        return "Denied"
    if has_make and not has_break and score >= 2:
        return "Satisficed"
    if score > 0:
        return "Weakly Satisficed"
    if score < 0:
        return "Weakly Denied"
    return "Neutral"


def evaluate_operational_softgoals(
    *,
    bncc_valid_count: int,
    bncc_invalid_count: int,
    used_rust_validator: bool = True,
    used_local_llm: bool = True,
    llm_backend: str = "ollama_local",
    double_blind_preserved: bool = True,
) -> dict[str, Any]:
    """Calcula contribuições make/help/hurt/break para os Softgoals operacionais do T.E.I.A."""
    evaluations = []

    # 1. Aderência Rigorosa à BNCC
    if bncc_valid_count > 0 and bncc_invalid_count == 0:
        bncc_label = "make"
    elif bncc_valid_count > 0:
        bncc_label = "help"
    elif bncc_invalid_count > 0:
        bncc_label = "break"
    else:
        bncc_label = "hurt"
    bncc_w = CONTRIBUTION_WEIGHTS[bncc_label]
    evaluations.append({
        "softgoal": "Aderência Rigorosa à BNCC",
        "contribution": bncc_label,
        "weight": bncc_w,
        "status": classify_softgoal_status(bncc_w, bncc_label == "break", bncc_label == "make"),
        "evidence": f"{bncc_valid_count} código(s) oficial(is) validado(s); {bncc_invalid_count} descartado(s).",
    })

    # 2. Baixa Latência e Desempenho Operacional
    perf_score = 0
    perf_contribs = []
    if used_rust_validator:
        perf_score += 2
        perf_contribs.append({"source": "GatewayBNCCAgent (Rust)", "label": "make", "weight": 2})
    if llm_backend == "servidor_local":
        perf_score -= 1
        perf_contribs.append({"source": "Ollama CPU Fallback", "label": "hurt", "weight": -1})
    elif llm_backend in ("ollama_local", "acelerador_remoto", "gpu_remota"):
        perf_score += 1
        perf_contribs.append({"source": "Inferência Local", "label": "help", "weight": 1})
    evaluations.append({
        "softgoal": "Baixa Latência Operacional",
        "contribution": "make" if perf_score >= 2 else ("help" if perf_score > 0 else "hurt"),
        "weight": perf_score,
        "status": classify_softgoal_status(perf_score, False, used_rust_validator),
        "contributions": perf_contribs,
    })

    # 3. Privacidade e Soberania de Dados (LGPD)
    priv_score = (2 if used_local_llm else -2) + (2 if double_blind_preserved else -2)
    evaluations.append({
        "softgoal": "Privacidade e Soberania de Dados (LGPD)",
        "contribution": "make" if priv_score >= 2 else "break",
        "weight": priv_score,
        "status": classify_softgoal_status(priv_score, priv_score < 0, priv_score >= 2),
        "evidence": "Inferência local + blindagem duplo-cego ativa." if priv_score >= 2 else "Risco de vazamento.",
    })

    overall = sum(e["weight"] for e in evaluations)
    return {
        "overall_score": overall,
        "overall_status": classify_softgoal_status(overall, any(e["status"] == "Denied" for e in evaluations), overall >= 4),
        "softgoals": evaluations,
    }
