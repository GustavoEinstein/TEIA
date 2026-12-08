import React, { useState } from "react"
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  Trash2,
  Sliders,
  Sparkles,
  ShieldCheck,
} from "lucide-react"
import { CONTRIBUTION_LABELS } from "../../utils/pistarCodec"

const QUICK_PROP_KEYS = [
  "Description",
  "Camada",
  "Prioridade",
  "Custo",
  "Justificativa",
  "CodigoBNCC",
]

export default function PistarPropertiesPanel({
  selectedNode,
  selectedEdge,
  validation,
  validating,
  onUpdateNodeLabel,
  onUpdateNodeProps,
  onDeleteNode,
  onUpdateEdgeLabel,
  onUpdateEdgeVertex,
  onDeleteEdge,
  onFocusElement,
}) {
  const [newKey, setNewKey] = useState("Justificativa")
  const [newVal, setNewVal] = useState("")

  const propsObj = selectedNode?.data?.customProperties || {}

  const handleAddProp = () => {
    if (!selectedNode || !newKey.trim()) return
    onUpdateNodeProps(selectedNode.id, { ...propsObj, [newKey.trim()]: newVal.trim() })
    setNewVal("")
  }

  const handleRemoveProp = (k) => {
    if (!selectedNode) return
    const next = { ...propsObj }
    delete next[k]
    onUpdateNodeProps(selectedNode.id, next)
  }

  return (
    <div className="w-full lg:w-[340px] shrink-0 bg-white dark:bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-y-auto max-h-[78vh]">
      {/* Seção 1: Propriedades do Elemento ou Link Selecionado */}
      <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-3">
        <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          <Sliders size={14} className="text-[#1565C0]" /> Inspetor de Propriedades
        </h3>

        {selectedNode ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-[#1565C0] dark:text-blue-300 border border-blue-200/80 dark:border-blue-800">
                {selectedNode.data?.istarType}
              </span>
              <button
                type="button"
                onClick={() => onDeleteNode(selectedNode.id)}
                className="inline-flex items-center gap-1 text-xs font-bold text-red-600 hover:underline bg-transparent border-none cursor-pointer"
              >
                <Trash2 size={13} /> Remover
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Rótulo (UTF-8)
              </label>
              <input
                type="text"
                value={selectedNode.data?.label || ""}
                onChange={(e) => onUpdateNodeLabel(selectedNode.id, e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-[#1565C0]"
              />
            </div>

            {/* Propriedades Customizadas (estilo piStar) */}
            <div>
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                Propriedades Customizadas
              </p>
              <div className="space-y-1.5 mb-2">
                {Object.entries(propsObj).length === 0 ? (
                  <p className="text-[11px] text-slate-400 italic">
                    Nenhuma propriedade extra (adicione Custo, Prioridade, BNCC...).
                  </p>
                ) : (
                  Object.entries(propsObj).map(([k, v]) => (
                    <div
                      key={k}
                      className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/60 px-2 py-1 rounded-lg border border-slate-200/70 dark:border-slate-700"
                    >
                      <span className="text-[10px] font-extrabold text-slate-600 dark:text-slate-300 shrink-0">
                        {k}:
                      </span>
                      <input
                        type="text"
                        value={String(v ?? "")}
                        onChange={(e) =>
                          onUpdateNodeProps(selectedNode.id, { ...propsObj, [k]: e.target.value })
                        }
                        className="flex-1 min-w-0 bg-transparent text-[11px] text-slate-800 dark:text-slate-200 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveProp(k)}
                        className="text-slate-400 hover:text-red-500 bg-transparent border-none cursor-pointer"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex gap-1.5">
                  <select
                    value={newKey}
                    onChange={(e) => setNewKey(e.target.value)}
                    className="w-1/2 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {QUICK_PROP_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Valor..."
                    value={newVal}
                    onChange={(e) => setNewVal(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleAddProp()}
                    className="w-1/2 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] text-slate-800 dark:text-white outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddProp}
                  className="w-full inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer border-none"
                >
                  <Plus size={12} /> Adicionar Propriedade
                </button>
              </div>
            </div>
          </div>
        ) : selectedEdge ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                {selectedEdge.data?.istarType}
              </span>
              <button
                type="button"
                onClick={() => onDeleteEdge(selectedEdge.id)}
                className="inline-flex items-center gap-1 text-xs font-bold text-red-600 hover:underline bg-transparent border-none cursor-pointer"
              >
                <Trash2 size={13} /> Remover
              </button>
            </div>

            {selectedEdge.data?.istarType === "istar.ContributionLink" && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Tipo de Contribuição (iStar 2.0)
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {CONTRIBUTION_LABELS.map((lbl) => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => onUpdateEdgeLabel(selectedEdge.id, lbl)}
                      className={`py-1 rounded-lg text-[11px] font-extrabold border cursor-pointer ${
                        selectedEdge.data?.label === lbl
                          ? "bg-[#1565C0] text-white border-[#1565C0]"
                          : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Controle de curvatura / vértice editável */}
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Vértice de Curvatura (x, y)
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  placeholder="X"
                  value={selectedEdge.data?.vertices?.[0]?.x ?? ""}
                  onChange={(e) =>
                    onUpdateEdgeVertex(
                      selectedEdge.id,
                      Number(e.target.value),
                      selectedEdge.data?.vertices?.[0]?.y ?? 300,
                    )
                  }
                  className="w-1/2 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <input
                  type="number"
                  placeholder="Y"
                  value={selectedEdge.data?.vertices?.[0]?.y ?? ""}
                  onChange={(e) =>
                    onUpdateEdgeVertex(
                      selectedEdge.id,
                      selectedEdge.data?.vertices?.[0]?.x ?? 400,
                      Number(e.target.value),
                    )
                  }
                  className="w-1/2 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-400 leading-relaxed">
            Clique em um ator, elemento ou link para editar propriedades. Use{" "}
            <strong className="text-slate-600 dark:text-slate-300">Alt + Clique</strong> em um ator
            para alternar entre visão SD e SR, ou <strong className="text-slate-600 dark:text-slate-300">duplo clique</strong> para renomear inline.
          </p>
        )}
      </div>

      {/* Seção 2: Validador Sintático iStar 2.0 (Motor Rust) */}
      <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <ShieldCheck size={14} className="text-emerald-600" /> Validação iStar 2.0
          </h3>
          {validation && (
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              Rust {validation.elapsed_ms} ms
            </span>
          )}
        </div>

        {validating ? (
          <p className="text-xs text-slate-400 animate-pulse">Validando regras iStar 2.0...</p>
        ) : validation ? (
          <div className="space-y-2">
            <div
              className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-bold ${
                validation.valid
                  ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300"
                  : "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300"
              }`}
            >
              {validation.valid ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
              <span>
                {validation.valid
                  ? "Modelo 100% conforme iStar 2.0 / piStar"
                  : `${validation.errors.length} violação(ões) sintática(s) encontrada(s)`}
              </span>
            </div>

            {validation.errors?.map((err, idx) => (
              <div
                key={idx}
                onClick={() => err.element_id && onFocusElement?.(err.element_id)}
                className="p-2.5 rounded-xl bg-red-50/70 dark:bg-red-950/20 border border-red-200/80 dark:border-red-900/60 text-[11px] space-y-1 cursor-pointer hover:border-red-400"
              >
                <p className="font-black text-red-700 dark:text-red-400 m-0">{err.rule}</p>
                <p className="text-red-900 dark:text-red-200 m-0 leading-snug">{err.message}</p>
                <p className="text-slate-600 dark:text-slate-400 italic m-0">
                  Dica: {err.suggestion}
                </p>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* Seção 3: Avaliação Qualitativa de Softgoals */}
      {validation?.softgoals?.length > 0 && (
        <div className="p-4 space-y-2">
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Sparkles size={14} className="text-amber-500" /> Avaliação de Softgoals
          </h3>
          <div className="space-y-1.5">
            {validation.softgoals.map((sg) => {
              const badgeCls =
                sg.status === "Satisficed"
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                  : sg.status === "Weakly Satisficed"
                    ? "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300"
                    : sg.status === "Denied" || sg.status === "Weakly Denied"
                      ? "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300"
                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
              return (
                <div
                  key={sg.id}
                  onClick={() => onFocusElement?.(sg.id)}
                  className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700 cursor-pointer hover:border-blue-300"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200 truncate">
                      {sg.text}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-black shrink-0 ${badgeCls}`}>
                      {sg.status} ({sg.score >= 0 ? `+${sg.score}` : sg.score})
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 m-0 mt-0.5 truncate">{sg.actor_name}</p>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
