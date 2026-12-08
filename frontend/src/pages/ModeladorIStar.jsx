import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react"
import "@xyflow/react/dist/style.css"
import {
  ArrowLeft,
  Save,
  Download,
  Upload,
  Maximize2,
  Minimize2,
  ShieldCheck,
  Layers,
  Cpu,
  Play,
  RefreshCw,
  Plus,
  Image as ImageIcon,
  FileCode2,
  Network,
  Activity,
  CheckCircle2,
  AlertTriangle,
  Loader2,
} from "lucide-react"
import api from "../services/api"
import { Alert } from "../utils/alerts"
import { istarNodeTypes } from "../components/pistar/IStarNodes"
import { istarEdgeTypes } from "../components/pistar/IStarEdges"
import PistarPropertiesPanel from "../components/pistar/PistarPropertiesPanel"
import {
  createEmptyPistarModel,
  exportPistarToSvg,
  flowToPistar,
  pistarToFlow,
} from "../utils/pistarCodec"

const LINK_TOOL_OPTIONS = [
  { value: "istar.AndRefinementLink", label: "AND-Refinement (Filho → Pai)" },
  { value: "istar.OrRefinementLink", label: "OR-Refinement (Filho → Pai)" },
  { value: "istar.NeededByLink", label: "NeededBy (Resource → Task)" },
  { value: "istar.QualificationLink", label: "Qualifies (Quality → Elem)" },
  { value: "istar.ContributionLink:make", label: "Contribution: make (+2)" },
  { value: "istar.ContributionLink:help", label: "Contribution: help (+1)" },
  { value: "istar.ContributionLink:hurt", label: "Contribution: hurt (-1)" },
  { value: "istar.ContributionLink:break", label: "Contribution: break (-2)" },
  { value: "istar.IsALink", label: "is-a (Role→Role / Actor→Actor)" },
  { value: "istar.ParticipatesInLink", label: "participates-in (plays / is_part_of)" },
  { value: "istar.DependencyLink", label: "Dependency (Cria Dependum)" },
]

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function ModeladorIStarInner() {
  const navigate = useNavigate()
  const { fitView, setCenter } = useReactFlow()
  const containerRef = useRef(null)
  const fileInputRef = useRef(null)

  const [activeTab, setActiveTab] = useState("modelador") // modelador | monitor
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [dirty, setDirty] = useState(false)

  // Modelos persistidos
  const [modelsList, setModelsList] = useState([])
  const [currentModelMeta, setCurrentModelMeta] = useState(null)
  const [pistarModel, setPistarModel] = useState(() => createEmptyPistarModel())
  const [collapsedActors, setCollapsedActors] = useState(() => new Set())

  // Ferramenta de conexão ativa
  const [activeLinkTool, setActiveLinkTool] = useState("istar.AndRefinementLink")

  // Seleção & Validação Rust
  const [selectedNodeId, setSelectedNodeId] = useState(null)
  const [selectedEdgeId, setSelectedEdgeId] = useState(null)
  const [validation, setValidation] = useState(null)
  const [validating, setValidating] = useState(false)

  // React Flow state
  const [nodes, setNodes, onNodesChange] = useNodesState([])
  const [edges, setEdges, onEdgesChange] = useEdgesState([])

  // Monitor MAS / AUML
  const [agentsData, setAgentsData] = useState(null)
  const [traces, setTraces] = useState([])
  const [simulating, setSimulating] = useState(false)
  const [simResult, setSimResult] = useState(null)
  const [bnccInput, setBnccInput] = useState("EF06HI07, EF07MA01, EF99FAKE01")
  const [bnccResult, setBnccResult] = useState(null)

  const invalidIds = useMemo(() => {
    const s = new Set()
    for (const err of validation?.errors || []) {
      if (err.element_id) s.add(err.element_id)
      if (err.link_id) s.add(err.link_id)
    }
    return s
  }, [validation])

  const runRustValidation = useCallback(async (modelObj) => {
    setValidating(true)
    try {
      const resp = await api.post("api/mas/istar/validate/", { model: modelObj })
      setValidation(resp.data)
      return resp.data
    } catch (err) {
      Alert.erro("Erro na Validação", err.response?.data?.erro || "Falha ao validar modelo.")
      return null
    } finally {
      setValidating(false)
    }
  }, [])

  const handleRenameNode = useCallback((nodeId, newLabel) => {
    setDirty(true)
    setPistarModel((prev) => {
      const next = structuredClone(prev)
      for (const a of next.actors || []) {
        if (a.id === nodeId) {
          a.text = newLabel
          return next
        }
        for (const n of a.nodes || []) {
          if (n.id === nodeId) {
            n.text = newLabel
            return next
          }
        }
      }
      for (const d of next.dependencies || []) {
        if (d.id === nodeId) {
          d.text = newLabel
          return next
        }
      }
      return next
    })
  }, [])

  const handleToggleCollapse = useCallback((actorId) => {
    setCollapsedActors((prev) => {
      const next = new Set(prev)
      if (next.has(actorId)) next.delete(actorId)
      else next.add(actorId)
      return next
    })
  }, [])

  // Sincroniza pistarModel + collapsedActors + invalidIds -> React Flow
  useEffect(() => {
    const { nodes: flowN, edges: flowE } = pistarToFlow(pistarModel, collapsedActors, invalidIds)
    const enrichedNodes = flowN.map((n) => ({
      ...n,
      data: {
        ...n.data,
        onRename: handleRenameNode,
        onToggleCollapse: handleToggleCollapse,
      },
    }))
    setNodes(enrichedNodes)
    setEdges(flowE)
  }, [pistarModel, collapsedActors, invalidIds, handleRenameNode, handleToggleCollapse, setNodes, setEdges])

  // Carregamento inicial (modelos + agentes + traces)
  const loadInitialData = useCallback(async () => {
    setLoading(true)
    try {
      const [mRes, aRes, tRes] = await Promise.all([
        api.get("api/mas/models/?include_json=1"),
        api.get("api/mas/agents/"),
        api.get("api/mas/traces/?limit=40"),
      ])
      const list = Array.isArray(mRes.data) ? mRes.data : []
      setModelsList(list)
      if (list.length > 0) {
        setCurrentModelMeta(list[0])
        setPistarModel(list[0].pistar_json)
        runRustValidation(list[0].pistar_json)
      }
      setAgentsData(aRes.data)
      setTraces(tRes.data?.results || [])
    } catch (err) {
      Alert.erro("Erro ao carregar MAS", err.response?.data?.erro || "Falha ao carregar dados.")
    } finally {
      setLoading(false)
    }
  }, [runRustValidation])

  useEffect(() => {
    loadInitialData()
  }, [loadInitialData])

  // Atualiza pistarModel quando usuário termina de arrastar um nó (auto-resize natural de atores)
  const handleNodeDragStop = useCallback(
    (_event, _node) => {
      setDirty(true)
      setPistarModel((prev) => flowToPistar(nodes, edges, prev, collapsedActors))
    },
    [nodes, edges, collapsedActors],
  )

  // Conectar dois nós segundo a ferramenta iStar 2.0 selecionada
  const handleConnect = useCallback(
    (connection) => {
      if (!connection.source || !connection.target || connection.source === connection.target) return
      setDirty(true)

      setPistarModel((prev) => {
        const synced = flowToPistar(nodes, edges, prev, collapsedActors)
        const next = structuredClone(synced)

        if (activeLinkTool === "istar.DependencyLink") {
          const depId = uid("dep")
          const srcNode = nodes.find((n) => n.id === connection.source)
          const tgtNode = nodes.find((n) => n.id === connection.target)
          const dx = Math.max(40, Math.round(((srcNode?.position?.x || 200) + (tgtNode?.position?.x || 500)) / 2))
          const dy = Math.max(40, Math.round(((srcNode?.position?.y || 200) + (tgtNode?.position?.y || 300)) / 2))

          next.dependencies = next.dependencies || []
          next.dependencies.push({
            id: depId,
            text: "Novo Dependum",
            type: "istar.Goal",
            x: dx,
            y: dy,
            source: connection.source,
            target: connection.target,
          })
          next.links = next.links || []
          next.links.push(
            { id: `lk-${depId}-src`, type: "istar.DependencyLink", source: connection.source, target: depId },
            { id: `lk-${depId}-tgt`, type: "istar.DependencyLink", source: depId, target: connection.target },
          )
        } else {
          const [rawType, contribLabel] = activeLinkTool.split(":")
          const lk = {
            id: uid("lk"),
            type: rawType,
            source: connection.source,
            target: connection.target,
          }
          if (contribLabel) lk.label = contribLabel
          next.links = next.links || []
          next.links.push(lk)
        }

        runRustValidation(next)
        return next
      })
    },
    [activeLinkTool, nodes, edges, collapsedActors, runRustValidation],
  )

  const handleAddActor = (istarType) => {
    setDirty(true)
    const aid = uid(istarType === "istar.Agent" ? "ag" : istarType === "istar.Role" ? "role" : "act")
    const labelMap = {
      "istar.Actor": "Novo Ator",
      "istar.Agent": "Novo Agente",
      "istar.Role": "Novo Papel",
    }
    setPistarModel((prev) => {
      const next = structuredClone(flowToPistar(nodes, edges, prev, collapsedActors))
      next.actors = next.actors || []
      next.actors.push({
        id: aid,
        text: labelMap[istarType],
        type: istarType,
        x: 140 + (next.actors.length % 5) * 260,
        y: 120 + Math.floor(next.actors.length / 5) * 240,
        customProperties: { Description: "" },
        nodes: [],
      })
      runRustValidation(next)
      return next
    })
    setSelectedNodeId(aid)
    setSelectedEdgeId(null)
  }

  const handleAddInnerElement = (istarType) => {
    // Encontra ator selecionado (ou primeiro ator disponível)
    let targetActorId = null
    const sel = nodes.find((n) => n.id === selectedNodeId)
    if (sel?.type === "istarActor") targetActorId = sel.id
    else if (sel?.parentId) targetActorId = sel.parentId
    else if (pistarModel.actors?.length > 0) targetActorId = pistarModel.actors[0].id

    if (!targetActorId) {
      Alert.aviso("Selecione um Ator", "Crie ou selecione um Actor/Agent/Role primeiro para adicionar elementos internos.")
      return
    }

    setDirty(true)
    const nid = uid(istarType.split(".")[1].toLowerCase())
    const labelMap = {
      "istar.Goal": "Nova Meta",
      "istar.Quality": "Nova Qualidade (Softgoal)",
      "istar.Task": "Nova Tarefa",
      "istar.Resource": "Novo Recurso",
    }

    // Expande o ator caso esteja colapsado
    setCollapsedActors((prev) => {
      const s = new Set(prev)
      s.delete(targetActorId)
      return s
    })

    setPistarModel((prev) => {
      const next = structuredClone(flowToPistar(nodes, edges, prev, collapsedActors))
      const actor = next.actors.find((a) => a.id === targetActorId)
      if (!actor) return prev
      const idx = (actor.nodes || []).length
      actor.nodes = actor.nodes || []
      actor.nodes.push({
        id: nid,
        text: labelMap[istarType],
        type: istarType,
        x: (actor.x || 120) + 40 + (idx % 2) * 180,
        y: (actor.y || 120) + 85 + Math.floor(idx / 2) * 95,
        customProperties: {},
      })
      runRustValidation(next)
      return next
    })
    setSelectedNodeId(nid)
    setSelectedEdgeId(null)
  }

  const handleUpdateNodeProps = (nodeId, nextProps) => {
    setDirty(true)
    setPistarModel((prev) => {
      const next = structuredClone(prev)
      for (const a of next.actors || []) {
        if (a.id === nodeId) {
          a.customProperties = nextProps
          return next
        }
        for (const n of a.nodes || []) {
          if (n.id === nodeId) {
            n.customProperties = nextProps
            return next
          }
        }
      }
      for (const d of next.dependencies || []) {
        if (d.id === nodeId) {
          d.customProperties = nextProps
          return next
        }
      }
      return next
    })
  }

  const handleDeleteNode = (nodeId) => {
    setDirty(true)
    setSelectedNodeId(null)
    setPistarModel((prev) => {
      const next = structuredClone(flowToPistar(nodes, edges, prev, collapsedActors))
      const removedIds = new Set([nodeId])
      next.actors = (next.actors || []).filter((a) => {
        if (a.id === nodeId) {
          for (const n of a.nodes || []) removedIds.add(n.id)
          return false
        }
        a.nodes = (a.nodes || []).filter((n) => n.id !== nodeId)
        return true
      })
      next.dependencies = (next.dependencies || []).filter(
        (d) => !removedIds.has(d.id) && !removedIds.has(d.source) && !removedIds.has(d.target),
      )
      const validDeps = new Set(next.dependencies.map((d) => d.id))
      next.links = (next.links || []).filter((l) => {
        if (removedIds.has(l.source) || removedIds.has(l.target)) return false
        if (l.type === "istar.DependencyLink" && !validDeps.has(l.source) && !validDeps.has(l.target)) return false
        return true
      })
      runRustValidation(next)
      return next
    })
  }

  const handleUpdateEdgeLabel = (edgeId, newLabel) => {
    setDirty(true)
    setPistarModel((prev) => {
      const next = structuredClone(prev)
      const lk = (next.links || []).find((l) => l.id === edgeId)
      if (lk) lk.label = newLabel
      runRustValidation(next)
      return next
    })
  }

  const handleUpdateEdgeVertex = (edgeId, vx, vy) => {
    setDirty(true)
    setPistarModel((prev) => {
      const next = structuredClone(prev)
      next.display = next.display || {}
      next.display[edgeId] = { ...(next.display[edgeId] || {}), vertices: [{ x: vx, y: vy }] }
      return next
    })
  }

  const handleDeleteEdge = (edgeId) => {
    setDirty(true)
    setSelectedEdgeId(null)
    setPistarModel((prev) => {
      const next = structuredClone(prev)
      next.links = (next.links || []).filter((l) => l.id !== edgeId)
      runRustValidation(next)
      return next
    })
  }

  const handleCollapseAll = (collapse) => {
    if (collapse) {
      setCollapsedActors(new Set((pistarModel.actors || []).map((a) => a.id)))
    } else {
      setCollapsedActors(new Set())
    }
    setTimeout(() => fitView({ padding: 0.15, duration: 300 }), 80)
  }

  const handleFocusElement = (elemId) => {
    const n = nodes.find((item) => item.id === elemId)
    if (!n) return
    let absX = n.position.x
    let absY = n.position.y
    if (n.parentId) {
      const p = nodes.find((item) => item.id === n.parentId)
      if (p) {
        absX += p.position.x
        absY += p.position.y
      }
    }
    setSelectedNodeId(elemId)
    setCenter(absX + 75, absY + 30, { zoom: 1.05, duration: 400 })
  }

  // Persistência explícita no servidor Django
  const handleSaveToServer = async () => {
    if (!currentModelMeta) return
    setSaving(true)
    try {
      const canonical = flowToPistar(nodes, edges, pistarModel, collapsedActors)
      const resp = await api.put(`api/mas/models/${currentModelMeta.id}/`, {
        nome: currentModelMeta.nome,
        pistar_json: canonical,
      })
      setCurrentModelMeta(resp.data)
      setPistarModel(resp.data.pistar_json)
      setModelsList((prev) => prev.map((m) => (m.id === resp.data.id ? resp.data : m)))
      setDirty(false)
      Alert.toast("Modelo iStar 2.0 salvo no servidor!", "success")
      runRustValidation(resp.data.pistar_json)
    } catch (err) {
      Alert.erro("Erro ao Salvar", err.response?.data?.erro || "Não foi possível salvar.")
    } finally {
      setSaving(false)
    }
  }

  const handleCreateNewModel = async () => {
    const nome = window.prompt("Nome do novo modelo iStar 2.0:", "Modelo T.E.I.A. Experimental")
    if (!nome || !nome.trim()) return
    try {
      const fresh = createEmptyPistarModel(nome.trim())
      const resp = await api.post("api/mas/models/", {
        nome: nome.trim(),
        pistar_json: fresh,
      })
      setModelsList((prev) => [...prev, resp.data])
      setCurrentModelMeta(resp.data)
      setPistarModel(resp.data.pistar_json)
      setCollapsedActors(new Set())
      setDirty(false)
      runRustValidation(resp.data.pistar_json)
      Alert.toast("Novo modelo criado!", "success")
    } catch (err) {
      Alert.erro("Erro", err.response?.data?.erro || "Falha ao criar modelo.")
    }
  }

  // Import / Export JSON 100% compatível com piStar oficial
  const handleExportJson = () => {
    const canonical = flowToPistar(nodes, edges, pistarModel, collapsedActors)
    const blob = new Blob([JSON.stringify(canonical, null, 2)], { type: "application/json;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${(currentModelMeta?.nome || "teia_istar_model").replace(/\s+/g, "_").toLowerCase()}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleImportJson = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || "{}"))
        if (!Array.isArray(parsed.actors)) {
          throw new Error("Arquivo JSON não segue o formato piStar (campo 'actors' ausente).")
        }
        setPistarModel(parsed)
        setCollapsedActors(new Set())
        setDirty(true)
        await runRustValidation(parsed)
        Alert.toast("Modelo piStar importado localmente! Clique em Salvar para persistir.", "success")
        setTimeout(() => fitView({ padding: 0.12, duration: 300 }), 120)
      } catch (err) {
        Alert.erro("JSON Inválido", err.message || "Falha ao ler arquivo piStar.")
      } finally {
        e.target.value = ""
      }
    }
    reader.readAsText(file, "utf-8")
  }

  const handleExportSvg = () => {
    const canonical = flowToPistar(nodes, edges, pistarModel, collapsedActors)
    const svgText = exportPistarToSvg(canonical, collapsedActors)
    const blob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "teia_istar_model.svg"
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleExportPng = () => {
    const canonical = flowToPistar(nodes, edges, pistarModel, collapsedActors)
    const svgText = exportPistarToSvg(canonical, collapsedActors)
    const img = new Image()
    img.onload = () => {
      const scale = 2
      const canvas = document.createElement("canvas")
      canvas.width = img.width * scale
      canvas.height = img.height * scale
      const ctx = canvas.getContext("2d")
      ctx.fillStyle = "#ffffff"
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.scale(scale, scale)
      ctx.drawImage(img, 0, 0)
      canvas.toBlob((blob) => {
        if (!blob) return
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = "teia_istar_model_2x.png"
        a.click()
        URL.revokeObjectURL(url)
      }, "image/png")
    }
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgText)
  }

  const toggleFullscreen = () => {
    if (!document.fullscreenElement && containerRef.current) {
      containerRef.current.requestFullscreen?.().catch(() => {})
      setIsFullscreen(true)
    } else if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {})
      setIsFullscreen(false)
    }
  }

  // Simulador de Protocolos AUML + Verificador BNCC Rust
  const handleSimulateProtocol = async (protocol) => {
    setSimulating(true)
    try {
      const payload =
        protocol === "sd_geracao_plano_bncc"
          ? {
              protocol,
              disciplina: "História",
              nivel: "Fundamental 2",
              prompt: "Aula sobre Egito Antigo com ChatGPT e debate em grupos",
              candidate_codes: ["EF06HI07", "EF99FAKE01"],
            }
          : { protocol, quorum: 2, author_id: 10 }
      const resp = await api.post("api/mas/protocols/simulate/", payload)
      setSimResult(resp.data)
      const tRes = await api.get("api/mas/traces/?limit=40")
      setTraces(tRes.data?.results || [])
      Alert.toast(`Protocolo ${protocol} executado e auditado!`, "success")
    } catch (err) {
      Alert.erro("Erro na Simulação", err.response?.data?.erro || "Falha ao simular protocolo.")
    } finally {
      setSimulating(false)
    }
  }

  const handleVerifyBnccRust = async () => {
    try {
      const codes = bnccInput
        .split(/[\s,;]+/)
        .map((c) => c.trim())
        .filter(Boolean)
      const resp = await api.post("api/mas/bncc/verify/", { codes })
      setBnccResult(resp.data)
    } catch (err) {
      Alert.erro("Erro", err.response?.data?.erro || "Falha ao verificar BNCC.")
    }
  }

  const selectedNode = useMemo(() => nodes.find((n) => n.id === selectedNodeId) || null, [nodes, selectedNodeId])
  const selectedEdge = useMemo(() => edges.find((e) => e.id === selectedEdgeId) || null, [edges, selectedEdgeId])

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="flex items-center gap-2 text-[#1565C0] font-bold">
          <Loader2 className="animate-spin" size={22} /> Carregando Estúdio Tropos / iStar 2.0 & AUML...
        </div>
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      className="min-h-screen bg-slate-50 dark:bg-slate-950 p-3 md:p-6 pb-16 transition-colors"
    >
      <div className="max-w-[1600px] mx-auto space-y-4">
        {/* Cabeçalho */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/dashboard/central-admin")}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-[#1565C0] bg-transparent border-none cursor-pointer"
            >
              <ArrowLeft size={16} /> Central Admin
            </button>
            <div className="h-5 w-px bg-slate-300 dark:bg-slate-700" />
            <h1 className="text-xl md:text-2xl font-black text-slate-900 dark:text-white tracking-tight m-0 flex items-center gap-2">
              <Network size={22} className="text-[#1565C0]" />
              Arquitetura MAS — Tropos / iStar 2.0 & AUML
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300">
                Master
              </span>
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("modelador")}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold border transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === "modelador"
                  ? "bg-[#1565C0] text-white border-[#1565C0] shadow-sm"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
              }`}
            >
              <Layers size={14} /> Modelador iStar 2.0 (piStar)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("monitor")}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold border transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === "monitor"
                  ? "bg-[#1565C0] text-white border-[#1565C0] shadow-sm"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
              }`}
            >
              <Activity size={14} /> Monitor MAS / AUML ({traces.length})
            </button>
          </div>
        </div>

        {/* ================= ABA 1: MODELADOR VISUAL ESTILO piStar ================= */}
        {activeTab === "modelador" && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col">
            {/* Barra de Ferramentas Superior */}
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={currentModelMeta?.id || ""}
                  onChange={(e) => {
                    const m = modelsList.find((item) => String(item.id) === e.target.value)
                    if (m) {
                      setCurrentModelMeta(m)
                      setPistarModel(m.pistar_json)
                      setCollapsedActors(new Set())
                      setDirty(false)
                      runRustValidation(m.pistar_json)
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-white max-w-[260px]"
                >
                  {modelsList.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome} {m.padrao_sistema ? "(Padrão)" : ""}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleCreateNewModel}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
                >
                  <Plus size={13} /> Novo
                </button>

                <div className="h-5 w-px bg-slate-300 dark:bg-slate-700 mx-1" />

                <button
                  type="button"
                  onClick={() => handleCollapseAll(true)}
                  className="px-2.5 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-[11px] font-extrabold text-sky-700 dark:text-sky-300 cursor-pointer"
                  title="Colapsar todos os atores (Visão SD)"
                >
                  Visão SD
                </button>
                <button
                  type="button"
                  onClick={() => handleCollapseAll(false)}
                  className="px-2.5 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                  title="Expandir todos os atores (Visão SR)"
                >
                  Visão SR
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => runRustValidation(flowToPistar(nodes, edges, pistarModel, collapsedActors))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                >
                  <ShieldCheck size={14} /> Validar (Rust)
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportJson}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
                  title="Importar JSON oficial do piStar"
                >
                  <Upload size={13} /> JSON
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
                  title="Exportar JSON compatível com piStar"
                >
                  <FileCode2 size={13} /> JSON
                </button>
                <button
                  type="button"
                  onClick={handleExportSvg}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
                >
                  <Download size={13} /> SVG
                </button>
                <button
                  type="button"
                  onClick={handleExportPng}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
                >
                  <ImageIcon size={13} /> PNG
                </button>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  title="Tela Cheia"
                >
                  {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                </button>
                <button
                  type="button"
                  onClick={handleSaveToServer}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#1565C0] hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-60 border-none"
                >
                  <Save size={14} /> {saving ? "Salvando..." : dirty ? "Salvar*" : "Salvar"}
                </button>
              </div>
            </div>

            {/* Paleta de Elementos + Link Ativo */}
            <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 mr-1">
                  Adicionar:
                </span>
                {[
                  { t: "istar.Actor", lbl: "+ Actor", cls: "bg-sky-50 text-sky-800 border-sky-200" },
                  { t: "istar.Agent", lbl: "+ Agent", cls: "bg-sky-100 text-sky-900 border-sky-300" },
                  { t: "istar.Role", lbl: "+ Role", cls: "bg-indigo-50 text-indigo-800 border-indigo-200" },
                ].map((b) => (
                  <button
                    key={b.t}
                    type="button"
                    onClick={() => handleAddActor(b.t)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${b.cls}`}
                  >
                    {b.lbl}
                  </button>
                ))}
                <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />
                {[
                  { t: "istar.Goal", lbl: "+ Goal", cls: "bg-blue-50 text-blue-800 border-blue-200" },
                  { t: "istar.Quality", lbl: "+ Quality", cls: "bg-amber-50 text-amber-800 border-amber-200" },
                  { t: "istar.Task", lbl: "+ Task", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
                  { t: "istar.Resource", lbl: "+ Resource", cls: "bg-purple-50 text-purple-800 border-purple-200" },
                ].map((b) => (
                  <button
                    key={b.t}
                    type="button"
                    onClick={() => handleAddInnerElement(b.t)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${b.cls}`}
                  >
                    {b.lbl}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Link ao conectar:
                </span>
                <select
                  value={activeLinkTool}
                  onChange={(e) => setActiveLinkTool(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] font-bold text-slate-700 dark:text-slate-200"
                >
                  {LINK_TOOL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Canvas React Flow + Painel Inspetor / Validador Rust */}
            <div className="flex flex-col lg:flex-row">
              <div className="flex-1 h-[74vh] min-h-[540px] bg-slate-50 dark:bg-slate-950">
                <ReactFlow
                  nodes={nodes}
                  edges={edges}
                  nodeTypes={istarNodeTypes}
                  edgeTypes={istarEdgeTypes}
                  onNodesChange={onNodesChange}
                  onEdgesChange={onEdgesChange}
                  onNodeDragStop={handleNodeDragStop}
                  onConnect={handleConnect}
                  onNodeClick={(_e, node) => {
                    setSelectedNodeId(node.id)
                    setSelectedEdgeId(null)
                  }}
                  onEdgeClick={(_e, edge) => {
                    setSelectedEdgeId(edge.id)
                    setSelectedNodeId(null)
                  }}
                  onPaneClick={() => {
                    setSelectedNodeId(null)
                    setSelectedEdgeId(null)
                  }}
                  fitView
                  fitViewOptions={{ padding: 0.14 }}
                  minZoom={0.2}
                  maxZoom={2.2}
                >
                  <Background gap={22} size={1} color="#cbd5e1" />
                  <Controls />
                  <MiniMap pannable zoomable />
                </ReactFlow>
              </div>

              <PistarPropertiesPanel
                selectedNode={selectedNode}
                selectedEdge={selectedEdge}
                validation={validation}
                validating={validating}
                onUpdateNodeLabel={handleRenameNode}
                onUpdateNodeProps={handleUpdateNodeProps}
                onDeleteNode={handleDeleteNode}
                onUpdateEdgeLabel={handleUpdateEdgeLabel}
                onUpdateEdgeVertex={handleUpdateEdgeVertex}
                onDeleteEdge={handleDeleteEdge}
                onFocusElement={handleFocusElement}
              />
            </div>
          </div>
        )}

        {/* ================= ABA 2: MONITOR MAS / AUML (AGENT SHELLS + BDI + TRACES) ================= */}
        {activeTab === "monitor" && (
          <div className="space-y-6">
            {/* Simulador de Protocolos AUML + Verificador BNCC Rust */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
                <h2 className="text-sm font-black uppercase tracking-wider text-[#1565C0] dark:text-blue-400 flex items-center gap-2 m-0">
                  <Play size={16} /> Executar Protocolos AUML (FIPA ACL + BDI)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 m-0 leading-relaxed">
                  Dispara os protocolos reais definidos na Etapa 2, registrando mensagens FIPA ACL,
                  verificação de pré/pós-condições BDI, quórum <code>[weight = Q]</code> e impacto nos Softgoals.
                </p>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={simulating}
                    onClick={() => handleSimulateProtocol("sd_geracao_plano_bncc")}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1565C0] hover:bg-blue-700 text-white text-xs font-extrabold cursor-pointer border-none disabled:opacity-60"
                  >
                    <Play size={14} /> Simular sd_geracao_plano_bncc
                  </button>
                  <button
                    type="button"
                    disabled={simulating}
                    onClick={() => handleSimulateProtocol("sd_revisao_contract_net")}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer border-none disabled:opacity-60"
                  >
                    <Play size={14} /> Simular sd_revisao_contract_net
                  </button>
                </div>

                {simResult && (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-black text-slate-800 dark:text-white">
                        {simResult.protocol} ({simResult.conversation_id})
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                        {simResult.final_status || `${simResult.bncc_verification?.adherence_rate}% BNCC`}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 m-0">
                      Softgoals: <strong>{simResult.softgoal_evaluation?.overall_status}</strong> (score{" "}
                      {simResult.softgoal_evaluation?.overall_score}) • {simResult.messages?.length} mensagens ACL persistidas.
                    </p>
                  </div>
                )}
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
                <h2 className="text-sm font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-2 m-0">
                  <Cpu size={16} /> Verificador Determinístico BNCC (Rust RAM)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 m-0">
                  Cruza códigos citados contra as 1.578 habilidades oficiais indexadas em memória no gateway Rust e calcula contribuição ao Softgoal BNCC.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={bnccInput}
                    onChange={(e) => setBnccInput(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={handleVerifyBnccRust}
                    className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-extrabold cursor-pointer border-none"
                  >
                    Verificar
                  </button>
                </div>

                {bnccResult && (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                        {bnccResult.engine} • {bnccResult.elapsed_ms} ms ({bnccResult.index_size} hab.)
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-black text-[10px]">
                        Softgoal: {bnccResult.softgoal_impact?.contribution} ({bnccResult.adherence_rate}%)
                      </span>
                    </div>
                    {bnccResult.valid_skills?.map((s) => (
                      <p key={s.codigo} className="text-[11px] text-slate-700 dark:text-slate-300 m-0 flex items-start gap-1.5">
                        <CheckCircle2 size={13} className="text-emerald-600 shrink-0 mt-0.5" />
                        <span>
                          <strong>{s.codigo}:</strong> {s.descricao}
                        </span>
                      </p>
                    ))}
                    {bnccResult.invalid_codes?.length > 0 && (
                      <p className="text-[11px] text-red-600 font-bold m-0 flex items-center gap-1.5">
                        <AlertTriangle size={13} /> Alucinações bloqueadas: {bnccResult.invalid_codes.join(", ")}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Agent Shells (Notação Curta e Longa AUML) */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {(agentsData?.agents || []).map((ag) => (
                <div
                  key={ag.agent_id}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <h3 className="text-sm font-black text-slate-900 dark:text-white m-0">
                        {ag.agent_id}
                      </h3>
                      <p className="text-[11px] font-mono text-[#1565C0] dark:text-blue-400 m-0 mt-0.5">
                        {ag.groups_roles}
                      </p>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                      {ag.runtime_layer}
                    </span>
                  </div>

                  <div>
                    <p className="text-[10px] font-black uppercase text-slate-400 mb-1">
                      Serviços (&lt;&lt;service&gt;&gt;)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {ag.services.map((s) => (
                        <span
                          key={s.name}
                          title={s.description}
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 dark:bg-blue-950/50 text-[#1565C0] dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                        >
                          o— {s.name}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-[10px] font-black uppercase text-slate-400 mb-1">Normas do Grupo</p>
                    <ul className="space-y-1 pl-4 m-0 text-[11px] text-slate-600 dark:text-slate-300">
                      {ag.norms.map((n, i) => (
                        <li key={i}>{n}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>

            {/* Tabela de Traces AUML / FIPA ACL */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 m-0">
                  Trilha de Interações AUML / FIPA ACL & Condições BDI
                </h2>
                <button
                  type="button"
                  onClick={loadInitialData}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 border-none cursor-pointer"
                >
                  <RefreshCw size={12} /> Atualizar
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase text-slate-400">
                      <th className="py-2 pr-3">Protocolo</th>
                      <th className="py-2 pr-3">Performativo</th>
                      <th className="py-2 pr-3">Remetente → Destinatário</th>
                      <th className="py-2 pr-3">BDI Pre / Post</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {traces.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-400">
                          Nenhum trace registrado ainda. Clique em um dos botões de simulação acima.
                        </td>
                      </tr>
                    ) : (
                      traces.map((t) => (
                        <tr key={t.id} className="border-b border-slate-100 dark:border-slate-800/60">
                          <td className="py-2 pr-3 font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200">
                            {t.protocol}
                          </td>
                          <td className="py-2 pr-3">
                            <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-mono font-bold text-[10px]">
                              {t.performative}
                            </span>
                          </td>
                          <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">
                            {t.sender_agent} → {t.receiver_agent}
                          </td>
                          <td className="py-2 pr-3 font-mono text-[10px] text-slate-500 max-w-[340px] truncate">
                            {t.bdi_precondition || t.bdi_postcondition || "—"}
                          </td>
                          <td className="py-2">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                t.status === "ok"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-red-100 text-red-700"
                              }`}
                            >
                              {t.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default function ModeladorIStar() {
  return (
    <ReactFlowProvider>
      <ModeladorIStarInner />
    </ReactFlowProvider>
  )
}
