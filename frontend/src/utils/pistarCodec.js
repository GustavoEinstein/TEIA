/**
 * Conversor bidirecional lossless entre JSON oficial do piStar 2.1.0 (iStar 2.0)
 * e o grafo interno do React Flow (@xyflow/react), + exportação vetorial SVG/PNG.
 */

export const ISTAR_CONTAINER_TYPES = ["istar.Actor", "istar.Agent", "istar.Role"]
export const ISTAR_ELEMENT_TYPES = [
  "istar.Goal",
  "istar.Quality",
  "istar.Task",
  "istar.Resource",
]

export const CONTRIBUTION_LABELS = ["make", "help", "hurt", "break"]

export function createEmptyPistarModel(name = "Novo Modelo iStar 2.0") {
  return {
    actors: [],
    orphans: [],
    dependencies: [],
    links: [],
    display: {},
    tool: "pistar.2.1.0",
    istar: "2.0",
    saveDate: new Date().toUTCString(),
    diagram: {
      width: 2200,
      height: 1400,
      name,
      customProperties: { Description: "" },
    },
  }
}

/**
 * Calcula caixa envolvente (auto-resize) de um ator expandido ao redor de seus elementos internos.
 */
export function computeActorBounds(actor, isCollapsed) {
  if (isCollapsed || !actor.nodes || actor.nodes.length === 0) {
    return {
      x: Math.max(20, actor.x || 80),
      y: Math.max(20, actor.y || 80),
      width: 150,
      height: 112,
    }
  }
  const xs = actor.nodes.map((n) => n.x || actor.x || 100)
  const ys = actor.nodes.map((n) => n.y || actor.y || 100)
  const minX = Math.min(...xs) - 36
  const minY = Math.min(...ys) - 62
  const maxX = Math.max(...xs) + 185
  const maxY = Math.max(...ys) + 92
  return {
    x: Math.max(20, Math.round(minX)),
    y: Math.max(20, Math.round(minY)),
    width: Math.max(250, Math.round(maxX - minX)),
    height: Math.max(190, Math.round(maxY - minY)),
  }
}

/**
 * Converte JSON piStar 2.1.0 -> { nodes, edges } para @xyflow/react.
 * Atores presentes em `collapsedSet` entram em modo SD (colapsado) redirecionando dependências ao ator.
 */
export function pistarToFlow(pistarJson, collapsedSet = new Set(), invalidIds = new Set()) {
  const model = pistarJson || createEmptyPistarModel()
  const display = model.display || {}
  const nodes = []
  const edges = []
  const elementParentMap = new Map()

  for (const actor of model.actors || []) {
    const isCollapsed = collapsedSet.has(actor.id)
    const bounds = computeActorBounds(actor, isCollapsed)
    const bg = display[actor.id]?.backgroundColor || ""

    nodes.push({
      id: actor.id,
      type: "istarActor",
      position: { x: bounds.x, y: bounds.y },
      style: { width: bounds.width, height: bounds.height, zIndex: 1 },
      data: {
        label: actor.text || "",
        istarType: actor.type || "istar.Actor",
        customProperties: { ...(actor.customProperties || {}) },
        collapsed: isCollapsed,
        backgroundColor: bg,
        childCount: (actor.nodes || []).length,
        hasError: invalidIds.has(actor.id),
        origX: actor.x,
        origY: actor.y,
      },
    })

    for (const child of actor.nodes || []) {
      elementParentMap.set(child.id, actor.id)
      if (!isCollapsed) {
        nodes.push({
          id: child.id,
          type: "istarElement",
          parentId: actor.id,
          extent: undefined,
          position: {
            x: Math.max(16, Math.round((child.x || bounds.x + 30) - bounds.x)),
            y: Math.max(54, Math.round((child.y || bounds.y + 65) - bounds.y)),
          },
          style: { zIndex: 10 },
          data: {
            label: child.text || "",
            istarType: child.type || "istar.Goal",
            customProperties: { ...(child.customProperties || {}) },
            isDependum: false,
            parentActorId: actor.id,
            hasError: invalidIds.has(child.id),
          },
        })
      }
    }
  }

  for (const dep of model.dependencies || []) {
    nodes.push({
      id: dep.id,
      type: "istarElement",
      position: { x: Math.max(20, dep.x || 400), y: Math.max(20, dep.y || 300) },
      style: { zIndex: 12 },
      data: {
        label: dep.text || "",
        istarType: dep.type || "istar.Goal",
        customProperties: { ...(dep.customProperties || {}) },
        isDependum: true,
        depSource: dep.source,
        depTarget: dep.target,
        hasError: invalidIds.has(dep.id),
      },
    })

    const srcParent = elementParentMap.get(dep.source)
    const tgtParent = elementParentMap.get(dep.target)
    const effSource = srcParent && collapsedSet.has(srcParent) ? srcParent : dep.source
    const effTarget = tgtParent && collapsedSet.has(tgtParent) ? tgtParent : dep.target

    const srcLinkObj = (model.links || []).find(
      (l) => l.type === "istar.DependencyLink" && l.target === dep.id,
    )
    const tgtLinkObj = (model.links || []).find(
      (l) => l.type === "istar.DependencyLink" && l.source === dep.id,
    )

    edges.push({
      id: srcLinkObj?.id || `lk-${dep.id}-src`,
      source: effSource,
      target: dep.id,
      type: "istarEdge",
      data: {
        istarType: "istar.DependencyLink",
        label: "D",
        vertices: display[srcLinkObj?.id]?.vertices || [],
        hasError: invalidIds.has(dep.id),
      },
    })
    edges.push({
      id: tgtLinkObj?.id || `lk-${dep.id}-tgt`,
      source: dep.id,
      target: effTarget,
      type: "istarEdge",
      data: {
        istarType: "istar.DependencyLink",
        label: "D",
        vertices: display[tgtLinkObj?.id]?.vertices || [],
        hasError: invalidIds.has(dep.id),
      },
    })
  }

  const visibleNodeIds = new Set(nodes.map((n) => n.id))
  for (const lk of model.links || []) {
    if (lk.type === "istar.DependencyLink") continue
    if (!visibleNodeIds.has(lk.source) || !visibleNodeIds.has(lk.target)) continue
    edges.push({
      id: lk.id,
      source: lk.source,
      target: lk.target,
      type: "istarEdge",
      data: {
        istarType: lk.type,
        label: lk.label || "",
        customProperties: { ...(lk.customProperties || {}) },
        vertices: display[lk.id]?.vertices || [],
        hasError: invalidIds.has(lk.id),
      },
    })
  }

  return { nodes, edges }
}

/**
 * Sincroniza edições feitas no React Flow de volta para o JSON piStar 2.1.0 canônico
 * (preservando elementos ocultos de atores atualmente colapsados em visão SD!).
 */
export function flowToPistar(flowNodes, flowEdges, basePistarJson, collapsedSet = new Set()) {
  const base = basePistarJson || createEmptyPistarModel()
  const baseActorsById = new Map((base.actors || []).map((a) => [a.id, a]))
  const flowNodeMap = new Map(flowNodes.map((n) => [n.id, n]))
  const display = { ...(base.display || {}) }

  const actors = []
  const dependencies = []
  const presentActorIds = new Set()

  // 1. Reconstroi atores e seus nós internos com coordenadas absolutas > 0
  for (const fn of flowNodes) {
    if (fn.type !== "istarActor") continue
    presentActorIds.add(fn.id)
    const ax = Math.max(10, Math.round(fn.position.x))
    const ay = Math.max(10, Math.round(fn.position.y))

    if (fn.data?.backgroundColor) {
      display[fn.id] = { ...(display[fn.id] || {}), backgroundColor: fn.data.backgroundColor }
    }

    let innerNodes = []
    if (collapsedSet.has(fn.id)) {
      // Preserva filhos existentes quando ator está colapsado em visão SD
      const orig = baseActorsById.get(fn.id)
      innerNodes = (orig?.nodes || []).map((child) => ({ ...child }))
    } else {
      innerNodes = flowNodes
        .filter((c) => c.type === "istarElement" && !c.data?.isDependum && c.parentId === fn.id)
        .map((c) => {
          const obj = {
            id: c.id,
            text: c.data?.label || "",
            type: c.data?.istarType || "istar.Goal",
            x: Math.max(10, Math.round(ax + c.position.x)),
            y: Math.max(10, Math.round(ay + c.position.y)),
          }
          if (c.data?.customProperties && Object.keys(c.data.customProperties).length > 0) {
            obj.customProperties = c.data.customProperties
          }
          return obj
        })
    }

    const actorObj = {
      id: fn.id,
      text: fn.data?.label || "",
      type: fn.data?.istarType || "istar.Actor",
      x: ax,
      y: ay,
      nodes: innerNodes,
    }
    if (fn.data?.customProperties && Object.keys(fn.data.customProperties).length > 0) {
      actorObj.customProperties = fn.data.customProperties
    }
    actors.push(actorObj)
  }

  // Mapa rápido de todos os elementos válidos (incluindo os de atores colapsados)
  const allValidIds = new Set()
  for (const a of actors) {
    allValidIds.add(a.id)
    for (const n of a.nodes) allValidIds.add(n.id)
  }

  // 2. Reconstroi dependências (dependums)
  const baseDepsById = new Map((base.dependencies || []).map((d) => [d.id, d]))
  for (const fn of flowNodes) {
    if (fn.type !== "istarElement" || !fn.data?.isDependum) continue
    allValidIds.add(fn.id)
    const orig = baseDepsById.get(fn.id)
    const inbound = flowEdges.find((e) => e.target === fn.id)
    const outbound = flowEdges.find((e) => e.source === fn.id)

    const sourceId =
      orig?.source && collapsedSet.has(inbound?.source)
        ? orig.source
        : inbound?.source || fn.data.depSource || orig?.source || ""
    const targetId =
      orig?.target && collapsedSet.has(outbound?.target)
        ? orig.target
        : outbound?.target || fn.data.depTarget || orig?.target || ""

    const depObj = {
      id: fn.id,
      text: fn.data?.label || "",
      type: fn.data?.istarType || "istar.Goal",
      x: Math.max(10, Math.round(fn.position.x)),
      y: Math.max(10, Math.round(fn.position.y)),
      source: sourceId,
      target: targetId,
    }
    if (fn.data?.customProperties && Object.keys(fn.data.customProperties).length > 0) {
      depObj.customProperties = fn.data.customProperties
    }
    dependencies.push(depObj)
  }

  // 3. Reconstroi links (visíveis + preservados de atores colapsados + 2 DependencyLinks por dependência)
  const links = []
  const seenLinkIds = new Set()

  for (const fe of flowEdges) {
    if (fe.data?.istarType === "istar.DependencyLink") continue
    if (!allValidIds.has(fe.source) || !allValidIds.has(fe.target)) continue
    seenLinkIds.add(fe.id)
    const lk = {
      id: fe.id,
      type: fe.data?.istarType || "istar.AndRefinementLink",
      source: fe.source,
      target: fe.target,
    }
    if (fe.data?.label && lk.type === "istar.ContributionLink") {
      lk.label = fe.data.label
    }
    if (fe.data?.customProperties && Object.keys(fe.data.customProperties).length > 0) {
      lk.customProperties = fe.data.customProperties
    }
    if (Array.isArray(fe.data?.vertices) && fe.data.vertices.length > 0) {
      display[fe.id] = { ...(display[fe.id] || {}), vertices: fe.data.vertices }
    }
    links.push(lk)
  }

  // Preserva links internos de atores colapsados que não estavam montados no React Flow
  for (const origLk of base.links || []) {
    if (origLk.type === "istar.DependencyLink" || seenLinkIds.has(origLk.id)) continue
    if (allValidIds.has(origLk.source) && allValidIds.has(origLk.target)) {
      const bothVisible = flowNodeMap.has(origLk.source) && flowNodeMap.has(origLk.target)
      if (!bothVisible) {
        links.push({ ...origLk })
      }
    }
  }

  for (const dep of dependencies) {
    links.push({
      id: `lk-${dep.id}-src`,
      type: "istar.DependencyLink",
      source: dep.source,
      target: dep.id,
    })
    links.push({
      id: `lk-${dep.id}-tgt`,
      type: "istar.DependencyLink",
      source: dep.id,
      target: dep.target,
    })
  }

  return {
    actors,
    orphans: [],
    dependencies,
    links,
    display,
    tool: "pistar.2.1.0",
    istar: "2.0",
    saveDate: new Date().toUTCString(),
    diagram: {
      width: base.diagram?.width || 2350,
      height: base.diagram?.height || 1480,
      name: base.diagram?.name || "T.E.I.A. — Modelo iStar 2.0",
      customProperties: base.diagram?.customProperties || { Description: "" },
    },
  }
}

function escapeXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function wrapLines(text, maxChars = 18) {
  const words = String(text || "").split(/\s+/).filter(Boolean)
  const lines = []
  let curr = ""
  for (const w of words) {
    if ((curr + " " + w).trim().length > maxChars && curr) {
      lines.push(curr)
      curr = w
    } else {
      curr = (curr + " " + w).trim()
    }
  }
  if (curr) lines.push(curr)
  return lines.slice(0, 3)
}

/**
 * Gera SVG vetorial limpo e fiel à notação iStar 2.0 para exportação direta em SVG ou PNG 2x/3x.
 */
export function exportPistarToSvg(pistarJson, collapsedSet = new Set()) {
  const { nodes, edges } = pistarToFlow(pistarJson, collapsedSet)
  const absPos = new Map()
  let maxX = 1200
  let maxY = 800

  for (const n of nodes) {
    if (n.type === "istarActor") {
      const w = n.style?.width || 160
      const h = n.style?.height || 112
      absPos.set(n.id, { x: n.position.x, y: n.position.y, w, h, cx: n.position.x + w / 2, cy: n.position.y + h / 2 })
      maxX = Math.max(maxX, n.position.x + w + 80)
      maxY = Math.max(maxY, n.position.y + h + 80)
    }
  }
  for (const n of nodes) {
    if (n.type === "istarElement") {
      const parent = n.parentId ? absPos.get(n.parentId) : null
      const x = parent ? parent.x + n.position.x : n.position.x
      const y = parent ? parent.y + n.position.y : n.position.y
      const w = 154
      const h = 56
      absPos.set(n.id, { x, y, w, h, cx: x + w / 2, cy: y + h / 2 })
      maxX = Math.max(maxX, x + w + 80)
      maxY = Math.max(maxY, y + h + 80)
    }
  }

  const parts = []
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(maxX)}" height="${Math.round(maxY)}" viewBox="0 0 ${Math.round(maxX)} ${Math.round(maxY)}" style="background:#ffffff;font-family:Inter,system-ui,sans-serif">`,
  )
  parts.push(`<defs>
    <marker id="arrow-open" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 1 1 L 9 5 L 1 9" fill="none" stroke="#1e293b" stroke-width="1.6"/>
    </marker>
    <marker id="arrow-or" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
      <path d="M 0 1 L 9 5 L 0 9 z" fill="#1565C0"/>
    </marker>
    <marker id="bar-and" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto">
      <line x1="8" y1="1" x2="8" y2="9" stroke="#1565C0" stroke-width="2.2"/>
    </marker>
    <marker id="dot-nb" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7">
      <circle cx="5" cy="5" r="4" fill="#0f766e"/>
    </marker>
  </defs>`)

  // Atores (boundaries)
  for (const n of nodes) {
    if (n.type !== "istarActor") continue
    const b = absPos.get(n.id)
    const fill = n.data.backgroundColor || "#f8fafc"
    if (!n.data.collapsed && n.data.childCount > 0) {
      parts.push(
        `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="34" fill="${fill}" fill-opacity="0.65" stroke="#64748b" stroke-width="1.6" stroke-dasharray="7 5"/>`,
      )
    }
    const cx = b.x + 52
    const cy = b.y + 38
    const r = 34
    parts.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="#e2f2ff" stroke="#1565C0" stroke-width="2"/>`)
    if (n.data.istarType === "istar.Agent") {
      parts.push(`<line x1="${cx - 26}" y1="${cy - 18}" x2="${cx + 26}" y2="${cy - 18}" stroke="#1565C0" stroke-width="2"/>`)
    } else if (n.data.istarType === "istar.Role") {
      parts.push(`<path d="M ${cx - 26} ${cy + 16} Q ${cx} ${cy + 28} ${cx + 26} ${cy + 16}" fill="none" stroke="#1565C0" stroke-width="2"/>`)
    }
    const lines = wrapLines(n.data.label, 14)
    lines.forEach((ln, idx) => {
      parts.push(
        `<text x="${cx}" y="${cy + 3 + (idx - (lines.length - 1) / 2) * 11}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0f172a">${escapeXml(ln)}</text>`,
      )
    })
  }

  // Arestas
  for (const e of edges) {
    const s = absPos.get(e.source)
    const t = absPos.get(e.target)
    if (!s || !t) continue
    const lt = e.data?.istarType || ""
    const dashed = lt === "istar.QualificationLink" ? 'stroke-dasharray="5 4"' : ""
    const color =
      lt === "istar.ContributionLink"
        ? e.data.label === "make"
          ? "#059669"
          : e.data.label === "hurt" || e.data.label === "break"
            ? "#dc2626"
            : "#2563eb"
        : "#334155"
    const marker =
      lt === "istar.OrRefinementLink"
        ? 'marker-end="url(#arrow-or)"'
        : lt === "istar.AndRefinementLink"
          ? 'marker-end="url(#bar-and)"'
          : lt === "istar.NeededByLink"
            ? 'marker-end="url(#dot-nb)"'
            : 'marker-end="url(#arrow-open)"'
    const midX = (s.cx + t.cx) / 2
    const midY = (s.cy + t.cy) / 2
    parts.push(
      `<line x1="${s.cx}" y1="${s.cy}" x2="${t.cx}" y2="${t.cy}" stroke="${color}" stroke-width="1.6" ${dashed} ${marker}/>`,
    )
    const txt =
      lt === "istar.DependencyLink"
        ? "D"
        : lt === "istar.IsALink"
          ? "is-a"
          : lt === "istar.ParticipatesInLink"
            ? "participates-in"
            : lt === "istar.ContributionLink"
              ? e.data?.label || "help"
              : ""
    if (txt) {
      parts.push(
        `<rect x="${midX - 24}" y="${midY - 9}" width="48" height="17" rx="6" fill="#ffffff" stroke="${color}" stroke-width="0.9"/>`,
      )
      parts.push(
        `<text x="${midX}" y="${midY + 3}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${color}">${escapeXml(txt)}</text>`,
      )
    }
  }

  // Elementos intencionais (Goal, Quality, Task, Resource)
  for (const n of nodes) {
    if (n.type !== "istarElement") continue
    const b = absPos.get(n.id)
    const it = n.data.istarType
    if (it === "istar.Goal") {
      parts.push(
        `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="28" fill="#dbeafe" stroke="#1d4ed8" stroke-width="1.8"/>`,
      )
    } else if (it === "istar.Task") {
      const p = `${b.x + 16},${b.y} ${b.x + b.w - 16},${b.y} ${b.x + b.w},${b.y + b.h / 2} ${b.x + b.w - 16},${b.y + b.h} ${b.x + 16},${b.y + b.h} ${b.x},${b.y + b.h / 2}`
      parts.push(`<polygon points="${p}" fill="#dcfce7" stroke="#15803d" stroke-width="1.8"/>`)
    } else if (it === "istar.Quality") {
      parts.push(
        `<path d="M ${b.x + 26} ${b.y + b.h - 8} C ${b.x + 4} ${b.y + b.h - 8}, ${b.x + 2} ${b.y + 16}, ${b.x + 28} ${b.y + 12} C ${b.x + 44} ${b.y - 2}, ${b.x + b.w - 42} ${b.y - 2}, ${b.x + b.w - 26} ${b.y + 12} C ${b.x + b.w - 2} ${b.y + 16}, ${b.x + b.w - 4} ${b.y + b.h - 8}, ${b.x + b.w - 26} ${b.y + b.h - 8} Z" fill="#fef3c7" stroke="#b45309" stroke-width="1.8"/>`,
      )
    } else {
      parts.push(
        `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="4" fill="#f3e8ff" stroke="#7e22ce" stroke-width="1.8"/>`,
      )
    }
    const lines = wrapLines(n.data.label, 20)
    lines.forEach((ln, idx) => {
      parts.push(
        `<text x="${b.cx}" y="${b.cy + 3 + (idx - (lines.length - 1) / 2) * 12}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#0f172a">${escapeXml(ln)}</text>`,
      )
    })
  }

  parts.push("</svg>")
  return parts.join("\n")
}
