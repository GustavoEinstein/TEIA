import React, { useState, useEffect, useCallback, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import api from "../services/api"
import Swal from "sweetalert2"
import { Alert } from "../utils/alerts"
import { useAuth } from "../context/AuthContext"
import {
  ShieldCheck, CheckCircle, XCircle, Clock, User, Mail,
  School, BookOpen, Loader2, ArrowLeft, Search, RefreshCw,
  CheckSquare, Square, RotateCcw, FileCheck2, Users,
} from "lucide-react"

export default function AprovacaoContas() {
  const navigate = useNavigate()
  const { user } = useAuth()

  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [processingId, setProcessingId] = useState(null)
  const [bulkProcessing, setBulkProcessing] = useState(false)

  const [activeTab, setActiveTab] = useState("pendentes")
  const [counts, setCounts] = useState({ pendentes: 0, rejeitados: 0, aprovados: 0 })
  const [pendentes, setPendentes] = useState([])
  const [rejeitados, setRejeitados] = useState([])
  const [aprovadosRecentes, setAprovadosRecentes] = useState([])

  const [busca, setBusca] = useState("")
  const [filtroEscola, setFiltroEscola] = useState("")
  const [filtroDisciplina, setFiltroDisciplina] = useState("")
  const [selectedIds, setSelectedIds] = useState([])

  const carregarDados = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true)
    try {
      const response = await api.get("api/admin/pending-users/?full=1")
      const data = response.data || {}
      setCounts(data.counts || { pendentes: 0, rejeitados: 0, aprovados: 0 })
      setPendentes(Array.isArray(data.pendentes) ? data.pendentes : [])
      setRejeitados(Array.isArray(data.rejeitados) ? data.rejeitados : [])
      setAprovadosRecentes(Array.isArray(data.aprovados_recentes) ? data.aprovados_recentes : [])
      setSelectedIds([])
    } catch (error) {
      if (error.response?.status === 403) {
        Alert.erro("Acesso Negado", "Você não tem privilégios de administrador.")
        navigate("/dashboard")
      } else if (error.response?.status !== 401) {
        Alert.erro("Erro", "Não foi possível carregar as solicitações de conta.")
      }
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [navigate])

  useEffect(() => {
    if (user && !user.is_superuser && !user.is_staff) {
      navigate("/dashboard")
      return
    }
    carregarDados()
  }, [user, navigate, carregarDados])

  const listaAtual = useMemo(() => {
    if (activeTab === "rejeitados") return rejeitados
    if (activeTab === "aprovados") return aprovadosRecentes
    return pendentes
  }, [activeTab, pendentes, rejeitados, aprovadosRecentes])

  const opcoesEscolas = useMemo(() => {
    const set = new Set([...pendentes, ...rejeitados, ...aprovadosRecentes].map((u) => u.escola).filter(Boolean))
    return Array.from(set).sort()
  }, [pendentes, rejeitados, aprovadosRecentes])

  const opcoesDisciplinas = useMemo(() => {
    const set = new Set([...pendentes, ...rejeitados, ...aprovadosRecentes].map((u) => u.disciplina).filter(Boolean))
    return Array.from(set).sort()
  }, [pendentes, rejeitados, aprovadosRecentes])

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return listaAtual.filter((u) => {
      if (filtroEscola && u.escola !== filtroEscola) return false
      if (filtroDisciplina && u.disciplina !== filtroDisciplina) return false
      if (!q) return true
      return (
        (u.nome || "").toLowerCase().includes(q) ||
        (u.username || "").toLowerCase().includes(q) ||
        (u.email || "").toLowerCase().includes(q) ||
        (u.escola || "").toLowerCase().includes(q)
      )
    })
  }, [listaAtual, busca, filtroEscola, filtroDisciplina])

  const canSelect = activeTab === "pendentes" || activeTab === "rejeitados"
  const allVisibleSelected =
    canSelect && filtrados.length > 0 && filtrados.every((u) => selectedIds.includes(u.id))

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filtrados.some((u) => u.id === id)))
    } else {
      const merged = new Set([...selectedIds, ...filtrados.map((u) => u.id)])
      setSelectedIds(Array.from(merged))
    }
  }

  const handleAcaoIndividual = async (u, acao) => {
    let motivo = ""
    if (acao === "Rejeitado") {
      const result = await Swal.fire({
        title: `Rejeitar conta de ${u.nome}?`,
        text: "Você pode informar um motivo opcional que será enviado ao docente (se opt-in de e-mail estiver ativo).",
        input: "textarea",
        inputPlaceholder: "Motivo opcional (ex.: vínculo institucional não localizado)...",
        icon: "warning",
        showCancelButton: true,
        confirmButtonColor: "#EF4444",
        confirmButtonText: "Confirmar rejeição",
        cancelButtonText: "Cancelar",
      })
      if (!result.isConfirmed) return
      motivo = result.value || ""
    } else {
      const result = await Swal.fire({
        title: `Aprovar conta de ${u.nome}?`,
        text: "O docente receberá acesso imediato à plataforma e uma notificação de boas-vindas.",
        icon: "question",
        showCancelButton: true,
        confirmButtonColor: "#10B981",
        confirmButtonText: "Sim, aprovar",
        cancelButtonText: "Cancelar",
      })
      if (!result.isConfirmed) return
    }

    setProcessingId(u.id)
    try {
      await api.post(`api/admin/approve-user/${u.id}/`, { acao, motivo })
      Alert.toast(`Conta de ${u.nome} marcada como ${acao.toLowerCase()}!`, "success")
      window.dispatchEvent(new Event("aprovacoesAtualizadas"))
      window.dispatchEvent(new Event("notificacoesAtualizadas"))
      carregarDados(true)
    } catch (err) {
      Alert.erro("Erro", err.response?.data?.erro || "Falha ao executar ação.")
    } finally {
      setProcessingId(null)
    }
  }

  const handleAcaoEmLote = async (acao) => {
    if (selectedIds.length === 0) return

    let motivo = ""
    if (acao === "Rejeitado") {
      const result = await Swal.fire({
        title: `Rejeitar ${selectedIds.length} conta(s)?`,
        input: "textarea",
        inputPlaceholder: "Motivo opcional para as contas selecionadas...",
        icon: "warning",
        showCancelButton: true,
        confirmButtonColor: "#EF4444",
        confirmButtonText: `Rejeitar (${selectedIds.length})`,
        cancelButtonText: "Cancelar",
      })
      if (!result.isConfirmed) return
      motivo = result.value || ""
    } else {
      const result = await Swal.fire({
        title: `Aprovar ${selectedIds.length} conta(s) em lote?`,
        text: "Todas as contas selecionadas serão liberadas imediatamente.",
        icon: "question",
        showCancelButton: true,
        confirmButtonColor: "#10B981",
        confirmButtonText: `Aprovar (${selectedIds.length})`,
        cancelButtonText: "Cancelar",
      })
      if (!result.isConfirmed) return
    }

    setBulkProcessing(true)
    try {
      const res = await api.post("api/admin/approve-users/bulk/", {
        user_ids: selectedIds,
        acao,
        motivo,
      })
      Alert.toast(res.data.mensagem || "Ação em lote concluída!", "success")
      window.dispatchEvent(new Event("aprovacoesAtualizadas"))
      window.dispatchEvent(new Event("notificacoesAtualizadas"))
      carregarDados(true)
    } catch (err) {
      Alert.erro("Erro", err.response?.data?.erro || "Falha na ação em lote.")
    } finally {
      setBulkProcessing(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] flex flex-col items-center justify-center transition-colors duration-200">
        <Loader2 size={32} className="animate-spin text-[#762F3D] mb-4" />
        <p className="text-[#546862] dark:text-[#B6C2BC] font-bold">Carregando fila de aprovação...</p>
      </div>
    )
  }

  return (
    <div className="w-full min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] p-4 md:p-8 pb-20 transition-colors duration-200">
      <div className="max-w-[1200px] mx-auto">
        {/* Cabeçalho */}
        <header className="mb-6">
          <div className="flex items-center justify-between gap-3 mb-5">
            <button
              onClick={() => navigate("/dashboard/central-admin")}
              className="inline-flex items-center gap-2 text-[#546862] dark:text-[#B6C2BC] hover:text-[#762F3D] dark:hover:text-blue-400 font-bold text-sm transition-colors"
            >
              <ArrowLeft size={16} /> Voltar à Central
            </button>
            <button
              onClick={() => carregarDados(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-xs font-bold text-[#485E57] dark:text-[#C9C4B6] hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} /> Atualizar
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#C49A65]/35 dark:border-[#C49A65]/25">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center shrink-0 border border-emerald-200 dark:border-emerald-800/50">
                <ShieldCheck size={28} className="text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <h1 className="font-editorial text-2xl md:text-3xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight">
                  Aprovação de Contas
                </h1>
                <p className="text-sm text-[#546862] dark:text-[#B6C2BC] mt-0.5">
                  Valide cadastros de docentes individualmente ou em lote, e reconsidere solicitações rejeitadas.
                </p>
              </div>
            </div>
            <span className={`px-4 py-2 rounded-full text-sm font-black border self-start sm:self-center ${
              counts.pendentes > 0
                ? "bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60"
                : "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"
            }`}>
              {counts.pendentes} {counts.pendentes === 1 ? "pendente" : "pendentes"}
            </span>
          </div>
        </header>

        {/* KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <button
            type="button"
            onClick={() => { setActiveTab("pendentes"); setSelectedIds([]) }}
            className={`text-left p-4 rounded-2xl border transition-all ${
              activeTab === "pendentes"
                ? "bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 shadow-sm"
                : "bg-[#FAF7F0] dark:bg-[#1B2A26] border-[#C49A65]/35 dark:border-[#C49A65]/25 hover:border-amber-200"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-[#546862] dark:text-[#B6C2BC] mb-1">
              <span>Aguardando Análise</span>
              <Clock size={16} className="text-amber-500" />
            </div>
            <p className="text-2xl font-black text-[#263C36] dark:text-[#F3EFE5]">{counts.pendentes}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Fila prioritária de entrada</p>
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab("rejeitados"); setSelectedIds([]) }}
            className={`text-left p-4 rounded-2xl border transition-all ${
              activeTab === "rejeitados"
                ? "bg-red-50 dark:bg-red-950/30 border-red-300 dark:border-red-700 shadow-sm"
                : "bg-[#FAF7F0] dark:bg-[#1B2A26] border-[#C49A65]/35 dark:border-[#C49A65]/25 hover:border-red-200"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-[#546862] dark:text-[#B6C2BC] mb-1">
              <span>Contas Rejeitadas</span>
              <XCircle size={16} className="text-red-500" />
            </div>
            <p className="text-2xl font-black text-[#263C36] dark:text-[#F3EFE5]">{counts.rejeitados}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Podem ser reconsideradas</p>
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab("aprovados"); setSelectedIds([]) }}
            className={`text-left p-4 rounded-2xl border transition-all ${
              activeTab === "aprovados"
                ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-700 shadow-sm"
                : "bg-[#FAF7F0] dark:bg-[#1B2A26] border-[#C49A65]/35 dark:border-[#C49A65]/25 hover:border-emerald-200"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-[#546862] dark:text-[#B6C2BC] mb-1">
              <span>Contas Aprovadas</span>
              <Users size={16} className="text-emerald-500" />
            </div>
            <p className="text-2xl font-black text-[#263C36] dark:text-[#F3EFE5]">{counts.aprovados}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Exibindo as 30 mais recentes</p>
          </button>
        </div>

        {/* Filtros + Barra de Ação em Lote */}
        <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4 mb-6 space-y-3 shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-6 relative">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar por nome, @usuário, e-mail ou escola..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-sm outline-none focus:border-[#762F3D] dark:text-white"
              />
            </div>
            <div className="md:col-span-3">
              <select
                value={filtroEscola}
                onChange={(e) => setFiltroEscola(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-sm font-semibold dark:text-white outline-none focus:border-[#762F3D]"
              >
                <option value="">Todas as escolas</option>
                {opcoesEscolas.map((esc) => (
                  <option key={esc} value={esc}>{esc}</option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3">
              <select
                value={filtroDisciplina}
                onChange={(e) => setFiltroDisciplina(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-sm font-semibold dark:text-white outline-none focus:border-[#762F3D]"
              >
                <option value="">Todas as disciplinas</option>
                {opcoesDisciplinas.map((disc) => (
                  <option key={disc} value={disc}>{disc}</option>
                ))}
              </select>
            </div>
          </div>

          {canSelect && filtrados.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20">
              <button
                type="button"
                onClick={toggleSelectAllVisible}
                className="inline-flex items-center gap-2 text-xs font-bold text-[#485E57] dark:text-[#C9C4B6] hover:text-[#762F3D]"
              >
                {allVisibleSelected ? <CheckSquare size={16} className="text-[#762F3D]" /> : <Square size={16} />}
                {allVisibleSelected ? "Desmarcar todos visíveis" : `Selecionar todos visíveis (${filtrados.length})`}
              </button>

              {selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-black text-[#546862] dark:text-[#B6C2BC]">
                    {selectedIds.length} selecionado(s):
                  </span>
                  <button
                    type="button"
                    disabled={bulkProcessing}
                    onClick={() => handleAcaoEmLote("Aprovado")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    {bulkProcessing ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
                    Aprovar em lote ({selectedIds.length})
                  </button>
                  {activeTab === "pendentes" && (
                    <button
                      type="button"
                      disabled={bulkProcessing}
                      onClick={() => handleAcaoEmLote("Rejeitado")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                    >
                      <XCircle size={14} /> Rejeitar em lote
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Lista / Tabela */}
        {filtrados.length === 0 ? (
          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-14 flex flex-col items-center justify-center text-center shadow-sm">
            <div className="bg-[#F3EFE5] dark:bg-[#141F1C] p-4 rounded-full mb-4">
              <Clock size={38} className="text-slate-400" />
            </div>
            <h3 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-1">
              {activeTab === "pendentes"
                ? "Tudo limpo por aqui!"
                : activeTab === "rejeitados"
                  ? "Nenhuma conta rejeitada encontrada"
                  : "Nenhuma conta aprovada encontrada"}
            </h3>
            <p className="text-[#546862] dark:text-[#B6C2BC] text-sm">
              {busca || filtroEscola || filtroDisciplina
                ? "Tente limpar os filtros de busca para ver outros resultados."
                : "Não há registros nesta aba no momento."}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtrados.map((u) => {
              const isSelected = selectedIds.includes(u.id)
              return (
                <div
                  key={u.id}
                  className={`bg-[#FAF7F0] dark:bg-[#1B2A26] border rounded-2xl p-4 sm:p-5 shadow-sm transition-all ${
                    isSelected
                      ? "border-[#762F3D] dark:border-blue-500 ring-2 ring-blue-500/15"
                      : "border-[#C49A65]/35 dark:border-[#C49A65]/25 hover:border-slate-300 dark:hover:border-slate-700"
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      {canSelect && (
                        <button
                          type="button"
                          onClick={() => toggleSelectOne(u.id)}
                          className="mt-1 text-slate-400 hover:text-[#762F3D] shrink-0"
                          title={isSelected ? "Desmarcar" : "Selecionar"}
                        >
                          {isSelected ? (
                            <CheckSquare size={20} className="text-[#762F3D] dark:text-[#D4AD7A]" />
                          ) : (
                            <Square size={20} />
                          )}
                        </button>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="font-black text-[#263C36] dark:text-[#F3EFE5] text-base flex items-center gap-1.5">
                            <User size={15} className="text-slate-400 shrink-0" /> {u.nome}
                          </span>
                          <span className="text-xs font-bold text-slate-400">@{u.username}</span>
                          {u.terms_accepted && u.privacy_accepted && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                              <FileCheck2 size={11} /> LGPD OK
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-[#546862] dark:text-[#B6C2BC] flex items-center gap-1.5 mb-2.5">
                          <Mail size={13} className="text-slate-400 shrink-0" /> {u.email || "E-mail não informado"}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#D7D2C6] border border-[#C49A65]/40 dark:border-[#C49A65]/25">
                            <BookOpen size={12} /> {u.disciplina}
                          </span>
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#D7D2C6] border border-[#C49A65]/40 dark:border-[#C49A65]/25">
                            <School size={12} /> {u.escola}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                            <Clock size={12} /> {u.data_hora_cadastro || u.data_cadastro}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Ações */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {activeTab === "pendentes" && (
                        <>
                          <button
                            onClick={() => handleAcaoIndividual(u, "Aprovado")}
                            disabled={processingId === u.id}
                            className="inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold transition-colors shadow-sm disabled:opacity-50"
                          >
                            {processingId === u.id ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
                            Aprovar
                          </button>
                          <button
                            onClick={() => handleAcaoIndividual(u, "Rejeitado")}
                            disabled={processingId === u.id}
                            className="inline-flex items-center justify-center gap-1.5 bg-red-50 hover:bg-red-100 dark:bg-red-900/30 dark:hover:bg-red-900/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 px-4 py-2 rounded-xl text-xs font-bold transition-colors disabled:opacity-50"
                          >
                            <XCircle size={14} /> Rejeitar
                          </button>
                        </>
                      )}

                      {activeTab === "rejeitados" && (
                        <button
                          onClick={() => handleAcaoIndividual(u, "Aprovado")}
                          disabled={processingId === u.id}
                          className="inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold transition-colors shadow-sm disabled:opacity-50"
                        >
                          {processingId === u.id ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                          Reconsiderar e Aprovar
                        </button>
                      )}

                      {activeTab === "aprovados" && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 text-xs font-black">
                          <CheckCircle size={14} /> Conta Ativa
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
