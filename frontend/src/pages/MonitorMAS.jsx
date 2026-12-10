import React, { useState, useEffect, useCallback, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import {
  Activity, ShieldCheck, Cpu, SearchCheck, FileCode2, ScrollText,
  FlaskConical, RefreshCw, ArrowLeft, CheckCircle2, AlertTriangle,
  XCircle, Clock, ChevronDown, ChevronRight, Download, Trash2,
  Play, Plus, Minus, Info, Layers, Gauge, Lock, Sparkles
} from "lucide-react"
import Swal from "sweetalert2"
import api from "../services/api"

const STATUS_BADGE = {
  online: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800/60",
  degraded: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800/60",
  offline: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-800/60",
}

const SOFTGOAL_BADGE = {
  Atendido: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800/60",
  Parcial: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800/60",
  Degradado: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-800/60",
  Pendente: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
}

const PERFORMATIVES = [
  "cfp",
  "propose",
  "accept-proposal",
  "reject-proposal",
  "inform",
  "inform-done",
  "inform-result",
  "request",
  "refuse",
  "failure",
]

function formatMetricLabel(key) {
  const map = {
    sqlite_wal_probe_ms: "Sonda SQLite WAL (ms)",
    bncc_lookup_ms: "Lookup BNCC RAM (ms)",
    bncc_skills_loaded: "Habilidades BNCC em RAM",
    bncc_integrity_ok: "Integridade do Índice",
    rate_limit_active: "Rate Limit de Borda",
    django_health_ms: "Sonda Django (ms)",
    producoes_total: "Produções Totais",
    producoes_aprovadas: "Produções Aprovadas",
    producoes_rascunho: "Rascunhos Ativos",
    traces_total: "Traces Registrados",
    traces_simulacao: "Traces de Simulação",
    traces_operacao_real: "Traces Operação Real",
    fila_revisao_pendente: "Fila Aguardando Revisão",
    correcao_solicitada: "Em Correção",
    quorum_configurado_Q: "Quórum Configurado (Q)",
    total_pareceres_registrados: "Pareceres Emitidos",
    violacoes_norma_n3_autoavaliacao: "Violações Norma N3",
    ollama_local_online: "Ollama Local Online",
    ollama_local_ms: "Latência Ollama (ms)",
    ollama_modelos_disponiveis: "Modelos Disponíveis",
    aceleracao_remota_configurada: "Aceleração Remota Config.",
    aceleracao_remota_online: "Aceleração Remota Online",
    aceleracao_remota_llm_pronta: "LLM Remota Pronta",
    contas_em_limbo_30d: "Contas em Limbo (30d)",
    producoes_anonimizadas: "Práticas Anonimizadas",
    registros_auditoria_lgpd: "Registros Auditoria LGPD",
    ultimo_evento_auditoria: "Último Evento Auditoria",
    retencao_rascunhos_dias: "Retenção Rascunhos (d)",
    retencao_notif_lidas_dias: "Retenção Notif. Lidas (d)",
  }
  return map[key] || key.replaceAll("_", " ")
}

function formatMetricValue(value) {
  if (value === null || value === undefined || value === "") return "—"
  if (typeof value === "boolean") return value ? "Sim" : "Não"
  return String(value)
}

function formatDateTime(iso) {
  if (!iso) return "—"
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
  } catch {
    return iso
  }
}

export default function MonitorMAS() {
  const navigate = useNavigate()

  const [activeTab, setActiveTab] = useState("telemetria")
  const [refreshInterval, setRefreshInterval] = useState(0) // 0 = manual, 15, 30
  const [loadingTelemetry, setLoadingTelemetry] = useState(true)
  const [telemetry, setTelemetry] = useState(null)
  const [shellsById, setShellsById] = useState({})
  const [expandedShell, setExpandedShell] = useState({})
  const [telemetryError, setTelemetryError] = useState("")

  // --- Bancada Rust: Verificador BNCC ---
  const [bnccText, setBnccText] = useState(
    "Plano de História alinhado a EF06HI07 e EM13CNT101, testando código inexistente EF99FAKE01 e token solto CODIGO-INVALIDO."
  )
  const [bnccExtraCodes, setBnccExtraCodes] = useState("EF07MA01, EF99FAKE01, ABC-123")
  const [bnccLoading, setBnccLoading] = useState(false)
  const [bnccResult, setBnccResult] = useState(null)

  // --- Bancada Rust: Validador FIPA ACL ---
  const [aclForm, setAclForm] = useState({
    performative: "cfp",
    sender: "PeerReviewCoordinatorAgent",
    receiver: "ReviewerPool",
    conversation_id: "conv-auditoria-001",
    protocol: "sd_revisao_contract_net",
    ontology: "TEIA-PeerReview-Ontology",
    content_language: "TEIA-JSON-SL v1.0",
    blocking: true,
    timeout_ms: 15000,
    contentJson: JSON.stringify({ producao_id: 42, quorum_Q: 2, double_blind: true }, null, 2),
  })
  const [aclLoading, setAclLoading] = useState(false)
  const [aclResult, setAclResult] = useState(null)
  const [aclJsonError, setAclJsonError] = useState("")

  // --- Explorador de Traces AUML/BDI ---
  const [traces, setTraces] = useState([])
  const [tracesTotalStored, setTracesTotalStored] = useState(0)
  const [tracesLoading, setTracesLoading] = useState(false)
  const [traceFilters, setTraceFilters] = useState({
    protocol: "",
    performative: "",
    mode: "",
    status: "",
  })
  const [expandedTraceId, setExpandedTraceId] = useState(null)
  const [cleanupDays, setCleanupDays] = useState(30)
  const [cleanupBusy, setCleanupBusy] = useState(false)

  // --- Simulador AUML (Sandbox) ---
  const [simProtocol, setSimProtocol] = useState("sd_geracao_plano_bncc")
  const [simDisciplina, setSimDisciplina] = useState("História")
  const [simNivel, setSimNivel] = useState("Fundamental 2")
  const [simPrompt, setSimPrompt] = useState("Aula sobre sociedades antigas com análise de fontes históricas")
  const [simCodesText, setSimCodesText] = useState("EF06HI07, EF99FAKE01")
  const [simTitle, setSimTitle] = useState("Prática Interdisciplinar de Ciências e História")
  const [simAuthorId, setSimAuthorId] = useState(10)
  const [simQuorum, setSimQuorum] = useState(2)
  const [simVotes, setSimVotes] = useState([
    { reviewer_id: 10, decision: "approve", notes: "Tentativa de autoavaliação (deve ser bloqueada pela Norma N3)" },
    { reviewer_id: 21, decision: "refuse", notes: "Sem disponibilidade no prazo" },
    { reviewer_id: 22, decision: "approve", notes: "Aderência BNCC e rubrica pedagógica atendidas" },
    { reviewer_id: 23, decision: "approve", notes: "Sequência didática clara e aplicável na rede pública" },
  ])
  const [simRunning, setSimRunning] = useState(false)
  const [simOutput, setSimOutput] = useState(null)

  const fetchTelemetryAndShells = useCallback(async (silent = false) => {
    if (!silent) setLoadingTelemetry(true)
    setTelemetryError("")
    try {
      const [telRes, agRes] = await Promise.all([
        api.get("api/mas/telemetry/"),
        api.get("api/mas/agents/"),
      ])
      setTelemetry(telRes.data)
      const map = {}
      for (const shell of agRes.data?.agents || []) {
        map[shell.agent_id] = shell
      }
      setShellsById(map)
    } catch (err) {
      setTelemetryError(
        err?.response?.data?.erro ||
        "Não foi possível coletar a telemetria em tempo real dos agentes."
      )
    } finally {
      setLoadingTelemetry(false)
    }
  }, [])

  const fetchTraces = useCallback(async () => {
    setTracesLoading(true)
    try {
      const params = new URLSearchParams()
      if (traceFilters.protocol) params.set("protocol", traceFilters.protocol)
      if (traceFilters.performative) params.set("performative", traceFilters.performative)
      if (traceFilters.mode) params.set("mode", traceFilters.mode)
      if (traceFilters.status) params.set("status", traceFilters.status)
      params.set("limit", "100")
      const res = await api.get(`api/mas/traces/?${params.toString()}`)
      setTraces(res.data?.results || [])
      setTracesTotalStored(res.data?.total_stored ?? 0)
    } catch {
      setTraces([])
    } finally {
      setTracesLoading(false)
    }
  }, [traceFilters])

  useEffect(() => {
    fetchTelemetryAndShells()
  }, [fetchTelemetryAndShells])

  useEffect(() => {
    if (activeTab === "traces") {
      fetchTraces()
    }
  }, [activeTab, fetchTraces])

  useEffect(() => {
    if (!refreshInterval) return undefined
    const timer = setInterval(() => {
      if (!document.hidden) fetchTelemetryAndShells(true)
    }, refreshInterval * 1000)
    return () => clearInterval(timer)
  }, [refreshInterval, fetchTelemetryAndShells])

  const handleVerifyBncc = async (e) => {
    e.preventDefault()
    setBnccLoading(true)
    try {
      const codes = bnccExtraCodes
        .split(/[\s,;]+/)
        .map((c) => c.trim())
        .filter(Boolean)
      const res = await api.post("api/mas/bncc/verify/", {
        text: bnccText,
        codes,
      })
      setBnccResult(res.data)
    } catch (err) {
      Swal.fire("Erro na verificação", err?.response?.data?.erro || "Falha ao consultar o motor BNCC.", "error")
    } finally {
      setBnccLoading(false)
    }
  }

  const handleValidateAcl = async (e) => {
    e.preventDefault()
    setAclJsonError("")
    let parsedContent
    try {
      parsedContent = JSON.parse(aclForm.contentJson)
    } catch {
      setAclJsonError("O campo 'content' precisa ser um JSON válido.")
      return
    }
    setAclLoading(true)
    try {
      const res = await api.post("api/mas/acl/validate/", {
        performative: aclForm.performative,
        sender: aclForm.sender,
        receiver: aclForm.receiver,
        conversation_id: aclForm.conversation_id,
        protocol: aclForm.protocol,
        ontology: aclForm.ontology,
        content_language: aclForm.content_language,
        blocking: Boolean(aclForm.blocking),
        timeout_ms: Number(aclForm.timeout_ms) || undefined,
        content: parsedContent,
      })
      setAclResult(res.data)
    } catch (err) {
      Swal.fire("Erro na validação ACL", err?.response?.data?.erro || "Falha ao validar envelope FIPA ACL.", "error")
    } finally {
      setAclLoading(false)
    }
  }

  const handleExportTraces = () => {
    const blob = new Blob(
      [JSON.stringify({ exported_at: new Date().toISOString(), filters: traceFilters, count: traces.length, traces }, null, 2)],
      { type: "application/json;charset=utf-8" }
    )
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `teia-mas-traces-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleCleanupTraces = async (mode) => {
    if (mode === "older_than" && Number(cleanupDays) < 7) {
      Swal.fire("Retenção mínima", "Por rastreabilidade, a retenção mínima para traces operacionais é de 7 dias.", "warning")
      return
    }
    const confirmText =
      mode === "simulations_only"
        ? "Remover apenas os traces gerados no Simulador Sandbox? Os traces operacionais reais serão preservados."
        : `Remover traces com mais de ${cleanupDays} dias? Essa ação é irreversível.`

    const confirm = await Swal.fire({
      title: "Confirmar limpeza de traces",
      text: confirmText,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Confirmar limpeza",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
    })
    if (!confirm.isConfirmed) return

    setCleanupBusy(true)
    try {
      const payload = mode === "simulations_only" ? { mode } : { mode: "older_than", retention_days: Number(cleanupDays) }
      const res = await api.post("api/mas/traces/cleanup/", payload)
      Swal.fire("Limpeza concluída", res.data?.mensagem || `${res.data?.deleted ?? 0} registro(s) removidos.`, "success")
      fetchTraces()
      fetchTelemetryAndShells(true)
    } catch (err) {
      Swal.fire("Erro", err?.response?.data?.erro || "Não foi possível executar a limpeza.", "error")
    } finally {
      setCleanupBusy(false)
    }
  }

  const handleRunSimulation = async (e) => {
    e.preventDefault()
    setSimRunning(true)
    setSimOutput(null)
    try {
      let body
      if (simProtocol === "sd_geracao_plano_bncc") {
        const candidate_codes = simCodesText
          .split(/[\s,;]+/)
          .map((c) => c.trim())
          .filter(Boolean)
        body = {
          protocol: "sd_geracao_plano_bncc",
          disciplina: simDisciplina,
          nivel: simNivel,
          prompt: simPrompt,
          candidate_codes,
        }
      } else {
        body = {
          protocol: "sd_revisao_contract_net",
          production_title: simTitle,
          author_id: Number(simAuthorId) || 10,
          quorum: Math.max(1, Number(simQuorum) || 2),
          votes: simVotes.map((v) => ({
            reviewer_id: Number(v.reviewer_id) || 0,
            decision: v.decision,
            notes: v.notes,
          })),
        }
      }
      const res = await api.post("api/mas/protocols/simulate/", body)
      setSimOutput(res.data)
      fetchTelemetryAndShells(true)
    } catch (err) {
      Swal.fire("Erro na simulação", err?.response?.data?.erro || "Falha ao executar protocolo sandbox.", "error")
    } finally {
      setSimRunning(false)
    }
  }

  const softgoalSummary = useMemo(() => {
    const list = telemetry?.softgoals || []
    return {
      atendido: list.filter((s) => s.status === "Atendido").length,
      parcial: list.filter((s) => s.status === "Parcial").length,
      degradado: list.filter((s) => s.status === "Degradado").length,
      pendente: list.filter((s) => s.status === "Pendente").length,
    }
  }, [telemetry])

  const tabs = [
    { id: "telemetria", label: "Telemetria ao Vivo", icon: Activity },
    { id: "softgoals", label: "Scorecard Softgoals", icon: ShieldCheck },
    { id: "bancada", label: "Bancada Rust", icon: Cpu },
    { id: "traces", label: "Traces AUML/BDI", icon: ScrollText },
    { id: "simulador", label: "Simulador Sandbox", icon: FlaskConical },
  ]

  return (
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] p-4 md:p-8 pb-24 transition-colors duration-200">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Cabeçalho */}
        <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5 md:p-6 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <button
                type="button"
                onClick={() => navigate("/dashboard/central-admin")}
                className="p-2.5 rounded-xl bg-[#EAE4D6] dark:bg-[#223530] text-[#485E57] dark:text-[#C9C4B6] hover:bg-[#DFD7C5] dark:hover:bg-[#2A403A] transition-colors shrink-0"
                title="Voltar para Central Administrativa"
              >
                <ArrowLeft size={18} />
              </button>
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <h1 className="font-editorial text-xl md:text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight">
                    Centro de Observabilidade MAS &amp; AUML
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-teal-50 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800/60">
                    <Lock size={11} /> Master
                  </span>
                </div>
                <p className="text-sm text-[#546862] dark:text-[#B6C2BC]">
                  Telemetria operacional em tempo real dos 5 agentes, Scorecard de Softgoals, bancada determinística Rust e auditoria BDI.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 bg-[#EAE4D6] dark:bg-[#223530] rounded-xl p-1 border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-xs font-bold">
                <Clock size={14} className="ml-2 text-slate-500" />
                {[
                  { label: "Manual", value: 0 },
                  { label: "15s", value: 15 },
                  { label: "30s", value: 30 },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setRefreshInterval(opt.value)}
                    className={`px-2.5 py-1 rounded-lg transition-colors ${
                      refreshInterval === opt.value
                        ? "bg-[#FAF7F0] dark:bg-[#1B2A26] text-[#263C36] dark:text-[#F3EFE5] shadow-sm"
                        : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => fetchTelemetryAndShells(false)}
                disabled={loadingTelemetry}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#762F3D] hover:bg-[#5E232F] text-white transition-colors disabled:opacity-50 shadow-sm"
              >
                <RefreshCw size={14} className={loadingTelemetry ? "animate-spin" : ""} />
                Atualizar agora
              </button>
            </div>
          </div>

          {/* Metadados da última coleta */}
          {telemetry && (
            <div className="mt-4 pt-3.5 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20 flex flex-wrap items-center justify-between gap-2 text-xs text-[#546862] dark:text-[#B6C2BC]">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  Motor: <strong className="text-[#3B514A] dark:text-[#EAE4D6]">{telemetry.telemetry_engine}</strong>
                </span>
                {telemetry.probe_elapsed_ms !== undefined && (
                  <span>
                    Coleta total: <strong className="text-[#3B514A] dark:text-[#EAE4D6]">{telemetry.probe_elapsed_ms} ms</strong>
                  </span>
                )}
              </div>
              <span>Última sonda: {formatDateTime(telemetry.timestamp_utc)}</span>
            </div>
          )}
        </div>

        {/* Navegação em Abas */}
        <div className="flex flex-wrap gap-2 bg-[#FAF7F0] dark:bg-[#1B2A26] p-2 rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 shadow-sm">
          {tabs.map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            const isSandbox = tab.id === "simulador"
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  isActive
                    ? isSandbox
                      ? "bg-amber-600 text-white shadow-sm"
                      : "bg-[#762F3D] text-white shadow-sm"
                    : "text-[#485E57] dark:text-[#C9C4B6] hover:bg-[#EAE4D6] dark:hover:bg-[#223530]"
                }`}
              >
                <Icon size={16} />
                {tab.label}
              </button>
            )
          })}
        </div>

        {telemetryError && (
          <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm flex items-center gap-2.5">
            <XCircle size={18} className="shrink-0" />
            <span>{telemetryError}</span>
          </div>
        )}

        {/* ==================== ABA 1: TELEMETRIA OPERACIONAL AO VIVO ==================== */}
        {activeTab === "telemetria" && (
          <div className="space-y-6">
            {/* Faixa de KPIs Reais */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
              <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Agentes Online</span>
                <p className="mt-1 text-2xl font-black text-[#263C36] dark:text-[#F3EFE5]">
                  {telemetry?.summary?.agents_online ?? "—"}
                  <span className="text-sm font-bold text-slate-400">/{telemetry?.summary?.agents_total ?? 5}</span>
                </p>
              </div>
              <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Índice BNCC (RAM)</span>
                <p className="mt-1 text-2xl font-black text-emerald-600 dark:text-emerald-400">
                  {(telemetry?.summary?.bncc_skills ?? 0).toLocaleString("pt-BR")}
                </p>
              </div>
              <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Fila de Revisão</span>
                <p className="mt-1 text-2xl font-black text-[#263C36] dark:text-[#F3EFE5]">
                  {telemetry?.summary?.review_queue ?? 0}
                </p>
              </div>
              <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Traces Reais</span>
                <p className="mt-1 text-2xl font-black text-[#762F3D] dark:text-[#D4AD7A]">
                  {telemetry?.summary?.real_traces ?? 0}
                </p>
              </div>
              <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Traces Simulação</span>
                <p className="mt-1 text-2xl font-black text-amber-600 dark:text-amber-400">
                  {telemetry?.summary?.simulation_traces ?? 0}
                </p>
              </div>
            </div>

            {/* Cards dos 5 Agentes Reais */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {(telemetry?.agents || []).map((ag) => {
                const shell = shellsById[ag.agent_id]
                const isExpanded = Boolean(expandedShell[ag.agent_id])
                const badgeCls = STATUS_BADGE[ag.status] || STATUS_BADGE.degraded
                return (
                  <div
                    key={ag.agent_id}
                    className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5 flex flex-col justify-between shadow-sm"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-black text-[#263C36] dark:text-[#F3EFE5]">{ag.agent_id}</h3>
                            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase border ${badgeCls}`}>
                              {ag.status}
                            </span>
                          </div>
                          <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-0.5">
                            {ag.runtime || "Agente T.E.I.A."} {ag.group ? `· Grupo ${ag.group}` : ""}
                          </p>
                        </div>
                        {ag.latency_ms !== undefined && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EAE4D6] dark:bg-[#223530] text-xs font-mono font-bold text-[#3B514A] dark:text-[#EAE4D6] shrink-0">
                            <Gauge size={13} /> {ag.latency_ms} ms
                          </span>
                        )}
                      </div>

                      {/* Papéis */}
                      {Array.isArray(ag.roles) && ag.roles.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mb-3.5">
                          {ag.roles.map((r) => (
                            <span
                              key={r}
                              className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-800/50"
                            >
                              {r}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Métricas Reais */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3.5">
                        {Object.entries(ag.metrics || {}).map(([k, v]) => (
                          <div
                            key={k}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border border-[#C49A65]/25 dark:border-[#C49A65]/20 text-xs"
                          >
                            <span className="text-[#546862] dark:text-[#B6C2BC] truncate" title={formatMetricLabel(k)}>
                              {formatMetricLabel(k)}
                            </span>
                            <span className="font-mono font-bold text-[#263C36] dark:text-[#F3EFE5] shrink-0">
                              {formatMetricValue(v)}
                            </span>
                          </div>
                        ))}
                      </div>

                      {/* Fonte de Observação Honesta */}
                      {ag.observation_source && (
                        <p className="text-[11px] text-[#546862] dark:text-[#B6C2BC] flex items-start gap-1.5 bg-[#F3EFE5]/70 dark:bg-[#141F1C]/55 rounded-lg px-2.5 py-2 border border-[#C49A65]/25 dark:border-[#C49A65]/20">
                          <Info size={13} className="shrink-0 mt-0.5 text-slate-400" />
                          <span>{ag.observation_source}</span>
                        </p>
                      )}
                    </div>

                    {/* Expander Agent Shell AUML */}
                    {shell && (
                      <div className="mt-4 pt-3 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedShell((prev) => ({ ...prev, [ag.agent_id]: !prev[ag.agent_id] }))
                          }
                          className="w-full flex items-center justify-between text-xs font-bold text-[#762F3D] dark:text-[#D4AD7A] hover:underline"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Layers size={14} /> Especificação Agent Shell (AUML / BDI)
                          </span>
                          {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        </button>

                        {isExpanded && (
                          <div className="mt-3 space-y-2.5 text-xs text-[#485E57] dark:text-[#C9C4B6]">
                            {shell.services?.length > 0 && (
                              <div>
                                <p className="font-bold text-[#263C36] dark:text-[#F3EFE5] mb-1">Serviços (&lt;&lt;service&gt;&gt;):</p>
                                <ul className="space-y-1 pl-3 list-disc">
                                  {shell.services.map((s) => (
                                    <li key={s.name}>
                                      <span className="font-mono font-semibold">{s.name}</span> — {s.description}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {shell.norms?.length > 0 && (
                              <div>
                                <p className="font-bold text-[#263C36] dark:text-[#F3EFE5] mb-1">Normas Institucionais:</p>
                                <ul className="space-y-0.5 pl-3 list-disc">
                                  {shell.norms.map((n, i) => (
                                    <li key={i}>{n}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {shell.events_perceived?.length > 0 && (
                              <div>
                                <p className="font-bold text-[#263C36] dark:text-[#F3EFE5] mb-1">Eventos Percebidos:</p>
                                <div className="flex flex-wrap gap-1">
                                  {shell.events_perceived.map((ev) => (
                                    <span
                                      key={ev}
                                      className="px-2 py-0.5 rounded bg-[#EAE4D6] dark:bg-[#223530] font-mono text-[11px]"
                                    >
                                      {ev}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* ==================== ABA 2: SCORECARD DE SOFTGOALS ==================== */}
        {activeTab === "softgoals" && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              {[
                { label: "Atendidos", count: softgoalSummary.atendido, cls: "text-emerald-600 dark:text-emerald-400" },
                { label: "Parciais", count: softgoalSummary.parcial, cls: "text-amber-600 dark:text-amber-400" },
                { label: "Degradados", count: softgoalSummary.degradado, cls: "text-rose-600 dark:text-rose-400" },
                { label: "Pendentes", count: softgoalSummary.pendente, cls: "text-[#485E57] dark:text-[#C9C4B6]" },
              ].map((item) => (
                <div
                  key={item.label}
                  className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4"
                >
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{item.label}</span>
                  <p className={`mt-1 text-2xl font-black ${item.cls}`}>{item.count}</p>
                </div>
              ))}
            </div>

            <div className="space-y-3.5">
              {(telemetry?.softgoals || []).map((sg) => {
                const badgeCls = SOFTGOAL_BADGE[sg.status] || SOFTGOAL_BADGE.Pendente
                return (
                  <div
                    key={sg.id}
                    className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5 shadow-sm"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-2.5">
                        {sg.status === "Atendido" ? (
                          <CheckCircle2 size={20} className="text-emerald-600 shrink-0" />
                        ) : sg.status === "Degradado" ? (
                          <XCircle size={20} className="text-rose-600 shrink-0" />
                        ) : (
                          <AlertTriangle size={20} className="text-amber-500 shrink-0" />
                        )}
                        <h3 className="text-base font-extrabold text-[#263C36] dark:text-[#F3EFE5]">{sg.name}</h3>
                      </div>
                      <span className={`self-start sm:self-auto px-3 py-1 rounded-full text-xs font-black border ${badgeCls}`}>
                        {sg.status}
                      </span>
                    </div>

                    <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mb-2">
                      <strong className="text-[#3B514A] dark:text-[#EAE4D6]">Critério mensurável:</strong> {sg.criterion}
                    </p>
                    <p className="text-xs font-mono bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border border-[#C49A65]/25 dark:border-[#C49A65]/20 rounded-xl px-3 py-2 text-[#3B514A] dark:text-[#EAE4D6]">
                      {sg.evidence}
                    </p>
                    {sg.degraded_reason && (
                      <div className="mt-2.5 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50 rounded-xl px-3 py-2 flex items-center gap-2">
                        <AlertTriangle size={14} className="shrink-0" />
                        <span>{sg.degraded_reason}</span>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* ==================== ABA 3: BANCADA DETERMINÍSTICA RUST ==================== */}
        {activeTab === "bancada" && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* 3A: Verificador BNCC em RAM (3 colunas: Aprovadas / Rejeitadas / Inconclusivas) */}
            <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5 md:p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <SearchCheck size={20} />
                </div>
                <div>
                  <h2 className="text-base font-black text-[#263C36] dark:text-[#F3EFE5]">Verificador BNCC em RAM (Rust)</h2>
                  <p className="text-xs text-[#546862] dark:text-[#B6C2BC]">
                    Separa explicitamente códigos aprovados, rejeitados e entradas inconclusivas.
                  </p>
                </div>
              </div>

              <form onSubmit={handleVerifyBncc} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1">
                    Texto pedagógico ou trecho de plano de aula
                  </label>
                  <textarea
                    rows={3}
                    value={bnccText}
                    onChange={(e) => setBnccText(e.target.value)}
                    className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-sm text-[#263C36] dark:text-[#F3EFE5]"
                    placeholder="Cole texto contendo códigos BNCC..."
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1">
                    Lista direta de códigos/tokens (separados por vírgula ou espaço)
                  </label>
                  <input
                    type="text"
                    value={bnccExtraCodes}
                    onChange={(e) => setBnccExtraCodes(e.target.value)}
                    className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-sm font-mono text-[#263C36] dark:text-[#F3EFE5]"
                    placeholder="Ex.: EF06HI07, EM13CNT101, EF99FAKE01"
                  />
                </div>
                <button
                  type="submit"
                  disabled={bnccLoading}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                >
                  <SearchCheck size={15} />
                  {bnccLoading ? "Verificando no índice..." : "Executar Verificação BNCC"}
                </button>
              </form>

              {bnccResult && (
                <div className="pt-4 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-slate-500">
                      {bnccResult.engine} · {bnccResult.elapsed_ms ?? 0} ms · Índice: {bnccResult.index_size}
                    </span>
                    <span className="font-bold text-[#263C36] dark:text-[#F3EFE5]">
                      Aderência: {bnccResult.adherence_rate}% ({bnccResult.softgoal_impact?.contribution})
                    </span>
                  </div>

                  {/* Contadores 3 vias */}
                  <div className="grid grid-cols-3 gap-2.5 text-center">
                    <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/25 border border-emerald-200 dark:border-emerald-800/50">
                      <span className="block text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-300">Aprovadas</span>
                      <span className="text-xl font-black text-emerald-700 dark:text-emerald-300">
                        {bnccResult.classification?.aprovadas ?? bnccResult.valid_skills?.length ?? 0}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-900/25 border border-rose-200 dark:border-rose-800/50">
                      <span className="block text-[10px] font-black uppercase text-rose-700 dark:text-rose-300">Rejeitadas</span>
                      <span className="text-xl font-black text-rose-700 dark:text-rose-300">
                        {bnccResult.classification?.rejeitadas ?? bnccResult.invalid_codes?.length ?? 0}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/25 border border-amber-200 dark:border-amber-800/50">
                      <span className="block text-[10px] font-black uppercase text-amber-700 dark:text-amber-300">Inconclusivas</span>
                      <span className="text-xl font-black text-amber-700 dark:text-amber-300">
                        {bnccResult.classification?.inconclusivas ?? bnccResult.inconclusive_items?.length ?? 0}
                      </span>
                    </div>
                  </div>

                  {/* Detalhes Aprovadas */}
                  {bnccResult.valid_skills?.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-black text-emerald-700 dark:text-emerald-400">Habilidades Oficiais Aprovadas:</p>
                      {bnccResult.valid_skills.map((sk) => (
                        <div key={sk.codigo} className="p-2.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50 text-xs">
                          <span className="font-mono font-black text-emerald-800 dark:text-emerald-300">{sk.codigo}</span>
                          <p className="text-[#485E57] dark:text-[#C9C4B6] mt-0.5 leading-relaxed">{sk.descricao}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Detalhes Rejeitadas */}
                  {bnccResult.invalid_codes?.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-xs font-black text-rose-700 dark:text-rose-400">Rejeitadas (fora do catálogo oficial BNCC):</p>
                      <div className="flex flex-wrap gap-1.5">
                        {bnccResult.invalid_codes.map((c) => (
                          <span key={c} className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-mono text-xs font-bold">
                            {c}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Detalhes Inconclusivas */}
                  {bnccResult.inconclusive_items?.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-black text-amber-700 dark:text-amber-400">Inconclusivas (formato inválido ou sem código):</p>
                      {bnccResult.inconclusive_items.map((inc, idx) => (
                        <div key={idx} className="p-2.5 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-xs">
                          <span className="font-mono font-bold text-amber-800 dark:text-amber-300">{inc.input}</span>
                          <span className="text-[#485E57] dark:text-[#C9C4B6]"> — {inc.reason}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 3B: Validador de Envelope FIPA ACL (Rust) */}
            <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5 md:p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <FileCode2 size={20} />
                </div>
                <div>
                  <h2 className="text-base font-black text-[#263C36] dark:text-[#F3EFE5]">Validador FIPA ACL (Rust)</h2>
                  <p className="text-xs text-[#546862] dark:text-[#B6C2BC]">
                    Verifica performativo, ontologia, restrição temporal e estrutura de mensagens AUML.
                  </p>
                </div>
              </div>

              <form onSubmit={handleValidateAcl} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1">Performativo</label>
                    <select
                      value={aclForm.performative}
                      onChange={(e) => setAclForm({ ...aclForm, performative: e.target.value })}
                      className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs font-mono text-[#263C36] dark:text-[#F3EFE5]"
                    >
                      {PERFORMATIVES.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1">Timeout (ms)</label>
                    <input
                      type="number"
                      value={aclForm.timeout_ms}
                      onChange={(e) => setAclForm({ ...aclForm, timeout_ms: e.target.value })}
                      className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs font-mono text-[#263C36] dark:text-[#F3EFE5]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1">Sender</label>
                    <input
                      type="text"
                      value={aclForm.sender}
                      onChange={(e) => setAclForm({ ...aclForm, sender: e.target.value })}
                      className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs font-mono text-[#263C36] dark:text-[#F3EFE5]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1">Receiver</label>
                    <input
                      type="text"
                      value={aclForm.receiver}
                      onChange={(e) => setAclForm({ ...aclForm, receiver: e.target.value })}
                      className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs font-mono text-[#263C36] dark:text-[#F3EFE5]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1">Protocolo</label>
                    <input
                      type="text"
                      value={aclForm.protocol}
                      onChange={(e) => setAclForm({ ...aclForm, protocol: e.target.value })}
                      className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs font-mono text-[#263C36] dark:text-[#F3EFE5]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1">Ontologia</label>
                    <input
                      type="text"
                      value={aclForm.ontology}
                      onChange={(e) => setAclForm({ ...aclForm, ontology: e.target.value })}
                      className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs font-mono text-[#263C36] dark:text-[#F3EFE5]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1">Content (JSON)</label>
                  <textarea
                    rows={4}
                    value={aclForm.contentJson}
                    onChange={(e) => setAclForm({ ...aclForm, contentJson: e.target.value })}
                    className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs font-mono text-[#263C36] dark:text-[#F3EFE5]"
                  />
                  {aclJsonError && <p className="text-xs text-rose-600 mt-1">{aclJsonError}</p>}
                </div>

                <div className="flex items-center justify-between">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-[#485E57] dark:text-[#C9C4B6] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={aclForm.blocking}
                      onChange={(e) => setAclForm({ ...aclForm, blocking: e.target.checked })}
                      className="rounded"
                    />
                    Restrição &lt;&lt;blocking&gt;&gt;
                  </label>

                  <button
                    type="submit"
                    disabled={aclLoading}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    <FileCode2 size={15} />
                    {aclLoading ? "Validando..." : "Validar Envelope ACL"}
                  </button>
                </div>
              </form>

              {aclResult && (
                <div className={`p-4 rounded-xl border text-xs space-y-2 ${
                  aclResult.valid
                    ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800"
                    : "bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800"
                }`}>
                  <div className="flex items-center justify-between">
                    <span className={`font-black flex items-center gap-1.5 ${
                      aclResult.valid ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"
                    }`}>
                      {aclResult.valid ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                      {aclResult.valid ? "Envelope FIPA ACL Válido" : "Violações de Schema Detectadas"}
                    </span>
                    <span className="font-mono text-slate-500">
                      {aclResult.engine} · {aclResult.elapsed_ms ?? 0} ms
                    </span>
                  </div>
                  {aclResult.errors?.length > 0 && (
                    <ul className="list-disc pl-4 space-y-1 text-rose-700 dark:text-rose-300">
                      {aclResult.errors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== ABA 4: EXPLORADOR DE TRACES AUML/BDI ==================== */}
        {activeTab === "traces" && (
          <div className="space-y-4">
            {/* Barra de filtros + Export + Retenção Segura */}
            <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4 space-y-4 shadow-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <select
                  value={traceFilters.mode}
                  onChange={(e) => setTraceFilters({ ...traceFilters, mode: e.target.value })}
                  className="rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs font-bold text-[#3B514A] dark:text-[#EAE4D6]"
                >
                  <option value="">Origem: Todas</option>
                  <option value="operacao_real">Somente Operação Real</option>
                  <option value="simulacao">Somente Simulação (Sandbox)</option>
                </select>
                <select
                  value={traceFilters.protocol}
                  onChange={(e) => setTraceFilters({ ...traceFilters, protocol: e.target.value })}
                  className="rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs font-bold text-[#3B514A] dark:text-[#EAE4D6]"
                >
                  <option value="">Protocolo: Todos</option>
                  <option value="sd_geracao_plano_bncc">sd_geracao_plano_bncc</option>
                  <option value="sd_revisao_contract_net">sd_revisao_contract_net</option>
                </select>
                <select
                  value={traceFilters.performative}
                  onChange={(e) => setTraceFilters({ ...traceFilters, performative: e.target.value })}
                  className="rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs font-bold text-[#3B514A] dark:text-[#EAE4D6]"
                >
                  <option value="">Performativo: Todos</option>
                  {PERFORMATIVES.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <select
                  value={traceFilters.status}
                  onChange={(e) => setTraceFilters({ ...traceFilters, status: e.target.value })}
                  className="rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs font-bold text-[#3B514A] dark:text-[#EAE4D6]"
                >
                  <option value="">Status: Todos</option>
                  <option value="ok">ok</option>
                  <option value="error">error</option>
                  <option value="timeout">timeout</option>
                </select>
                <button
                  type="button"
                  onClick={fetchTraces}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#762F3D] hover:bg-[#5E232F] text-white px-3 py-2 text-xs font-bold transition-colors"
                >
                  <RefreshCw size={13} className={tracesLoading ? "animate-spin" : ""} /> Filtrar
                </button>
              </div>

              <div className="pt-3 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-[#546862] dark:text-[#B6C2BC]">
                  Exibindo <strong className="text-[#263C36] dark:text-[#F3EFE5]">{traces.length}</strong> de{" "}
                  <strong className="text-[#263C36] dark:text-[#F3EFE5]">{tracesTotalStored}</strong> registros (dados pessoais sanitizados via LGPD).
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportTraces}
                    disabled={traces.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-[#3B514A] dark:text-[#EAE4D6] hover:bg-[#EAE4D6] dark:hover:bg-[#223530] disabled:opacity-40"
                  >
                    <Download size={13} /> Exportar JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCleanupTraces("simulations_only")}
                    disabled={cleanupBusy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100"
                  >
                    <Trash2 size={13} /> Limpar simulações
                  </button>
                  <div className="inline-flex items-center gap-1.5 bg-[#EAE4D6] dark:bg-[#223530] px-2 py-1 rounded-lg border border-[#C49A65]/40 dark:border-[#C49A65]/25">
                    <span className="text-[11px] font-bold text-slate-500">&gt;</span>
                    <input
                      type="number"
                      min={7}
                      value={cleanupDays}
                      onChange={(e) => setCleanupDays(e.target.value)}
                      className="w-12 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded px-1.5 py-0.5 text-xs font-mono text-center border border-[#C49A65]/40 dark:border-[#C49A65]/25"
                    />
                    <span className="text-[11px] font-bold text-slate-500">d</span>
                    <button
                      type="button"
                      onClick={() => handleCleanupTraces("older_than")}
                      disabled={cleanupBusy}
                      className="ml-1 px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold"
                    >
                      Purgar
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Lista de Traces */}
            <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl overflow-hidden shadow-sm">
              {tracesLoading ? (
                <div className="p-10 text-center text-sm text-slate-400">Carregando traces AUML/BDI...</div>
              ) : traces.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-400">
                  Nenhum trace encontrado para os filtros aplicados.
                </div>
              ) : (
                <div className="divide-y divide-[#C49A65]/25 dark:divide-[#C49A65]/20">
                  {traces.map((t) => {
                    const open = expandedTraceId === t.id
                    return (
                      <div key={t.id} className="p-4 hover:bg-[#F3EFE5]/75 dark:hover:bg-[#223530]/70 transition-colors">
                        <button
                          type="button"
                          onClick={() => setExpandedTraceId(open ? null : t.id)}
                          className="w-full text-left flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            {open ? <ChevronDown size={15} className="text-slate-400" /> : <ChevronRight size={15} className="text-slate-400" />}
                            <span className="px-2 py-0.5 rounded font-mono text-[11px] font-black bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300">
                              {t.performative}
                            </span>
                            <span className="text-xs font-bold text-[#263C36] dark:text-[#F3EFE5]">
                              {t.sender_agent} → {t.receiver_agent}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400">{t.protocol}</span>
                            {t.is_simulation ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                                Simulação
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
                                Operação Real
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400">
                            <span>{t.latency_ms ?? 0} ms</span>
                            <span>{formatDateTime(t.criado_em)}</span>
                          </div>
                        </button>

                        {open && (
                          <div className="mt-3 pl-6 grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                            <div className="space-y-2">
                              <p className="text-[#546862] dark:text-[#B6C2BC]">
                                <strong>Conversation ID:</strong> <span className="font-mono">{t.conversation_id}</span>
                              </p>
                              <p className="text-[#546862] dark:text-[#B6C2BC]">
                                <strong>Ontologia:</strong> {t.ontology} · <strong>Blocking:</strong> {t.blocking ? "Sim" : "Não"} · <strong>Timeout:</strong> {t.timeout_ms} ms
                              </p>
                              {t.bdi_precondition && (
                                <p className="p-2 rounded-lg bg-[#F3EFE5] dark:bg-[#141F1C] font-mono text-[11px]">
                                  <strong>&lt;&lt;Precondition&gt;&gt;:</strong> {t.bdi_precondition}
                                </p>
                              )}
                              {t.bdi_postcondition && (
                                <p className="p-2 rounded-lg bg-[#F3EFE5] dark:bg-[#141F1C] font-mono text-[11px]">
                                  <strong>&lt;&lt;Postcondition&gt;&gt;:</strong> {t.bdi_postcondition}
                                </p>
                              )}
                            </div>
                            <div>
                              <p className="font-bold text-[#3B514A] dark:text-[#EAE4D6] mb-1">Payload Sanitizado (LGPD):</p>
                              <pre className="p-3 rounded-xl bg-slate-900 text-slate-100 overflow-x-auto text-[11px] max-h-56">
                                {JSON.stringify(t.payload, null, 2)}
                              </pre>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== ABA 5: SIMULADOR AUML (SANDBOX) ==================== */}
        {activeTab === "simulador" && (
          <div className="space-y-5">
            {/* Aviso explícito de separação */}
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-3">
              <FlaskConical size={22} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <div className="text-xs sm:text-sm">
                <p className="font-black">Ambiente de Simulação Controlada (Sandbox / Evolução Futura)</p>
                <p className="mt-0.5 opacity-90">
                  As execuções abaixo testam regras BDI, Norma N3 e quórum [weight = Q] sem alterar produções reais de docentes. Todos os registros gerados são marcados com{" "}
                  <code className="font-mono px-1.5 py-0.5 rounded bg-amber-200/70 dark:bg-amber-900">mode: &quot;simulacao&quot;</code>{" "}
                  e separados da telemetria operacional.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {/* Formulário do Simulador */}
              <form
                onSubmit={handleRunSimulation}
                className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5 md:p-6 space-y-4 shadow-sm"
              >
                <div>
                  <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1.5">
                    Protocolo AUML a simular
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[
                      { id: "sd_geracao_plano_bncc", label: "Geração + Verificação BNCC" },
                      { id: "sd_revisao_contract_net", label: "Contract Net (Quórum + Norma N3)" },
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSimProtocol(p.id)}
                        className={`p-3 rounded-xl border text-left text-xs font-bold transition-all ${
                          simProtocol === p.id
                            ? "bg-amber-50 dark:bg-amber-900/30 border-amber-400 text-amber-900 dark:text-amber-200"
                            : "bg-[#F3EFE5] dark:bg-[#141F1C] border-[#C49A65]/40 dark:border-[#C49A65]/25 text-[#485E57] dark:text-[#C9C4B6]"
                        }`}
                      >
                        <span className="block font-mono text-[10px] opacity-75">{p.id}</span>
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {simProtocol === "sd_geracao_plano_bncc" ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1">Disciplina</label>
                        <input
                          type="text"
                          value={simDisciplina}
                          onChange={(e) => setSimDisciplina(e.target.value)}
                          className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1">Nível de Ensino</label>
                        <input
                          type="text"
                          value={simNivel}
                          onChange={(e) => setSimNivel(e.target.value)}
                          className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1">Prompt pedagógico simulado</label>
                      <input
                        type="text"
                        value={simPrompt}
                        onChange={(e) => setSimPrompt(e.target.value)}
                        className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1">
                        Códigos BNCC candidatos (teste reais + alucinados)
                      </label>
                      <input
                        type="text"
                        value={simCodesText}
                        onChange={(e) => setSimCodesText(e.target.value)}
                        className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs font-mono"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1">Título da produção simulada</label>
                      <input
                        type="text"
                        value={simTitle}
                        onChange={(e) => setSimTitle(e.target.value)}
                        className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1">ID do Autor</label>
                        <input
                          type="number"
                          value={simAuthorId}
                          onChange={(e) => setSimAuthorId(e.target.value)}
                          className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1">Quórum [weight = Q]</label>
                        <input
                          type="number"
                          min={1}
                          max={5}
                          value={simQuorum}
                          onChange={(e) => setSimQuorum(e.target.value)}
                          className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-3 py-2 text-xs font-mono"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6]">
                          Votos simulados (use mesmo ID do autor para testar Norma N3)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSimVotes((prev) => [
                              ...prev,
                              { reviewer_id: 30 + prev.length, decision: "approve", notes: "Parecer favorável" },
                            ])
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#EAE4D6] dark:bg-[#223530] text-[11px] font-bold hover:bg-slate-200"
                        >
                          <Plus size={12} /> Adicionar voto
                        </button>
                      </div>
                      {simVotes.map((v, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                          <input
                            type="number"
                            value={v.reviewer_id}
                            onChange={(e) =>
                              setSimVotes((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, reviewer_id: e.target.value } : item))
                              )
                            }
                            className="col-span-3 rounded-lg border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-2 py-1.5 text-xs font-mono"
                            title="ID Revisor"
                          />
                          <select
                            value={v.decision}
                            onChange={(e) =>
                              setSimVotes((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, decision: e.target.value } : item))
                              )
                            }
                            className="col-span-4 rounded-lg border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-2 py-1.5 text-xs font-bold"
                          >
                            <option value="approve">approve</option>
                            <option value="reject">reject</option>
                            <option value="refuse">refuse</option>
                          </select>
                          <input
                            type="text"
                            value={v.notes}
                            onChange={(e) =>
                              setSimVotes((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, notes: e.target.value } : item))
                              )
                            }
                            className="col-span-4 rounded-lg border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C] px-2 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setSimVotes((prev) => prev.filter((_, i) => i !== idx))}
                            className="col-span-1 p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                            title="Remover voto"
                          >
                            <Minus size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={simRunning}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                >
                  <Play size={14} />
                  {simRunning ? "Executando simulação..." : "Executar Simulação Sandbox"}
                </button>
              </form>

              {/* Resultado da Simulação */}
              <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5 md:p-6 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-black text-[#263C36] dark:text-[#F3EFE5] flex items-center gap-2">
                    <Sparkles size={16} className="text-amber-500" /> Sequência de Mensagens AUML
                  </h3>
                  {simOutput?.conversation_id && (
                    <span className="text-[11px] font-mono text-slate-400">{simOutput.conversation_id}</span>
                  )}
                </div>

                {!simOutput ? (
                  <p className="text-xs text-slate-400 py-10 text-center">
                    Configure os parâmetros ao lado e execute para inspecionar o fluxo de mensagens FIPA ACL e validações BDI.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {simOutput.final_status && (
                      <div className="p-3 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/40 dark:border-[#C49A65]/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span>
                          Decisão final: <strong className="text-[#263C36] dark:text-[#F3EFE5]">{simOutput.final_status}</strong>
                        </span>
                        <span>
                          Tokens de aprovação: <strong>{simOutput.approval_tokens}/{simOutput.quorum}</strong> · Aresta [weight=Q]:{" "}
                          <strong>{simOutput.petri_edge_fired ? "Disparada" : "Não atingida"}</strong>
                        </span>
                      </div>
                    )}

                    <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                      {(simOutput.messages || []).map((m, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl border border-[#C49A65]/25 dark:border-[#C49A65]/20 bg-[#F3EFE5]/70 dark:bg-[#141F1C]/55 text-xs space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 font-mono font-black text-[10px]">
                                {m.performative}
                              </span>
                              <span className="font-bold text-[#263C36] dark:text-[#F3EFE5]">
                                {m.sender} → {m.receiver}
                              </span>
                            </div>
                            <span className="font-mono text-[10px] text-slate-400">{m.status}</span>
                          </div>
                          {m.bdi_precondition && (
                            <p className="text-[11px] text-slate-500 font-mono">Pre: {m.bdi_precondition}</p>
                          )}
                          {m.bdi_postcondition && (
                            <p className="text-[11px] text-slate-500 font-mono">Post: {m.bdi_postcondition}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
