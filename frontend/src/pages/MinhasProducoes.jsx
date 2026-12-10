import React, { useState, useEffect, useMemo, useCallback } from "react"
import api from "../services/api"
import { useNavigate, useLocation } from "react-router-dom"
import Swal from "sweetalert2"
import { Alert } from "../utils/alerts"
import {
  FileText, ClipboardCheck, Clock, CheckCircle2, XCircle,
  AlertCircle, Eye, Calendar, Plus, User, Wrench, Edit3, Link as LinkIcon,
  Copy, Zap, Search, Bookmark, Trash2, Bot, GitMerge, Heart,
} from "lucide-react"

function classifyStatus(status) {
  const s = (status || "").toLowerCase()
  if (s.includes("aprovado") || s.includes("publicado") || s.includes("conclu")) return "aprovado"
  if (s.includes("rejeitado") || s.includes("correção")) return "ajustes"
  if (s.includes("rascunho")) return "rascunho"
  return "revisao"
}

const MinhasProducoes = () => {
  const navigate = useNavigate()
  const location = useLocation()

  const [producoes, setProducoes] = useState([])
  const [revisoes, setRevisoes] = useState([])
  const [salvas, setSalvas] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState(() => location.state?.initialTab || "enviadas")

  // Filtros
  const [buscaProd, setBuscaProd] = useState("")
  const [filtroStatus, setFiltroStatus] = useState("todos")
  const [buscaRev, setBuscaRev] = useState("")
  const [filtroVeredito, setFiltroVeredito] = useState("todos")
  const [buscaSalvas, setBuscaSalvas] = useState("")

  const fetchAllData = useCallback(async () => {
    try {
      const [resProd, resRev, resFav] = await Promise.allSettled([
        api.get("api/production/list/"),
        api.get("api/production/history/"),
        api.get("api/public/feed/?only_favorites=1"),
      ])

      if (resProd.status === "fulfilled") {
        setProducoes(Array.isArray(resProd.value.data) ? resProd.value.data : [])
      } else {
        Alert.erro("Erro de Conexão", "Não foi possível carregar a sua lista de produções.")
      }

      if (resRev.status === "fulfilled") {
        setRevisoes(Array.isArray(resRev.value.data) ? resRev.value.data : [])
      } else {
        setRevisoes([])
      }

      if (resFav.status === "fulfilled") {
        const favData = resFav.value.data
        setSalvas(Array.isArray(favData) ? favData : favData?.results || [])
      } else {
        setSalvas([])
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchAllData()
  }, [fetchAllData])

  const kpis = useMemo(() => {
    const counts = { aprovado: 0, revisao: 0, ajustes: 0, rascunho: 0 }
    producoes.forEach((p) => {
      counts[classifyStatus(p.status)] += 1
    })
    return counts
  }, [producoes])

  const producoesFiltradas = useMemo(() => {
    const q = buscaProd.trim().toLowerCase()
    return producoes.filter((item) => {
      if (filtroStatus !== "todos" && classifyStatus(item.status) !== filtroStatus) return false
      if (!q) return true
      return (
        (item.titulo || "").toLowerCase().includes(q) ||
        (item.disciplina || "").toLowerCase().includes(q) ||
        (item.modelo_ia || "").toLowerCase().includes(q)
      )
    })
  }, [producoes, buscaProd, filtroStatus])

  const revisoesFiltradas = useMemo(() => {
    const q = buscaRev.trim().toLowerCase()
    return revisoes.filter((item) => {
      const aprovou = (item.meu_veredito || "").toUpperCase().includes("APROVADO")
      if (filtroVeredito === "favoravel" && !aprovou) return false
      if (filtroVeredito === "desfavoravel" && aprovou) return false
      if (!q) return true
      return (
        (item.titulo || "").toLowerCase().includes(q) ||
        (item.disciplina || "").toLowerCase().includes(q)
      )
    })
  }, [revisoes, buscaRev, filtroVeredito])

  const salvasFiltradas = useMemo(() => {
    const q = buscaSalvas.trim().toLowerCase()
    if (!q) return salvas
    return salvas.filter(
      (item) =>
        (item.titulo || "").toLowerCase().includes(q) ||
        (item.disciplina || "").toLowerCase().includes(q) ||
        (item.modelo_ia || "").toLowerCase().includes(q)
    )
  }, [salvas, buscaSalvas])

  const handleDeleteDraft = async (e, item) => {
    e.stopPropagation()
    const res = await Swal.fire({
      title: "Excluir rascunho?",
      text: `O rascunho "${item.titulo || "(Sem título)"}" será removido permanentemente.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#EF4444",
      confirmButtonText: "Sim, excluir",
      cancelButtonText: "Cancelar",
    })
    if (!res.isConfirmed) return

    try {
      await api.delete(`api/production/${item.id}/delete/`)
      setProducoes((prev) => prev.filter((p) => p.id !== item.id))
      Alert.toast("Rascunho excluído com sucesso.", "success")
    } catch (err) {
      Alert.erro("Erro", err.response?.data?.erro || "Não foi possível excluir o rascunho.")
    }
  }

  const handleRemoveFavorite = async (e, item) => {
    e.stopPropagation()
    try {
      await api.post(`api/production/${item.id}/favorite/`)
      setSalvas((prev) => prev.filter((p) => p.id !== item.id))
      Alert.toast("Prática removida da sua lista de salvas.", "info")
    } catch {
      Alert.erro("Erro", "Não foi possível atualizar seus salvos.")
    }
  }

  const handleAdaptSaved = async (e, item) => {
    e.stopPropagation()
    try {
      const response = await api.post(`api/production/${item.id}/duplicate/`)
      Alert.toast("Prática adaptada como rascunho!", "success")
      navigate(`/dashboard/editar-producao/${response.data.id}`)
    } catch {
      Alert.erro("Erro", "Não foi possível adaptar esta prática.")
    }
  }

  const handleKpiClick = (statusKey) => {
    setActiveTab("enviadas")
    setFiltroStatus((prev) => (prev === statusKey ? "todos" : statusKey))
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] flex justify-center items-center">
        <div className="animate-pulse text-slate-400 font-bold flex items-center gap-2">
          <Clock className="animate-spin" /> Carregando seu acervo...
        </div>
      </div>
    )
  }

  return (
    <div className="w-full min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] transition-colors duration-200 p-4 md:p-8 pb-20">
      <div className="max-w-[1060px] mx-auto">
        {/* Cabeçalho */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
          <div>
            <h1 className="font-editorial text-2xl md:text-3xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight mb-1">
              Minhas Atividades
            </h1>
            <p className="text-sm text-[#546862] dark:text-[#B6C2BC]">
              Acompanhe suas produções, revisões realizadas e práticas salvas para suas aulas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate("/dashboard/catalogar")}
            className="flex items-center gap-2 bg-[#762F3D] hover:bg-[#5E232F] text-white px-5 py-2.5 rounded-xl font-bold text-sm transition-all shadow-md shadow-[#762F3D]/15 hover:-translate-y-0.5 whitespace-nowrap"
          >
            <Plus size={18} /> Nova Produção
          </button>
        </div>

        {/* KPIs rápidos (clicáveis para filtrar) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-7">
          {[
            { key: "aprovado", label: "Publicadas", value: kpis.aprovado, icon: CheckCircle2, color: "text-emerald-600 dark:text-emerald-400", ring: "border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/20" },
            { key: "revisao", label: "Em Revisão", value: kpis.revisao, icon: Clock, color: "text-amber-600 dark:text-amber-400", ring: "border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/20" },
            { key: "ajustes", label: "Ajustes Necessários", value: kpis.ajustes, icon: AlertCircle, color: "text-red-600 dark:text-red-400", ring: "border-red-300 dark:border-red-700 bg-red-50/70 dark:bg-red-950/20" },
            { key: "rascunho", label: "Rascunhos", value: kpis.rascunho, icon: Edit3, color: "text-[#485E57] dark:text-[#C9C4B6]", ring: "border-slate-400 dark:border-slate-600 bg-slate-100/70 dark:bg-slate-800/60" },
          ].map((k) => {
            const Icon = k.icon
            const isSelected = activeTab === "enviadas" && filtroStatus === k.key
            return (
              <button
                key={k.key}
                type="button"
                onClick={() => handleKpiClick(k.key)}
                className={`text-left p-4 rounded-2xl border transition-all ${
                  isSelected
                    ? k.ring
                    : "bg-[#FAF7F0] dark:bg-[#1B2A26] border-[#C49A65]/35 dark:border-[#C49A65]/25 hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#546862] dark:text-[#B6C2BC] mb-1">
                  <span>{k.label}</span>
                  <Icon size={16} className={k.color} />
                </div>
                <p className="text-2xl font-black text-[#263C36] dark:text-[#F3EFE5]">{k.value}</p>
              </button>
            )
          })}
        </div>

        {/* Abas */}
        <div className="flex gap-6 border-b border-[#C49A65]/35 dark:border-[#C49A65]/25 mb-6 overflow-x-auto scrollbar-hide">
          <button
            type="button"
            onClick={() => setActiveTab("enviadas")}
            className={`pb-3 font-bold text-sm flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
              activeTab === "enviadas"
                ? "border-[#762F3D] text-[#762F3D] dark:border-blue-400 dark:text-blue-400"
                : "border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            <FileText size={17} /> Minhas Produções
            <span className="bg-[#EAE4D6] dark:bg-[#223530] px-2 py-0.5 rounded-full text-xs">{producoes.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("revisadas")}
            className={`pb-3 font-bold text-sm flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
              activeTab === "revisadas"
                ? "border-[#762F3D] text-[#762F3D] dark:border-blue-400 dark:text-blue-400"
                : "border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            <ClipboardCheck size={17} /> Histórico de Revisões
            <span className="bg-[#EAE4D6] dark:bg-[#223530] px-2 py-0.5 rounded-full text-xs">{revisoes.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("salvas")}
            className={`pb-3 font-bold text-sm flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
              activeTab === "salvas"
                ? "border-[#762F3D] text-[#762F3D] dark:border-blue-400 dark:text-blue-400"
                : "border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            <Bookmark size={17} /> Salvas para minha aula
            <span className="bg-[#EAE4D6] dark:bg-[#223530] px-2 py-0.5 rounded-full text-xs">{salvas.length}</span>
          </button>
        </div>

        {/* ================= ABA 1: MINHAS PRODUÇÕES ================= */}
        {activeTab === "enviadas" && (
          <div className="space-y-4">
            {producoes.length > 0 && (
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-3.5">
                <div className="relative flex-1">
                  <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Buscar por título, disciplina ou modelo de IA..."
                    value={buscaProd}
                    onChange={(e) => setBuscaProd(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-sm outline-none focus:border-[#762F3D] dark:text-white"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: "todos", label: "Todos" },
                    { id: "aprovado", label: "Publicadas" },
                    { id: "revisao", label: "Em Revisão" },
                    { id: "ajustes", label: "Ajustes" },
                    { id: "rascunho", label: "Rascunhos" },
                  ].map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setFiltroStatus(chip.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                        filtroStatus === chip.id
                          ? "bg-[#762F3D] text-white"
                          : "bg-[#EAE4D6] dark:bg-[#223530] text-[#485E57] dark:text-[#C9C4B6] hover:bg-[#DFD7C5] dark:hover:bg-[#2A403A]"
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {producoesFiltradas.length === 0 ? (
              <div className="text-center py-16 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-dashed border-[#C49A65]/50 dark:border-[#C49A65]/30 flex flex-col items-center">
                <div className="bg-[#EAE4D6] dark:bg-[#223530] p-4 rounded-full mb-4">
                  <FileText size={30} className="text-slate-400" />
                </div>
                <p className="font-bold text-[#3B514A] dark:text-[#D7D2C6] text-base mb-1">
                  {producoes.length === 0 ? "Nenhuma produção encontrada." : "Nenhuma produção corresponde ao filtro."}
                </p>
                <p className="text-xs text-slate-400">
                  {producoes.length === 0
                    ? "Você ainda não salvou ou enviou nenhum material."
                    : "Tente limpar a busca ou escolher outro status."}
                </p>
              </div>
            ) : (
              producoesFiltradas.map((item) => (
                <CardProducao
                  key={item.id}
                  data={item}
                  navigate={navigate}
                  onDeleteDraft={handleDeleteDraft}
                />
              ))
            )}
          </div>
        )}

        {/* ================= ABA 2: HISTÓRICO DE REVISÕES ================= */}
        {activeTab === "revisadas" && (
          <div className="space-y-4">
            {revisoes.length > 0 && (
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-3.5">
                <div className="relative flex-1">
                  <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Buscar no histórico de revisões..."
                    value={buscaRev}
                    onChange={(e) => setBuscaRev(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-sm outline-none focus:border-[#762F3D] dark:text-white"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: "todos", label: "Todas" },
                    { id: "favoravel", label: "Favoráveis" },
                    { id: "desfavoravel", label: "Desfavoráveis" },
                  ].map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setFiltroVeredito(chip.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                        filtroVeredito === chip.id
                          ? "bg-[#762F3D] text-white"
                          : "bg-[#EAE4D6] dark:bg-[#223530] text-[#485E57] dark:text-[#C9C4B6] hover:bg-[#DFD7C5] dark:hover:bg-[#2A403A]"
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {revisoesFiltradas.length === 0 ? (
              <div className="text-center py-16 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-dashed border-[#C49A65]/50 dark:border-[#C49A65]/30 flex flex-col items-center">
                <div className="bg-[#EAE4D6] dark:bg-[#223530] p-4 rounded-full mb-4">
                  <ClipboardCheck size={30} className="text-slate-400" />
                </div>
                <p className="font-bold text-[#3B514A] dark:text-[#D7D2C6] text-base mb-1">
                  {revisoes.length === 0 ? "Nenhuma revisão realizada." : "Nenhuma revisão corresponde ao filtro."}
                </p>
                <p className="text-xs text-slate-400">
                  {revisoes.length === 0
                    ? "Quando você avaliar práticas de colegas, elas aparecerão aqui."
                    : "Experimente limpar a busca."}
                </p>
              </div>
            ) : (
              revisoesFiltradas.map((item) => (
                <CardHistorico key={`${item.id}-${item.data_revisao}`} data={item} navigate={navigate} />
              ))
            )}
          </div>
        )}

        {/* ================= ABA 3: SALVAS PARA MINHA AULA ================= */}
        {activeTab === "salvas" && (
          <div className="space-y-4">
            {salvas.length > 0 && (
              <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-3.5">
                <div className="relative">
                  <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Buscar nas suas práticas salvas..."
                    value={buscaSalvas}
                    onChange={(e) => setBuscaSalvas(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-sm outline-none focus:border-[#762F3D] dark:text-white"
                  />
                </div>
              </div>
            )}

            {salvasFiltradas.length === 0 ? (
              <div className="text-center py-16 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-dashed border-[#C49A65]/50 dark:border-[#C49A65]/30 flex flex-col items-center">
                <div className="bg-amber-50 dark:bg-amber-900/20 p-4 rounded-full mb-4">
                  <Bookmark size={30} className="text-amber-500" />
                </div>
                <p className="font-bold text-[#3B514A] dark:text-[#D7D2C6] text-base mb-1">
                  {salvas.length === 0 ? "Você ainda não salvou nenhuma prática." : "Nenhuma prática salva encontrada."}
                </p>
                <p className="text-xs text-slate-400 mb-4">
                  Clique no ícone de salvar em qualquer prática da Comunidade para montá-la no seu repertório.
                </p>
                {salvas.length === 0 && (
                  <button
                    type="button"
                    onClick={() => navigate("/dashboard")}
                    className="px-4 py-2 rounded-xl bg-[#762F3D] hover:bg-[#5E232F] text-white text-xs font-bold"
                  >
                    Explorar Comunidade
                  </button>
                )}
              </div>
            ) : (
              salvasFiltradas.map((item) => (
                <div
                  key={item.id}
                  onClick={() => navigate(`/dashboard/producao/${item.id}`)}
                  className="group flex flex-col md:flex-row gap-5 p-5 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 cursor-pointer transition-all hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <span className="bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#D7D2C6] px-2.5 py-0.5 rounded text-[10px] font-black uppercase tracking-wider">
                        {item.disciplina || "Geral"}
                      </span>
                      {item.modelo_ia && (
                        <span className="inline-flex items-center gap-1 bg-[#F3EFE5] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A] px-2 py-0.5 rounded text-[10px] font-bold">
                          <Bot size={11} /> {item.modelo_ia}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-400" title="Curtidas">
                        <Heart size={12} /> {item.likes ?? 0}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-500/80" title="Salvas pela comunidade">
                        <Bookmark size={12} /> {item.favorites_count ?? 0}
                      </span>
                    </div>
                    <h3 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] group-hover:text-[#762F3D] dark:group-hover:text-[#D4AD7A] transition-colors mb-1.5">
                      {item.titulo}
                    </h3>
                    {item.resumo && (
                      <p className="text-xs text-[#546862] dark:text-[#B6C2BC] line-clamp-2">{item.resumo}</p>
                    )}
                  </div>

                  <div className="flex flex-col justify-center gap-2 md:border-l border-[#C49A65]/25 dark:border-[#C49A65]/20 md:pl-5 min-w-[200px]">
                    <button
                      type="button"
                      onClick={(e) => handleAdaptSaved(e, item)}
                      className="w-full flex items-center justify-center gap-1.5 bg-[#762F3D] hover:bg-[#5E232F] text-white py-2 px-3.5 rounded-xl text-xs font-bold transition-colors"
                    >
                      <GitMerge size={14} /> Adaptar para minha turma
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleRemoveFavorite(e, item)}
                      className="w-full flex items-center justify-center gap-1.5 bg-slate-50 hover:bg-red-50 dark:bg-slate-800 dark:hover:bg-red-900/20 text-[#485E57] dark:text-[#C9C4B6] hover:text-red-600 border border-[#C49A65]/40 dark:border-[#C49A65]/25 py-2 px-3.5 rounded-xl text-xs font-bold transition-colors"
                    >
                      <Bookmark size={14} className="fill-current" /> Remover dos salvos
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  )
}

const CardProducao = ({ data, navigate, onDeleteDraft }) => {
  const getStatusConfig = (status) => {
    const key = classifyStatus(status)
    if (key === "aprovado") return { color: "text-emerald-700 dark:text-emerald-400", bg: "bg-emerald-50 dark:bg-emerald-900/20", border: "border-emerald-200 dark:border-emerald-800", icon: <CheckCircle2 size={15} />, label: "Aprovado" }
    if (key === "ajustes") return { color: "text-red-700 dark:text-red-400", bg: "bg-red-50 dark:bg-red-900/20", border: "border-red-200 dark:border-red-800", icon: <XCircle size={15} />, label: "Ajustes Necessários" }
    if (key === "rascunho") return { color: "text-[#4C625B] dark:text-[#B6C2BC]", bg: "bg-[#EAE4D6] dark:bg-[#223530]", border: "border-[#C49A65]/50 dark:border-[#C49A65]/30", icon: <Edit3 size={15} />, label: "Rascunho Salvo" }
    return { color: "text-amber-700 dark:text-amber-400", bg: "bg-amber-50 dark:bg-amber-900/20", border: "border-amber-200 dark:border-amber-800", icon: <Clock size={15} />, label: "Aguardando Revisão" }
  }

  const config = getStatusConfig(data.status)
  const isRejected = config.label === "Ajustes Necessários"
  const isDraft = config.label === "Rascunho Salvo"
  const isApproved = config.label === "Aprovado"

  const rejectionMessage = (() => {
    const raw = data.feedback_revisor || ""
    if (!raw) return null
    if (raw.includes("SUGESTÕES DE MELHORIA:")) return raw.split("SUGESTÕES DE MELHORIA:")[1].trim()
    if (raw.includes("PONTOS FORTES:")) return null
    return raw
  })()

  const handleDuplicate = async (e) => {
    e.stopPropagation()
    try {
      const response = await api.post(`api/production/${data.id}/duplicate/`)
      Alert.toast("A prática foi copiada como rascunho!", "success")
      navigate(`/dashboard/editar-producao/${response.data.id}`)
    } catch {
      Alert.erro("Erro", "Não foi possível duplicar a prática.")
    }
  }

  return (
    <div
      onClick={() => navigate(isDraft ? `/dashboard/editar-producao/${data.id}` : `/dashboard/minha-producao/${data.id}`)}
      className={`group flex flex-col md:flex-row gap-5 p-5 md:p-6 rounded-2xl border cursor-pointer transition-all hover:shadow-md hover:-translate-y-0.5 ${
        isDraft
          ? "bg-[#F3EFE5] dark:bg-[#182622]/60 border-[#C49A65]/35 dark:border-[#C49A65]/25"
          : "bg-[#FAF7F0] dark:bg-[#1B2A26] border-[#C49A65]/35 dark:border-[#C49A65]/25"
      }`}
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2.5 mb-2.5 flex-wrap">
          <span className="bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#D7D2C6] px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider">
            {data.disciplina || "Geral"}
          </span>
          {data.modelo_ia && (
            <span className="inline-flex items-center gap-1 bg-blue-50 dark:bg-blue-900/25 text-[#762F3D] dark:text-[#D4AD7A] px-2 py-1 rounded-md text-[10px] font-bold">
              <Bot size={11} /> {data.modelo_ia}
            </span>
          )}
          <span className="text-xs text-[#546862] dark:text-[#B6C2BC] flex items-center gap-1 font-medium">
            <Calendar size={13} /> {data.data || "Hoje"}
          </span>

          {isApproved && data.xp_ganho > 0 && (
            <span className="flex items-center gap-1 px-2.5 py-0.5 bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 rounded-full text-[10px] font-bold uppercase tracking-wider border border-amber-200 dark:border-amber-800">
              <Zap size={11} /> +{data.xp_ganho} XP
            </span>
          )}
        </div>

        <h3 className={`text-lg font-extrabold mb-2 leading-snug line-clamp-2 transition-colors ${
          isDraft
            ? "text-[#3B514A] dark:text-[#D7D2C6]"
            : "text-[#263C36] dark:text-[#F3EFE5] group-hover:text-[#762F3D] dark:group-hover:text-[#D4AD7A]"
        }`}>
          {data.titulo || "(Rascunho sem título)"}
        </h3>

        {data.producao_base && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              if (data.producao_base?.id) {
                navigate(`/dashboard/producao/${data.producao_base.id}`)
              }
            }}
            title={data.producao_base?.titulo ? `Abrir prática original: ${data.producao_base.titulo}` : "Baseado em Releitura"}
            className="inline-flex items-center gap-1.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/20 dark:hover:bg-blue-900/40 text-[#762F3D] dark:text-[#D4AD7A] px-2.5 py-1 rounded-md text-[11px] font-bold mb-2 border border-dashed border-[#C49A65]/45 dark:border-[#C49A65]/30 w-fit max-w-full transition-colors"
          >
            <LinkIcon size={11} className="shrink-0" />
            <span className="truncate">
              {data.producao_base?.titulo
                ? `Inspirada em: ${data.producao_base.titulo}`
                : "Baseado em Releitura"}
            </span>
          </button>
        )}

        {isRejected && rejectionMessage && (
          <div className="mt-2.5 bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800/50 p-3.5 rounded-xl flex flex-col gap-1">
            <div className="flex items-center gap-1.5 text-[11px] font-black text-red-600 dark:text-red-400 uppercase tracking-wider">
              <AlertCircle size={13} /> Sugestões da Revisão:
            </div>
            <p className="text-xs text-red-700 dark:text-red-300 italic line-clamp-3">"{rejectionMessage}"</p>
          </div>
        )}
      </div>

      <div className="flex flex-col justify-center items-start md:items-end gap-2.5 md:border-l border-[#C49A65]/25 dark:border-[#C49A65]/20 md:pl-5 min-w-[195px]">
        <div className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${config.bg} ${config.color} ${config.border}`}>
          {config.icon} {config.label}
        </div>
        {config.label === "Aguardando Revisão" && typeof data.aprovacoes_necessarias === "number" && (
          <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
            {data.total_aprovacoes || 0} de {data.aprovacoes_necessarias} aprovações
          </span>
        )}

        <div className="w-full mt-1 flex flex-col gap-2">
          {isRejected && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); navigate(`/dashboard/editar-producao/${data.id}`) }}
              className="w-full flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 text-white py-2 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition-colors"
            >
              <Wrench size={14} /> Editar e Reenviar
            </button>
          )}
          {isDraft && (
            <>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); navigate(`/dashboard/editar-producao/${data.id}`) }}
                className="w-full flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-900 dark:bg-slate-200 dark:hover:bg-white text-white dark:text-slate-900 py-2 px-4 rounded-xl text-xs font-bold transition-colors"
              >
                <Edit3 size={14} /> Continuar Editando
              </button>
              <button
                type="button"
                onClick={(e) => onDeleteDraft(e, data)}
                className="w-full flex items-center justify-center gap-1.5 bg-white hover:bg-red-50 dark:bg-slate-900 dark:hover:bg-red-900/20 border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-slate-500 hover:text-red-600 py-1.5 px-3 rounded-xl text-xs font-bold transition-colors"
              >
                <Trash2 size={13} /> Excluir Rascunho
              </button>
            </>
          )}
          {!isRejected && !isDraft && (
            <>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); navigate(`/dashboard/minha-producao/${data.id}`) }}
                className="w-full flex items-center justify-center gap-2 bg-slate-50 hover:bg-[#EAE4D6] dark:bg-[#223530] dark:hover:bg-slate-700 border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-[#3B514A] dark:text-[#D7D2C6] py-2 px-4 rounded-xl text-xs font-bold transition-colors"
              >
                <Eye size={15} /> Visualizar
              </button>
              <button
                type="button"
                onClick={handleDuplicate}
                className="w-full flex items-center justify-center gap-2 bg-white hover:bg-[#F3EFE5] dark:bg-[#141F1C] dark:hover:bg-slate-700 border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-[#3B514A] dark:text-[#D7D2C6] py-2 px-4 rounded-xl text-xs font-bold transition-colors hover:border-blue-300 dark:hover:border-blue-600"
              >
                <Copy size={14} /> Duplicar como Rascunho
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

const CardHistorico = ({ data, navigate }) => {
  const aprovou = data.meu_veredito && data.meu_veredito.toUpperCase().includes("APROVADO")
  const statusAtualKey = classifyStatus(data.status_atual)
  const statusBadge =
    statusAtualKey === "aprovado"
      ? { label: "Publicada na Comunidade", cls: "bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800" }
      : statusAtualKey === "ajustes"
        ? { label: "Em correção pelo autor", cls: "bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800" }
        : { label: "Ainda em revisão", cls: "bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800" }

  return (
    <div
      onClick={() => navigate(`/dashboard/producao/${data.id}`, { state: { fromHistory: true } })}
      className="group flex flex-col md:flex-row gap-5 p-5 md:p-6 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 cursor-pointer transition-all hover:shadow-md hover:-translate-y-0.5"
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2.5 mb-2.5 flex-wrap">
          <span className="bg-[#EAE4D6] dark:bg-[#223530] text-[#485E57] dark:text-[#C9C4B6] px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border border-[#C49A65]/40 dark:border-[#C49A65]/25">
            {data.disciplina}
          </span>
          {data.status_atual && (
            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${statusBadge.cls}`}>
              {statusBadge.label}
            </span>
          )}
          <span className="text-xs text-[#546862] dark:text-[#B6C2BC] font-medium">
            Revisado em: {data.data_revisao}
          </span>
        </div>
        <h3 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-2 leading-snug group-hover:text-[#762F3D] dark:group-hover:text-[#D4AD7A] transition-colors">
          {data.titulo}
        </h3>
        <div className="flex items-center gap-3 text-xs font-semibold text-[#546862] dark:text-[#B6C2BC] flex-wrap">
          <span className="inline-flex items-center gap-1.5">
            <User size={13} /> Autor: {data.autor_anonimo || "Anônimo"}
          </span>
          {data.modelo_ia && (
            <span className="inline-flex items-center gap-1">
              <Bot size={13} /> {data.modelo_ia}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-col justify-center items-start md:items-end gap-1 md:border-l border-[#C49A65]/25 dark:border-[#C49A65]/20 md:pl-5 min-w-[190px]">
        <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
          Seu Parecer
        </span>
        <div className={`flex items-center gap-1.5 text-sm font-black mb-2.5 ${aprovou ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
          {aprovou ? <CheckCircle2 size={17} /> : <XCircle size={17} />} {aprovou ? "FAVORÁVEL" : "DESFAVORÁVEL"}
        </div>
        <button
          type="button"
          className="w-full flex items-center justify-center gap-2 bg-slate-50 hover:bg-[#EAE4D6] dark:bg-[#223530] dark:hover:bg-slate-700 border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-[#3B514A] dark:text-[#D7D2C6] py-2 px-4 rounded-xl text-xs font-bold transition-colors"
        >
          <Eye size={15} /> Ver Detalhes
        </button>
      </div>
    </div>
  )
}

export default MinhasProducoes
