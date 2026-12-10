import React, { useState, useEffect, useCallback, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import api from "../services/api"
import Swal from "sweetalert2"
import { Alert } from "../utils/alerts"
import {
  TrendingUp, School, BookOpen, Save, Plus, Loader2,
  Settings, FileCheck, ChevronRight, Trophy, MessageSquare,
  ArrowLeft, Search, Pencil, Trash2, Check, X, RotateCcw,
  Megaphone, Activity, Database, Cpu, Mail, HardDrive,
  RefreshCw, Users, Layers, Sparkles, Send,
} from "lucide-react"

const DEFAULT_XP_CONFIG = {
  xp_revisao: 15,
  xp_aprovacao: 50,
  xp_topico: 5,
  xp_comentario: 5,
  min_aprovacoes_revisao: 2,
}

const LEVEL_MILESTONES = [
  { label: "📖 Curador(a) Pedagógico(a)", target: 101, color: "text-blue-600 dark:text-blue-400" },
  { label: "💡 Mentor(a) de Inovação", target: 401, color: "text-indigo-600 dark:text-indigo-400" },
  { label: "🦉 Embaixador(a) do Saber", target: 1001, color: "text-amber-600 dark:text-amber-400" },
]

export default function ConfiguracoesGerais() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [savingXp, setSavingXp] = useState(false)
  const [activeTab, setActiveTab] = useState("economia")

  const [xpConfig, setXpConfig] = useState(DEFAULT_XP_CONFIG)
  const [escolas, setEscolas] = useState([])
  const [disciplinas, setDisciplinas] = useState([])
  const [diagnostico, setDiagnostico] = useState(null)

  // Escolas state
  const [novaEscola, setNovaEscola] = useState("")
  const [buscaEscola, setBuscaEscola] = useState("")
  const [showLoteEscola, setShowLoteEscola] = useState(false)
  const [loteEscolasTexto, setLoteEscolasTexto] = useState("")
  const [editingEscolaId, setEditingEscolaId] = useState(null)
  const [editingEscolaNome, setEditingEscolaNome] = useState("")
  const [syncPerfisEscola, setSyncPerfisEscola] = useState(true)

  // Disciplinas state
  const [novaDisciplina, setNovaDisciplina] = useState("")
  const [buscaDisciplina, setBuscaDisciplina] = useState("")
  const [showLoteDisciplina, setShowLoteDisciplina] = useState(false)
  const [loteDisciplinasTexto, setLoteDisciplinasTexto] = useState("")
  const [editingDisciplinaId, setEditingDisciplinaId] = useState(null)
  const [editingDisciplinaNome, setEditingDisciplinaNome] = useState("")
  const [syncPerfisDisciplina, setSyncPerfisDisciplina] = useState(true)

  // Broadcast comunicado state
  const [comunicadoTitulo, setComunicadoTitulo] = useState("")
  const [comunicadoMensagem, setComunicadoMensagem] = useState("")
  const [comunicadoEscola, setComunicadoEscola] = useState("")
  const [comunicadoDisciplina, setComunicadoDisciplina] = useState("")
  const [sendingBroadcast, setSendingBroadcast] = useState(false)

  const carregarConfiguracoes = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true)
    try {
      const response = await api.get("api/admin/configuracoes/")
      setXpConfig(response.data.xp || DEFAULT_XP_CONFIG)
      setEscolas(response.data.escolas || [])
      setDisciplinas(response.data.disciplinas || [])
      setDiagnostico(response.data.diagnostico || null)
    } catch (error) {
      if (error.response?.status === 403) navigate("/dashboard")
      else Alert.erro("Erro", "Não foi possível carregar as configurações.")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [navigate])

  useEffect(() => {
    carregarConfiguracoes()
  }, [carregarConfiguracoes])

  const escolasFiltradas = useMemo(() => {
    const q = buscaEscola.trim().toLowerCase()
    if (!q) return escolas
    return escolas.filter((e) => e.nome.toLowerCase().includes(q))
  }, [escolas, buscaEscola])

  const disciplinasFiltradas = useMemo(() => {
    const q = buscaDisciplina.trim().toLowerCase()
    if (!q) return disciplinas
    return disciplinas.filter((d) => d.nome.toLowerCase().includes(q))
  }, [disciplinas, buscaDisciplina])

  const handleXpChange = (name, rawValue) => {
    const val = Math.max(0, parseInt(rawValue, 10) || 0)
    setXpConfig((prev) => ({ ...prev, [name]: val }))
  }

  const salvarXp = async (e) => {
    e.preventDefault()
    setSavingXp(true)
    try {
      await api.post("api/admin/configuracoes/", { acao: "atualizar_xp", ...xpConfig })
      Alert.toast("Regras de XP e revisão atualizadas!", "success")
    } catch (err) {
      Alert.erro("Erro", err.response?.data?.erro ? JSON.stringify(err.response.data.erro) : "Não foi possível salvar.")
    } finally {
      setSavingXp(false)
    }
  }

  const restaurarPadraoXp = () => {
    setXpConfig(DEFAULT_XP_CONFIG)
    Alert.toast("Valores padrão preenchidos. Clique em Salvar Regras para aplicar.", "info")
  }

  const adicionarItem = async (tipo, nome, setInputFunc) => {
    if (!nome.trim()) return
    try {
      await api.post("api/admin/configuracoes/", { acao: `adicionar_${tipo}`, nome: nome.trim() })
      setInputFunc("")
      Alert.toast(`${tipo === "escola" ? "Escola" : "Disciplina"} adicionada!`, "success")
      carregarConfiguracoes(true)
    } catch (err) {
      Alert.erro("Atenção", err.response?.data?.erro || `Não foi possível adicionar a ${tipo}.`)
    }
  }

  const adicionarLote = async (tipo, texto, setTexto, setShow) => {
    const nomes = texto
      .split(/\r?\n|,|;/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (nomes.length === 0) return
    try {
      const res = await api.post("api/admin/configuracoes/", {
        acao: tipo === "escola" ? "adicionar_escolas_lote" : "adicionar_disciplinas_lote",
        nomes,
      })
      setTexto("")
      setShow(false)
      Alert.toast(res.data.mensagem || "Itens adicionados em lote!", "success")
      carregarConfiguracoes(true)
    } catch (err) {
      Alert.erro("Erro", err.response?.data?.erro || "Falha ao adicionar itens em lote.")
    }
  }

  const salvarEdicaoItem = async (tipo, id, novoNome, atualizarPerfis, resetFn) => {
    if (!novoNome.trim()) return
    try {
      const res = await api.post("api/admin/configuracoes/", {
        acao: `editar_${tipo}`,
        id,
        nome: novoNome.trim(),
        atualizar_perfis: atualizarPerfis,
      })
      resetFn()
      const extra = res.data.perfis_atualizados > 0
        ? ` (${res.data.perfis_atualizados} perfil(is) sincronizado(s))`
        : ""
      Alert.toast(`${res.data.mensagem}${extra}`, "success")
      carregarConfiguracoes(true)
    } catch (err) {
      Alert.erro("Erro", err.response?.data?.erro || "Não foi possível renomear.")
    }
  }

  const removerItem = async (tipo, item) => {
    const label = tipo === "escola" ? "escola" : "disciplina"
    const avisoVinculo = item.total_docentes > 0
      ? `Há ${item.total_docentes} docente(s) vinculados a "${item.nome}". Eles manterão o texto atual, mas essa opção não aparecerá mais em novos cadastros.`
      : `Deseja remover "${item.nome}" da lista de cadastro?`

    const confirm = await Swal.fire({
      title: `Remover ${label}?`,
      text: avisoVinculo,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#EF4444",
      confirmButtonText: "Sim, remover",
      cancelButtonText: "Cancelar",
    })
    if (!confirm.isConfirmed) return

    try {
      await api.post("api/admin/configuracoes/", { acao: `remover_${tipo}`, id: item.id })
      Alert.toast(`${label.charAt(0).toUpperCase() + label.slice(1)} removida.`, "success")
      carregarConfiguracoes(true)
    } catch {
      Alert.erro("Erro", "Não foi possível remover.")
    }
  }

  const enviarComunicado = async (e) => {
    e.preventDefault()
    if (!comunicadoTitulo.trim() || !comunicadoMensagem.trim()) {
      Alert.erro("Campos obrigatórios", "Informe título e mensagem do comunicado.")
      return
    }

    const alvo = [
      comunicadoEscola ? `Escola: ${comunicadoEscola}` : null,
      comunicadoDisciplina ? `Disciplina: ${comunicadoDisciplina}` : null,
    ].filter(Boolean).join(" • ") || "Todos os docentes ativos"

    const confirm = await Swal.fire({
      title: "Disparar comunicado no sininho?",
      text: `Público-alvo: ${alvo}.`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#762F3D",
      confirmButtonText: "Enviar agora",
      cancelButtonText: "Cancelar",
    })
    if (!confirm.isConfirmed) return

    setSendingBroadcast(true)
    try {
      const res = await api.post("api/admin/configuracoes/", {
        acao: "enviar_comunicado",
        titulo: comunicadoTitulo.trim(),
        mensagem: comunicadoMensagem.trim(),
        filtro_escola: comunicadoEscola,
        filtro_disciplina: comunicadoDisciplina,
      })
      Alert.toast(res.data.mensagem || "Comunicado enviado!", "success")
      setComunicadoTitulo("")
      setComunicadoMensagem("")
      window.dispatchEvent(new Event("notificacoesAtualizadas"))
      carregarConfiguracoes(true)
    } catch (err) {
      Alert.erro("Erro", err.response?.data?.erro || "Falha ao enviar comunicado.")
    } finally {
      setSendingBroadcast(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] flex flex-col items-center justify-center transition-colors duration-200">
        <Loader2 className="animate-spin text-purple-600 mb-4" size={32} />
        <p className="text-[#546862] dark:text-[#B6C2BC] font-bold">Carregando arquitetura do sistema...</p>
      </div>
    )
  }

  const sistemaSaudavel = diagnostico?.database?.ok && diagnostico?.cache?.ok

  const tabs = [
    { id: "economia", label: "Economia de XP", icon: TrendingUp, badge: null },
    { id: "escolas", label: "Escolas", icon: School, badge: escolas.length },
    { id: "disciplinas", label: "Disciplinas", icon: BookOpen, badge: disciplinas.length },
    { id: "comunicados", label: "Avisos no Sininho", icon: Megaphone, badge: null },
    { id: "diagnostico", label: "Diagnóstico", icon: Activity, badge: null },
  ]

  const inputClass = "flex-1 bg-transparent border-none outline-none px-4 py-3 text-sm font-black text-[#263C36] dark:text-[#F3EFE5] placeholder-slate-400"

  return (
    <div className="w-full min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] p-4 md:p-8 pb-20 transition-colors duration-200">
      <div className="max-w-[1200px] mx-auto">
        {/* Topo */}
        <header className="mb-6">
          <div className="flex items-center justify-between gap-3 mb-5">
            <button
              onClick={() => navigate("/dashboard/central-admin")}
              className="inline-flex items-center gap-2 text-[#546862] dark:text-[#B6C2BC] hover:text-[#762F3D] dark:hover:text-blue-400 font-bold text-sm transition-colors"
            >
              <ArrowLeft size={16} /> Voltar à Central
            </button>
            <button
              onClick={() => carregarConfiguracoes(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-xs font-bold text-[#485E57] dark:text-[#C9C4B6] hover:border-purple-300 dark:hover:border-purple-700 transition-colors"
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} /> Atualizar
            </button>
          </div>

          <div className="flex items-center gap-4 pb-6 border-b border-[#C49A65]/35 dark:border-[#C49A65]/25">
            <div className="w-14 h-14 rounded-2xl bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center shrink-0 border border-purple-200 dark:border-purple-800/50">
              <Settings size={28} className="text-purple-700 dark:text-purple-400" />
            </div>
            <div>
              <h1 className="font-editorial text-2xl md:text-3xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight">
                Configurações do Sistema
              </h1>
              <p className="text-sm text-[#546862] dark:text-[#B6C2BC] mt-0.5">
                Gerencie economia de XP, revisão duplo-cego, catálogos de cadastro, avisos in-app e saúde do ambiente.
              </p>
            </div>
          </div>
        </header>

        {/* KPIs de resumo */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs font-bold text-[#546862] dark:text-[#B6C2BC] mb-1">
              <span>Escolas Ativas</span>
              <School size={16} className="text-emerald-500" />
            </div>
            <p className="text-2xl font-black text-[#263C36] dark:text-[#F3EFE5]">{escolas.length}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Disponíveis no cadastro</p>
          </div>

          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs font-bold text-[#546862] dark:text-[#B6C2BC] mb-1">
              <span>Disciplinas</span>
              <BookOpen size={16} className="text-amber-500" />
            </div>
            <p className="text-2xl font-black text-[#263C36] dark:text-[#F3EFE5]">{disciplinas.length}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Áreas pedagógicas</p>
          </div>

          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs font-bold text-[#546862] dark:text-[#B6C2BC] mb-1">
              <span>Duplo-Cego</span>
              <FileCheck size={16} className="text-indigo-500" />
            </div>
            <p className="text-2xl font-black text-[#263C36] dark:text-[#F3EFE5]">
              {xpConfig.min_aprovacoes_revisao ?? 2} parecer{(xpConfig.min_aprovacoes_revisao ?? 2) > 1 ? "es" : ""}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">Mínimo para publicar</p>
          </div>

          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs font-bold text-[#546862] dark:text-[#B6C2BC] mb-1">
              <span>Saúde Técnica</span>
              <Activity size={16} className={sistemaSaudavel ? "text-emerald-500" : "text-red-500"} />
            </div>
            <p className={`text-xl font-black ${sistemaSaudavel ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
              {sistemaSaudavel ? "Operacional" : "Atenção"}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              IA: {(diagnostico?.ia?.provider || "local").toUpperCase()} • {diagnostico?.database?.journal_mode?.toUpperCase() || "SQL"}
            </p>
          </div>
        </div>

        {/* Corpo com sidebar de abas */}
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          <aside className="w-full lg:w-[250px] shrink-0 flex lg:flex-col gap-2 overflow-x-auto pb-1 lg:pb-0">
            {tabs.map((t) => {
              const Icon = t.icon
              const active = activeTab === t.id
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id)}
                  className={`flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl font-bold text-sm transition-all shrink-0 lg:w-full ${
                    active
                      ? "bg-[#FAF7F0] dark:bg-[#1B2A26] text-[#263C36] dark:text-[#F3EFE5] shadow-sm border border-[#C49A65]/35 dark:border-[#C49A65]/25"
                      : "text-slate-500 hover:bg-[#EAE4D6] dark:hover:bg-[#223530]/70"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon size={18} className={active ? "text-purple-600 dark:text-purple-400" : ""} />
                    {t.label}
                  </span>
                  <span className="flex items-center gap-1.5">
                    {t.badge !== null && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-[#EAE4D6] dark:bg-[#223530] text-[#485E57] dark:text-[#C9C4B6]">
                        {t.badge}
                      </span>
                    )}
                    {active && <ChevronRight size={15} className="hidden lg:block text-slate-400" />}
                  </span>
                </button>
              )
            })}
          </aside>

          <main className="flex-1 w-full bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl shadow-sm border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-6 md:p-8">
            {/* ================= ABA 1: ECONOMIA DE XP ================= */}
            {activeTab === "economia" && (
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900/30 rounded-xl flex items-center justify-center shrink-0 border border-blue-200 dark:border-blue-800/50">
                      <TrendingUp size={24} className="text-[#762F3D] dark:text-[#D4AD7A]" />
                    </div>
                    <div>
                      <h2 className="text-xl font-extrabold text-[#263C36] dark:text-[#F3EFE5]">Pesos de Gamificação & Revisão</h2>
                      <p className="text-sm text-[#546862] dark:text-[#B6C2BC]">Calibre o ganho de XP por ação e o rigor da revisão por pares.</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={restaurarPadraoXp}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-[#485E57] dark:text-[#C9C4B6] hover:bg-[#F3EFE5] dark:hover:bg-[#223530] transition-colors"
                  >
                    <RotateCcw size={14} /> Restaurar padrão
                  </button>
                </div>

                <form onSubmit={salvarXp} className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {[
                      { name: "xp_revisao", label: "Revisar prática de colega", icon: FileCheck, max: 1000, hint: "Incentiva a revisão duplo-cego." },
                      { name: "xp_aprovacao", label: "Ter produção aprovada", icon: Trophy, max: 2000, hint: "Recompensa principal ao publicar." },
                      { name: "xp_topico", label: "Criar tópico no Fórum", icon: MessageSquare, max: 500, hint: "Estimula abertura de discussões." },
                      { name: "xp_comentario", label: "Responder no Fórum", icon: MessageSquare, max: 500, hint: "Incentiva ajuda mútua entre pares." },
                    ].map((field) => {
                      const FieldIcon = field.icon
                      return (
                        <div key={field.name} className="p-4 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C]/60 border border-[#C49A65]/35 dark:border-[#C49A65]/25">
                          <label className="flex items-center gap-2 text-sm font-bold text-[#3B514A] dark:text-[#EAE4D6] mb-1">
                            <FieldIcon size={16} className="text-[#762F3D] dark:text-[#D4AD7A]" /> {field.label}
                          </label>
                          <p className="text-[11px] text-slate-400 mb-3">{field.hint}</p>
                          <div className="flex items-center bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-xl overflow-hidden focus-within:border-[#762F3D]">
                            <input
                              type="number"
                              min={0}
                              max={field.max}
                              value={xpConfig[field.name] ?? 0}
                              onChange={(e) => handleXpChange(field.name, e.target.value)}
                              className={inputClass}
                            />
                            <span className="px-4 py-3 bg-[#EAE4D6] dark:bg-[#223530] border-l border-[#C49A65]/40 dark:border-[#C49A65]/25 text-[#546862] dark:text-[#B6C2BC] font-black text-xs">
                              XP
                            </span>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {/* Seletor visual de Duplo-Cego */}
                  <div className="p-5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/20 border border-indigo-200/80 dark:border-indigo-800/50">
                    <div className="flex items-center gap-2 text-sm font-black text-indigo-900 dark:text-indigo-200 mb-1">
                      <FileCheck size={17} className="text-indigo-600 dark:text-indigo-400" />
                      Aprovações mínimas na Revisão Duplo-Cego
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mb-4">
                      Quantos pareceres positivos de revisores distintos são necessários para publicar uma prática na comunidade.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {[
                        { val: 1, title: "1 Parecer", desc: "Publicação rápida (piloto)" },
                        { val: 2, title: "2 Pareceres", desc: "Padrão institucional UnB" },
                        { val: 3, title: "3 Pareceres", desc: "Rigor acadêmico máximo" },
                      ].map((opt) => {
                        const selected = (xpConfig.min_aprovacoes_revisao ?? 2) === opt.val
                        return (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() => setXpConfig((prev) => ({ ...prev, min_aprovacoes_revisao: opt.val }))}
                            className={`text-left p-3.5 rounded-xl border transition-all ${
                              selected
                                ? "bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-500/20"
                                : "bg-[#FAF7F0] dark:bg-[#1B2A26] border-[#C49A65]/40 dark:border-[#C49A65]/25 text-[#3B514A] dark:text-[#D7D2C6] hover:border-indigo-300"
                            }`}
                          >
                            <div className="font-black text-sm">{opt.title}</div>
                            <div className={`text-[11px] mt-0.5 ${selected ? "text-indigo-100" : "text-slate-400"}`}>
                              {opt.desc}
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Simulador de progressão */}
                  <div className="p-5 rounded-2xl bg-[#F3EFE5] dark:bg-[#141F1C]/60 border border-[#C49A65]/35 dark:border-[#C49A65]/25">
                    <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[#546862] dark:text-[#B6C2BC] mb-3">
                      <Sparkles size={14} className="text-amber-500" /> Simulador de Progressão com os Pesos Atuais
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {LEVEL_MILESTONES.map((m) => {
                        const prodsNeeded = xpConfig.xp_aprovacao > 0 ? Math.ceil(m.target / xpConfig.xp_aprovacao) : "∞"
                        const revsNeeded = xpConfig.xp_revisao > 0 ? Math.ceil(m.target / xpConfig.xp_revisao) : "∞"
                        return (
                          <div key={m.label} className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-xl p-3.5">
                            <p className={`text-xs font-black ${m.color}`}>{m.label}</p>
                            <p className="text-[11px] text-slate-400 mb-2">Meta: {m.target} XP</p>
                            <div className="text-xs text-[#485E57] dark:text-[#C9C4B6] space-y-1">
                              <div>• <strong>{prodsNeeded}</strong> prática(s) aprovada(s)</div>
                              <div>• ou <strong>{revsNeeded}</strong> revisão(ões) feitas</div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingXp}
                      className="inline-flex items-center justify-center gap-2 bg-[#762F3D] hover:bg-[#5E232F] text-white px-8 py-3 rounded-xl font-bold transition-colors shadow-md shadow-blue-500/20 w-full sm:w-auto disabled:opacity-60"
                    >
                      {savingXp ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />} Salvar Regras
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* ================= ABA 2: ESCOLAS ================= */}
            {activeTab === "escolas" && (
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-emerald-100 dark:bg-emerald-900/30 rounded-xl flex items-center justify-center shrink-0 border border-emerald-200 dark:border-emerald-800/50">
                      <School size={24} className="text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <div>
                      <h2 className="text-xl font-extrabold text-[#263C36] dark:text-[#F3EFE5]">Instituições de Ensino</h2>
                      <p className="text-sm text-[#546862] dark:text-[#B6C2BC]">Opções exibidas no cadastro de novos professores.</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowLoteEscola((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 hover:bg-emerald-100 transition-colors"
                  >
                    <Layers size={14} /> {showLoteEscola ? "Fechar lote" : "Adicionar em lote"}
                  </button>
                </div>

                {/* Cadastro individual */}
                <div className="flex flex-col sm:flex-row gap-3 bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 p-3 rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 mb-4">
                  <input
                    type="text"
                    placeholder="Digite o nome de uma nova escola..."
                    value={novaEscola}
                    onChange={(e) => setNovaEscola(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && adicionarItem("escola", novaEscola, setNovaEscola)}
                    className="flex-1 bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-lg px-4 py-2.5 outline-none text-sm dark:text-white"
                  />
                  <button
                    onClick={() => adicionarItem("escola", novaEscola, setNovaEscola)}
                    className="flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-lg font-bold text-sm transition-colors shadow-sm"
                  >
                    <Plus size={17} /> Adicionar
                  </button>
                </div>

                {/* Cadastro em lote */}
                {showLoteEscola && (
                  <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 mb-5 space-y-3">
                    <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      Cole várias escolas (uma por linha ou separadas por ponto e vírgula). Duplicatas serão ignoradas automaticamente.
                    </p>
                    <textarea
                      rows={4}
                      value={loteEscolasTexto}
                      onChange={(e) => setLoteEscolasTexto(e.target.value)}
                      placeholder={"CEF 01 do Plano Piloto\nCEM Elefante Branco\nEC 308 Sul"}
                      className="w-full rounded-lg bg-[#FAF7F0] dark:bg-[#1B2A26] border border-emerald-200 dark:border-emerald-800 p-3 text-sm outline-none dark:text-white"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowLoteEscola(false)}
                        className="px-4 py-2 rounded-lg text-xs font-bold text-slate-500 hover:bg-[#EAE4D6] dark:hover:bg-[#223530]"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => adicionarLote("escola", loteEscolasTexto, setLoteEscolasTexto, setShowLoteEscola)}
                        className="px-5 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        Importar Lista
                      </button>
                    </div>
                  </div>
                )}

                {/* Busca */}
                <div className="relative mb-4">
                  <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Buscar escola cadastrada..."
                    value={buscaEscola}
                    onChange={(e) => setBuscaEscola(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-sm outline-none focus:border-emerald-500 dark:text-white"
                  />
                </div>

                {/* Lista */}
                <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1 scrollbar-thin">
                  {escolasFiltradas.map((e) => (
                    <div
                      key={e.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C]/40 border border-[#C49A65]/35 dark:border-[#C49A65]/25"
                    >
                      {editingEscolaId === e.id ? (
                        <div className="flex-1 flex flex-col gap-2">
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={editingEscolaNome}
                              onChange={(ev) => setEditingEscolaNome(ev.target.value)}
                              className="flex-1 bg-[#FAF7F0] dark:bg-[#1B2A26] border border-emerald-400 rounded-lg px-3 py-1.5 text-sm font-bold outline-none dark:text-white"
                            />
                            <button
                              onClick={() =>
                                salvarEdicaoItem("escola", e.id, editingEscolaNome, syncPerfisEscola, () => setEditingEscolaId(null))
                              }
                              className="p-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                              title="Salvar nome"
                            >
                              <Check size={15} />
                            </button>
                            <button
                              onClick={() => setEditingEscolaId(null)}
                              className="p-2 rounded-lg bg-slate-200 dark:bg-slate-700 text-[#485E57] dark:text-[#C9C4B6]"
                              title="Cancelar"
                            >
                              <X size={15} />
                            </button>
                          </div>
                          <label className="flex items-center gap-2 text-xs text-[#546862] dark:text-[#B6C2BC] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={syncPerfisEscola}
                              onChange={(ev) => setSyncPerfisEscola(ev.target.checked)}
                              className="accent-emerald-600"
                            />
                            Atualizar também perfis e produções vinculados ao nome antigo
                          </label>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="text-sm font-bold text-slate-800 dark:text-slate-200 truncate">{e.nome}</span>
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-[#546862] dark:text-[#B6C2BC] shrink-0">
                              <Users size={11} /> {e.total_docentes ?? 0}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => {
                                setEditingEscolaId(e.id)
                                setEditingEscolaNome(e.nome)
                                setSyncPerfisEscola(true)
                              }}
                              title="Renomear escola"
                              className="p-2 rounded-lg text-slate-500 hover:text-[#762F3D] hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              onClick={() => removerItem("escola", e)}
                              title="Remover escola"
                              className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                  {escolasFiltradas.length === 0 && (
                    <p className="text-sm text-slate-500 w-full text-center py-8 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
                      Nenhuma escola encontrada.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* ================= ABA 3: DISCIPLINAS ================= */}
            {activeTab === "disciplinas" && (
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-amber-100 dark:bg-amber-900/30 rounded-xl flex items-center justify-center shrink-0 border border-amber-200 dark:border-amber-800/50">
                      <BookOpen size={24} className="text-amber-600 dark:text-amber-500" />
                    </div>
                    <div>
                      <h2 className="text-xl font-extrabold text-[#263C36] dark:text-[#F3EFE5]">Disciplinas e Áreas</h2>
                      <p className="text-sm text-[#546862] dark:text-[#B6C2BC]">Áreas de atuação usadas no cadastro e na fila de revisão duplo-cego.</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowLoteDisciplina((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 hover:bg-amber-100 transition-colors"
                  >
                    <Layers size={14} /> {showLoteDisciplina ? "Fechar lote" : "Adicionar em lote"}
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 p-3 rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 mb-4">
                  <input
                    type="text"
                    placeholder="Digite o nome de uma nova disciplina..."
                    value={novaDisciplina}
                    onChange={(e) => setNovaDisciplina(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && adicionarItem("disciplina", novaDisciplina, setNovaDisciplina)}
                    className="flex-1 bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-lg px-4 py-2.5 outline-none text-sm dark:text-white"
                  />
                  <button
                    onClick={() => adicionarItem("disciplina", novaDisciplina, setNovaDisciplina)}
                    className="flex items-center justify-center gap-2 bg-amber-600 hover:bg-amber-700 text-white px-5 py-2.5 rounded-lg font-bold text-sm transition-colors shadow-sm"
                  >
                    <Plus size={17} /> Adicionar
                  </button>
                </div>

                {showLoteDisciplina && (
                  <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/60 mb-5 space-y-3">
                    <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
                      Cole várias disciplinas (uma por linha ou separadas por vírgula/ponto e vírgula).
                    </p>
                    <textarea
                      rows={4}
                      value={loteDisciplinasTexto}
                      onChange={(e) => setLoteDisciplinasTexto(e.target.value)}
                      placeholder={"Educação Infantil\nRobótica Educacional\nLíngua Espanhola"}
                      className="w-full rounded-lg bg-[#FAF7F0] dark:bg-[#1B2A26] border border-amber-200 dark:border-amber-800 p-3 text-sm outline-none dark:text-white"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowLoteDisciplina(false)}
                        className="px-4 py-2 rounded-lg text-xs font-bold text-slate-500 hover:bg-[#EAE4D6] dark:hover:bg-[#223530]"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => adicionarLote("disciplina", loteDisciplinasTexto, setLoteDisciplinasTexto, setShowLoteDisciplina)}
                        className="px-5 py-2 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white"
                      >
                        Importar Lista
                      </button>
                    </div>
                  </div>
                )}

                <div className="relative mb-4">
                  <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Buscar disciplina..."
                    value={buscaDisciplina}
                    onChange={(e) => setBuscaDisciplina(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-sm outline-none focus:border-amber-500 dark:text-white"
                  />
                </div>

                <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1 scrollbar-thin">
                  {disciplinasFiltradas.map((d) => (
                    <div
                      key={d.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-amber-50/40 dark:bg-amber-900/10 border border-amber-200/70 dark:border-amber-800/40"
                    >
                      {editingDisciplinaId === d.id ? (
                        <div className="flex-1 flex flex-col gap-2">
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={editingDisciplinaNome}
                              onChange={(ev) => setEditingDisciplinaNome(ev.target.value)}
                              className="flex-1 bg-[#FAF7F0] dark:bg-[#1B2A26] border border-amber-400 rounded-lg px-3 py-1.5 text-sm font-bold outline-none dark:text-white"
                            />
                            <button
                              onClick={() =>
                                salvarEdicaoItem("disciplina", d.id, editingDisciplinaNome, syncPerfisDisciplina, () => setEditingDisciplinaId(null))
                              }
                              className="p-2 rounded-lg bg-amber-600 text-white hover:bg-amber-700"
                              title="Salvar nome"
                            >
                              <Check size={15} />
                            </button>
                            <button
                              onClick={() => setEditingDisciplinaId(null)}
                              className="p-2 rounded-lg bg-slate-200 dark:bg-slate-700 text-[#485E57] dark:text-[#C9C4B6]"
                              title="Cancelar"
                            >
                              <X size={15} />
                            </button>
                          </div>
                          <label className="flex items-center gap-2 text-xs text-[#546862] dark:text-[#B6C2BC] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={syncPerfisDisciplina}
                              onChange={(ev) => setSyncPerfisDisciplina(ev.target.checked)}
                              className="accent-amber-600"
                            />
                            Atualizar também perfis e produções vinculados ao nome antigo
                          </label>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="text-sm font-bold text-slate-800 dark:text-amber-200 truncate">{d.nome}</span>
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FAF7F0] dark:bg-[#1B2A26] border border-amber-200 dark:border-amber-800/50 text-amber-700 dark:text-amber-400 shrink-0">
                              <Users size={11} /> {d.total_docentes ?? 0}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => {
                                setEditingDisciplinaId(d.id)
                                setEditingDisciplinaNome(d.nome)
                                setSyncPerfisDisciplina(true)
                              }}
                              title="Renomear disciplina"
                              className="p-2 rounded-lg text-slate-500 hover:text-[#762F3D] hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              onClick={() => removerItem("disciplina", d)}
                              title="Remover disciplina"
                              className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                  {disciplinasFiltradas.length === 0 && (
                    <p className="text-sm text-slate-500 w-full text-center py-8 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
                      Nenhuma disciplina encontrada.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* ================= ABA 4: AVISOS NO SININHO ================= */}
            {activeTab === "comunicados" && (
              <div>
                <div className="flex items-center gap-4 mb-6">
                  <div className="w-12 h-12 bg-purple-100 dark:bg-purple-900/30 rounded-xl flex items-center justify-center shrink-0 border border-purple-200 dark:border-purple-800/50">
                    <Megaphone size={24} className="text-purple-600 dark:text-purple-400" />
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold text-[#263C36] dark:text-[#F3EFE5]">Avisos da Coordenação (Sininho)</h2>
                    <p className="text-sm text-[#546862] dark:text-[#B6C2BC]">
                      Envie comunicados oficiais em tempo real para o sininho de notificações dos docentes.
                    </p>
                  </div>
                </div>

                <form onSubmit={enviarComunicado} className="space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[#546862] dark:text-[#B6C2BC] mb-1.5">
                        Filtrar por Escola (opcional)
                      </label>
                      <select
                        value={comunicadoEscola}
                        onChange={(e) => setComunicadoEscola(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-sm font-semibold dark:text-white outline-none focus:border-purple-500"
                      >
                        <option value="">Todas as escolas</option>
                        {escolas.map((e) => (
                          <option key={e.id} value={e.nome}>{e.nome}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[#546862] dark:text-[#B6C2BC] mb-1.5">
                        Filtrar por Disciplina (opcional)
                      </label>
                      <select
                        value={comunicadoDisciplina}
                        onChange={(e) => setComunicadoDisciplina(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-sm font-semibold dark:text-white outline-none focus:border-purple-500"
                      >
                        <option value="">Todas as disciplinas</option>
                        {disciplinas.map((d) => (
                          <option key={d.id} value={d.nome}>{d.nome}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#546862] dark:text-[#B6C2BC] mb-1.5">
                      Título do Comunicado
                    </label>
                    <input
                      type="text"
                      maxLength={180}
                      placeholder="Ex.: Oficina Presencial T.E.I.A nesta sexta-feira!"
                      value={comunicadoTitulo}
                      onChange={(e) => setComunicadoTitulo(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-sm font-bold dark:text-white outline-none focus:border-purple-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#546862] dark:text-[#B6C2BC] mb-1.5">
                      Mensagem
                    </label>
                    <textarea
                      rows={4}
                      maxLength={900}
                      placeholder="Escreva a mensagem curta e objetiva que aparecerá no sininho e no toast dos professores..."
                      value={comunicadoMensagem}
                      onChange={(e) => setComunicadoMensagem(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-sm dark:text-white outline-none focus:border-purple-500"
                    />
                  </div>

                  {/* Prévia ao vivo */}
                  <div className="p-4 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C]/70 border border-dashed border-slate-300 dark:border-slate-700">
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">
                      Prévia no Sininho do Docente
                    </p>
                    <div className="flex items-start gap-3 bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-xl p-3.5 shadow-sm">
                      <div className="w-9 h-9 rounded-xl bg-purple-50 dark:bg-purple-900/30 border border-purple-200 dark:border-purple-800 flex items-center justify-center shrink-0">
                        <Megaphone size={17} className="text-purple-600 dark:text-purple-400" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-black text-[#263C36] dark:text-[#F3EFE5]">
                          📢 {comunicadoTitulo.trim() || "Título do comunicado aparecerá aqui"}
                        </p>
                        <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-0.5">
                          {comunicadoMensagem.trim() || "O texto do aviso será exibido com destaque no sininho e em toast na tela."}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={sendingBroadcast}
                      className="inline-flex items-center gap-2 bg-purple-600 hover:bg-purple-700 text-white px-7 py-3 rounded-xl font-bold text-sm transition-colors shadow-md shadow-purple-500/20 disabled:opacity-60"
                    >
                      {sendingBroadcast ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
                      Disparar Comunicado
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* ================= ABA 5: DIAGNÓSTICO ================= */}
            {activeTab === "diagnostico" && (
              <div>
                <div className="flex items-center gap-4 mb-6">
                  <div className="w-12 h-12 bg-sky-100 dark:bg-sky-900/30 rounded-xl flex items-center justify-center shrink-0 border border-sky-200 dark:border-sky-800/50">
                    <Activity size={24} className="text-[#762F3D] dark:text-[#D4AD7A]" />
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold text-[#263C36] dark:text-[#F3EFE5]">Diagnóstico do Ambiente</h2>
                    <p className="text-sm text-[#546862] dark:text-[#B6C2BC]">
                      Status somente leitura dos subsistemas essenciais da plataforma (nenhuma credencial sensível é exposta).
                    </p>
                  </div>
                </div>

                {diagnostico ? (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C]/50">
                        <div className="flex items-center justify-between mb-2">
                          <span className="flex items-center gap-2 text-sm font-black text-[#263C36] dark:text-[#F3EFE5]">
                            <Database size={16} className="text-blue-500" /> Banco de Dados
                          </span>
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${diagnostico.database?.ok ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300" : "bg-red-100 text-red-700"}`}>
                            {diagnostico.database?.ok ? "Conectado" : "Erro"}
                          </span>
                        </div>
                        <p className="text-xs text-[#546862] dark:text-[#B6C2BC]">
                          Engine: <strong>{diagnostico.database?.engine}</strong>
                          {diagnostico.database?.journal_mode ? ` • Journal: ${diagnostico.database.journal_mode.toUpperCase()}` : ""}
                        </p>
                      </div>

                      <div className="p-4 rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C]/50">
                        <div className="flex items-center justify-between mb-2">
                          <span className="flex items-center gap-2 text-sm font-black text-[#263C36] dark:text-[#F3EFE5]">
                            <Cpu size={16} className="text-indigo-500" /> Motor de IA
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300 uppercase">
                            {diagnostico.ia?.provider}
                          </span>
                        </div>
                        <p className="text-xs text-[#546862] dark:text-[#B6C2BC]">
                          Gemini Key: <strong>{diagnostico.ia?.gemini_configured ? "Configurada" : "Não definida"}</strong>
                          {diagnostico.ia?.ollama_url ? ` • Ollama: ${diagnostico.ia.ollama_url}` : ""}
                        </p>
                      </div>

                      <div className="p-4 rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C]/50">
                        <div className="flex items-center justify-between mb-2">
                          <span className="flex items-center gap-2 text-sm font-black text-[#263C36] dark:text-[#F3EFE5]">
                            <Mail size={16} className="text-amber-500" /> Serviço de E-mail (SMTP)
                          </span>
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${diagnostico.email?.configured ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300" : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"}`}>
                            {diagnostico.email?.configured ? "Configurado" : "Pendente"}
                          </span>
                        </div>
                        <p className="text-xs text-[#546862] dark:text-[#B6C2BC]">
                          Host: <strong>{diagnostico.email?.host}</strong> • Porta: <strong>{diagnostico.email?.port}</strong>
                        </p>
                      </div>

                      <div className="p-4 rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 bg-[#F3EFE5] dark:bg-[#141F1C]/50">
                        <div className="flex items-center justify-between mb-2">
                          <span className="flex items-center gap-2 text-sm font-black text-[#263C36] dark:text-[#F3EFE5]">
                            <HardDrive size={16} className="text-emerald-500" /> Backup Google Drive
                          </span>
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${diagnostico.google_drive?.configured ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300" : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400"}`}>
                            {diagnostico.google_drive?.configured ? "Ativo" : "Inativo"}
                          </span>
                        </div>
                        <p className="text-xs text-[#546862] dark:text-[#B6C2BC]">
                          Cache Django: <strong>{diagnostico.cache?.ok ? "Respondendo" : "Indisponível"}</strong>
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                      <div className="p-3.5 rounded-xl bg-[#FAF7F0] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-center">
                        <p className="text-xl font-black text-[#263C36] dark:text-[#F3EFE5]">{diagnostico.totais?.docentes_ativos ?? 0}</p>
                        <p className="text-[11px] font-bold text-slate-400">Docentes Ativos</p>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#FAF7F0] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-center">
                        <p className="text-xl font-black text-amber-600 dark:text-amber-400">{diagnostico.totais?.contas_pendentes ?? 0}</p>
                        <p className="text-[11px] font-bold text-slate-400">Contas Pendentes</p>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#FAF7F0] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-center">
                        <p className="text-xl font-black text-emerald-600 dark:text-emerald-400">{diagnostico.totais?.producoes_aprovadas ?? 0}</p>
                        <p className="text-[11px] font-bold text-slate-400">Práticas Publicadas</p>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#FAF7F0] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-center">
                        <p className="text-xl font-black text-[#762F3D] dark:text-[#D4AD7A]">{diagnostico.totais?.notificacoes_nao_lidas ?? 0}</p>
                        <p className="text-[11px] font-bold text-slate-400">Notifs. Não Lidas</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">Diagnóstico indisponível no momento.</p>
                )}
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  )
}
