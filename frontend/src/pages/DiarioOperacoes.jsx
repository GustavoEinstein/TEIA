import React, { useState, useEffect, useMemo, useCallback } from "react"
import { useNavigate } from "react-router-dom"
import api from "../services/api"
import { Alert } from "../utils/alerts"
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Users,
  FileText,
  Save,
  Plus,
  Trash2,
  Loader2,
  MapPin,
  MessageCircle,
  Camera,
  CheckCircle2,
  Eye,
  Search,
  Tag,
  Check,
  ListChecks,
  LayoutGrid,
  List,
  Pencil,
  X,
  AlertCircle,
  Clock,
  FileSpreadsheet,
  Sparkles,
  School,
} from "lucide-react"

const TAGS_PADRAO = [
  "Dúvida com Login",
  "Criação de Prompts",
  "Problema no Fórum",
  "Apresentação da Plataforma",
  "Feedback Positivo",
  "Erro no Sistema",
  "Engajamento",
  "Formação BNCC",
]

const TEMPLATES_RAPIDOS = [
  {
    label: "Visita Escolar",
    tipo: "Visita Escolar",
    status: "Resolvido",
    participantes: 15,
    tags: ["Apresentação da Plataforma", "Engajamento"],
    descricao:
      "Objetivo da visita:\nPontos debatidos com a equipe escolar:\nDúvidas levantadas pelos docentes:",
  },
  {
    label: "Oficina / Treinamento",
    tipo: "Treinamento",
    status: "Resolvido",
    participantes: 20,
    tags: ["Criação de Prompts", "Formação BNCC"],
    descricao:
      "Tema da oficina:\nAtividades práticas realizadas:\nPercepção e engajamento dos participantes:",
  },
  {
    label: "Ticket de Suporte",
    tipo: "Suporte",
    status: "Pendente",
    participantes: 1,
    tags: ["Dúvida com Login"],
    descricao: "Problema relatado pelo(a) docente:\nPassos já testados:",
  },
  {
    label: "Reunião Coordenação",
    tipo: "Reunião",
    status: "Em andamento",
    participantes: 4,
    tags: ["Engajamento"],
    descricao: "Pauta da reunião:\nDecisões tomadas:\nResponsáveis:",
  },
]

const EMPTY_FORM = () => ({
  titulo: "",
  tipo: "Reunião",
  status: "Resolvido",
  docente_id: "",
  contato: "",
  data_evento: new Date().toISOString().split("T")[0],
  descricao: "",
  proximos_passos: "",
  tags: [],
  participantes: 1,
})

function formatDateBr(isoDate, fallbackBr) {
  if (fallbackBr) return fallbackBr
  if (!isoDate) return ""
  const parts = String(isoDate).split("-")
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`
  return isoDate
}

export default function DiarioOperacoes() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [logs, setLogs] = useState([])
  const [usuarios, setUsuarios] = useState([])

  // Visualização e filtros
  const [viewMode, setViewMode] = useState("kanban") // "kanban" | "timeline"
  const [buscaTimeline, setBuscaTimeline] = useState("")
  const [filtroStatus, setFiltroStatus] = useState("Todos")
  const [filtroTipo, setFiltroTipo] = useState("Todos")
  const [filtroTag, setFiltroTag] = useState("Todas")

  // Modal Criar / Editar
  const [modalOpen, setModalOpen] = useState(false)
  const [editingLog, setEditingLog] = useState(null)
  const [formData, setFormData] = useState(EMPTY_FORM)
  const [buscaUsuario, setBuscaUsuario] = useState("")
  const [mostrarAutocomplete, setMostrarAutocomplete] = useState(false)
  const [customTagInput, setCustomTagInput] = useState("")
  const [foto, setFoto] = useState(null)
  const [fotoPreview, setFotoPreview] = useState(null)
  const [removerFotoExistente, setRemoverFotoExistente] = useState(false)

  const carregarDiario = useCallback(async () => {
    const response = await api.get("api/admin/diario/")
    setLogs(response.data || [])
  }, [])

  useEffect(() => {
    const init = async () => {
      try {
        const perfilRes = await api.get("api/user/me/")
        if (!perfilRes.data.is_superuser) {
          Alert.erro("Acesso Negado", "Permissão de administrador necessária.")
          navigate("/dashboard")
          return
        }
        await Promise.all([
          carregarDiario(),
          api
            .get("api/admin/users/")
            .then((res) => setUsuarios(res.data || []))
            .catch(() => {}),
        ])
      } catch {
        navigate("/dashboard")
      } finally {
        setLoading(false)
      }
    }
    init()
  }, [carregarDiario, navigate])

  const openCreateModal = () => {
    setEditingLog(null)
    setFormData(EMPTY_FORM())
    setBuscaUsuario("")
    setCustomTagInput("")
    setFoto(null)
    setFotoPreview(null)
    setRemoverFotoExistente(false)
    setModalOpen(true)
  }

  const openEditModal = (log) => {
    setEditingLog(log)
    const parsedTags = log.tags
      ? log.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      : []
    setFormData({
      titulo: log.titulo || "",
      tipo: log.tipo || "Reunião",
      status: log.status || "Resolvido",
      docente_id: log.docente_id || "",
      contato: log.contato || "",
      data_evento: log.data_evento || new Date().toISOString().split("T")[0],
      descricao: log.descricao || "",
      proximos_passos: log.proximos_passos || "",
      tags: parsedTags,
      participantes: log.participantes || 1,
    })
    setBuscaUsuario(log.contato || "")
    setCustomTagInput("")
    setFoto(null)
    setFotoPreview(log.foto || null)
    setRemoverFotoExistente(false)
    setModalOpen(true)
  }

  const applyTemplate = (tpl) => {
    setFormData((prev) => ({
      ...prev,
      tipo: tpl.tipo,
      status: tpl.status,
      participantes: tpl.participantes,
      tags: tpl.tags,
      descricao: prev.descricao.trim() ? prev.descricao : tpl.descricao,
    }))
  }

  const handleChange = (e) =>
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }))

  const toggleTag = (tag) => {
    setFormData((prev) => ({
      ...prev,
      tags: prev.tags.includes(tag)
        ? prev.tags.filter((t) => t !== tag)
        : [...prev.tags, tag],
    }))
  }

  const addCustomTag = () => {
    const clean = customTagInput.trim()
    if (!clean) return
    if (!formData.tags.includes(clean)) {
      setFormData((prev) => ({ ...prev, tags: [...prev.tags, clean] }))
    }
    setCustomTagInput("")
  }

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setFoto(file)
    setFotoPreview(URL.createObjectURL(file))
    setRemoverFotoExistente(false)
  }

  const handleRemovePhoto = () => {
    setFoto(null)
    setFotoPreview(null)
    setRemoverFotoExistente(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!formData.titulo.trim() || !formData.descricao.trim() || !formData.contato.trim()) {
      Alert.aviso("Campos obrigatórios", "Preencha título, contato e relato da interação.")
      return
    }

    setIsSubmitting(true)
    try {
      const dataToSend = new FormData()
      dataToSend.append("titulo", formData.titulo.trim())
      dataToSend.append("tipo", formData.tipo)
      dataToSend.append("status", formData.status)
      dataToSend.append("docente_id", formData.docente_id || "")
      dataToSend.append("contato", formData.contato.trim())
      dataToSend.append("data_evento", formData.data_evento)
      dataToSend.append("descricao", formData.descricao.trim())
      dataToSend.append("proximos_passos", formData.proximos_passos || "")
      dataToSend.append("tags", formData.tags.join(", "))
      dataToSend.append("participantes", String(formData.participantes || 1))
      if (foto) dataToSend.append("foto", foto)
      if (removerFotoExistente) dataToSend.append("remover_foto", "true")

      if (editingLog) {
        const res = await api.put(
          `api/admin/diario/${editingLog.id}/update/`,
          dataToSend,
          { headers: { "Content-Type": "multipart/form-data" } },
        )
        setLogs((prev) =>
          prev.map((item) => (item.id === editingLog.id ? res.data : item)),
        )
        Alert.toast("Registro atualizado com sucesso!", "success")
      } else {
        const res = await api.post("api/admin/diario/", dataToSend, {
          headers: { "Content-Type": "multipart/form-data" },
        })
        setLogs((prev) => [res.data, ...prev])
        Alert.toast("Atividade registrada no Diário!", "success")
      }
      setModalOpen(false)
    } catch (err) {
      Alert.erro(
        "Erro ao salvar",
        err.response?.data?.erro || "Não foi possível salvar o registro.",
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleQuickStatusChange = async (log, novoStatus) => {
    if (log.status === novoStatus) return
    setLogs((prev) =>
      prev.map((item) =>
        item.id === log.id ? { ...item, status: novoStatus } : item,
      ),
    )
    try {
      await api.patch(`api/admin/diario/${log.id}/update/`, {
        status: novoStatus,
      })
      Alert.toast(`Movido para "${novoStatus}"`, "success")
    } catch {
      Alert.erro("Erro", "Não foi possível atualizar o status.")
      carregarDiario()
    }
  }

  const handleDelete = async (log) => {
    const ok = await Alert.confirmarExclusao(
      "Excluir registro?",
      `Apagar permanentemente "${log.titulo}" do Diário de Operações?`,
    )
    if (!ok) return
    try {
      await api.delete(`api/admin/diario/${log.id}/delete/`)
      setLogs((prev) => prev.filter((item) => item.id !== log.id))
      Alert.toast("Registro removido.", "success")
    } catch {
      Alert.erro("Erro", "Não foi possível excluir o registro.")
    }
  }

  const handleExportCsv = () => {
    if (logsFiltrados.length === 0) {
      return Alert.aviso("Sem registros", "Nenhum registro filtrado para exportar.")
    }
    const header = [
      "ID",
      "Data",
      "Tipo",
      "Status",
      "Título",
      "Contato / Docente",
      "Participantes",
      "Tags",
      "Descrição",
      "Próximos Passos",
    ]
    const escapeCsv = (val) =>
      `"${String(val ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`
    const rows = logsFiltrados.map((l) => [
      l.id,
      formatDateBr(l.data_evento, l.data_evento_br),
      l.tipo,
      l.status,
      l.titulo,
      l.contato,
      l.participantes || 1,
      l.tags || "",
      l.descricao || "",
      l.proximos_passos || "",
    ])
    const csvContent =
      "\uFEFF" +
      [header, ...rows].map((row) => row.map(escapeCsv).join(";")).join("\n")

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `diario_operacoes_teia_${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    Alert.toast("Diário exportado em CSV!", "success")
  }

  // Tags existentes para filtro
  const todasAsTags = useMemo(() => {
    const set = new Set(TAGS_PADRAO)
    logs.forEach((l) => {
      if (l.tags) {
        l.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
          .forEach((t) => set.add(t))
      }
    })
    return Array.from(set).sort()
  }, [logs])

  // Autocomplete melhorado (busca nome, username, email ou escola)
  const usuariosAutocomplete = useMemo(() => {
    const q = buscaUsuario.trim().toLowerCase()
    if (!q) return []
    return usuarios
      .filter(
        (u) =>
          (u.nome || "").toLowerCase().includes(q) ||
          (u.username || "").toLowerCase().includes(q) ||
          (u.email || "").toLowerCase().includes(q) ||
          (u.escola || "").toLowerCase().includes(q),
      )
      .slice(0, 6)
  }, [usuarios, buscaUsuario])

  // Registros filtrados
  const logsFiltrados = useMemo(() => {
    const q = buscaTimeline.trim().toLowerCase()
    return logs.filter((log) => {
      const matchBusca =
        !q ||
        (log.titulo || "").toLowerCase().includes(q) ||
        (log.contato || "").toLowerCase().includes(q) ||
        (log.descricao || "").toLowerCase().includes(q) ||
        (log.tags || "").toLowerCase().includes(q)

      const matchStatus =
        filtroStatus === "Todos" || log.status === filtroStatus
      const matchTipo = filtroTipo === "Todos" || log.tipo === filtroTipo
      const matchTag =
        filtroTag === "Todas" ||
        (log.tags || "").toLowerCase().includes(filtroTag.toLowerCase())

      return matchBusca && matchStatus && matchTipo && matchTag
    })
  }, [logs, buscaTimeline, filtroStatus, filtroTipo, filtroTag])

  // KPIs
  const kpis = useMemo(() => {
    const pendentes = logs.filter((l) => l.status === "Pendente").length
    const andamento = logs.filter((l) => l.status === "Em andamento").length
    const pessoas = logs.reduce((acc, l) => acc + (Number(l.participantes) || 1), 0)
    return {
      total: logs.length,
      pendentes,
      andamento,
      pessoas,
    }
  }, [logs])

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] flex flex-col items-center justify-center gap-3">
        <Loader2 size={32} className="animate-spin text-amber-500" />
        <p className="text-[#546862] dark:text-[#B6C2BC] font-bold text-sm">
          Carregando CRM &amp; Diário de Operações...
        </p>
      </div>
    )
  }

  const inputClass =
    "w-full bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-xl px-3.5 py-2.5 text-sm focus:border-[#762F3D] outline-none transition-all dark:text-white placeholder-slate-400"
  const labelClass =
    "block text-[11px] font-black text-[#485E57] dark:text-[#C9C4B6] mb-1.5 uppercase tracking-wider"

  return (
    <div className="w-full min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] p-4 md:p-8 pb-20 transition-colors duration-200">
      <div className="max-w-[1400px] mx-auto">
        {/* Cabeçalho */}
        <header className="mb-7">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <button
              type="button"
              onClick={() => navigate("/dashboard/central-admin")}
              className="inline-flex items-center gap-2 text-[#485E57] dark:text-[#C9C4B6] hover:text-[#762F3D] font-bold text-sm bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 px-3.5 py-2 rounded-xl cursor-pointer"
            >
              <ArrowLeft size={16} /> Voltar à Central
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 px-3.5 py-2.5 rounded-xl font-bold text-xs cursor-pointer"
              >
                <FileSpreadsheet size={15} /> Exportar CSV
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 bg-[#762F3D] hover:bg-[#5E232F] text-white px-5 py-2.5 rounded-xl font-extrabold text-xs md:text-sm border-none cursor-pointer shadow-md shadow-blue-500/20"
              >
                <Plus size={18} /> Novo Registro
              </button>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center shrink-0 border border-amber-200 dark:border-amber-800/50">
              <FileText size={28} className="text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <h1 className="font-editorial text-2xl md:text-3xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight m-0">
                CRM &amp; Diário de Operações
              </h1>
              <p className="text-sm text-[#546862] dark:text-[#B6C2BC] mt-1 mb-0">
                Acompanhe visitas escolares, oficinas, suporte técnico e próximos passos da equipe UnB.
              </p>
            </div>
          </div>
        </header>

        {/* KPIs do Diário */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-7">
          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4 flex items-center gap-3.5 shadow-xs">
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-[#762F3D] dark:text-[#D4AD7A]">
              <Calendar size={20} />
            </div>
            <div>
              <span className="block text-[10px] font-black uppercase text-slate-400">
                Registros
              </span>
              <span className="text-2xl font-black text-[#263C36] dark:text-[#F3EFE5]">
                {kpis.total}
              </span>
            </div>
          </div>

          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4 flex items-center gap-3.5 shadow-xs">
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400">
              <AlertCircle size={20} />
            </div>
            <div>
              <span className="block text-[10px] font-black uppercase text-slate-400">
                Pendentes
              </span>
              <span className="text-2xl font-black text-red-600 dark:text-red-400">
                {kpis.pendentes}
              </span>
            </div>
          </div>

          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4 flex items-center gap-3.5 shadow-xs">
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400">
              <Clock size={20} />
            </div>
            <div>
              <span className="block text-[10px] font-black uppercase text-slate-400">
                Em andamento
              </span>
              <span className="text-2xl font-black text-amber-600 dark:text-amber-400">
                {kpis.andamento}
              </span>
            </div>
          </div>

          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4 flex items-center gap-3.5 shadow-xs">
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400">
              <Users size={20} />
            </div>
            <div>
              <span className="block text-[10px] font-black uppercase text-slate-400">
                Pessoas alcançadas
              </span>
              <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                {kpis.pessoas}
              </span>
            </div>
          </div>
        </div>

        {/* Barra de Filtros + Seletor de Modo (Kanban / Timeline) */}
        <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-4 mb-6 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
          <div className="relative flex-1">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={buscaTimeline}
              onChange={(e) => setBuscaTimeline(e.target.value)}
              placeholder="Buscar por assunto, docente, descrição ou tag..."
              className="w-full bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-xl pl-10 pr-4 py-2 text-xs md:text-sm outline-none focus:border-[#762F3D] dark:text-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value)}
              className="bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-xl px-3 py-2 text-xs font-bold text-[#3B514A] dark:text-[#EAE4D6] outline-none cursor-pointer"
            >
              <option value="Todos">Todos os tipos</option>
              <option value="Reunião">Reunião</option>
              <option value="Treinamento">Treinamento</option>
              <option value="Visita Escolar">Visita Escolar</option>
              <option value="Suporte">Suporte</option>
              <option value="Outros">Outros</option>
            </select>

            {viewMode === "timeline" && (
              <select
                value={filtroStatus}
                onChange={(e) => setFiltroStatus(e.target.value)}
                className="bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-xl px-3 py-2 text-xs font-bold text-[#3B514A] dark:text-[#EAE4D6] outline-none cursor-pointer"
              >
                <option value="Todos">Todos os status</option>
                <option value="Pendente">Pendentes</option>
                <option value="Em andamento">Em andamento</option>
                <option value="Resolvido">Resolvidos</option>
              </select>
            )}

            <select
              value={filtroTag}
              onChange={(e) => setFiltroTag(e.target.value)}
              className="bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-xl px-3 py-2 text-xs font-bold text-[#3B514A] dark:text-[#EAE4D6] outline-none cursor-pointer"
            >
              <option value="Todas">Todas as tags</option>
              {todasAsTags.map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
            </select>

            {/* Alternador Kanban / Timeline */}
            <div className="inline-flex bg-[#EAE4D6] dark:bg-[#223530] p-1 rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25">
              <button
                type="button"
                onClick={() => setViewMode("kanban")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border-none cursor-pointer transition-all ${
                  viewMode === "kanban"
                    ? "bg-[#FAF7F0] dark:bg-[#1B2A26] text-[#762F3D] dark:text-[#D4AD7A] shadow-xs"
                    : "bg-transparent text-slate-500"
                }`}
              >
                <LayoutGrid size={14} /> Kanban
              </button>
              <button
                type="button"
                onClick={() => setViewMode("timeline")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border-none cursor-pointer transition-all ${
                  viewMode === "timeline"
                    ? "bg-[#FAF7F0] dark:bg-[#1B2A26] text-[#762F3D] dark:text-[#D4AD7A] shadow-xs"
                    : "bg-transparent text-slate-500"
                }`}
              >
                <List size={14} /> Timeline
              </button>
            </div>
          </div>
        </div>

        {/* VISUALIZAÇÃO KANBAN */}
        {viewMode === "kanban" ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
            {[
              {
                status: "Pendente",
                title: "Pendentes",
                accent: "border-t-red-500",
                badge: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
              },
              {
                status: "Em andamento",
                title: "Em andamento",
                accent: "border-t-amber-500",
                badge: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
              },
              {
                status: "Resolvido",
                title: "Resolvidos",
                accent: "border-t-emerald-500",
                badge: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
              },
            ].map((col) => {
              const items = logsFiltrados.filter((l) => l.status === col.status)
              return (
                <div
                  key={col.status}
                  className={`bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 border-t-4 ${col.accent} p-4 shadow-xs`}
                >
                  <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#C49A65]/25 dark:border-[#C49A65]/20">
                    <h3 className="text-sm font-black text-[#263C36] dark:text-[#F3EFE5] m-0">
                      {col.title}
                    </h3>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-black ${col.badge}`}>
                      {items.length}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {items.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-8 border border-dashed border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-xl m-0">
                        Nenhum item em {col.title.toLowerCase()}.
                      </p>
                    ) : (
                      items.map((log) => (
                        <DiarioCard
                          key={log.id}
                          log={log}
                          onView={() =>
                            navigate(`/dashboard/admin/diario/${log.id}`, {
                              state: { logData: log },
                            })
                          }
                          onEdit={() => openEditModal(log)}
                          onDelete={() => handleDelete(log)}
                          onChangeStatus={handleQuickStatusChange}
                        />
                      ))
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          /* VISUALIZAÇÃO TIMELINE */
          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-5 md:p-7 shadow-xs">
            {logsFiltrados.length === 0 ? (
              <div className="text-center py-14 text-slate-400 text-sm">
                Nenhum registro encontrado com estes filtros.
              </div>
            ) : (
              <div className="relative ml-3 border-l-2 border-[#C49A65]/35 dark:border-[#C49A65]/25 space-y-6">
                {logsFiltrados.map((log) => (
                  <div key={log.id} className="relative pl-6">
                    <div className="absolute -left-[9px] top-4 w-4 h-4 rounded-full bg-[#762F3D] border-2 border-white dark:border-slate-900" />
                    <DiarioCard
                      log={log}
                      wide
                      onView={() =>
                        navigate(`/dashboard/admin/diario/${log.id}`, {
                          state: { logData: log },
                        })
                      }
                      onEdit={() => openEditModal(log)}
                      onDelete={() => handleDelete(log)}
                      onChangeStatus={handleQuickStatusChange}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* MODAL / DRAWER DE CRIAÇÃO E EDIÇÃO */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setModalOpen(false)}
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[92vh] bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border-b border-[#C49A65]/35 dark:border-[#C49A65]/25 flex items-center justify-between">
              <div className="flex items-center gap-2 font-black text-[#263C36] dark:text-[#F3EFE5] text-base">
                {editingLog ? (
                  <>
                    <Pencil size={18} className="text-[#762F3D]" /> Editar Registro #{editingLog.id}
                  </>
                ) : (
                  <>
                    <Plus size={18} className="text-amber-500" /> Novo Registro de Operação
                  </>
                )}
              </div>
              <button
                type="button"
                aria-label="Fechar modal"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-[#DFD7C5] dark:hover:bg-[#2A403A] bg-transparent border-none cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="p-6 overflow-y-auto space-y-5 flex-1"
            >
              {/* Templates rápidos só na criação */}
              {!editingLog && (
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-1.5 mb-2">
                    <Sparkles size={12} className="text-amber-500" /> Modelos rápidos
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {TEMPLATES_RAPIDOS.map((tpl) => (
                      <button
                        key={tpl.label}
                        type="button"
                        onClick={() => applyTemplate(tpl)}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-50 dark:bg-blue-900/30 text-[#762F3D] dark:text-blue-300 border border-blue-200/70 dark:border-blue-800 hover:bg-blue-100 cursor-pointer"
                      >
                        + {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className={labelClass}>Título da Interação *</label>
                  <input
                    type="text"
                    name="titulo"
                    value={formData.titulo}
                    onChange={handleChange}
                    required
                    placeholder="Ex: Oficina de Prompts no CEM 01"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Status</label>
                  <select
                    name="status"
                    value={formData.status}
                    onChange={handleChange}
                    className={`${inputClass} cursor-pointer`}
                  >
                    <option value="Resolvido">Resolvido</option>
                    <option value="Em andamento">Em andamento</option>
                    <option value="Pendente">Pendente</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className={labelClass}>Tipo de Evento</label>
                  <select
                    name="tipo"
                    value={formData.tipo}
                    onChange={handleChange}
                    className={`${inputClass} cursor-pointer`}
                  >
                    <option value="Reunião">Reunião</option>
                    <option value="Treinamento">Treinamento</option>
                    <option value="Visita Escolar">Visita Escolar</option>
                    <option value="Suporte">Suporte</option>
                    <option value="Outros">Outros</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Data do Evento *</label>
                  <input
                    type="date"
                    name="data_evento"
                    value={formData.data_evento}
                    onChange={handleChange}
                    required
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Participantes</label>
                  <input
                    type="number"
                    name="participantes"
                    min="1"
                    value={formData.participantes}
                    onChange={handleChange}
                    className={inputClass}
                  />
                </div>
              </div>

              {/* Autocomplete de Docente / Contato */}
              <div className="relative">
                <label className={labelClass}>Professor(a) ou Contato Livre *</label>
                <div className="relative">
                  <Search
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="text"
                    value={buscaUsuario}
                    onChange={(e) => {
                      setBuscaUsuario(e.target.value)
                      setFormData((prev) => ({
                        ...prev,
                        contato: e.target.value,
                        docente_id: "",
                      }))
                      setMostrarAutocomplete(true)
                    }}
                    onFocus={() => setMostrarAutocomplete(true)}
                    onBlur={() => setTimeout(() => setMostrarAutocomplete(false), 180)}
                    placeholder="Busque por nome, e-mail, escola ou digite livremente..."
                    required
                    className={`${inputClass} pl-10`}
                  />
                </div>
                {mostrarAutocomplete && buscaUsuario && usuariosAutocomplete.length > 0 && (
                  <div className="absolute left-0 right-0 mt-1 bg-white dark:bg-slate-800 border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-xl shadow-xl z-50 overflow-hidden max-h-56 overflow-y-auto">
                    {usuariosAutocomplete.map((u) => (
                      <div
                        key={u.id}
                        onMouseDown={() => {
                          setBuscaUsuario(u.nome)
                          setFormData((prev) => ({
                            ...prev,
                            contato: u.nome,
                            docente_id: u.id,
                          }))
                          setMostrarAutocomplete(false)
                        }}
                        className="px-3.5 py-2.5 text-xs hover:bg-blue-50 dark:hover:bg-slate-700 cursor-pointer border-b border-slate-100 dark:border-slate-700/50"
                      >
                        <div className="font-extrabold text-[#263C36] dark:text-[#F3EFE5]">
                          {u.nome}{" "}
                          <span className="font-normal text-slate-400">
                            (@{u.username})
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                          <School size={11} /> {u.escola} • {u.disciplina}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tags padrão + livres */}
              <div>
                <label className={labelClass}>
                  <Tag size={12} className="inline mr-1" /> Tags de Categorização
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {Array.from(new Set([...TAGS_PADRAO, ...formData.tags])).map(
                    (tag) => {
                      const active = formData.tags.includes(tag)
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleTag(tag)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer inline-flex items-center gap-1 transition-colors ${
                            active
                              ? "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700"
                              : "bg-[#F3EFE5] dark:bg-[#141F1C] text-slate-500 border-[#C49A65]/40 dark:border-[#C49A65]/25"
                          }`}
                        >
                          {active && <Check size={11} />} #{tag}
                        </button>
                      )
                    },
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customTagInput}
                    onChange={(e) => setCustomTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        addCustomTag()
                      }
                    }}
                    placeholder="Adicionar tag personalizada..."
                    className={`${inputClass} py-2 text-xs`}
                  />
                  <button
                    type="button"
                    onClick={addCustomTag}
                    className="px-3.5 py-2 rounded-xl bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#EAE4D6] border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-xs font-bold cursor-pointer hover:bg-slate-200"
                  >
                    + Tag
                  </button>
                </div>
              </div>

              <div>
                <label className={labelClass}>Relato da Interação *</label>
                <textarea
                  name="descricao"
                  value={formData.descricao}
                  onChange={handleChange}
                  required
                  rows="4"
                  placeholder="Descreva o que foi tratado, decisões tomadas ou dúvidas levantadas..."
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>
                  <ListChecks size={12} className="inline mr-1" /> Próximos Passos / Pendências
                </label>
                <textarea
                  name="proximos_passos"
                  value={formData.proximos_passos}
                  onChange={handleChange}
                  rows="2"
                  placeholder="Ex: Retornar contato na quinta-feira para validar acesso."
                  className={inputClass}
                />
              </div>

              {/* Foto com Preview */}
              <div>
                <label className={labelClass}>Foto / Print de Evidência (Opcional)</label>
                {fotoPreview ? (
                  <div className="relative inline-block rounded-xl overflow-hidden border border-[#C49A65]/40 dark:border-[#C49A65]/25">
                    <img
                      src={fotoPreview}
                      alt="Preview do anexo"
                      className="max-h-40 object-cover block"
                    />
                    <button
                      type="button"
                      onClick={handleRemovePhoto}
                      className="absolute top-2 right-2 bg-red-600 text-white p-1.5 rounded-full border-none cursor-pointer shadow"
                      title="Remover imagem"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <>
                    <input
                      type="file"
                      id="foto-diario-modal"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <label
                      htmlFor="foto-diario-modal"
                      className="flex items-center justify-center gap-2 p-4 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C]/40 text-slate-500 text-xs font-bold cursor-pointer hover:bg-[#EAE4D6] dark:hover:bg-[#223530]"
                    >
                      <Camera size={17} /> Clique para anexar foto ou print
                    </label>
                  </>
                )}
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold bg-[#EAE4D6] dark:bg-[#223530] text-[#485E57] dark:text-[#C9C4B6] border-none cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold bg-[#762F3D] hover:bg-[#5E232F] text-white border-none cursor-pointer shadow-md disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Save size={15} />
                  )}
                  {editingLog ? "Salvar Alterações" : "Salvar Registro"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function DiarioCard({ log, wide = false, onView, onEdit, onDelete, onChangeStatus }) {
  const tipoBadge = {
    Treinamento: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
    Reunião: "bg-blue-50 text-[#762F3D] dark:bg-blue-900/30 dark:text-blue-300",
    "Visita Escolar": "bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300",
    Suporte: "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  }[log.tipo] || "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"

  const TipoIcon = {
    Treinamento: BookOpen,
    Reunião: Users,
    "Visita Escolar": MapPin,
    Suporte: MessageCircle,
  }[log.tipo] || FileText

  return (
    <div className="bg-[#F3EFE5]/70 dark:bg-[#141F1C]/55 rounded-xl p-4 border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-all">
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${tipoBadge}`}
          >
            <TipoIcon size={11} /> {log.tipo}
          </span>
          <span className="text-[11px] font-bold text-slate-400">
            {formatDateBr(log.data_evento, log.data_evento_br)}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            title="Ver detalhes e notas"
            onClick={onView}
            className="p-1.5 rounded-lg bg-white dark:bg-slate-800 text-[#762F3D] dark:text-[#D4AD7A] border border-[#C49A65]/40 dark:border-[#C49A65]/25 cursor-pointer hover:bg-blue-50"
          >
            <Eye size={13} />
          </button>
          <button
            type="button"
            title="Editar registro"
            onClick={onEdit}
            className="p-1.5 rounded-lg bg-white dark:bg-slate-800 text-[#485E57] dark:text-[#C9C4B6] border border-[#C49A65]/40 dark:border-[#C49A65]/25 cursor-pointer hover:bg-slate-100"
          >
            <Pencil size={13} />
          </button>
          <button
            type="button"
            title="Excluir"
            onClick={onDelete}
            className="p-1.5 rounded-lg bg-white dark:bg-slate-800 text-red-500 border border-[#C49A65]/40 dark:border-[#C49A65]/25 cursor-pointer hover:bg-red-50"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      <h4
        onClick={onView}
        className="text-sm font-black text-[#263C36] dark:text-[#F3EFE5] leading-snug mb-1.5 cursor-pointer hover:text-[#762F3D]"
      >
        {log.titulo}
      </h4>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-bold text-[#546862] dark:text-[#B6C2BC] mb-2">
        <span className="inline-flex items-center gap-1">
          <Users size={11} /> {log.contato}
        </span>
        {log.participantes > 1 && (
          <span className="text-emerald-600 dark:text-emerald-400">
            • {log.participantes} pessoas
          </span>
        )}
        {log.total_notas > 0 && (
          <span className="text-indigo-600 dark:text-indigo-400">
            • {log.total_notas} nota(s)
          </span>
        )}
      </div>

      <p
        className={`text-xs text-slate-600 dark:text-slate-400 leading-relaxed m-0 ${
          wide ? "line-clamp-3" : "line-clamp-2"
        }`}
      >
        {log.descricao}
      </p>

      {log.tags && (
        <div className="flex flex-wrap gap-1 mt-2.5">
          {log.tags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
            .map((tag) => (
              <span
                key={tag}
                className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/60 text-[#485E57] dark:text-[#C9C4B6]"
              >
                #{tag}
              </span>
            ))}
        </div>
      )}

      {log.proximos_passos && log.status !== "Resolvido" && (
        <div className="mt-2.5 px-2.5 py-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 border-l-3 border-amber-400 text-[11px] text-amber-800 dark:text-amber-300">
          <strong>Próximo passo:</strong> {log.proximos_passos}
        </div>
      )}

      {log.foto && (
        <img
          src={log.foto}
          alt="Anexo"
          onClick={onView}
          className="mt-2.5 max-h-24 rounded-lg border border-[#C49A65]/40 dark:border-[#C49A65]/25 object-cover cursor-pointer"
        />
      )}

      {/* Troca rápida de status */}
      <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-700/60 flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold text-slate-400 uppercase">
          Mover para:
        </span>
        <div className="flex items-center gap-1">
          {["Pendente", "Em andamento", "Resolvido"]
            .filter((st) => st !== log.status)
            .map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => onChangeStatus(log, st)}
                className={`px-2 py-1 rounded-md text-[10px] font-extrabold border-none cursor-pointer transition-colors ${
                  st === "Resolvido"
                    ? "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200"
                    : st === "Em andamento"
                      ? "bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 hover:bg-amber-200"
                      : "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 hover:bg-red-200"
                }`}
              >
                {st === "Resolvido" && <CheckCircle2 size={10} className="inline mr-0.5" />}
                {st}
              </button>
            ))}
        </div>
      </div>
    </div>
  )
}
