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
} from "lucide-react"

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
  }, [fetchDados, fetchUsuarios])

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
      <div className="min-h-screen bg-[#F4F7FE] dark:bg-slate-950 flex flex-col items-center justify-center gap-3">
        <Loader2 className="animate-spin text-amber-500" size={32} />
        <p className="text-slate-500 dark:text-slate-400 font-bold text-sm">
          Carregando Estúdio de Gamificação...
        </p>
      </div>
    )
  }

  const inputClass =
    "w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm focus:border-[#1565C0] outline-none transition-all dark:text-white placeholder-slate-400"
  const labelClass =
    "block text-[11px] font-black text-slate-600 dark:text-slate-300 mb-1.5 uppercase tracking-wider"

  return (
    <div className="w-full min-h-screen bg-[#F4F7FE] dark:bg-slate-950 p-4 md:p-8 pb-20 transition-colors duration-200">
      <div className="max-w-[1320px] mx-auto">
        {/* Cabeçalho */}
        <header className="mb-7">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <button
              type="button"
              onClick={() => navigate("/dashboard/central-admin")}
              className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 hover:text-[#1565C0] font-bold text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2 rounded-xl cursor-pointer"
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
              <h1 className="text-2xl md:text-3xl font-black text-slate-900 dark:text-white tracking-tight m-0">
                Estúdio de Medalhas &amp; Gamificação
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-0">
                Crie medalhas 3D personalizadas, reconheça docentes e acompanhe o extrato de XP da rede.
              </p>
            </div>
          </div>
        </header>

        {/* KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-7">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-xs flex items-center gap-4">
            <div className="bg-amber-50 dark:bg-amber-900/30 p-3 rounded-xl text-amber-500">
              <Trophy size={22} />
            </div>
            <div>
              <p className="text-[11px] font-extrabold text-slate-400 uppercase tracking-widest m-0">
                Medalhas Criadas
              </p>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white m-0">
                {dados.conquistas_disponiveis.length}
              </h3>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-xs flex items-center gap-4">
            <div className="bg-blue-50 dark:bg-blue-900/30 p-3 rounded-xl text-[#1565C0] dark:text-blue-400">
              <Award size={22} />
            </div>
            <div>
              <p className="text-[11px] font-extrabold text-slate-400 uppercase tracking-widest m-0">
                Medalhas Concedidas
              </p>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white m-0">
                {dados.total_medalhas_concedidas ?? 0}
              </h3>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-xs flex items-center gap-4">
            <div className="bg-emerald-50 dark:bg-emerald-900/30 p-3 rounded-xl text-emerald-600 dark:text-emerald-400">
              <TrendingUp size={22} />
            </div>
            <div>
              <p className="text-[11px] font-extrabold text-slate-400 uppercase tracking-widest m-0">
                Movimentações de XP
              </p>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white m-0">
                {dados.auditoria_xp.length}
              </h3>
            </div>
          </div>
        </div>

        {/* VITRINE DE MEDALHAS ATIVAS */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl shadow-xs border border-slate-200 dark:border-slate-800 p-6 mb-7">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white m-0 flex items-center gap-2">
                <Sparkles size={19} className="text-amber-500" /> Vitrine de Medalhas 3D
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-0">
                Exatamente como aparecem no perfil dos docentes conquistadores.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateStudio}
              className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#1565C0] dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-3.5 py-2 rounded-xl border border-blue-200 dark:border-blue-800 cursor-pointer hover:bg-blue-100"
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
                className="px-4 py-2 rounded-xl bg-[#1565C0] text-white text-xs font-bold border-none cursor-pointer"
              >
                Criar primeira medalha
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {dados.conquistas_disponiveis.map((c) => (
                <div
                  key={c.id}
                  className="group flex items-start gap-4 p-4 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 hover:border-amber-300 dark:hover:border-amber-700 transition-all"
                >
                  <BadgeEmblem icone={c.icone} size={58} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-black text-slate-900 dark:text-white text-sm leading-snug m-0 truncate">
                        {c.nome}
                      </h3>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          title="Editar medalha"
                          onClick={() => openEditStudio(c)}
                          className="p-1.5 rounded-lg bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 cursor-pointer hover:text-[#1565C0]"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          title="Excluir medalha"
                          onClick={() => handleDeleteBadge(c)}
                          className="p-1.5 rounded-lg bg-white dark:bg-slate-800 text-red-500 border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-red-50"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-2.5 line-clamp-2">
                      {c.descricao}
                    </p>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300">
                        <Zap size={11} /> +{c.xp_bonus} XP
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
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
          <section className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl shadow-xs border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl mb-5">
              <button
                type="button"
                onClick={() => setGrantTab("medalha")}
                className={`flex-1 py-2 rounded-lg text-xs font-extrabold border-none cursor-pointer transition-all inline-flex items-center justify-center gap-1.5 ${
                  grantTab === "medalha"
                    ? "bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-xs"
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
                    ? "bg-white dark:bg-slate-900 text-[#1565C0] dark:text-blue-400 shadow-xs"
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
                      <p className="text-xs font-black text-slate-900 dark:text-white m-0 truncate">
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
                  className="w-full py-3 rounded-xl bg-[#1565C0] hover:bg-blue-700 text-white font-extrabold text-sm border-none cursor-pointer shadow-md shadow-blue-500/20 inline-flex items-center justify-center gap-2 disabled:opacity-50"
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
          <section className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl shadow-xs border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <History size={19} className="text-[#1565C0] dark:text-blue-400" />
                <h2 className="text-base font-black text-slate-900 dark:text-white m-0">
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
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl pl-8 pr-3 py-1.5 text-xs outline-none dark:text-white"
                />
              </div>
            </div>

            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800/90">
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] font-black text-slate-500 uppercase tracking-wider">
                    <th className="p-3.5">Docente</th>
                    <th className="p-3.5">Ação</th>
                    <th className="p-3.5 text-right">XP</th>
                    <th className="p-3.5 text-right">Data</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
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
            className="w-full max-w-3xl max-h-[92vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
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
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-amber-400 cursor-pointer"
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
                                ? "bg-blue-50 dark:bg-blue-900/40 border-[#1565C0] text-[#1565C0] dark:text-blue-300"
                                : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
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
                                ? "scale-115 border-slate-900 dark:border-white ring-2 ring-[#1565C0]"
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
                    <div className="grid grid-cols-6 gap-2 p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 max-h-44 overflow-y-auto">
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
                                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-slate-400"
                            }`}
                          >
                            <BadgeEmblem
                              icone={encodeBadgeIcon(sym.id, studio.theme, studio.shape)}
                              size={36}
                            />
                            <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 truncate w-full text-center">
                              {sym.label}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setStudioOpen(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-none cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-extrabold bg-[#1565C0] hover:bg-blue-700 text-white border-none cursor-pointer shadow-md disabled:opacity-50"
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
