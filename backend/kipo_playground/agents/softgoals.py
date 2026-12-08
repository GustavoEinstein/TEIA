"""Avaliador explícito de Qualities (Softgoals) e validador iStar 2.0 / piStar (paridade com Rust)."""

from __future__ import annotations

import time
from typing import Any

CONTRIBUTION_WEIGHTS: dict[str, int] = {
    "make": 2,
    "help": 1,
    "hurt": -1,
    "break": -2,
}

CONTAINER_TYPES = {"istar.Actor", "istar.Agent", "istar.Role"}
INTENTIONAL_TYPES = {"istar.Goal", "istar.Quality", "istar.Task", "istar.Resource"}
GOAL_OR_TASK_TYPES = {"istar.Goal", "istar.Task"}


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
    llm_backend: str = "gpu_remota",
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

    # 2. Baixa Latência e Desempenho Operacional (Rust + GPU vs CPU fallback)
    perf_score = 0
    perf_contribs = []
    if used_rust_validator:
        perf_score += 2
        perf_contribs.append({"source": "GatewayBNCCAgent (Rust)", "label": "make", "weight": 2})
    if llm_backend == "servidor_local":
        perf_score -= 1
        perf_contribs.append({"source": "Ollama CPU Fallback", "label": "hurt", "weight": -1})
    elif llm_backend == "gpu_remota":
        perf_score += 1
        perf_contribs.append({"source": "Ollama GPU Dedicada", "label": "help", "weight": 1})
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


def _find_cycles(adj: dict[str, list[str]]) -> list[str]:
    visited: set[str] = set()
    stack: set[str] = set()
    cycles: list[str] = []

    def dfs(u: str) -> None:
        visited.add(u)
        stack.add(u)
        for v in adj.get(u, []):
            if v not in visited:
                dfs(v)
            elif v in stack:
                cycles.append(v)
        stack.remove(u)

    for node in list(adj.keys()):
        if node not in visited:
            dfs(node)
    return cycles


def validate_istar_model_python(model: dict[str, Any]) -> dict[str, Any]:
    """Validador iStar 2.0 / piStar em Python (paridade com rust-gateway/src/mas_validator.rs)."""
    started = time.perf_counter()
    errors: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []

    actors = model.get("actors")
    deps = model.get("dependencies") or []
    links = model.get("links") or []

    if not isinstance(actors, list):
        errors.append({
            "element_id": None,
            "link_id": None,
            "rule": "PISTAR_SCHEMA_ACTORS",
            "severity": "error",
            "message": "Campo obrigatório 'actors' ausente ou inválido no JSON piStar.",
            "suggestion": "Inclua um array 'actors' no schema piStar 2.1.0.",
        })
        actors = []

    elements: dict[str, dict[str, Any]] = {}
    actor_names: dict[str, str] = {}
    counts = {k: 0 for k in ("actors", "agents", "roles", "goals", "qualities", "tasks", "resources")}

    for a in actors:
        aid = str(a.get("id") or "").strip()
        atext = str(a.get("text") or "").strip()
        atype = str(a.get("type") or "").strip()
        if not aid:
            errors.append({
                "element_id": None,
                "link_id": None,
                "rule": "MISSING_ID",
                "severity": "error",
                "message": f"Ator '{atext}' sem atributo 'id'.",
                "suggestion": "Atribua um ID único ao ator.",
            })
            continue
        if atype not in CONTAINER_TYPES:
            errors.append({
                "element_id": aid,
                "link_id": None,
                "rule": "INVALID_ACTOR_TYPE",
                "severity": "error",
                "message": f"Tipo '{atype}' inválido para ator '{atext}'.",
                "suggestion": "Use 'istar.Actor', 'istar.Agent' ou 'istar.Role'.",
            })
        if (a.get("x") or 0) <= 0 or (a.get("y") or 0) <= 0:
            warnings.append({
                "element_id": aid,
                "link_id": None,
                "rule": "PISTAR_COORDS_POSITIVE",
                "severity": "warning",
                "message": f"Ator '{atext}' possui coordenadas x/y <= 0.",
                "suggestion": "Use x > 0 e y > 0 para compatibilidade com piStar.",
            })
        if atype == "istar.Actor":
            counts["actors"] += 1
        elif atype == "istar.Agent":
            counts["agents"] += 1
        elif atype == "istar.Role":
            counts["roles"] += 1
        actor_names[aid] = atext
        elements[aid] = {"id": aid, "text": atext, "type": atype, "parent": aid, "dependum": False}

        for n in a.get("nodes") or []:
            nid = str(n.get("id") or "").strip()
            ntext = str(n.get("text") or "").strip()
            ntype = str(n.get("type") or "").strip()
            if not nid:
                continue
            if ntype not in INTENTIONAL_TYPES:
                errors.append({
                    "element_id": nid,
                    "link_id": None,
                    "rule": "INVALID_NODE_TYPE",
                    "severity": "error",
                    "message": f"Tipo '{ntype}' inválido para elemento '{ntext}'.",
                    "suggestion": "Use Goal, Quality, Task ou Resource.",
                })
            if ntype == "istar.Goal":
                counts["goals"] += 1
            elif ntype == "istar.Quality":
                counts["qualities"] += 1
            elif ntype == "istar.Task":
                counts["tasks"] += 1
            elif ntype == "istar.Resource":
                counts["resources"] += 1
            elements[nid] = {"id": nid, "text": ntext, "type": ntype, "parent": aid, "dependum": False}

    depender_elmt_ids: set[str] = set()
    for d in deps:
        did = str(d.get("id") or "").strip()
        dtype = str(d.get("type") or "").strip()
        if did:
            elements[did] = {"id": did, "text": str(d.get("text") or ""), "type": dtype, "parent": None, "dependum": True}

    for d in deps:
        did = str(d.get("id") or "").strip()
        src = str(d.get("source") or "").strip()
        tgt = str(d.get("target") or "").strip()
        sm, tm = elements.get(src), elements.get(tgt)
        if not sm or not tm:
            errors.append({
                "element_id": did,
                "link_id": None,
                "rule": "DEPENDENCY_MISSING_ENDPOINT",
                "severity": "error",
                "message": f"Dependência '{did}' referencia origem/destino inexistente.",
                "suggestion": "Conecte depender e dependee válidos.",
            })
            continue
        if sm["parent"] == tm["parent"]:
            errors.append({
                "element_id": did,
                "link_id": None,
                "rule": "DEPENDENCY_SAME_ACTOR",
                "severity": "error",
                "message": f"Dependência '{did}' deve conectar dois atores distintos.",
                "suggestion": "Use refinamento/contribuição dentro do mesmo ator.",
            })
        if sm["type"] in INTENTIONAL_TYPES:
            depender_elmt_ids.add(src)

    ref_types_by_parent: dict[str, set[str]] = {}
    actor_pairs: dict[tuple[str, str], list[str]] = {}
    node_pairs: dict[tuple[str, str], set[str]] = {}
    ref_adj: dict[str, list[str]] = {}
    isa_adj: dict[str, list[str]] = {}
    quality_contribs: dict[str, list[dict[str, Any]]] = {}

    for lk in links:
        lid = str(lk.get("id") or "").strip()
        ltype = str(lk.get("type") or "").strip()
        src = str(lk.get("source") or "").strip()
        tgt = str(lk.get("target") or "").strip()
        if ltype == "istar.DependencyLink":
            continue
        sm, tm = elements.get(src), elements.get(tgt)
        if not sm or not tm:
            errors.append({
                "element_id": None,
                "link_id": lid,
                "rule": "LINK_MISSING_ENDPOINT",
                "severity": "error",
                "message": f"Link '{ltype}' referencia nó inexistente.",
                "suggestion": "Corrija source e target.",
            })
            continue
        pair = (src, tgt) if src < tgt else (tgt, src)
        if ltype == "istar.IsALink":
            if sm["type"] != tm["type"] or sm["type"] not in {"istar.Actor", "istar.Role"}:
                errors.append({
                    "element_id": src,
                    "link_id": lid,
                    "rule": "ISA_TYPE_MISMATCH",
                    "severity": "error",
                    "message": f"Is-A inválido: {sm['type']} -> {tm['type']} (apenas Actor→Actor ou Role→Role).",
                    "suggestion": "Use 'participates-in' para Agents.",
                })
            actor_pairs.setdefault(pair, []).append(lid)
            isa_adj.setdefault(src, []).append(tgt)
        elif ltype == "istar.ParticipatesInLink":
            actor_pairs.setdefault(pair, []).append(lid)
        elif ltype in {"istar.AndRefinementLink", "istar.OrRefinementLink"}:
            if sm["type"] not in GOAL_OR_TASK_TYPES or tm["type"] not in GOAL_OR_TASK_TYPES:
                errors.append({
                    "element_id": src,
                    "link_id": lid,
                    "rule": "REFINEMENT_INVALID_TYPE",
                    "severity": "error",
                    "message": f"Refinamento exige Goal/Task, encontrado {sm['type']} -> {tm['type']}.",
                    "suggestion": "Use refinamento apenas entre Goal e Task.",
                })
            if tgt in depender_elmt_ids:
                errors.append({
                    "element_id": tgt,
                    "link_id": lid,
                    "rule": "REFINE_DEPENDER_ELEMENT",
                    "severity": "error",
                    "message": f"Elemento '{tm['text']}' é dependerElmt e não pode ser refinado.",
                    "suggestion": "Mova a dependência para um filho.",
                })
            ref_types_by_parent.setdefault(tgt, set()).add(ltype)
            ref_adj.setdefault(src, []).append(tgt)
        elif ltype == "istar.NeededByLink":
            if sm["type"] != "istar.Resource" or tm["type"] != "istar.Task":
                errors.append({
                    "element_id": src,
                    "link_id": lid,
                    "rule": "NEEDEDBY_INVALID_TYPE",
                    "severity": "error",
                    "message": f"NeededBy exige Resource → Task; encontrado {sm['type']} → {tm['type']}.",
                    "suggestion": "Ligue Resource para Task no mesmo ator.",
                })
        elif ltype == "istar.ContributionLink":
            label = str(lk.get("label") or "").strip().lower()
            if tm["type"] != "istar.Quality":
                errors.append({
                    "element_id": tgt,
                    "link_id": lid,
                    "rule": "CONTRIBUTION_INVALID_TYPE",
                    "severity": "error",
                    "message": "Destino de Contribution deve ser Quality.",
                    "suggestion": "Aponte para uma Quality.",
                })
            if label not in CONTRIBUTION_WEIGHTS:
                errors.append({
                    "element_id": tgt,
                    "link_id": lid,
                    "rule": "CONTRIBUTION_INVALID_LABEL",
                    "severity": "error",
                    "message": f"Rótulo de contribuição '{label}' inválido.",
                    "suggestion": "Use make, help, hurt ou break.",
                })
            node_pairs.setdefault(pair, set()).add(ltype)
            quality_contribs.setdefault(tgt, []).append({
                "source_id": src,
                "source_text": sm["text"],
                "label": label,
                "weight": CONTRIBUTION_WEIGHTS.get(label, 0),
            })
        elif ltype == "istar.QualificationLink":
            if sm["type"] != "istar.Quality" or tm["type"] not in {"istar.Goal", "istar.Task", "istar.Resource"}:
                errors.append({
                    "element_id": src,
                    "link_id": lid,
                    "rule": "QUALIFICATION_INVALID_TYPE",
                    "severity": "error",
                    "message": "Qualification exige Quality → Goal/Task/Resource.",
                    "suggestion": "Origine em Quality.",
                })
            node_pairs.setdefault(pair, set()).add(ltype)

    for parent_id, rtypes in ref_types_by_parent.items():
        if len(rtypes) > 1:
            errors.append({
                "element_id": parent_id,
                "link_id": None,
                "rule": "MIXED_AND_OR_REFINEMENT",
                "severity": "error",
                "message": "Não é permitido misturar refinamento AND e OR no mesmo pai.",
                "suggestion": "Use apenas AND ou apenas OR.",
            })
    for pair, lids in actor_pairs.items():
        if len(lids) > 1:
            errors.append({
                "element_id": pair[0],
                "link_id": lids[-1],
                "rule": "MULTIPLE_ACTOR_LINKS",
                "severity": "error",
                "message": "Mais de um link de ator entre o mesmo par.",
                "suggestion": "Mantenha apenas is-a ou participates-in.",
            })
    for pair, ltypes in node_pairs.items():
        if "istar.ContributionLink" in ltypes and "istar.QualificationLink" in ltypes:
            errors.append({
                "element_id": pair[0],
                "link_id": None,
                "rule": "CONTRIBUTION_QUALIFICATION_CONFLICT",
                "severity": "error",
                "message": "Conflito entre Contribution e Qualification no mesmo par.",
                "suggestion": "Mantenha apenas um dos dois relacionamentos.",
            })
    for cid in _find_cycles(ref_adj):
        errors.append({
            "element_id": cid,
            "link_id": None,
            "rule": "REFINEMENT_CYCLE",
            "severity": "error",
            "message": f"Ciclo de refinamento detectado em '{cid}'.",
            "suggestion": "Remova a dependência circular.",
        })
    for cid in _find_cycles(isa_adj):
        errors.append({
            "element_id": cid,
            "link_id": None,
            "rule": "ISA_CYCLE",
            "severity": "error",
            "message": f"Ciclo is-a detectado em '{cid}'.",
            "suggestion": "Remova a herança circular.",
        })

    softgoals = []
    for elem in elements.values():
        if elem["type"] == "istar.Quality" and not elem["dependum"]:
            contribs = quality_contribs.get(elem["id"], [])
            score = sum(c["weight"] for c in contribs)
            has_make = any(c["label"] == "make" for c in contribs)
            has_break = any(c["label"] == "break" for c in contribs)
            softgoals.append({
                "id": elem["id"],
                "actor_id": elem["parent"] or "",
                "actor_name": actor_names.get(elem["parent"] or "", ""),
                "text": elem["text"],
                "score": score,
                "status": classify_softgoal_status(score, has_break, has_make),
                "contributions": contribs,
            })
    softgoals.sort(key=lambda item: (-item["score"], item["text"]))

    return {
        "valid": len(errors) == 0,
        "engine": "teia-django-istar2-validator",
        "elapsed_ms": round((time.perf_counter() - started) * 1000.0, 2),
        "errors": errors,
        "warnings": warnings,
        "summary": {**counts, "dependencies": len(deps), "links": len(links)},
        "softgoals": softgoals,
    }
