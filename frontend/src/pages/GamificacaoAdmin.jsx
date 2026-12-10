import React, { useState, useEffect, useMemo, useCallback } from "react"
import { useNavigate } from "react-router-dom"
import api from "../services/api"
import { Alert } from "../utils/alerts"
import BadgeEmblem from "../components/BadgeEmblem"
import {
  BADGE_SHAPES,
  BADGE_SYMBOLS,
  BADGE_THEMES,
  encodeBadgeIcon,
  parseBadgeIcon,
} from "../utils/badgeEmblems"
import {
  ArrowLeft,
  Trophy,
  History,
  Plus,
  TrendingUp,
  Award,
  User,
  Trash2,
  ShieldCheck,
  Loader2,
  Pencil,
  Sparkles,
  Zap,
  Search,
  X,
  Save,
  Users,
  ArrowUp,
  ArrowDown,
  ArrowLeftRight,
  RotateCcw,
  UserMinus,
  UserPlus,
  EyeOff,
  Crown,
  BookOpen,
  MessageSquare,
  Star,
} from "lucide-react"

const RANKING_TABS = [
  { id: "xp", label: "Mestres em XP", icon: Star, unit: "XP" },
  { id: "autores", label: "Top Autores", icon: BookOpen, unit: "prática(s)" },
  { id: "revisores", label: "Top Revisores", icon: ShieldCheck, unit: "revisão(ões)" },
  { id: "forum", label: "Vozes do Fórum", icon: MessageSquare, unit: "contrib." },
]

const PRESETS_MEDALHAS = [
  {
    nome: "Pioneiro(a) em IA",
    descricao: "Publicou práticas inovadoras usando Inteligência Artificial em sala de aula.",
    symbol: "cerebro_ia",
    theme: "safira",
    shape: "hex",
    xp_bonus: 100,
  },
  {
    nome: "Revisor(a) Exemplar",
    descricao: "Contribuiu com pareceres construtivos e detalhados na Revisão Duplo-Cego.",
    symbol: "escudo",
    theme: "esmeralda",
    shape: "escudo",
    xp_bonus: 75,
  },
  {
    nome: "Mentor(a) BNCC",
    descricao: "Destaque no alinhamento de atividades às habilidades oficiais da BNCC.",
    symbol: "coruja",
    theme: "ouro",
    shape: "circulo",
    xp_bonus: 80,
  },
  {
    nome: "Estrela do Fórum",
    descricao: "Engajamento inspirador tirando dúvidas e apoiando colegas na comunidade.",
    symbol: "estrela",
    theme: "ametista",
    shape: "circulo",
    xp_bonus: 60,
  },
]

const INITIAL_STUDIO = {
  nome: "",
  descricao: "",
  xp_bonus: 50,
  symbol: "trofeu",
  theme: "ouro",
  shape: "circulo",
}

export default function GamificacaoAdmin() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isAssigning, setIsAssigning] = useState(false)
  const [isGrantingXp, setIsGrantingXp] = useState(false)

  const [dados, setDados] = useState({
    conquistas_disponiveis: [],
    auditoria_xp: [],
    total_medalhas_concedidas: 0,
  })
  const [usuarios, setUsuarios] = useState([])

  // Estúdio de Medalhas (Criar / Editar em Modal)
  const [studioOpen, setStudioOpen] = useState(false)
  const [editingBadge, setEditingBadge] = useState(null)
  const [studio, setStudio] = useState(INITIAL_STUDIO)

  // Painel de Concessão (Medalha ou XP Manual)
  const [grantTab, setGrantTab] = useState("medalha")
  const [atribuicao, setAtribuicao] = useState({ usuario_id: "", conquista_id: "" })
  const [bonusXp, setBonusXp] = useState({ usuario_id: "", quantidade: 50, motivo: "" })

  // Busca na auditoria de XP
  const [buscaLog, setBuscaLog] = useState("")

  // Curadoria do Ranking (Hall da Fama)
  const [rankingAdmin, setRankingAdmin] = useState({
    categorias: {},
    candidatos: [],
  })
  const [rankingTab, setRankingTab] = useState("xp")
  const [rankingBusy, setRankingBusy] = useState(false)
  const [swapTargetId, setSwapTargetId] = useState(null)
  const [swapNewUserId, setSwapNewUserId] = useState("")
  const [addRankingUserId, setAddRankingUserId] = useState("")

  const fetchRankingAdmin = useCallback(async () => {
    try {
      const response = await api.get("api/admin/ranking/")
      setRankingAdmin({
        categorias: response.data?.categorias || {},
        candidatos: response.data?.candidatos || [],
      })
    } catch {
      /* silencioso se tabela ainda não migrada */
    }
  }, [])

  const runRankingAction = async (payload) => {
    setRankingBusy(true)
    try {
      const response = await api.post("api/admin/ranking/action/", {
        categoria: rankingTab,
        ...payload,
      })
      setRankingAdmin({
        categorias: response.data?.categorias || {},
        candidatos: response.data?.candidatos || [],
      })
      Alert.toast(response.data?.mensagem || "Ranking atualizado!", "success")
      setSwapTargetId(null)
      setSwapNewUserId("")
      setAddRankingUserId("")
    } catch (err) {
      Alert.erro("Erro", err.response?.data?.erro || "Não foi possível atualizar o ranking.")
    } finally {
      setRankingBusy(false)
    }
  }

  const handleConfirmSwap = (oldUserId) => {
    if (!swapNewUserId) {
      Alert.aviso("Selecione um docente", "Escolha quem vai ocupar esta posição no Ranking.")
      return
    }
    runRankingAction({
      acao: "trocar",
      old_user_id: oldUserId,
      new_user_id: Number(swapNewUserId),
    })
  }

  const handleRemoveFromRanking = async (item, todasCategorias = false) => {
    const escopo = todasCategorias ? "de TODAS as abas do Ranking" : "desta aba do Ranking"
    const ok = await Alert.confirmar(
      "Remover do Ranking?",
      `Deseja ocultar "${item.nome}" ${escopo}? Você poderá restaurar depois sem perder XP ou produções.`,
      "Sim, remover",
    )
    if (!ok) return
    runRankingAction({
      acao: "remover",
      user_id: item.id,
      todas_categorias: todasCategorias,
    })
  }

  const handleResetRanking = async () => {
    const ok = await Alert.confirmar(
      "Voltar ao Ranking Automático?",
      "Isso desfaz as trocas manuais e restaura os docentes ocultos desta aba para o cálculo automático padrão.",
      "Restaurar automático",
    )
    if (!ok) return
    runRankingAction({ acao: "resetar", limpar_ocultos: true })
  }

  const fetchDados = useCallback(async () => {
    try {
      const response = await api.get("api/admin/gamificacao/")
      setDados(response.data)
    } catch {
      Alert.erro("Erro", "Não foi possível carregar os dados de gamificação.")
    } finally {
      setLoading(false)
    }
  }, [])

  const fetchUsuarios = useCallback(async () => {
    try {
      const response = await api.get("api/admin/users/")
      setUsuarios((response.data || []).filter((u) => !u.is_superuser && !u.in_deletion_limbo))
    } catch {
      /* silencioso */
    }
  }, [])

  useEffect(() => {
    fetchDados()
    fetchUsuarios()
    fetchRankingAdmin()
  }, [fetchDados, fetchUsuarios, fetchRankingAdmin])

  const openCreateStudio = () => {
    setEditingBadge(null)
    setStudio(INITIAL_STUDIO)
    setStudioOpen(true)
  }

  const openEditStudio = (badge) => {
    const parsed = parseBadgeIcon(badge.icone)
    setEditingBadge(badge)
    setStudio({
      nome: badge.nome || "",
      descricao: badge.descricao || "",
      xp_bonus: badge.xp_bonus ?? 50,
      symbol: parsed.symbol,
      theme: parsed.theme,
      shape: parsed.shape,
    })
    setStudioOpen(true)
  }

  const encodedStudioIcon = encodeBadgeIcon(studio.symbol, studio.theme, studio.shape)

  const handleSaveBadge = async (e) => {
    e.preventDefault()
    if (!studio.nome.trim() || !studio.descricao.trim()) {
      Alert.aviso("Campos obrigatórios", "Informe o nome e a descrição da medalha.")
      return
    }
    setIsSubmitting(true)
    const payload = {
      nome: studio.nome.trim(),
      descricao: studio.descricao.trim(),
      xp_bonus: Number(studio.xp_bonus) || 0,
      icone: encodedStudioIcon,
    }
    try {
      if (editingBadge) {
        await api.put(`api/admin/gamificacao/${editingBadge.id}/update/`, payload)
        Alert.toast("Medalha atualizada com sucesso!", "success")
      } else {
        await api.post("api/admin/gamificacao/", payload)
        Alert.toast("Nova medalha 3D criada!", "success")
      }
      setStudioOpen(false)
      fetchDados()
    } catch (err) {
      Alert.erro("Erro", err.response?.data?.erro || "Não foi possível salvar a medalha.")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDeleteBadge = async (badge) => {
    const ok = await Alert.confirmarExclusao(
      "Excluir medalha?",
      `Deseja remover "${badge.nome}" do sistema?`,
    )
    if (!ok) return
    try {
      await api.delete(`api/admin/gamificacao/${badge.id}/delete/`)
      Alert.toast("Medalha excluída.", "success")
      fetchDados()
    } catch {
      Alert.erro("Erro", "Não foi possível excluir a medalha.")
    }
  }

  const handleAtribuirBadge = async (e) => {
    e.preventDefault()
    if (!atribuicao.usuario_id || !atribuicao.conquista_id) {
      Alert.aviso("Atenção", "Selecione o docente e a medalha.")
      return
    }
    setIsAssigning(true)
    try {
      await api.post("api/admin/gamificacao/atribuir/", atribuicao)
      Alert.toast("Medalha concedida e XP creditado!", "success")
      fetchDados()
      setAtribuicao({ usuario_id: "", conquista_id: "" })
    } catch (err) {
      Alert.erro("Ops!", err.response?.data?.erro || "Não foi possível atribuir a medalha.")
    } finally {
      setIsAssigning(false)
    }
  }

  const handleBonusXp = async (e) => {
    e.preventDefault()
    if (!bonusXp.usuario_id || !bonusXp.motivo.trim()) {
      Alert.aviso("Atenção", "Selecione o docente e informe o motivo.")
      return
    }
    setIsGrantingXp(true)
    try {
      const res = await api.post("api/admin/gamificacao/bonus-xp/", {
        usuario_id: bonusXp.usuario_id,
        quantidade: Number(bonusXp.quantidade) || 0,
        motivo: bonusXp.motivo.trim(),
      })
      Alert.toast(res.data?.mensagem || "XP concedido!", "success")
      fetchDados()
      setBonusXp({ usuario_id: "", quantidade: 50, motivo: "" })
    } catch (err) {
      Alert.erro("Erro", err.response?.data?.erro || "Não foi possível conceder XP.")
    } finally {
      setIsGrantingXp(false)
    }
  }

  const selectedAssignBadge = useMemo(
    () =>
      dados.conquistas_disponiveis.find(
        (c) => String(c.id) === String(atribuicao.conquista_id),
      ) || null,
    [dados.conquistas_disponiveis, atribuicao.conquista_id],
  )

  const auditoriaFiltrada = useMemo(() => {
    const q = buscaLog.trim().toLowerCase()
    if (!q) return dados.auditoria_xp || []
    return (dados.auditoria_xp || []).filter(
      (log) =>
        (log.usuario || "").toLowerCase().includes(q) ||
        (log.descricao || "").toLowerCase().includes(q) ||
        (log.disciplina || "").toLowerCase().includes(q),
    )
  }, [dados.auditoria_xp, buscaLog])

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] flex flex-col items-center justify-center gap-3">
        <Loader2 className="animate-spin text-amber-500" size={32} />
        <p className="text-[#546862] dark:text-[#B6C2BC] font-bold text-sm">
          Carregando Estúdio de Gamificação...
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
      <div className="max-w-[1320px] mx-auto">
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

            <button
              type="button"
              onClick={openCreateStudio}
              className="inline-flex items-center gap-2 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white px-5 py-2.5 rounded-xl font-extrabold text-xs md:text-sm border-none cursor-pointer shadow-md shadow-amber-500/25"
            >
              <Plus size={18} /> Criar Nova Medalha 3D
            </button>
          </div>

          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center shrink-0 border border-amber-200 dark:border-amber-800/50">
              <Trophy size={28} className="text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <h1 className="font-editorial text-2xl md:text-3xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight m-0">
                Estúdio de Medalhas &amp; Gamificação
              </h1>
              <p className="text-sm text-[#546862] dark:text-[#B6C2BC] mt-1 mb-0">
                Crie medalhas 3D personalizadas, reconheça docentes e acompanhe o extrato de XP da rede.
              </p>
            </div>
          </div>
        </header>

        {/* KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-7">
          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-5 rounded-2xl shadow-xs flex items-center gap-4">
            <div className="bg-amber-50 dark:bg-amber-900/30 p-3 rounded-xl text-amber-500">
              <Trophy size={22} />
            </div>
            <div>
              <p className="text-[11px] font-extrabold text-slate-400 uppercase tracking-widest m-0">
                Medalhas Criadas
              </p>
              <h3 className="text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] m-0">
                {dados.conquistas_disponiveis.length}
              </h3>
            </div>
          </div>

          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-5 rounded-2xl shadow-xs flex items-center gap-4">
            <div className="bg-blue-50 dark:bg-blue-900/30 p-3 rounded-xl text-[#762F3D] dark:text-[#D4AD7A]">
              <Award size={22} />
            </div>
            <div>
              <p className="text-[11px] font-extrabold text-slate-400 uppercase tracking-widest m-0">
                Medalhas Concedidas
              </p>
              <h3 className="text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] m-0">
                {dados.total_medalhas_concedidas ?? 0}
              </h3>
            </div>
          </div>

          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-5 rounded-2xl shadow-xs flex items-center gap-4">
            <div className="bg-emerald-50 dark:bg-emerald-900/30 p-3 rounded-xl text-emerald-600 dark:text-emerald-400">
              <TrendingUp size={22} />
            </div>
            <div>
              <p className="text-[11px] font-extrabold text-slate-400 uppercase tracking-widest m-0">
                Movimentações de XP
              </p>
              <h3 className="text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] m-0">
                {dados.auditoria_xp.length}
              </h3>
            </div>
          </div>
        </div>

        {/* GERENCIAR RANKING (HALL DA FAMA) */}
        {(() => {
          const catData = rankingAdmin.categorias?.[rankingTab] || {
            modo: "automatico",
            itens: [],
            ocultos: [],
          }
          const tabMeta = RANKING_TABS.find((t) => t.id === rankingTab) || RANKING_TABS[0]
          const itensAtuais = catData.itens || []
          const ocultosAtuais = catData.ocultos || []
          const idsNoTop = new Set(itensAtuais.map((i) => i.id))
          const candidatosFora = (rankingAdmin.candidatos || []).filter((c) => !idsNoTop.has(c.id))
          const isManual = catData.modo === "manual"

          return (
            <section className="bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl shadow-xs border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-6 mb-7">
              <div className="flex flex-wrap items-start justify-between gap-4 mb-5 pb-4 border-b border-[#C49A65]/25 dark:border-[#C49A65]/20">
                <div>
                  <h2 className="text-lg font-black text-[#263C36] dark:text-[#F3EFE5] m-0 flex items-center gap-2">
                    <Crown size={19} className="text-amber-500" /> Gerenciar Ranking (Hall da Fama)
                  </h2>
                  <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-0.5 mb-0">
                    Remova pessoas do pódio, troque posições por outros docentes ou restaure o modo automático a qualquer momento.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-black uppercase tracking-wider ${
                      isManual
                        ? "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-700"
                        : "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                    }`}
                  >
                    {isManual ? "Curadoria Manual" : "Ranking Automático"}
                  </span>

                  {(isManual || ocultosAtuais.length > 0) && (
                    <button
                      type="button"
                      disabled={rankingBusy}
                      onClick={handleResetRanking}
                      className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#3B514A] dark:text-[#EAE4D6] bg-[#EAE4D6] dark:bg-[#223530] hover:bg-[#DFD7C5] dark:hover:bg-[#2A403A] px-3 py-1.5 rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw size={13} /> Voltar ao Automático
                    </button>
                  )}
                </div>
              </div>

              {/* Abas das 4 categorias */}
              <div className="flex flex-wrap gap-2 mb-5">
                {RANKING_TABS.map((tab) => {
                  const Icon = tab.icon
                  const info = rankingAdmin.categorias?.[tab.id]
                  const active = rankingTab === tab.id
                  const customizado = info?.modo === "manual" || (info?.ocultos?.length || 0) > 0
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setRankingTab(tab.id)
                        setSwapTargetId(null)
                        setSwapNewUserId("")
                      }}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-all border ${
                        active
                          ? "bg-[#762F3D] text-white border-[#762F3D] shadow-xs"
                          : "bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 text-[#485E57] dark:text-[#C9C4B6] border-[#C49A65]/40 dark:border-[#C49A65]/25 hover:border-[#762F3D]/50"
                      }`}
                    >
                      <Icon size={14} />
                      {tab.label}
                      {customizado && (
                        <span
                          className={`w-2 h-2 rounded-full ${active ? "bg-amber-300" : "bg-amber-500"}`}
                          title="Possui curadoria manual ou ocultos"
                        />
                      )}
                    </button>
                  )
                })}
              </div>

              {/* Lista atual do Top 10 */}
              {itensAtuais.length === 0 ? (
                <div className="text-center py-8 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl mb-4">
                  <p className="text-sm font-bold text-[#546862] dark:text-[#B6C2BC] m-0">
                    Nenhum docente listado nesta aba no momento. Adicione alguém abaixo ou restaure o modo automático.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 mb-5">
                  {itensAtuais.map((item, idx) => {
                    const isSwapping = swapTargetId === item.id
                    const medalColor =
                      idx === 0
                        ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-700"
                        : idx === 1
                          ? "bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-700 dark:text-slate-200 dark:border-slate-600"
                          : idx === 2
                            ? "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-900/40 dark:text-orange-300 dark:border-orange-700"
                            : "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"

                    return (
                      <div
                        key={item.id}
                        className="rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-3.5 transition-all"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span
                              className={`w-9 h-9 rounded-xl border font-black text-xs flex items-center justify-center shrink-0 ${medalColor}`}
                            >
                              {idx + 1}º
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-black text-sm text-[#263C36] dark:text-[#F3EFE5] truncate">
                                  {item.nome}
                                </span>
                                {item.is_superuser && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300">
                                    Admin
                                  </span>
                                )}
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-blue-50 dark:bg-blue-900/30 text-[#762F3D] dark:text-blue-300">
                                  {item.score} {tabMeta.unit}
                                </span>
                              </div>
                              <p className="text-[11px] text-[#546862] dark:text-[#B6C2BC] m-0 truncate">
                                {item.disciplina}
                                {item.escola ? ` • ${item.escola}` : ""} • @{item.username}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={rankingBusy || idx === 0}
                              title="Subir posição"
                              onClick={() =>
                                runRankingAction({ acao: "mover", user_id: item.id, direcao: "up" })
                              }
                              className="p-2 rounded-lg bg-white dark:bg-slate-800 text-[#485E57] dark:text-[#C9C4B6] border border-[#C49A65]/40 dark:border-[#C49A65]/25 cursor-pointer hover:text-[#762F3D] disabled:opacity-35 disabled:cursor-not-allowed"
                            >
                              <ArrowUp size={14} />
                            </button>
                            <button
                              type="button"
                              disabled={rankingBusy || idx === itensAtuais.length - 1}
                              title="Descer posição"
                              onClick={() =>
                                runRankingAction({ acao: "mover", user_id: item.id, direcao: "down" })
                              }
                              className="p-2 rounded-lg bg-white dark:bg-slate-800 text-[#485E57] dark:text-[#C9C4B6] border border-[#C49A65]/40 dark:border-[#C49A65]/25 cursor-pointer hover:text-[#762F3D] disabled:opacity-35 disabled:cursor-not-allowed"
                            >
                              <ArrowDown size={14} />
                            </button>
                            <button
                              type="button"
                              disabled={rankingBusy}
                              onClick={() => {
                                setSwapTargetId(isSwapping ? null : item.id)
                                setSwapNewUserId("")
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-extrabold border cursor-pointer transition-all ${
                                isSwapping
                                  ? "bg-[#762F3D] text-white border-[#762F3D]"
                                  : "bg-white dark:bg-slate-800 text-[#762F3D] dark:text-[#D4AD7A] border-blue-200 dark:border-blue-800 hover:bg-blue-50"
                              }`}
                            >
                              <ArrowLeftRight size={13} /> Trocar
                            </button>
                            <button
                              type="button"
                              disabled={rankingBusy}
                              title="Remover apenas desta aba"
                              onClick={() => handleRemoveFromRanking(item, false)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-extrabold bg-white dark:bg-slate-800 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800/60 cursor-pointer hover:bg-red-50"
                            >
                              <UserMinus size={13} /> Remover
                            </button>
                            <button
                              type="button"
                              disabled={rankingBusy}
                              title="Ocultar de todas as 4 abas do Ranking"
                              onClick={() => handleRemoveFromRanking(item, true)}
                              className="p-2 rounded-lg bg-white dark:bg-slate-800 text-[#546862] dark:text-[#B6C2BC] border border-[#C49A65]/40 dark:border-[#C49A65]/25 cursor-pointer hover:text-red-600 hover:border-red-300"
                            >
                              <EyeOff size={14} />
                            </button>
                          </div>
                        </div>

                        {/* Painel inline de troca de docente */}
                        {isSwapping && (
                          <div className="mt-3 pt-3 border-t border-[#C49A65]/40 dark:border-[#C49A65]/25 flex flex-wrap items-center gap-2">
                            <select
                              value={swapNewUserId}
                              onChange={(e) => setSwapNewUserId(e.target.value)}
                              className={`${inputClass} flex-1 min-w-[220px] cursor-pointer`}
                            >
                              <option value="">
                                Escolha quem vai entrar no lugar de {item.nome}...
                              </option>
                              {(rankingAdmin.candidatos || [])
                                .filter((c) => c.id !== item.id)
                                .map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.nome} ({c.disciplina}) — {c.pontos} XP
                                    {idsNoTop.has(c.id) ? " [trocar posição]" : ""}
                                  </option>
                                ))}
                            </select>
                            <button
                              type="button"
                              disabled={rankingBusy || !swapNewUserId}
                              onClick={() => handleConfirmSwap(item.id)}
                              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#762F3D] hover:bg-[#5E232F] text-white text-xs font-extrabold border-none cursor-pointer disabled:opacity-50"
                            >
                              <Save size={14} /> Confirmar Troca
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSwapTargetId(null)
                                setSwapNewUserId("")
                              }}
                              className="px-3 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-[#3B514A] dark:text-[#EAE4D6] text-xs font-bold border-none cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Adicionar docente ao Top 10 (quando houver vaga) */}
              {itensAtuais.length < 10 && candidatosFora.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 p-3.5 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/70 dark:border-blue-900/50 mb-4">
                  <select
                    value={addRankingUserId}
                    onChange={(e) => setAddRankingUserId(e.target.value)}
                    className={`${inputClass} flex-1 min-w-[220px] cursor-pointer`}
                  >
                    <option value="">Adicionar docente ao Top 10 desta aba...</option>
                    {candidatosFora.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome} ({c.disciplina}) — {c.pontos} XP
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={rankingBusy || !addRankingUserId}
                    onClick={() =>
                      runRankingAction({ acao: "adicionar", user_id: Number(addRankingUserId) })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold border-none cursor-pointer disabled:opacity-50"
                  >
                    <UserPlus size={14} /> Adicionar ao Ranking
                  </button>
                </div>
              )}

              {/* Docentes removidos / ocultos (com restauração em 1 clique) */}
              {ocultosAtuais.length > 0 && (
                <div className="p-3.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 border border-[#C49A65]/40 dark:border-[#C49A65]/25">
                  <p className="text-[11px] font-black text-[#546862] dark:text-[#B6C2BC] uppercase tracking-wider mb-2.5 flex items-center gap-1.5 mt-0">
                    <EyeOff size={13} /> Ocultos desta aba ({ocultosAtuais.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {ocultosAtuais.map((oc) => (
                      <span
                        key={oc.id}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-xs font-bold text-[#3B514A] dark:text-[#EAE4D6]"
                      >
                        <span>{oc.nome}</span>
                        <button
                          type="button"
                          disabled={rankingBusy}
                          onClick={() =>
                            runRankingAction({
                              acao: "restaurar",
                              user_id: oc.id,
                              todas_categorias: false,
                            })
                          }
                          className="text-[11px] font-black text-[#762F3D] dark:text-[#D4AD7A] hover:underline bg-transparent border-none cursor-pointer p-0"
                        >
                          Restaurar
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )
        })()}

        {/* VITRINE DE MEDALHAS ATIVAS */}
        <section className="bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl shadow-xs border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-6 mb-7">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-4 border-b border-[#C49A65]/25 dark:border-[#C49A65]/20">
            <div>
              <h2 className="text-lg font-black text-[#263C36] dark:text-[#F3EFE5] m-0 flex items-center gap-2">
                <Sparkles size={19} className="text-amber-500" /> Vitrine de Medalhas 3D
              </h2>
              <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-0.5 mb-0">
                Exatamente como aparecem no perfil dos docentes conquistadores.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateStudio}
              className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#762F3D] dark:text-[#D4AD7A] bg-blue-50 dark:bg-blue-900/30 px-3.5 py-2 rounded-xl border border-blue-200 dark:border-blue-800 cursor-pointer hover:bg-blue-100"
            >
              <Plus size={14} /> Nova Medalha
            </button>
          </div>

          {dados.conquistas_disponiveis.length === 0 ? (
            <div className="text-center py-12 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
              <p className="text-sm font-bold text-slate-500 mb-3">
                Nenhuma medalha cadastrada ainda.
              </p>
              <button
                type="button"
                onClick={openCreateStudio}
                className="px-4 py-2 rounded-xl bg-[#762F3D] text-white text-xs font-bold border-none cursor-pointer"
              >
                Criar primeira medalha
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {dados.conquistas_disponiveis.map((c) => (
                <div
                  key={c.id}
                  className="group flex items-start gap-4 p-4 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-[#C49A65]/35 dark:border-[#C49A65]/25 hover:border-amber-300 dark:hover:border-amber-700 transition-all"
                >
                  <BadgeEmblem icone={c.icone} size={58} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-black text-[#263C36] dark:text-[#F3EFE5] text-sm leading-snug m-0 truncate">
                        {c.nome}
                      </h3>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          title="Editar medalha"
                          onClick={() => openEditStudio(c)}
                          className="p-1.5 rounded-lg bg-white dark:bg-slate-800 text-[#485E57] dark:text-[#C9C4B6] border border-[#C49A65]/40 dark:border-[#C49A65]/25 cursor-pointer hover:text-[#762F3D]"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          title="Excluir medalha"
                          onClick={() => handleDeleteBadge(c)}
                          className="p-1.5 rounded-lg bg-white dark:bg-slate-800 text-red-500 border border-[#C49A65]/40 dark:border-[#C49A65]/25 cursor-pointer hover:bg-red-50"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-1 mb-2.5 line-clamp-2">
                      {c.descricao}
                    </p>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300">
                        <Zap size={11} /> +{c.xp_bonus} XP
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-200/70 dark:bg-slate-700 text-[#485E57] dark:text-[#C9C4B6]">
                        <Users size={11} /> {c.total_concedidas || 0} docente(s)
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* PAINEL DE CONCESSÃO + AUDITORIA DE XP */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Conceder Medalha ou XP Bônus */}
          <section className="lg:col-span-5 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl shadow-xs border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-6">
            <div className="flex gap-2 p-1 bg-[#EAE4D6] dark:bg-[#223530] rounded-xl mb-5">
              <button
                type="button"
                onClick={() => setGrantTab("medalha")}
                className={`flex-1 py-2 rounded-lg text-xs font-extrabold border-none cursor-pointer transition-all inline-flex items-center justify-center gap-1.5 ${
                  grantTab === "medalha"
                    ? "bg-[#FAF7F0] dark:bg-[#1B2A26] text-amber-600 dark:text-amber-400 shadow-xs"
                    : "bg-transparent text-slate-500"
                }`}
              >
                <ShieldCheck size={15} /> Conceder Medalha
              </button>
              <button
                type="button"
                onClick={() => setGrantTab("xp")}
                className={`flex-1 py-2 rounded-lg text-xs font-extrabold border-none cursor-pointer transition-all inline-flex items-center justify-center gap-1.5 ${
                  grantTab === "xp"
                    ? "bg-[#FAF7F0] dark:bg-[#1B2A26] text-[#762F3D] dark:text-[#D4AD7A] shadow-xs"
                    : "bg-transparent text-slate-500"
                }`}
              >
                <Zap size={15} /> XP Bônus Manual
              </button>
            </div>

            {grantTab === "medalha" ? (
              <form onSubmit={handleAtribuirBadge} className="space-y-4">
                <div>
                  <label className={labelClass}>Professor(a)</label>
                  <select
                    value={atribuicao.usuario_id}
                    onChange={(e) =>
                      setAtribuicao({ ...atribuicao, usuario_id: e.target.value })
                    }
                    required
                    className={`${inputClass} cursor-pointer`}
                  >
                    <option value="">Selecione o docente...</option>
                    {usuarios.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nome} ({u.disciplina})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelClass}>Medalha</label>
                  <select
                    value={atribuicao.conquista_id}
                    onChange={(e) =>
                      setAtribuicao({ ...atribuicao, conquista_id: e.target.value })
                    }
                    required
                    className={`${inputClass} cursor-pointer`}
                  >
                    <option value="">Selecione a medalha...</option>
                    {dados.conquistas_disponiveis.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome} (+{c.xp_bonus} XP)
                      </option>
                    ))}
                  </select>
                </div>

                {selectedAssignBadge && (
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-amber-50/70 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50">
                    <BadgeEmblem icone={selectedAssignBadge.icone} size={46} />
                    <div className="min-w-0">
                      <p className="text-xs font-black text-[#263C36] dark:text-[#F3EFE5] m-0 truncate">
                        {selectedAssignBadge.nome}
                      </p>
                      <p className="text-[11px] text-amber-800 dark:text-amber-300 m-0">
                        Credita automaticamente +{selectedAssignBadge.xp_bonus} XP
                      </p>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isAssigning}
                  className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-sm border-none cursor-pointer shadow-md shadow-amber-500/20 inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {isAssigning ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Award size={16} />
                  )}
                  Conceder Medalha
                </button>
              </form>
            ) : (
              <form onSubmit={handleBonusXp} className="space-y-4">
                <div>
                  <label className={labelClass}>Professor(a)</label>
                  <select
                    value={bonusXp.usuario_id}
                    onChange={(e) =>
                      setBonusXp({ ...bonusXp, usuario_id: e.target.value })
                    }
                    required
                    className={`${inputClass} cursor-pointer`}
                  >
                    <option value="">Selecione o docente...</option>
                    {usuarios.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nome} ({u.pontos} XP)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelClass}>Quantidade de XP (1 a 2000)</label>
                  <input
                    type="number"
                    min={1}
                    max={2000}
                    value={bonusXp.quantidade}
                    onChange={(e) =>
                      setBonusXp({ ...bonusXp, quantidade: e.target.value })
                    }
                    required
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>Justificativa (Fica registrada na Auditoria)</label>
                  <input
                    type="text"
                    value={bonusXp.motivo}
                    onChange={(e) =>
                      setBonusXp({ ...bonusXp, motivo: e.target.value })
                    }
                    required
                    placeholder="Ex: Participação na oficina presencial UnB"
                    className={inputClass}
                  />
                </div>

                <button
                  type="submit"
                  disabled={isGrantingXp}
                  className="w-full py-3 rounded-xl bg-[#762F3D] hover:bg-[#5E232F] text-white font-extrabold text-sm border-none cursor-pointer shadow-md shadow-blue-500/20 inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {isGrantingXp ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Zap size={16} />
                  )}
                  Creditar XP Bônus
                </button>
              </form>
            )}
          </section>

          {/* Auditoria de XP */}
          <section className="lg:col-span-7 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl shadow-xs border border-[#C49A65]/35 dark:border-[#C49A65]/25 overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 border-b border-[#C49A65]/25 dark:border-[#C49A65]/20">
              <div className="flex items-center gap-2">
                <History size={19} className="text-[#762F3D] dark:text-[#D4AD7A]" />
                <h2 className="text-base font-black text-[#263C36] dark:text-[#F3EFE5] m-0">
                  Auditoria de XP (Últimas 50)
                </h2>
              </div>
              <div className="relative w-full sm:w-60">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={buscaLog}
                  onChange={(e) => setBuscaLog(e.target.value)}
                  placeholder="Filtrar docente ou ação..."
                  className="w-full bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-xl pl-8 pr-3 py-1.5 text-xs outline-none dark:text-white"
                />
              </div>
            </div>

            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-[#F3EFE5] dark:bg-[#141F1C]/90">
                  <tr className="border-b border-[#C49A65]/35 dark:border-[#C49A65]/25 text-[10px] font-black text-slate-500 uppercase tracking-wider">
                    <th className="p-3.5">Docente</th>
                    <th className="p-3.5">Ação</th>
                    <th className="p-3.5 text-right">XP</th>
                    <th className="p-3.5 text-right">Data</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#C49A65]/25 dark:divide-[#C49A65]/20 text-xs">
                  {auditoriaFiltrada.map((log, i) => (
                    <tr
                      key={log.id || i}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td className="p-3.5 font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <User size={13} className="text-slate-400" /> {log.usuario}
                        </span>
                      </td>
                      <td className="p-3.5 text-slate-600 dark:text-slate-400">
                        {log.descricao}
                      </td>
                      <td className="p-3.5 text-right font-black text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        +{log.quantidade}
                      </td>
                      <td className="p-3.5 text-right text-slate-400 whitespace-nowrap">
                        {log.data}
                      </td>
                    </tr>
                  ))}
                  {auditoriaFiltrada.length === 0 && (
                    <tr>
                      <td colSpan="4" className="p-10 text-center text-slate-400">
                        Nenhuma movimentação encontrada.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      {/* ================================================================= */}
      {/* MODAL ESTÚDIO DE CRIAÇÃO / EDIÇÃO DE MEDALHA 3D                   */}
      {/* ================================================================= */}
      {studioOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setStudioOpen(false)}
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[92vh] bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 bg-gradient-to-r from-[#0F172A] to-[#1E3A8A] text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-black text-base">
                <Sparkles size={18} className="text-amber-300" />
                {editingBadge
                  ? `Editar Medalha: ${editingBadge.nome}`
                  : "Estúdio de Criação de Medalha 3D"}
              </div>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setStudioOpen(false)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white border-none cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form
              onSubmit={handleSaveBadge}
              className="p-6 overflow-y-auto flex-1 space-y-6"
            >
              {/* Modelos prontos (só na criação) */}
              {!editingBadge && (
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block mb-2">
                    Modelos prontos (clique para preencher)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {PRESETS_MEDALHAS.map((preset) => (
                      <button
                        key={preset.nome}
                        type="button"
                        onClick={() => setStudio(preset)}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold bg-[#F3EFE5] dark:bg-[#141F1C] text-[#3B514A] dark:text-[#EAE4D6] border border-[#C49A65]/40 dark:border-[#C49A65]/25 hover:border-amber-400 cursor-pointer"
                      >
                        <BadgeEmblem
                          icone={encodeBadgeIcon(preset.symbol, preset.theme, preset.shape)}
                          size={22}
                        />
                        {preset.nome}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                {/* Preview 3D ao vivo */}
                <div className="md:col-span-5 bg-gradient-to-b from-slate-900 to-[#1E3A8A] rounded-2xl p-6 text-center text-white flex flex-col items-center justify-center border border-slate-700 shadow-inner">
                  <span className="text-[10px] font-black uppercase tracking-widest text-sky-300 mb-4">
                    Preview ao Vivo
                  </span>
                  <div className="p-3 rounded-full bg-white/10 backdrop-blur-sm mb-4">
                    <BadgeEmblem icone={encodedStudioIcon} size={108} />
                  </div>
                  <h3 className="text-lg font-black text-white m-0 leading-snug">
                    {studio.nome.trim() || "Nome da Medalha"}
                  </h3>
                  <p className="text-xs text-blue-100/80 mt-1.5 mb-3 max-w-[220px]">
                    {studio.descricao.trim() || "A descrição da conquista aparecerá aqui."}
                  </p>
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black">
                    <Zap size={12} /> +{Number(studio.xp_bonus) || 0} XP Bônus
                  </span>
                </div>

                {/* Campos + Customização Visual */}
                <div className="md:col-span-7 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className={labelClass}>Nome da Medalha *</label>
                      <input
                        type="text"
                        value={studio.nome}
                        onChange={(e) =>
                          setStudio({ ...studio, nome: e.target.value })
                        }
                        required
                        placeholder="Ex: Curador Mestre"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>XP Bônus</label>
                      <input
                        type="number"
                        min={0}
                        max={5000}
                        value={studio.xp_bonus}
                        onChange={(e) =>
                          setStudio({ ...studio, xp_bonus: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={labelClass}>Descrição *</label>
                    <textarea
                      value={studio.descricao}
                      onChange={(e) =>
                        setStudio({ ...studio, descricao: e.target.value })
                      }
                      required
                      rows="2"
                      placeholder="Explique o que o docente fez para conquistar esta medalha..."
                      className={inputClass}
                    />
                  </div>

                  {/* Formato + Acabamento Metálico */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={labelClass}>Formato</label>
                      <div className="flex gap-1.5">
                        {BADGE_SHAPES.map((shp) => (
                          <button
                            key={shp.id}
                            type="button"
                            onClick={() => setStudio({ ...studio, shape: shp.id })}
                            className={`flex-1 py-2 rounded-lg text-xs font-bold border cursor-pointer transition-all ${
                              studio.shape === shp.id
                                ? "bg-blue-50 dark:bg-blue-900/40 border-[#762F3D] text-[#762F3D] dark:text-blue-300"
                                : "bg-[#F3EFE5] dark:bg-[#141F1C] border-[#C49A65]/40 dark:border-[#C49A65]/25 text-[#485E57] dark:text-[#C9C4B6]"
                            }`}
                          >
                            {shp.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className={labelClass}>Cor / Metal</label>
                      <div className="flex flex-wrap gap-2">
                        {BADGE_THEMES.map((thm) => (
                          <button
                            key={thm.id}
                            type="button"
                            title={thm.label}
                            onClick={() => setStudio({ ...studio, theme: thm.id })}
                            className={`w-8 h-8 rounded-full border-2 cursor-pointer transition-transform ${
                              studio.theme === thm.id
                                ? "scale-115 border-slate-900 dark:border-white ring-2 ring-[#762F3D]"
                                : "border-white dark:border-slate-700"
                            }`}
                            style={{
                              background: `linear-gradient(135deg, ${thm.outerLight}, ${thm.outerDark})`,
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Grade dos 18 Símbolos 3D próprios */}
                  <div>
                    <label className={labelClass}>Símbolo da Medalha (18 opções)</label>
                    <div className="grid grid-cols-6 gap-2 p-2.5 bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 max-h-44 overflow-y-auto">
                      {BADGE_SYMBOLS.map((sym) => {
                        const selected = studio.symbol === sym.id
                        return (
                          <button
                            key={sym.id}
                            type="button"
                            title={sym.label}
                            onClick={() => setStudio({ ...studio, symbol: sym.id })}
                            className={`p-1.5 rounded-xl flex flex-col items-center justify-center border cursor-pointer transition-all ${
                              selected
                                ? "bg-amber-50 dark:bg-amber-900/30 border-amber-400 ring-2 ring-amber-400/40 scale-105"
                                : "bg-[#FAF7F0] dark:bg-[#1B2A26] border-[#C49A65]/40 dark:border-[#C49A65]/25 hover:border-slate-400"
                            }`}
                          >
                            <BadgeEmblem
                              icone={encodeBadgeIcon(sym.id, studio.theme, studio.shape)}
                              size={36}
                            />
                            <span className="text-[9px] font-bold text-[#546862] dark:text-[#B6C2BC] mt-0.5 truncate w-full text-center">
                              {sym.label}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-4 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20">
                <button
                  type="button"
                  onClick={() => setStudioOpen(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold bg-[#EAE4D6] dark:bg-[#223530] text-[#485E57] dark:text-[#C9C4B6] border-none cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-extrabold bg-[#762F3D] hover:bg-[#5E232F] text-white border-none cursor-pointer shadow-md disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Save size={15} />
                  )}
                  {editingBadge ? "Salvar Alterações" : "Criar Medalha"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
