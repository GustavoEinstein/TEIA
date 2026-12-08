import React from "react"
import { BaseEdge, EdgeLabelRenderer, getBezierPath } from "@xyflow/react"

function getEdgeMeta(istarType, label) {
  switch (istarType) {
    case "istar.DependencyLink":
      return { text: "D", color: "#0f172a", bg: "#f8fafc", dashed: false }
    case "istar.AndRefinementLink":
      return { text: "AND", color: "#1565C0", bg: "#eff6ff", dashed: false }
    case "istar.OrRefinementLink":
      return { text: "OR", color: "#1d4ed8", bg: "#dbeafe", dashed: false }
    case "istar.NeededByLink":
      return { text: "● neededBy", color: "#0f766e", bg: "#f0fdfa", dashed: false }
    case "istar.QualificationLink":
      return { text: "qualifies", color: "#b45309", bg: "#fffbeb", dashed: true }
    case "istar.IsALink":
      return { text: "is-a", color: "#4338ca", bg: "#eef2ff", dashed: false }
    case "istar.ParticipatesInLink":
      return { text: "participates-in", color: "#0369a1", bg: "#f0f9ff", dashed: false }
    case "istar.ContributionLink": {
      const l = (label || "help").toLowerCase()
      const color =
        l === "make"
          ? "#059669"
          : l === "help"
            ? "#2563eb"
            : l === "hurt"
              ? "#d97706"
              : "#dc2626"
      const bg =
        l === "make"
          ? "#ecfdf5"
          : l === "help"
            ? "#eff6ff"
            : l === "hurt"
              ? "#fffbeb"
              : "#fef2f2"
      return { text: l, color, bg, dashed: false }
    }
    default:
      return { text: label || "", color: "#475569", bg: "#f8fafc", dashed: false }
  }
}

/**
 * Aresta iStar 2.0 suave com suporte a vértice editável (bendpoint) e destaque de erro sintático.
 */
export function IStarEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}) {
  const meta = getEdgeMeta(data?.istarType, data?.label)
  const vertex = Array.isArray(data?.vertices) && data.vertices.length > 0 ? data.vertices[0] : null

  let edgePath
  let labelX
  let labelY

  if (vertex && typeof vertex.x === "number" && typeof vertex.y === "number") {
    edgePath = `M ${sourceX},${sourceY} Q ${vertex.x},${vertex.y} ${targetX},${targetY}`
    labelX = 0.25 * sourceX + 0.5 * vertex.x + 0.25 * targetX
    labelY = 0.25 * sourceY + 0.5 * vertex.y + 0.25 * targetY
  } else {
    ;[edgePath, labelX, labelY] = getBezierPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
    })
  }

  const strokeColor = data?.hasError ? "#ef4444" : selected ? "#1565C0" : meta.color

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: strokeColor,
          strokeWidth: selected || data?.hasError ? 2.6 : 1.7,
          strokeDasharray: meta.dashed ? "6 4" : undefined,
        }}
      />
      {meta.text && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: "all",
              backgroundColor: data?.hasError ? "#fef2f2" : meta.bg,
              borderColor: strokeColor,
              color: strokeColor,
            }}
            className="px-1.5 py-0.5 rounded-md border text-[9.5px] font-extrabold shadow-xs whitespace-nowrap"
          >
            {meta.text}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

export const istarEdgeTypes = {
  istarEdge: IStarEdge,
}
