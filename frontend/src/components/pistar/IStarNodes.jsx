import React, { useState } from "react"
import { Handle, Position } from "@xyflow/react"
import { ChevronDown, ChevronRight, AlertCircle } from "lucide-react"

/**
 * Nó Container iStar 2.0: Actor (círculo), Agent (barra superior), Role (arco inferior)
 * com boundary tracejado auto-redimensionável e colapso SD <-> SR via Alt+Click ou botão.
 */
export function IStarActorNode({ id, data, selected }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(data.label || "")

  const isAgent = data.istarType === "istar.Agent"
  const isRole = data.istarType === "istar.Role"
  const collapsed = Boolean(data.collapsed)
  const hasBoundary = !collapsed && (data.childCount > 0 || data.forceExpanded)

  const commit = () => {
    setEditing(false)
    if (data.onRename && draft.trim() !== (data.label || "")) {
      data.onRename(id, draft.trim() || "Ator")
    }
  }

  const handleClick = (e) => {
    if (e.altKey && data.onToggleCollapse) {
      e.stopPropagation()
      data.onToggleCollapse(id)
    }
  }

  const badgeTypeLabel = isAgent ? "Agent" : isRole ? "Role" : "Actor"

  return (
    <div
      onClick={handleClick}
      title="Alt+Clique para alternar visão SD (colapsar) / SR (expandir)"
      className={`w-full h-full relative transition-all ${
        hasBoundary
          ? "rounded-[34px] border-2 border-dashed"
          : "flex items-center justify-center"
      } ${
        data.hasError
          ? "border-red-500 ring-2 ring-red-400/40"
          : selected
            ? "border-[#1565C0] ring-2 ring-blue-400/40"
            : "border-slate-400/80 dark:border-slate-600"
      }`}
      style={{
        backgroundColor: hasBoundary
          ? data.backgroundColor || "rgba(241, 245, 249, 0.55)"
          : "transparent",
      }}
    >
      <Handle type="target" position={Position.Left} className="!w-2.5 !h-2.5 !bg-[#1565C0]" />
      <Handle type="source" position={Position.Right} className="!w-2.5 !h-2.5 !bg-[#1565C0]" />
      <Handle type="target" position={Position.Top} id="t-top" className="!w-2 !h-2 !bg-slate-400" />
      <Handle type="source" position={Position.Bottom} id="s-bot" className="!w-2 !h-2 !bg-slate-400" />

      {/* Círculo oficial iStar 2.0 (Actor / Agent / Role) */}
      <div
        onDoubleClick={(e) => {
          e.stopPropagation()
          setDraft(data.label || "")
          setEditing(true)
        }}
        className={`${
          hasBoundary ? "absolute -top-5 left-4" : "relative"
        } w-[108px] h-[108px] rounded-full bg-sky-50 dark:bg-slate-800 border-2 ${
          data.hasError
            ? "border-red-500"
            : selected
              ? "border-[#1565C0] shadow-md"
              : "border-[#1565C0]/80 dark:border-blue-400"
        } flex flex-col items-center justify-center px-2.5 text-center shadow-sm select-none overflow-hidden`}
      >
        {/* Linha horizontal superior para Agent (iStar 2.0) */}
        {isAgent && (
          <div className="absolute top-3.5 left-3 right-3 h-[2px] bg-[#1565C0] dark:bg-blue-400 rounded-full" />
        )}

        {/* Arco inferior para Role (iStar 2.0) */}
        {isRole && (
          <svg
            viewBox="0 0 100 22"
            className="absolute bottom-1.5 left-2 right-2 w-[90px] h-4 pointer-events-none"
          >
            <path
              d="M 10 4 Q 50 22 90 4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              className="text-[#1565C0] dark:text-blue-400"
            />
          </svg>
        )}

        <span className="text-[9px] font-black uppercase tracking-wider text-[#1565C0]/75 dark:text-blue-300/80 mb-0.5">
          {badgeTypeLabel}
        </span>

        {editing ? (
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit()
              if (e.key === "Escape") setEditing(false)
            }}
            className="w-[88px] text-[10px] font-bold text-center bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-blue-400 rounded px-1 py-0.5 outline-none"
          />
        ) : (
          <span className="text-[10.5px] font-extrabold leading-tight text-slate-900 dark:text-white line-clamp-3">
            {data.label}
          </span>
        )}

        {/* Botão rápido de colapso SD <-> SR */}
        {data.childCount > 0 && data.onToggleCollapse && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              data.onToggleCollapse(id)
            }}
            title={collapsed ? "Expandir ator (visão SR)" : "Colapsar ator (visão SD)"}
            className="mt-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-white/90 dark:bg-slate-900/90 text-[9px] font-bold text-[#1565C0] dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 cursor-pointer"
          >
            {collapsed ? <ChevronRight size={10} /> : <ChevronDown size={10} />}
            <span>{collapsed ? `SR (${data.childCount})` : "SD"}</span>
          </button>
        )}

        {data.hasError && (
          <span
            title="Violação iStar 2.0 detectada pelo validador Rust"
            className="absolute top-1.5 right-2 text-red-500"
          >
            <AlertCircle size={13} />
          </span>
        )}
      </div>
    </div>
  )
}

/**
 * Nó Elemento Intencional iStar 2.0:
 * Goal (pílula), Quality (nuvem SVG), Task (hexágono SVG), Resource (retângulo).
 */
export function IStarElementNode({ id, data, selected }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(data.label || "")

  const it = data.istarType || "istar.Goal"
  const propCount = Object.keys(data.customProperties || {}).length

  const commit = () => {
    setEditing(false)
    if (data.onRename && draft.trim() !== (data.label || "")) {
      data.onRename(id, draft.trim() || "Elemento")
    }
  }

  const strokeColor = data.hasError
    ? "#ef4444"
    : selected
      ? "#1565C0"
      : it === "istar.Goal"
        ? "#1d4ed8"
        : it === "istar.Task"
          ? "#15803d"
          : it === "istar.Quality"
            ? "#b45309"
            : "#7e22ce"

  const fillColor =
    it === "istar.Goal"
      ? "#dbeafe"
      : it === "istar.Task"
        ? "#dcfce7"
        : it === "istar.Quality"
          ? "#fef3c7"
          : "#f3e8ff"

  return (
    <div
      onDoubleClick={(e) => {
        e.stopPropagation()
        setDraft(data.label || "")
        setEditing(true)
      }}
      className={`relative w-[158px] h-[58px] flex items-center justify-center select-none ${
        selected ? "drop-shadow-md scale-[1.02]" : ""
      } transition-transform`}
    >
      <Handle type="target" position={Position.Left} className="!w-2 !h-2 !bg-slate-600" />
      <Handle type="source" position={Position.Right} className="!w-2 !h-2 !bg-slate-600" />
      <Handle type="target" position={Position.Top} id="t-top" className="!w-2 !h-2 !bg-slate-500" />
      <Handle type="source" position={Position.Bottom} id="s-bot" className="!w-2 !h-2 !bg-slate-500" />

      {/* Forma SVG oficial iStar 2.0 */}
      <svg viewBox="0 0 158 58" className="absolute inset-0 w-full h-full pointer-events-none">
        {it === "istar.Goal" && (
          <rect
            x="2"
            y="2"
            width="154"
            height="54"
            rx="27"
            fill={fillColor}
            stroke={strokeColor}
            strokeWidth={selected || data.hasError ? "2.6" : "1.8"}
          />
        )}
        {it === "istar.Task" && (
          <polygon
            points="16,2 142,2 156,29 142,56 16,56 2,29"
            fill={fillColor}
            stroke={strokeColor}
            strokeWidth={selected || data.hasError ? "2.6" : "1.8"}
          />
        )}
        {it === "istar.Quality" && (
          <path
            d="M 24 50 C 4 50, 2 18, 26 14 C 42 1, 116 1, 132 14 C 156 18, 154 50, 134 50 Z"
            fill={fillColor}
            stroke={strokeColor}
            strokeWidth={selected || data.hasError ? "2.6" : "1.8"}
          />
        )}
        {it === "istar.Resource" && (
          <rect
            x="2"
            y="3"
            width="154"
            height="52"
            rx="4"
            fill={fillColor}
            stroke={strokeColor}
            strokeWidth={selected || data.hasError ? "2.6" : "1.8"}
          />
        )}
      </svg>

      {/* Rótulo editável inline UTF-8 */}
      <div className="relative z-10 px-4 text-center w-full">
        {editing ? (
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit()
              if (e.key === "Escape") setEditing(false)
            }}
            className="w-full text-[11px] font-bold text-center bg-white text-slate-900 border border-blue-500 rounded px-1 py-0.5 outline-none"
          />
        ) : (
          <span className="text-[10.5px] font-bold leading-tight text-slate-900 line-clamp-3 block">
            {data.label}
          </span>
        )}
      </div>

      {/* Badges discretos */}
      {data.isDependum && (
        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-1.5 py-0.2 rounded-full bg-slate-800 text-white text-[8px] font-black uppercase tracking-wider">
          Dependum
        </span>
      )}
      {propCount > 0 && (
        <span
          title={`${propCount} propriedade(s) customizada(s)`}
          className="absolute -bottom-1.5 right-3 w-3.5 h-3.5 rounded-full bg-[#1565C0] text-white text-[8px] font-black flex items-center justify-center"
        >
          {propCount}
        </span>
      )}
      {data.hasError && (
        <span className="absolute -top-2 right-1 text-red-600 bg-white rounded-full">
          <AlertCircle size={13} />
        </span>
      )}
    </div>
  )
}

export const istarNodeTypes = {
  istarActor: IStarActorNode,
  istarElement: IStarElementNode,
}
