import React, { useState, useEffect, useMemo, useCallback } from "react"
import { useNavigate } from "react-router-dom"
import api from "../services/api"
import { Alert } from "../utils/alerts"
import Swal from "sweetalert2"
import {
  ArrowLeft,
  Users,
  FileText,
  MessageSquare,
  Trash2,
  ShieldAlert,
  Eye,
  Search,
  Loader2,
  FileSpreadsheet,
  Download,
  RefreshCw,
  Snowflake,
  Sun,
  CheckCircle2,
  RotateCcw,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  X,
  Trophy,
  BookOpen,
  School,
  Bot,
  Clock,
  Lock,
} from "lucide-react"

const PAGE_SIZE = 12

function maskEmail(email) {
  if (!email || !email.includes("@")) return "***"
  const [local, domain] = email.split("@")
  const visible = local.slice(0, 2)
  return `${visible}***@${domain}`
}

export default function Admin() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [activeTab, setActiveTab] = useState("usuarios")
  const [busca, setBusca] = useState("")
  const [page, setPage] = useState(1)
  const [maskPiiExport, setMaskPiiExport] = useState(false)
  const [exporting, setExporting] = useState(false)

  // Filtros específicos por aba
  const [userRoleFilter, setUserRoleFilter] = useState("todos")
  const [userStatusFilter, setUserStatusFilter] = useState("todos")
  const [prodStatusFilter, setProdStatusFilter] = useState("todos")
  const [prodDiscFilter, setProdDiscFilter] = useState("todas")
  const [forumCatFilter, setForumCatFilter] = useState("todas")
  const [forumResFilter, setForumResFilter] = useState("todos")

  // Dados
  const [usuarios, setUsuarios] = useState([])
  const [producoes, setProducoes] = useState([])
  const [topicos, setTopicos] = useState([])

  // Modal de detalhes rápidos do usuário
  const [selectedUser, setSelectedUser] = useState(null)

  const buscarDados = useCallback(async (tipo) => {
    const endpointMap = {
      usuarios: "api/admin/users/",
      producoes: "api/admin/productions/",
      topicos: "api/admin/forum/",
    }
    const endpoint = endpointMap[tipo]
    if (!endpoint) return
    const res = await api.get(endpoint)
    if (tipo === "usuarios") setUsuarios(res.data || [])
    else if (tipo === "producoes") setProducoes(res.data || [])
    else if (tipo === "topicos") setTopicos(res.data || [])
  }, [])

  const carregarTudo = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true)
      else setLoading(true)
      try {
        const perfilRes = await api.get("api/user/me/")
        if (!perfilRes.data.is_superuser) {
          Alert.erro("Acesso Negado", "Você não tem permissão de administrador.")
          navigate("/dashboard")
          return
        }
        await Promise.all([
          buscarDados("usuarios"),
          buscarDados("producoes"),
          buscarDados("topicos"),
        ])
      } catch {
        navigate("/dashboard")
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [buscarDados, navigate],
  )

  useEffect(() => {
    carregarTudo()
  }, [carregarTudo])

  // Reseta página ao trocar aba ou filtros
  useEffect(() => {
    setPage(1)
  }, [
    activeTab,
    busca,
    userRoleFilter,
    userStatusFilter,
    prodStatusFilter,
    prodDiscFilter,
    forumCatFilter,
    forumResFilter,
  ])

  // Opções dinâmicas de filtros
  const disciplinasDisponiveis = useMemo(
    () =>
      Array.from(new Set(producoes.map((p) => p.disciplina).filter(Boolean))).sort(),
    [producoes],
  )

  const categoriasForumDisponiveis = useMemo(
    () =>
      Array.from(new Set(topicos.map((t) => t.categoria).filter(Boolean))).sort(),
    [topicos],
  )

  // Listas filtradas
  const usuariosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return usuarios.filter((u) => {
      const matchText =
        !q ||
        (u.nome || "").toLowerCase().includes(q) ||
        (u.username || "").toLowerCase().includes(q) ||
        (u.email || "").toLowerCase().includes(q) ||
        (u.escola || "").toLowerCase().includes(q) ||
        (u.disciplina || "").toLowerCase().includes(q)

      const matchRole =
        userRoleFilter === "todos" ||
        (userRoleFilter === "admin" && u.is_superuser) ||
        (userRoleFilter === "docente" && !u.is_superuser)

      const matchStatus =
        userStatusFilter === "todos" ||
        (userStatusFilter === "congelado" && u.is_frozen) ||
        (userStatusFilter === "limbo" && u.in_deletion_limbo) ||
        (userStatusFilter === "Aprovado" &&
          u.status_conta === "Aprovado" &&
          !u.is_frozen &&
          !u.in_deletion_limbo) ||
        (userStatusFilter === "Em análise" && u.status_conta === "Em análise") ||
        (userStatusFilter === "Rejeitado" && u.status_conta === "Rejeitado")

      return matchText && matchRole && matchStatus
    })
  }, [usuarios, busca, userRoleFilter, userStatusFilter])

  const producoesFiltradas = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return producoes.filter((p) => {
      const matchText =
        !q ||
        (p.titulo || "").toLowerCase().includes(q) ||
        (p.autor || "").toLowerCase().includes(q) ||
        (p.disciplina || "").toLowerCase().includes(q) ||
        (p.modelo_ia || "").toLowerCase().includes(q)

      const matchStatus =
        prodStatusFilter === "todos" ||
        (prodStatusFilter === "anonimizadas" && p.is_anonymized) ||
        p.status === prodStatusFilter

      const matchDisc =
        prodDiscFilter === "todas" || p.disciplina === prodDiscFilter

      return matchText && matchStatus && matchDisc
    })
  }, [producoes, busca, prodStatusFilter, prodDiscFilter])

  const topicosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return topicos.filter((t) => {
      const matchText =
        !q ||
        (t.titulo || "").toLowerCase().includes(q) ||
        (t.autor || "").toLowerCase().includes(q) ||
        (t.categoria || "").toLowerCase().includes(q)

      const matchCat =
        forumCatFilter === "todas" || t.categoria === forumCatFilter
      const matchRes =
        forumResFilter === "todos" ||
        (forumResFilter === "resolvidos" && t.resolvido) ||
        (forumResFilter === "abertos" && !t.resolvido)

      return matchText && matchCat && matchRes
    })
  }, [topicos, busca, forumCatFilter, forumResFilter])

  // Paginação da aba atual
  const activeFilteredList =
    activeTab === "usuarios"
      ? usuariosFiltrados
      : activeTab === "producoes"
        ? producoesFiltradas
        : topicosFiltrados

  const totalPages = Math.max(1, Math.ceil(activeFilteredList.length / PAGE_SIZE))
  const paginatedItems = activeFilteredList.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE,
  )

  // Resumos para os KPI cards
  const stats = useMemo(
    () => ({
      totalUsers: usuarios.length,
      frozenUsers: usuarios.filter((u) => u.is_frozen).length,
      limboUsers: usuarios.filter((u) => u.in_deletion_limbo).length,
      totalProds: producoes.length,
      approvedProds: producoes.filter((p) => p.status === "Aprovado").length,
      reviewProds: producoes.filter((p) => p.status === "Em revisão").length,
      totalForum: topicos.length,
      openForum: topicos.filter((t) => !t.resolvido).length,
    }),
    [usuarios, producoes, topicos],
  )

  // AÇÕES ADMINISTRATIVAS
  const handleToggleFreeze = async (u) => {
    if (u.is_superuser) return
    if (u.is_frozen) {
      const ok = await Alert.confirmarAcao(
        "Descongelar conta?",
        `Restabelecer o acesso de ${u.nome} à plataforma?`,
        "Sim, descongelar",
      )
      if (!ok) return
      try {
        await api.post(`api/admin/users/${u.id}/toggle-freeze/`)
        Alert.toast(`Conta de ${u.nome} descongelada!`, "success")
        await buscarDados("usuarios")
      } catch (err) {
        Alert.erro("Erro", err.response?.data?.erro || "Falha ao descongelar.")
      }
      return
    }

    const { value: reason, isConfirmed } = await Swal.fire({
      title: `Congelar conta de ${u.nome}?`,
      input: "text",
      inputLabel: "Motivo do congelamento (opcional)",
      inputPlaceholder: "Ex: Solicitação temporária ou verificação cadastral",
      showCancelButton: true,
      confirmButtonText: "Congelar conta",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#0284C7",
    })
    if (!isConfirmed) return

    try {
      await api.post(`api/admin/users/${u.id}/toggle-freeze/`, {
        reason: reason || "",
      })
      Alert.toast(`Conta de ${u.nome} congelada.`, "info")
      await buscarDados("usuarios")
    } catch (err) {
      Alert.erro("Erro", err.response?.data?.erro || "Falha ao congelar conta.")
    }
  }

  const handleChangeProdStatus = async (prod, novoStatus) => {
    if (novoStatus === prod.status) return
    try {
      await api.patch(`api/admin/productions/${prod.id}/status/`, {
        status: novoStatus,
      })
      Alert.toast(`Status alterado para "${novoStatus}".`, "success")
      await buscarDados("producoes")
    } catch (err) {
      Alert.erro(
        "Erro",
        err.response?.data?.erro || "Não foi possível alterar o status.",
      )
    }
  }

  const handleToggleForumResolved = async (t) => {
    try {
      const res = await api.patch(`api/admin/forum/${t.id}/toggle-resolved/`)
      Alert.toast(res.data.mensagem, "success")
      await buscarDados("topicos")
    } catch {
      Alert.erro("Erro", "Não foi possível atualizar o status do tópico.")
    }
  }

  const handleDeletar = async (tipo, id, nome) => {
    const avisoExtra =
      tipo === "usuario"
        ? `Deseja excluir ${nome}? As produções aprovadas serão anonimizadas permanentemente (LGPD) e os dados pessoais serão eliminados.`
        : `Deseja apagar permanentemente "${nome}"?`

    const ok = await Alert.confirmarExclusao("Excluir registro?", avisoExtra)
    if (!ok) return

    try {
      const endpoint =
        tipo === "usuario"
          ? `api/admin/users/${id}/delete/`
          : tipo === "producao"
            ? `api/admin/productions/${id}/delete/`
            : `api/admin/forum/${id}/delete/`

      const res = await api.delete(endpoint)
      Alert.sucesso(
        "Excluído!",
        res.data?.mensagem || "Registro removido com sucesso.",
      )
      await buscarDados(activeTab)
    } catch (err) {
      Alert.erro(
        "Erro",
        err.response?.data?.erro || "Não foi possível excluir o registro.",
      )
    }
  }

  const handleDownloadAnexo = async (arquivoUrl, id) => {
    if (!arquivoUrl) return
    try {
      const urlRelativa = arquivoUrl.replace(
        "https://teia.cic.unb.br/kipo_playground/",
        "",
      )
      const response = await api.get(urlRelativa, { responseType: "blob" })
      const urlBlob = window.URL.createObjectURL(new Blob([response.data]))
      const link = document.createElement("a")
      link.href = urlBlob
      link.setAttribute("download", `producao-${id}.pdf`)
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(urlBlob)
      Alert.toast("Download do anexo iniciado!", "success")
    } catch {
      Alert.erro("Erro", "Não foi possível baixar o arquivo.")
    }
  }

  // Exportações com carregamento sob demanda (lazy import de xlsx / jspdf)
  const exportarExcel = async () => {
    if (activeFilteredList.length === 0) {
      return Alert.aviso("Sem dados", "Não há registros filtrados para exportar.")
    }
    setExporting(true)
    try {
      const XLSX = await import("xlsx")
      let dados = []
      if (activeTab === "usuarios") {
        dados = usuariosFiltrados.map((u) => ({
          ID: u.id,
          Nome: maskPiiExport ? `Docente #${u.id}` : u.nome,
          Usuário: maskPiiExport ? `user_${u.id}` : u.username,
          "E-mail": maskPiiExport ? maskEmail(u.email) : u.email,
          Escola: u.escola,
          Disciplina: u.disciplina,
          Status: u.in_deletion_limbo
            ? "Em Limbo (30d)"
            : u.is_frozen
              ? "Congelado"
              : u.status_conta,
          XP: u.pontos,
          Produções: u.total_producoes,
          Papel: u.is_superuser ? "Administrador" : "Docente",
          Cadastro: u.data_cadastro,
        }))
      } else if (activeTab === "producoes") {
        dados = producoesFiltradas.map((p) => ({
          ID: p.id,
          Título: p.titulo,
          Autor: maskPiiExport || p.is_anonymized ? "Anonimizado" : p.autor,
          Disciplina: p.disciplina,
          Nível: p.nivel,
          IA: p.modelo_ia,
          Status: p.status,
          Avaliações: p.total_avaliacoes,
          Data: p.data,
        }))
      } else {
        dados = topicosFiltrados.map((t) => ({
          ID: t.id,
          Título: t.titulo,
          Autor: maskPiiExport ? "Anonimizado" : t.autor,
          Categoria: t.categoria,
          Situação: t.resolvido ? "Resolvido" : "Aberto",
          Comentários: t.total_comentarios,
          Data: t.data,
        }))
      }

      const worksheet = XLSX.utils.json_to_sheet(dados)
      const workbook = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(workbook, worksheet, "Auditoria")
      XLSX.writeFile(
        workbook,
        `auditoria_${activeTab}${maskPiiExport ? "_anonimizado" : ""}_teia.xlsx`,
      )
      Alert.toast("Planilha Excel exportada!", "success")
    } catch {
      Alert.erro("Erro", "Não foi possível gerar o arquivo Excel.")
    } finally {
      setExporting(false)
    }
  }

  const exportarPDF = async () => {
    if (activeFilteredList.length === 0) {
      return Alert.aviso("Sem dados", "Não há registros filtrados para exportar.")
    }
    setExporting(true)
    try {
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
        import("jspdf"),
        import("jspdf-autotable"),
      ])

      const doc = new jsPDF("landscape")
      const azulTeia = [21, 101, 192]

      doc.setFontSize(20)
      doc.setTextColor(...azulTeia)
      doc.text("T.E.I.A • Auditoria Administrativa de Dados", 14, 18)

      doc.setFontSize(9.5)
      doc.setTextColor(90)
      doc.text(
        `Aba: ${activeTab.toUpperCase()} • Registros: ${activeFilteredList.length} • Gerado em: ${new Date().toLocaleString("pt-BR")}${maskPiiExport ? " • MODO ANONIMIZADO (LGPD)" : ""}`,
        14,
        25,
      )

      let head = []
      let body = []
      if (activeTab === "usuarios") {
        head = [["ID", "Nome", "E-mail", "Escola", "Disciplina", "Status", "XP", "Papel"]]
        body = usuariosFiltrados.map((u) => [
          u.id,
          maskPiiExport ? `Docente #${u.id}` : u.nome,
          maskPiiExport ? maskEmail(u.email) : u.email,
          u.escola,
          u.disciplina,
          u.in_deletion_limbo ? "Limbo 30d" : u.is_frozen ? "Congelado" : u.status_conta,
          u.pontos,
          u.is_superuser ? "Admin" : "Docente",
        ])
      } else if (activeTab === "producoes") {
        head = [["ID", "Título", "Autor", "Disciplina", "IA", "Status", "Aval.", "Data"]]
        body = producoesFiltradas.map((p) => [
          p.id,
          p.titulo,
          maskPiiExport || p.is_anonymized ? "Anonimizado" : p.autor,
          p.disciplina,
          p.modelo_ia,
          p.status,
          p.total_avaliacoes,
          p.data,
        ])
      } else {
        head = [["ID", "Título", "Autor", "Categoria", "Situação", "Comentários", "Data"]]
        body = topicosFiltrados.map((t) => [
          t.id,
          t.titulo,
          maskPiiExport ? "Anonimizado" : t.autor,
          t.categoria,
          t.resolvido ? "Resolvido" : "Aberto",
          t.total_comentarios,
          t.data,
        ])
      }

      autoTable(doc, {
        startY: 32,
        head,
        body,
        headStyles: { fillColor: azulTeia },
        theme: "grid",
        styles: { fontSize: 8.5 },
      })
      doc.save(
        `Auditoria_TEIA_${activeTab}${maskPiiExport ? "_LGPD" : ""}.pdf`,
      )
      Alert.toast("Relatório PDF exportado!", "success")
    } catch {
      Alert.erro("Erro", "Não foi possível gerar o PDF.")
    } finally {
      setExporting(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F7FE] dark:bg-slate-950 flex flex-col items-center justify-center gap-3">
        <Loader2 className="animate-spin text-[#1565C0]" size={32} />
        <p className="text-slate-600 dark:text-slate-400 font-bold text-sm">
          Carregando Auditoria de Dados...
        </p>
      </div>
    )
  }

  return (
    <div className="w-full min-h-screen bg-[#F4F7FE] dark:bg-slate-950 p-4 md:p-8 pb-20 transition-colors duration-200">
      <div className="max-w-[1400px] mx-auto">
        {/* Cabeçalho */}
        <header className="mb-7">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <button
              type="button"
              onClick={() => navigate("/dashboard/central-admin")}
              className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 hover:text-[#1565C0] dark:hover:text-blue-400 font-bold text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2 rounded-xl cursor-pointer transition-colors"
            >
              <ArrowLeft size={16} /> Voltar à Central
            </button>

            <button
              type="button"
              disabled={refreshing}
              onClick={() => carregarTudo(true)}
              className="inline-flex items-center gap-2 text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 px-3.5 py-2 rounded-xl cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
              Atualizar dados
            </button>
          </div>

          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-red-100 dark:bg-red-900/30 flex items-center justify-center shrink-0 border border-red-200 dark:border-red-800/50">
              <ShieldAlert size={28} className="text-red-600 dark:text-red-400" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-black text-slate-900 dark:text-white tracking-tight m-0">
                Auditoria &amp; Moderação de Dados
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-0">
                Gerencie contas, modere produções e fórum e exporte relatórios com conformidade LGPD.
              </p>
            </div>
          </div>
        </header>

        {/* Cards KPI Clicáveis */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-7">
          <button
            type="button"
            onClick={() => setActiveTab("usuarios")}
            className={`text-left bg-white dark:bg-slate-900 p-5 rounded-2xl flex items-center gap-4 shadow-sm border cursor-pointer transition-all ${
              activeTab === "usuarios"
                ? "border-[#1565C0] ring-2 ring-[#1565C0]/15"
                : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
            }`}
          >
            <div className="bg-blue-50 dark:bg-blue-900/30 p-3.5 rounded-xl text-[#1565C0] dark:text-blue-400 shrink-0">
              <Users size={24} />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-widest m-0">
                Usuários
              </p>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white my-0.5 leading-none">
                {stats.totalUsers}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 m-0 truncate">
                {stats.frozenUsers} congelada(s) • {stats.limboUsers} no limbo
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("producoes")}
            className={`text-left bg-white dark:bg-slate-900 p-5 rounded-2xl flex items-center gap-4 shadow-sm border cursor-pointer transition-all ${
              activeTab === "producoes"
                ? "border-emerald-500 ring-2 ring-emerald-500/15"
                : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
            }`}
          >
            <div className="bg-emerald-50 dark:bg-emerald-900/30 p-3.5 rounded-xl text-emerald-600 dark:text-emerald-400 shrink-0">
              <FileText size={24} />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-widest m-0">
                Produções
              </p>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white my-0.5 leading-none">
                {stats.totalProds}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 m-0 truncate">
                {stats.approvedProds} aprovada(s) • {stats.reviewProds} em revisão
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("topicos")}
            className={`text-left bg-white dark:bg-slate-900 p-5 rounded-2xl flex items-center gap-4 shadow-sm border cursor-pointer transition-all ${
              activeTab === "topicos"
                ? "border-purple-500 ring-2 ring-purple-500/15"
                : "border-slate-200 dark:border-slate-800 hover:border-slate-300"
            }`}
          >
            <div className="bg-purple-50 dark:bg-purple-900/30 p-3.5 rounded-xl text-purple-600 dark:text-purple-400 shrink-0">
              <MessageSquare size={24} />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-widest m-0">
                Fórum
              </p>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white my-0.5 leading-none">
                {stats.totalForum}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 m-0 truncate">
                {stats.openForum} aberto(s) • {stats.totalForum - stats.openForum} resolvido(s)
              </p>
            </div>
          </button>
        </div>

        {/* Container Principal */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden">
          {/* Toolbar de Abas + Filtros + Exportação */}
          <div className="p-5 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-col lg:flex-row justify-between lg:items-center gap-4">
              {/* Abas */}
              <div className="flex gap-2 overflow-x-auto pb-1 lg:pb-0">
                {[
                  { id: "usuarios", label: "Usuários", count: usuariosFiltrados.length },
                  { id: "producoes", label: "Produções", count: producoesFiltradas.length },
                  { id: "topicos", label: "Fórum", count: topicosFiltrados.length },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs md:text-sm font-extrabold border-none cursor-pointer transition-all whitespace-nowrap ${
                      activeTab === tab.id
                        ? "bg-[#1565C0] text-white shadow-md shadow-blue-500/20"
                        : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    {tab.label}
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] ${
                        activeTab === tab.id
                          ? "bg-white/20 text-white"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-500"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>

              {/* Ações de Exportação + Toggle LGPD */}
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-xl cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={maskPiiExport}
                    onChange={(e) => setMaskPiiExport(e.target.checked)}
                    className="accent-[#1565C0]"
                  />
                  <Lock size={13} className="text-emerald-600 dark:text-emerald-400" />
                  Anonimizar exportação (LGPD)
                </label>

                <button
                  type="button"
                  disabled={exporting}
                  onClick={exportarExcel}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs border-none cursor-pointer disabled:opacity-50"
                >
                  <FileSpreadsheet size={15} /> Excel
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={exportarPDF}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold text-xs border-none cursor-pointer disabled:opacity-50"
                >
                  <FileText size={15} /> PDF
                </button>
              </div>
            </div>

            {/* Linha de Busca e Filtros específicos da aba */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder={
                    activeTab === "usuarios"
                      ? "Buscar por nome, e-mail, @usuário, escola ou disciplina..."
                      : activeTab === "producoes"
                        ? "Buscar por título, autor, disciplina ou IA..."
                        : "Buscar por título, autor ou categoria..."
                  }
                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-10 pr-4 py-2 text-xs md:text-sm text-slate-800 dark:text-white outline-none focus:border-[#1565C0]"
                />
              </div>

              {activeTab === "usuarios" && (
                <>
                  <select
                    value={userRoleFilter}
                    onChange={(e) => setUserRoleFilter(e.target.value)}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                  >
                    <option value="todos">Todos os papéis</option>
                    <option value="docente">Apenas Docentes</option>
                    <option value="admin">Apenas Admins</option>
                  </select>
                  <select
                    value={userStatusFilter}
                    onChange={(e) => setUserStatusFilter(e.target.value)}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                  >
                    <option value="todos">Todos os status</option>
                    <option value="Aprovado">Ativos (Aprovados)</option>
                    <option value="Em análise">Em análise</option>
                    <option value="congelado">Congelados</option>
                    <option value="limbo">Em Limbo (30 dias)</option>
                    <option value="Rejeitado">Rejeitados</option>
                  </select>
                </>
              )}

              {activeTab === "producoes" && (
                <>
                  <select
                    value={prodStatusFilter}
                    onChange={(e) => setProdStatusFilter(e.target.value)}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                  >
                    <option value="todos">Todos os status</option>
                    <option value="Aprovado">Aprovado</option>
                    <option value="Em revisão">Em revisão</option>
                    <option value="Correção solicitada">Correção solicitada</option>
                    <option value="Rascunho">Rascunho</option>
                    <option value="anonimizadas">Anonimizadas (LGPD)</option>
                  </select>
                  <select
                    value={prodDiscFilter}
                    onChange={(e) => setProdDiscFilter(e.target.value)}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                  >
                    <option value="todas">Todas as disciplinas</option>
                    {disciplinasDisponiveis.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </>
              )}

              {activeTab === "topicos" && (
                <>
                  <select
                    value={forumCatFilter}
                    onChange={(e) => setForumCatFilter(e.target.value)}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                  >
                    <option value="todas">Todas as categorias</option>
                    {categoriasForumDisponiveis.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={forumResFilter}
                    onChange={(e) => setForumResFilter(e.target.value)}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                  >
                    <option value="todos">Todas as situações</option>
                    <option value="abertos">Abertos</option>
                    <option value="resolvidos">Resolvidos</option>
                  </select>
                </>
              )}
            </div>
          </div>

          {/* Tabela Responsiva */}
          <div className="overflow-x-auto">
            {paginatedItems.length === 0 ? (
              <div className="py-16 text-center text-slate-400 text-sm font-semibold">
                Nenhum registro encontrado com os filtros selecionados.
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                    <th className="p-4 w-16">ID</th>
                    {activeTab === "usuarios" && (
                      <>
                        <th className="p-4">Docente</th>
                        <th className="p-4">Escola / Disciplina</th>
                        <th className="p-4">Status da Conta</th>
                        <th className="p-4">Engajamento</th>
                      </>
                    )}
                    {activeTab === "producoes" && (
                      <>
                        <th className="p-4">Prática / Disciplina</th>
                        <th className="p-4">Autor &amp; IA</th>
                        <th className="p-4">Status (Moderação)</th>
                        <th className="p-4">Revisões / Data</th>
                      </>
                    )}
                    {activeTab === "topicos" && (
                      <>
                        <th className="p-4">Tópico</th>
                        <th className="p-4">Autor</th>
                        <th className="p-4">Categoria</th>
                        <th className="p-4">Situação / Respostas</th>
                      </>
                    )}
                    <th className="p-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {activeTab === "usuarios" &&
                    paginatedItems.map((u) => (
                      <tr
                        key={u.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="p-4 text-xs font-bold text-slate-400">
                          #{u.id}
                        </td>
                        <td className="p-4">
                          <div className="font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                            {u.nome}
                            {u.is_superuser && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-blue-100 dark:bg-blue-900/40 text-[#1565C0] dark:text-blue-300">
                                Master
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {u.email} • @{u.username}
                          </div>
                        </td>
                        <td className="p-4">
                          <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                            {u.escola}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {u.disciplina}
                          </div>
                        </td>
                        <td className="p-4">
                          <UserStatusBadge u={u} />
                        </td>
                        <td className="p-4 text-xs">
                          <span className="font-black text-amber-600 dark:text-amber-400">
                            {u.pontos} XP
                          </span>
                          <div className="text-[11px] text-slate-500">
                            {u.total_producoes} prod. • {u.total_revisoes} rev.
                          </div>
                        </td>
                        <td className="p-4">
                          <div className="flex justify-end items-center gap-1.5">
                            <button
                              type="button"
                              title="Ver detalhes do docente"
                              onClick={() => setSelectedUser(u)}
                              className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-blue-50 hover:text-[#1565C0] border-none cursor-pointer"
                            >
                              <Eye size={15} />
                            </button>
                            <button
                              type="button"
                              disabled={u.is_superuser}
                              title={u.is_frozen ? "Descongelar conta" : "Congelar conta"}
                              onClick={() => handleToggleFreeze(u)}
                              className={`p-2 rounded-lg border-none cursor-pointer disabled:opacity-30 ${
                                u.is_frozen
                                  ? "bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300"
                                  : "bg-sky-50 dark:bg-sky-900/30 text-sky-600 dark:text-sky-400 hover:bg-sky-100"
                              }`}
                            >
                              {u.is_frozen ? <Sun size={15} /> : <Snowflake size={15} />}
                            </button>
                            <button
                              type="button"
                              disabled={u.is_superuser}
                              title="Excluir usuário (LGPD)"
                              onClick={() => handleDeletar("usuario", u.id, u.nome)}
                              className="p-2 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 border-none cursor-pointer disabled:opacity-30"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}

                  {activeTab === "producoes" &&
                    paginatedItems.map((p) => (
                      <tr
                        key={p.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="p-4 text-xs font-bold text-slate-400">
                          #{p.id}
                        </td>
                        <td className="p-4 max-w-xs">
                          <div className="font-extrabold text-slate-900 dark:text-white leading-snug line-clamp-2">
                            {p.titulo}
                          </div>
                          <div className="flex flex-wrap gap-1.5 mt-1">
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {p.disciplina}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-900/30 text-[#1565C0] dark:text-blue-400">
                              {p.nivel}
                            </span>
                          </div>
                        </td>
                        <td className="p-4 text-xs">
                          <div
                            className={`font-bold ${
                              p.is_anonymized
                                ? "text-indigo-600 dark:text-indigo-400"
                                : "text-slate-700 dark:text-slate-200"
                            }`}
                          >
                            {p.autor}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <Bot size={12} /> {p.modelo_ia}
                          </div>
                        </td>
                        <td className="p-4">
                          <select
                            aria-label={`Alterar status da produção ${p.titulo}`}
                            value={p.status}
                            onChange={(e) =>
                              handleChangeProdStatus(p, e.target.value)
                            }
                            className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                          >
                            <option value="Aprovado">Aprovado</option>
                            <option value="Em revisão">Em revisão</option>
                            <option value="Correção solicitada">
                              Correção solicitada
                            </option>
                            <option value="Rascunho">Rascunho</option>
                          </select>
                        </td>
                        <td className="p-4 text-xs text-slate-500 dark:text-slate-400">
                          <div className="font-bold text-slate-700 dark:text-slate-300">
                            {p.total_aprovacoes}/{p.total_avaliacoes} aprov.
                          </div>
                          <div className="text-[11px]">{p.data}</div>
                        </td>
                        <td className="p-4">
                          <div className="flex justify-end items-center gap-1.5">
                            <button
                              type="button"
                              title="Visualizar produção"
                              onClick={() => navigate(`/dashboard/producao/${p.id}`)}
                              className="p-2 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-[#1565C0] dark:text-blue-400 hover:bg-blue-100 border-none cursor-pointer"
                            >
                              <Eye size={15} />
                            </button>
                            {p.arquivo && (
                              <button
                                type="button"
                                title="Baixar anexo"
                                onClick={() => handleDownloadAnexo(p.arquivo, p.id)}
                                className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 border-none cursor-pointer"
                              >
                                <Download size={15} />
                              </button>
                            )}
                            <button
                              type="button"
                              title="Excluir produção"
                              onClick={() => handleDeletar("producao", p.id, p.titulo)}
                              className="p-2 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 border-none cursor-pointer"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}

                  {activeTab === "topicos" &&
                    paginatedItems.map((t) => (
                      <tr
                        key={t.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="p-4 text-xs font-bold text-slate-400">
                          #{t.id}
                        </td>
                        <td className="p-4">
                          <div className="font-extrabold text-slate-900 dark:text-white">
                            {t.titulo}
                          </div>
                          <div className="text-[11px] text-slate-500">{t.data}</div>
                        </td>
                        <td className="p-4 text-xs font-bold text-slate-700 dark:text-slate-300">
                          {t.autor}
                        </td>
                        <td className="p-4">
                          <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300">
                            {t.categoria}
                          </span>
                        </td>
                        <td className="p-4 text-xs">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black ${
                              t.resolvido
                                ? "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300"
                                : "bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300"
                            }`}
                          >
                            {t.resolvido ? "Resolvido" : "Aberto"}
                          </span>
                          <span className="ml-2 text-slate-500 font-semibold">
                            {t.total_comentarios} resp.
                          </span>
                        </td>
                        <td className="p-4">
                          <div className="flex justify-end items-center gap-1.5">
                            <button
                              type="button"
                              title="Abrir tópico"
                              onClick={() => navigate(`/dashboard/forum/${t.id}`)}
                              className="p-2 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-[#1565C0] dark:text-blue-400 hover:bg-blue-100 border-none cursor-pointer"
                            >
                              <Eye size={15} />
                            </button>
                            <button
                              type="button"
                              title={t.resolvido ? "Reabrir tópico" : "Marcar como resolvido"}
                              onClick={() => handleToggleForumResolved(t)}
                              className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 border-none cursor-pointer"
                            >
                              {t.resolvido ? <RotateCcw size={15} /> : <CheckCircle2 size={15} />}
                            </button>
                            <button
                              type="button"
                              title="Excluir tópico"
                              onClick={() => handleDeletar("topico", t.id, t.titulo)}
                              className="p-2 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 border-none cursor-pointer"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Rodapé com Paginação */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900">
              <span className="text-xs font-semibold text-slate-500">
                Página <strong>{page}</strong> de <strong>{totalPages}</strong> (
                {activeFilteredList.length} registros)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft size={14} /> Anterior
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  Próxima <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal de Detalhes Rápidos do Docente */}
      {selectedUser && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedUser(null)}
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 font-black text-slate-900 dark:text-white text-sm">
                <ShieldCheck size={18} className="text-[#1565C0]" />
                Ficha do Docente #{selectedUser.id}
              </div>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setSelectedUser(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 bg-transparent border-none cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white m-0">
                  {selectedUser.nome}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 mb-2">
                  {selectedUser.email} • @{selectedUser.username}
                </p>
                <UserStatusBadge u={selectedUser} />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-400 font-bold flex items-center gap-1 mb-1">
                    <School size={12} /> Escola
                  </span>
                  <strong className="text-slate-800 dark:text-slate-200">
                    {selectedUser.escola}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-400 font-bold flex items-center gap-1 mb-1">
                    <BookOpen size={12} /> Disciplina
                  </span>
                  <strong className="text-slate-800 dark:text-slate-200">
                    {selectedUser.disciplina}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200/70 dark:border-amber-800/40">
                  <span className="text-amber-700 dark:text-amber-400 font-bold flex items-center gap-1 mb-1">
                    <Trophy size={12} /> Gamificação
                  </span>
                  <strong className="text-slate-900 dark:text-white block">
                    {selectedUser.pontos} XP ({selectedUser.total_conquistas} medalhas)
                  </strong>
                  <span className="text-[10px] text-slate-500">
                    {selectedUser.nivel}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200/70 dark:border-blue-800/40">
                  <span className="text-[#1565C0] dark:text-blue-400 font-bold flex items-center gap-1 mb-1">
                    <Clock size={12} /> Atividade
                  </span>
                  <strong className="text-slate-900 dark:text-white block">
                    {selectedUser.total_producoes} práticas • {selectedUser.total_revisoes} revisões
                  </strong>
                  <span className="text-[10px] text-slate-500">
                    Cadastro: {selectedUser.data_cadastro}
                  </span>
                </div>
              </div>

              {selectedUser.is_frozen && selectedUser.freeze_reason && (
                <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-900/20 border border-sky-200 dark:border-sky-800 text-xs text-sky-900 dark:text-sky-200">
                  <strong>Motivo do congelamento:</strong>{" "}
                  {selectedUser.freeze_reason}
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedUser(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-[#1565C0] text-white border-none cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function UserStatusBadge({ u }) {
  if (u.in_deletion_limbo) {
    return (
      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800">
        Limbo (30d)
      </span>
    )
  }
  if (u.is_frozen) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-sky-100 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
        <Snowflake size={11} /> Congelado
      </span>
    )
  }
  if (u.status_conta === "Em análise") {
    return (
      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
        Em análise
      </span>
    )
  }
  if (u.status_conta === "Rejeitado") {
    return (
      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
        Rejeitado
      </span>
    )
  }
  return (
    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
      Ativo
    </span>
  )
}
