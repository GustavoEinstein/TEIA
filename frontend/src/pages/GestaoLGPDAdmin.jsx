import React, { useState, useEffect, useCallback } from "react"
import { useNavigate } from "react-router-dom"
import api from "../services/api"
import { Alert } from "../utils/alerts"
import {
  ArrowLeft,
  ShieldCheck,
  Clock,
  Trash2,
  RotateCcw,
  FileText,
  History,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
  Save,
  Play,
  Eye,
  Search,
  Scale,
  Users,
  Lock,
  CloudUpload,
  Download,
  HardDrive,
} from "lucide-react"

const STATUS_BADGES = {
  em_limbo: {
    label: "Em Limbo (Quarentena)",
    className:
      "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800/50",
  },
  cancelada: {
    label: "Cancelada (Retornou)",
    className:
      "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800/50",
  },
  concluida: {
    label: "Exclusão Concluída",
    className:
      "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  },
}

const formatDateTime = (iso) => {
  if (!iso) return "—"
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

const formatDate = (iso) => {
  if (!iso) return "—"
  return new Date(iso).toLocaleDateString("pt-BR")
}

export default function GestaoLGPDAdmin() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [activeTab, setActiveTab] = useState("limbo") // 'pedidos' | 'limbo' | 'retencao'
  const [statusFilter, setStatusFilter] = useState("todos")
  const [searchTerm, setSearchTerm] = useState("")
  const [actionId, setActionId] = useState(null)
  const [batchLoading, setBatchLoading] = useState(false)
  const [savingPolicy, setSavingPolicy] = useState(false)
  const [cleanupLoading, setCleanupLoading] = useState(false)
  const [reportPdfLoading, setReportPdfLoading] = useState(false)
  const [reportDriveLoading, setReportDriveLoading] = useState(false)
  const [backupLoading, setBackupLoading] = useState(false)

  const [data, setData] = useState({
    pedidos: [],
    limbo: [],
    politica: null,
    gdrive_status: null,
    metricas: {
      total_em_limbo: 0,
      limbo_expirados: 0,
      total_concluidas: 0,
      total_canceladas: 0,
      producoes_anonimizadas: 0,
      notificacoes_expiradas: 0,
    },
    auditoria: [],
  })

  const [policyForm, setPolicyForm] = useState({
    dias_limbo_exclusao: 30,
    dias_retencao_logs_acesso: 180,
    dias_retencao_notificacoes_lidas: 90,
    dias_retencao_notificacoes_nao_lidas: 365,
    dias_retencao_rascunhos_inativos: 90,
    anos_retencao_consentimentos: 5,
    anos_retencao_auditoria_admin: 2,
    anos_retencao_crm_diario: 5,
  })

  const fetchOverview = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true)
      else setRefreshing(true)
      try {
        const res = await api.get("api/admin/lgpd/overview/")
        setData(res.data)
        if (res.data?.politica) {
          const p = res.data.politica
          setPolicyForm({
            dias_limbo_exclusao: p.dias_limbo_exclusao,
            dias_retencao_logs_acesso: p.dias_retencao_logs_acesso,
            dias_retencao_notificacoes_lidas: p.dias_retencao_notificacoes_lidas,
            dias_retencao_notificacoes_nao_lidas: p.dias_retencao_notificacoes_nao_lidas,
            dias_retencao_rascunhos_inativos: p.dias_retencao_rascunhos_inativos,
            anos_retencao_consentimentos: p.anos_retencao_consentimentos,
            anos_retencao_auditoria_admin: p.anos_retencao_auditoria_admin,
            anos_retencao_crm_diario: p.anos_retencao_crm_diario,
          })
        }
      } catch (err) {
        if (err.response?.status === 403) {
          Alert.erro(
            "Acesso Restrito",
            "Apenas o administrador Master pode acessar a Central LGPD.",
          )
          navigate("/dashboard/central-admin")
          return
        }
        Alert.erro(
          "Erro ao carregar dados",
          err.response?.data?.erro || "Não foi possível carregar o painel LGPD.",
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [navigate],
  )

  useEffect(() => {
    fetchOverview()
  }, [fetchOverview])

  const handleRestoreLimbo = async (item) => {
    const confirmed = await Alert.confirmarAcao(
      "Restaurar conta do Limbo?",
      `A conta de ${item.usuario?.nome || item.protocolo} será retirada da quarentena, o pedido de exclusão será cancelado e o docente voltará a ter acesso normal imediatamente.`,
      "Sim, restaurar conta",
    )
    if (!confirmed) return

    setActionId(item.id)
    try {
      const res = await api.post(`api/admin/lgpd/limbo/${item.id}/restore/`)
      await Alert.sucesso("Conta Restaurada!", res.data.mensagem)
      await fetchOverview(true)
    } catch (err) {
      Alert.erro(
        "Erro ao restaurar",
        err.response?.data?.erro || "Não foi possível restaurar a conta.",
      )
    } finally {
      setActionId(null)
    }
  }

  const handleExecuteDeletion = async (item) => {
    const avisoPrazo = item.expirado
      ? "O prazo de arrependimento de 30 dias já expirou."
      : `ATENÇÃO: Ainda restam ${item.dias_restantes} dia(s) do período de arrependimento do docente!`

    const confirmed = await Alert.confirmarExclusao(
      "Efetivar exclusão definitiva?",
      `${avisoPrazo} Os dados pessoais de ${item.usuario?.nome || item.protocolo} serão eliminados permanentemente. As ${item.producoes_aprovadas_anonimizadas} produção(ões) aprovada(s) permanecerão na comunidade com anonimização irreversível e ${item.producoes_nao_aprovadas_excluidas} rascunho(s) serão removidos.`,
    )
    if (!confirmed) return

    setActionId(item.id)
    try {
      const res = await api.post(`api/admin/lgpd/limbo/${item.id}/execute/`, {
        confirm: true,
      })
      await Alert.sucesso("Exclusão Definitiva Concluída", res.data.mensagem)
      await fetchOverview(true)
    } catch (err) {
      Alert.erro(
        "Erro na exclusão",
        err.response?.data?.erro || "Não foi possível concluir a exclusão.",
      )
    } finally {
      setActionId(null)
    }
  }

  const handleProcessExpired = async () => {
    const confirmed = await Alert.confirmarExclusao(
      "Processar contas expiradas (>30 dias)?",
      `Existem ${data.metricas.limbo_expirados} conta(s) com prazo de quarentena vencido. Todas serão excluídas definitivamente com anonimização permanente das produções aprovadas.`,
    )
    if (!confirmed) return

    setBatchLoading(true)
    try {
      const res = await api.post("api/admin/lgpd/limbo/process-expired/", {
        dry_run: false,
      })
      await Alert.sucesso("Processamento Concluído", res.data.mensagem)
      await fetchOverview(true)
    } catch (err) {
      Alert.erro(
        "Erro no processamento",
        err.response?.data?.erro || "Falha ao processar contas expiradas.",
      )
    } finally {
      setBatchLoading(false)
    }
  }

  const handleSavePolicy = async (e) => {
    e.preventDefault()
    setSavingPolicy(true)
    try {
      const res = await api.put("api/admin/lgpd/retention-policy/", policyForm)
      await Alert.sucesso("Política Atualizada", res.data.mensagem)
      await fetchOverview(true)
    } catch (err) {
      Alert.erro(
        "Erro ao salvar política",
        err.response?.data?.erro || "Verifique os prazos informados.",
      )
    } finally {
      setSavingPolicy(false)
    }
  }

  const handleRunCleanup = async (dryRun) => {
    if (!dryRun) {
      const confirmed = await Alert.confirmarAcao(
        "Executar rotina de retenção agora?",
        "Serão processadas contas expiradas no limbo, notificações fora do prazo e logs administrativos antigos conforme os parâmetros salvos.",
        "Sim, executar limpeza",
      )
      if (!confirmed) return
    }

    setCleanupLoading(true)
    try {
      const res = await api.post("api/admin/lgpd/retention/run-cleanup/", {
        dry_run: dryRun,
      })
      const r = res.data.resumo
      const detalhes = `Limbo expirado: ${r.contas_limbo_processadas} • Notificações lidas: ${r.notificacoes_lidas_removidas} • Notificações não lidas: ${r.notificacoes_nao_lidas_removidas} • Logs admin: ${r.logs_admin_removidos}`
      if (dryRun) {
        Alert.aviso("Resultado da Simulação (Dry-Run)", detalhes)
      } else {
        await Alert.sucesso("Limpeza de Retenção Concluída", detalhes)
        await fetchOverview(true)
      }
    } catch (err) {
      Alert.erro(
        "Erro na rotina de retenção",
        err.response?.data?.erro || "Não foi possível executar a rotina.",
      )
    } finally {
      setCleanupLoading(false)
    }
  }

  const handleDownloadAuditPdf = async () => {
    setReportPdfLoading(true)
    try {
      const response = await api.get("api/admin/lgpd/audit-report/pdf/?days=30", {
        responseType: "blob",
      })
      const url = window.URL.createObjectURL(new Blob([response.data], { type: "application/pdf" }))
      const link = document.createElement("a")
      link.href = url
      link.setAttribute("download", `teia_auditoria_lgpd_${new Date().toISOString().slice(0, 10)}.pdf`)
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
      Alert.sucesso("Relatório baixado!", "O PDF institucional de Auditoria LGPD foi gerado com sucesso.")
      await fetchOverview(true)
    } catch (err) {
      Alert.erro("Erro ao gerar PDF", err.response?.data?.erro || "Não foi possível gerar o relatório.")
    } finally {
      setReportPdfLoading(false)
    }
  }

  const handleSendAuditToDrive = async () => {
    setReportDriveLoading(true)
    try {
      const res = await api.post("api/admin/lgpd/audit-report/send-drive/", { days: 30 })
      await Alert.sucesso("Relatório enviado ao Drive!", res.data.mensagem)
      await fetchOverview(true)
    } catch (err) {
      Alert.erro(
        "Erro no envio ao Drive",
        err.response?.data?.erro || "Verifique se a autorização OAuth2 do Google Drive está ativa no servidor.",
      )
    } finally {
      setReportDriveLoading(false)
    }
  }

  const handleRunBackupNow = async () => {
    const confirmed = await Alert.confirmarAcao(
      "Executar backup completo agora?",
      "Será gerado um backup consistente do banco de dados e mídia, com envio automático para sua pasta no Google Drive e rotação 7/4/12/5.",
      "Sim, fazer backup agora",
    )
    if (!confirmed) return

    setBackupLoading(true)
    try {
      const res = await api.post("api/admin/lgpd/backup/run/", { db_only: false })
      if (res.data?.resultado?.backup?.drive_uploaded) {
        await Alert.sucesso("Backup & Drive concluídos!", res.data.mensagem)
      } else {
        await Alert.aviso("Backup local concluído", res.data.mensagem)
      }
      await fetchOverview(true)
    } catch (err) {
      Alert.erro("Erro no backup", err.response?.data?.erro || "Falha ao executar backup do sistema.")
    } finally {
      setBackupLoading(false)
    }
  }

  const pedidosFiltrados = data.pedidos.filter((item) => {
    const matchStatus = statusFilter === "todos" || item.status === statusFilter
    const term = searchTerm.trim().toLowerCase()
    if (!term) return matchStatus
    const hay = [
      item.protocolo,
      item.user_hash_curto,
      item.usuario?.nome,
      item.usuario?.email,
      item.usuario?.username,
      item.motivo,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
    return matchStatus && hay.includes(term)
  })

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] flex flex-col items-center justify-center gap-4">
        <Loader2 size={36} className="text-[#762F3D] dark:text-[#D4AD7A] animate-spin" />
        <p className="text-sm font-bold text-[#546862] dark:text-[#B6C2BC]">
          Carregando Central LGPD e Retenção...
        </p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] p-4 md:p-8 pb-20 transition-colors duration-200">
      <div className="max-w-6xl mx-auto">
        {/* Navegação topo */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <button
            onClick={() => navigate("/dashboard/central-admin")}
            className="flex items-center gap-2 text-[#546862] dark:text-[#B6C2BC] hover:text-[#762F3D] dark:hover:text-blue-400 font-bold text-sm transition-colors bg-transparent border-none cursor-pointer"
          >
            <ArrowLeft size={18} /> Voltar à Central de Administração
          </button>

          <button
            onClick={() => fetchOverview(true)}
            disabled={refreshing}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-[#3B514A] dark:text-[#D7D2C6] hover:bg-[#EAE4D6] dark:hover:bg-[#223530] transition-colors cursor-pointer"
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
            Atualizar dados
          </button>
        </div>

        {/* Cabeçalho */}
        <div className="flex flex-col md:flex-row md:items-center gap-4 mb-8 pb-6 border-b border-[#C49A65]/35 dark:border-[#C49A65]/25">
          <div className="w-14 h-14 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-2xl flex items-center justify-center shrink-0 border border-indigo-200 dark:border-indigo-800/50">
            <Scale size={28} />
          </div>
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h1 className="font-editorial text-2xl md:text-3xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight">
                Governança LGPD, Exclusões & Retenção
              </h1>
              <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/50">
                Acesso Master
              </span>
            </div>
            <p className="text-sm text-[#546862] dark:text-[#B6C2BC]">
              Gerencie solicitações de exclusão (Art. 18), contas em período de arrependimento de{" "}
              <strong>{data.politica?.dias_limbo_exclusao || 30} dias (Limbo)</strong>, anonimização permanente do acervo (Art. 12) e a Política de Retenção de dados.
            </p>
          </div>
        </div>

        {/* Cards de KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <KpiCard
            icon={<Clock size={20} />}
            label="Contas no Limbo"
            value={data.metricas.total_em_limbo}
            sub={`${data.metricas.limbo_expirados} com prazo vencido`}
            tone="amber"
          />
          <KpiCard
            icon={<CheckCircle2 size={20} />}
            label="Exclusões Concluídas"
            value={data.metricas.total_concluidas}
            sub={`${data.metricas.total_canceladas} desistências/retornos`}
            tone="slate"
          />
          <KpiCard
            icon={<ShieldCheck size={20} />}
            label="Produções Anonimizadas"
            value={data.metricas.producoes_anonimizadas}
            sub="Mantidas no acervo (Art. 12)"
            tone="blue"
          />
          <KpiCard
            icon={<Trash2 size={20} />}
            label="Notificações Expiradas"
            value={data.metricas.notificacoes_expiradas}
            sub="Elegíveis para limpeza"
            tone="purple"
          />
        </div>

        {/* Abas Principais */}
        <div className="flex flex-wrap gap-2 p-1.5 bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl mb-6 shadow-sm">
          <TabButton
            active={activeTab === "limbo"}
            onClick={() => setActiveTab("limbo")}
            icon={<Clock size={16} />}
            label="Limbo (Quarentena 30 dias)"
            badge={data.metricas.total_em_limbo}
            badgeTone={data.metricas.limbo_expirados > 0 ? "red" : "amber"}
          />
          <TabButton
            active={activeTab === "pedidos"}
            onClick={() => setActiveTab("pedidos")}
            icon={<Users size={16} />}
            label="Pedidos de Exclusão"
            badge={data.pedidos.length}
            badgeTone="slate"
          />
          <TabButton
            active={activeTab === "retencao"}
            onClick={() => setActiveTab("retencao")}
            icon={<Lock size={16} />}
            label="Política de Retenção & Auditoria"
          />
        </div>

        {/* ==================== ABA 1: LIMBO (30 DIAS) ==================== */}
        {activeTab === "limbo" && (
          <div className="space-y-6">
            <div className="bg-amber-50 dark:bg-amber-900/15 border border-amber-200 dark:border-amber-800/50 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Clock size={22} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-black text-amber-900 dark:text-amber-200 text-base">
                    Período de Arrependimento ({data.politica?.dias_limbo_exclusao || 30} dias)
                  </h2>
                  <p className="text-xs md:text-sm text-amber-800/90 dark:text-amber-300/90 mt-1">
                    Contas nesta fila ficam suspensas temporariamente. Se o docente tentar fazer login antes do prazo, o sistema exibe um aviso permitindo cancelar o pedido na hora. Após os {data.politica?.dias_limbo_exclusao || 30} dias, os dados pessoais são excluídos e as <strong>produções aprovadas continuam na comunidade anonimizadas permanentemente</strong>.
                  </p>
                </div>
              </div>

              <button
                onClick={handleProcessExpired}
                disabled={batchLoading || data.metricas.limbo_expirados === 0}
                className="shrink-0 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black bg-red-600 hover:bg-red-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                {batchLoading ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Trash2 size={15} />
                )}
                Processar Expirados ({data.metricas.limbo_expirados})
              </button>
            </div>

            {data.limbo.length === 0 ? (
              <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-12 text-center">
                <ShieldCheck size={44} className="mx-auto text-emerald-500 mb-3 opacity-80" />
                <h3 className="font-black text-[#263C36] dark:text-[#F3EFE5] text-lg mb-1">
                  Nenhuma conta no limbo no momento
                </h3>
                <p className="text-sm text-[#546862] dark:text-[#B6C2BC] max-w-md mx-auto">
                  Quando um docente solicitar a exclusão de sua conta, ela aparecerá aqui com a contagem regressiva de {data.politica?.dias_limbo_exclusao || 30} dias.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {data.limbo.map((item) => (
                  <div
                    key={item.id}
                    className={`bg-[#FAF7F0] dark:bg-[#1B2A26] border rounded-2xl p-5 shadow-sm transition-all ${
                      item.expirado
                        ? "border-red-300 dark:border-red-800/70"
                        : "border-[#C49A65]/35 dark:border-[#C49A65]/25"
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-2 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#D7D2C6]">
                            {item.protocolo}
                          </span>
                          {item.expirado ? (
                            <span className="inline-flex items-center gap-1 text-xs font-black px-2.5 py-1 rounded-full bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/50">
                              <AlertTriangle size={12} /> Prazo vencido — pronto para exclusão
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50">
                              <Clock size={12} /> Faltam {item.dias_restantes} dia(s) • Expira em{" "}
                              {formatDate(item.expira_em)}
                            </span>
                          )}
                        </div>

                        <div>
                          <h3 className="text-lg font-black text-[#263C36] dark:text-[#F3EFE5]">
                            {item.usuario?.nome || "Conta sem usuário ativo"}
                            {item.usuario?.username && (
                              <span className="text-xs font-normal text-slate-400 ml-2">
                                @{item.usuario.username}
                              </span>
                            )}
                          </h3>
                          <p className="text-xs text-[#546862] dark:text-[#B6C2BC]">
                            {item.usuario?.email} • {item.usuario?.disciplina} •{" "}
                            {item.usuario?.escola || "Escola não informada"}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-3 text-xs">
                          <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 font-semibold border border-blue-100 dark:border-blue-800/40">
                            {item.producoes_aprovadas_anonimizadas} produção(ões) aprovada(s) → serão anonimizadas
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-900/20 text-rose-700 dark:text-rose-300 font-semibold border border-rose-100 dark:border-rose-800/40">
                            {item.producoes_nao_aprovadas_excluidas} rascunho(s)/em revisão → serão excluídos
                          </span>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-400 bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 p-3 rounded-xl border border-[#C49A65]/25 dark:border-[#C49A65]/20">
                          <strong className="text-[#3B514A] dark:text-[#D7D2C6]">Motivo informado:</strong>{" "}
                          {item.motivo} <span className="text-slate-400">• Pedido em {formatDateTime(item.solicitado_em)}</span>
                        </p>
                      </div>

                      <div className="flex flex-row lg:flex-col gap-2.5 shrink-0">
                        <button
                          onClick={() => handleRestoreLimbo(item)}
                          disabled={actionId === item.id}
                          className="flex-1 lg:w-52 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {actionId === item.id ? (
                            <Loader2 size={15} className="animate-spin" />
                          ) : (
                            <RotateCcw size={15} />
                          )}
                          Restaurar Conta
                        </button>
                        <button
                          onClick={() => handleExecuteDeletion(item)}
                          disabled={actionId === item.id}
                          className="flex-1 lg:w-52 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {actionId === item.id ? (
                            <Loader2 size={15} className="animate-spin" />
                          ) : (
                            <Trash2 size={15} />
                          )}
                          Efetivar Exclusão
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== ABA 2: PEDIDOS DE EXCLUSÃO ==================== */}
        {activeTab === "pedidos" && (
          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl shadow-sm overflow-hidden">
            <div className="p-5 border-b border-[#C49A65]/35 dark:border-[#C49A65]/25 flex flex-col md:flex-row gap-3 md:items-center justify-between">
              <div className="relative flex-1 max-w-md">
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar por protocolo, nome, e-mail ou motivo..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl text-sm bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-[#263C36] dark:text-[#F3EFE5] outline-none focus:border-[#762F3D]"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {[
                  { id: "todos", label: "Todos" },
                  { id: "em_limbo", label: "Em Limbo" },
                  { id: "cancelada", label: "Cancelados" },
                  { id: "concluida", label: "Concluídos" },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer border ${
                      statusFilter === f.id
                        ? "bg-[#762F3D] text-white border-[#762F3D]"
                        : "bg-[#F3EFE5] dark:bg-[#141F1C] text-[#485E57] dark:text-[#C9C4B6] border-[#C49A65]/40 dark:border-[#C49A65]/25 hover:bg-slate-100 dark:hover:bg-slate-700"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {pedidosFiltrados.length === 0 ? (
              <div className="p-12 text-center text-[#546862] dark:text-[#B6C2BC] text-sm">
                Nenhum pedido de exclusão encontrado para o filtro selecionado.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 text-[11px] uppercase tracking-wider text-[#546862] dark:text-[#B6C2BC] font-black">
                    <tr>
                      <th className="px-4 py-3">Protocolo</th>
                      <th className="px-4 py-3">Titular</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Solicitado / Prazo</th>
                      <th className="px-4 py-3">Impacto Acervo</th>
                      <th className="px-4 py-3">Motivo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#C49A65]/25 dark:divide-[#C49A65]/20">
                    {pedidosFiltrados.map((item) => {
                      const badge = STATUS_BADGES[item.status] || STATUS_BADGES.concluida
                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-[#F3EFE5]/75 dark:hover:bg-[#223530]/70 transition-colors"
                        >
                          <td className="px-4 py-3.5 font-mono text-xs font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                            {item.protocolo}
                          </td>
                          <td className="px-4 py-3.5">
                            {item.usuario ? (
                              <div>
                                <p className="font-bold text-[#263C36] dark:text-[#F3EFE5] text-xs">
                                  {item.usuario.nome}
                                </p>
                                <p className="text-[11px] text-[#546862] dark:text-[#B6C2BC]">
                                  {item.usuario.email}
                                </p>
                              </div>
                            ) : (
                              <div>
                                <p className="font-bold text-[#546862] dark:text-[#B6C2BC] text-xs italic">
                                  Titular eliminado (sem PII)
                                </p>
                                <p className="font-mono text-[10px] text-slate-400">
                                  hash: {item.user_hash_curto}…
                                </p>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-block text-[11px] font-bold px-2.5 py-1 rounded-full border ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                            {item.status === "cancelada" && item.cancelado_por && (
                              <p className="text-[10px] text-slate-400 mt-1">
                                por: {item.cancelado_por}
                              </p>
                            )}
                            {item.status === "concluida" && item.executado_por && (
                              <p className="text-[10px] text-slate-400 mt-1">
                                por: {item.executado_por}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            <p>Pedido: {formatDate(item.solicitado_em)}</p>
                            {item.status === "em_limbo" && (
                              <p className="text-amber-600 dark:text-amber-400 font-semibold">
                                Expira: {formatDate(item.expira_em)}
                              </p>
                            )}
                            {item.status === "concluida" && (
                              <p className="text-slate-500">
                                Concluído: {formatDate(item.concluido_em)}
                              </p>
                            )}
                            {item.status === "cancelada" && (
                              <p className="text-emerald-600 dark:text-emerald-400">
                                Cancelado: {formatDate(item.cancelado_em)}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-400">
                            <p>
                              <strong>{item.producoes_aprovadas_anonimizadas}</strong> aprovada(s) anonimizadas
                            </p>
                            <p className="text-[11px] text-slate-400">
                              {item.producoes_nao_aprovadas_excluidas} rascunho(s) excluído(s)
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-400 max-w-xs">
                            <p className="line-clamp-2">{item.motivo}</p>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ==================== ABA 3: POLÍTICA DE RETENÇÃO & AUDITORIA ==================== */}
        {activeTab === "retencao" && (
          <div className="space-y-6">
            {/* Painel de Automação Google Drive: Backups + Relatórios de Auditoria */}
            <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-indigo-200 dark:border-indigo-800/60 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-black text-[#263C36] dark:text-[#F3EFE5] flex items-center gap-2">
                      <CloudUpload size={19} className="text-indigo-600 dark:text-indigo-400" />
                      Automação de Backups &amp; Relatórios de Auditoria (Google Drive)
                    </h2>
                    <span
                      className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                        data.gdrive_status?.configured
                          ? "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800/50"
                          : "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800/50"
                      }`}
                    >
                      {data.gdrive_status?.configured
                        ? `Drive Conectado (${data.gdrive_status.auth_mode})`
                        : "Drive aguardando OAuth2"}
                    </span>
                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/30 text-[#762F3D] dark:text-blue-300 border border-blue-200 dark:border-blue-800/50">
                      Agendado: 17:00 e 00:00 (Brasília)
                    </span>
                    {data.gdrive_status?.encryption_enabled && (
                      <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/50">
                        AES/Fernet Ativo
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#546862] dark:text-[#B6C2BC]">
                    Todos os dias às <strong>17:00</strong> e <strong>00:00</strong> o sistema realiza backup completo (BD + Mídia) e gera o Relatório de Auditoria LGPD (PDF + JSON), enviando automaticamente para as pastas configuradas no Google Drive.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleDownloadAuditPdf}
                    disabled={reportPdfLoading}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#EAE4D6] dark:bg-[#223530] hover:bg-[#DFD7C5] dark:hover:bg-[#2A403A] text-slate-800 dark:text-slate-200 border border-[#C49A65]/40 dark:border-[#C49A65]/25 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {reportPdfLoading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                    Baixar Auditoria (PDF)
                  </button>
                  <button
                    type="button"
                    onClick={handleSendAuditToDrive}
                    disabled={reportDriveLoading}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors border-none cursor-pointer disabled:opacity-50"
                  >
                    {reportDriveLoading ? <Loader2 size={14} className="animate-spin" /> : <CloudUpload size={14} />}
                    Enviar Auditoria ao Drive
                  </button>
                  <button
                    type="button"
                    onClick={handleRunBackupNow}
                    disabled={backupLoading}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors border-none cursor-pointer disabled:opacity-50"
                  >
                    {backupLoading ? <Loader2 size={14} className="animate-spin" /> : <HardDrive size={14} />}
                    Backup Agora (+ Drive)
                  </button>
                </div>
              </div>
            </div>

            {/* Tabela Oficial da Política de Retenção */}
            <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl shadow-sm overflow-hidden">
              <div className="p-5 border-b border-[#C49A65]/35 dark:border-[#C49A65]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-black text-[#263C36] dark:text-[#F3EFE5] flex items-center gap-2">
                    <FileText size={20} className="text-[#762F3D] dark:text-[#D4AD7A]" />
                    Matriz da Política de Retenção de Dados (LGPD & MCI)
                  </h2>
                  <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-0.5">
                    Última rotina de limpeza: {formatDateTime(data.politica?.ultima_limpeza_em)}
                    {data.politica?.atualizado_por && ` • Última revisão por: ${data.politica.atualizado_por}`}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => handleRunCleanup(true)}
                    disabled={cleanupLoading}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#EAE4D6] dark:bg-[#223530] hover:bg-[#DFD7C5] dark:hover:bg-[#2A403A] text-[#3B514A] dark:text-[#EAE4D6] border border-[#C49A65]/40 dark:border-[#C49A65]/25 transition-colors cursor-pointer"
                  >
                    <Eye size={14} /> Simular Limpeza
                  </button>
                  <button
                    onClick={() => handleRunCleanup(false)}
                    disabled={cleanupLoading}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#762F3D] hover:bg-[#5E232F] text-white transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {cleanupLoading ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Play size={14} />
                    )}
                    Executar Retenção Agora
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 text-[11px] uppercase tracking-wider text-[#546862] dark:text-[#B6C2BC] font-black">
                    <tr>
                      <th className="px-4 py-3">Categoria</th>
                      <th className="px-4 py-3">Dados Abrangidos</th>
                      <th className="px-4 py-3">Prazo Vigente</th>
                      <th className="px-4 py-3">Base Legal</th>
                      <th className="px-4 py-3">Ação Pós-Prazo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#C49A65]/25 dark:divide-[#C49A65]/20">
                    {(data.politica?.tabela_regras || []).map((regra, idx) => (
                      <tr key={idx} className="hover:bg-[#F3EFE5]/75 dark:hover:bg-[#223530]/70">
                        <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5] text-xs">
                          {regra.categoria}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#546862] dark:text-[#B6C2BC] font-mono">
                          {regra.dados}
                        </td>
                        <td className="px-4 py-3 text-xs font-bold text-[#762F3D] dark:text-[#D4AD7A] whitespace-nowrap">
                          {regra.prazo}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#485E57] dark:text-[#C9C4B6]">
                          {regra.base_legal}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                          {regra.acao}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Formulário de Parâmetros Configuráveis */}
            <form
              onSubmit={handleSavePolicy}
              className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-6 shadow-sm"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5 pb-4 border-b border-[#C49A65]/25 dark:border-[#C49A65]/20">
                <div>
                  <h3 className="text-base font-black text-[#263C36] dark:text-[#F3EFE5]">
                    Parâmetros Configuráveis da Política de Retenção
                  </h3>
                  <p className="text-xs text-[#546862] dark:text-[#B6C2BC]">
                    Ajuste os prazos respeitando os mínimos legais (ex.: logs de acesso ≥ 180 dias pelo Art. 15 do Marco Civil da Internet).
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={savingPolicy}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer disabled:opacity-50"
                >
                  {savingPolicy ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Save size={15} />
                  )}
                  Salvar Política
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <PolicyInput
                  label="Limbo / Arrependimento (dias)"
                  hint="Padrão: 30 dias (1 a 90)"
                  value={policyForm.dias_limbo_exclusao}
                  min={1}
                  max={90}
                  onChange={(v) => setPolicyForm((p) => ({ ...p, dias_limbo_exclusao: v }))}
                />
                <PolicyInput
                  label="Logs de Acesso (dias)"
                  hint="Mín. legal: 180 dias (MCI)"
                  value={policyForm.dias_retencao_logs_acesso}
                  min={180}
                  max={1825}
                  onChange={(v) => setPolicyForm((p) => ({ ...p, dias_retencao_logs_acesso: v }))}
                />
                <PolicyInput
                  label="Notificações Lidas (dias)"
                  hint="Padrão: 90 dias"
                  value={policyForm.dias_retencao_notificacoes_lidas}
                  min={7}
                  max={730}
                  onChange={(v) =>
                    setPolicyForm((p) => ({ ...p, dias_retencao_notificacoes_lidas: v }))
                  }
                />
                <PolicyInput
                  label="Notificações Não Lidas (dias)"
                  hint="Padrão: 365 dias"
                  value={policyForm.dias_retencao_notificacoes_nao_lidas}
                  min={30}
                  max={1825}
                  onChange={(v) =>
                    setPolicyForm((p) => ({ ...p, dias_retencao_notificacoes_nao_lidas: v }))
                  }
                />
                <PolicyInput
                  label="Rascunhos Inativos (dias)"
                  hint="Padrão: 90 dias"
                  value={policyForm.dias_retencao_rascunhos_inativos}
                  min={30}
                  max={730}
                  onChange={(v) =>
                    setPolicyForm((p) => ({ ...p, dias_retencao_rascunhos_inativos: v }))
                  }
                />
                <PolicyInput
                  label="Comprovantes Consentimento (anos)"
                  hint="Art. 8º LGPD (padrão: 5 anos)"
                  value={policyForm.anos_retencao_consentimentos}
                  min={1}
                  max={20}
                  onChange={(v) =>
                    setPolicyForm((p) => ({ ...p, anos_retencao_consentimentos: v }))
                  }
                />
                <PolicyInput
                  label="Auditoria Admin / LGPD (anos)"
                  hint="Art. 37 LGPD (padrão: 2 anos)"
                  value={policyForm.anos_retencao_auditoria_admin}
                  min={1}
                  max={15}
                  onChange={(v) =>
                    setPolicyForm((p) => ({ ...p, anos_retencao_auditoria_admin: v }))
                  }
                />
                <PolicyInput
                  label="Diário Operacional CRM (anos)"
                  hint="Auditoria UnB (padrão: 5 anos)"
                  value={policyForm.anos_retencao_crm_diario}
                  min={1}
                  max={20}
                  onChange={(v) => setPolicyForm((p) => ({ ...p, anos_retencao_crm_diario: v }))}
                />
              </div>
            </form>

            {/* Trilha de Auditoria LGPD */}
            <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl shadow-sm overflow-hidden">
              <div className="p-5 border-b border-[#C49A65]/35 dark:border-[#C49A65]/25">
                <h3 className="text-base font-black text-[#263C36] dark:text-[#F3EFE5] flex items-center gap-2">
                  <History size={18} className="text-indigo-500" />
                  Trilha de Auditoria LGPD (Art. 37 — Sem PII de Titulares Excluídos)
                </h3>
              </div>

              {data.auditoria.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#546862] dark:text-[#B6C2BC]">
                  Nenhum evento de auditoria LGPD registrado ainda.
                </div>
              ) : (
                <div className="divide-y divide-[#C49A65]/25 dark:divide-[#C49A65]/20 max-h-[420px] overflow-y-auto">
                  {data.auditoria.map((log) => (
                    <div
                      key={log.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-2 hover:bg-[#F3EFE5]/75 dark:hover:bg-[#223530]/70"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-black uppercase tracking-wide px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300">
                            {log.acao_label}
                          </span>
                          {log.protocolo && (
                            <span className="font-mono text-[11px] text-[#546862] dark:text-[#B6C2BC]">
                              {log.protocolo}
                            </span>
                          )}
                          <span className="text-[11px] text-slate-400">
                            ator: <strong>{log.ator}</strong>
                          </span>
                        </div>
                        <p className="text-xs text-[#3B514A] dark:text-[#D7D2C6]">{log.detalhes}</p>
                      </div>
                      <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                        {formatDateTime(log.criado_em)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function KpiCard({ icon, label, value, sub, tone }) {
  const styles = {
    amber:
      "bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 border-amber-100 dark:border-amber-800/40",
    slate:
      "bg-[#EAE4D6] dark:bg-[#223530] text-[#485E57] dark:text-[#C9C4B6] border-[#C49A65]/40 dark:border-[#C49A65]/25",
    blue: "bg-blue-50 dark:bg-blue-900/20 text-[#762F3D] dark:text-[#D4AD7A] border-blue-100 dark:border-blue-800/40",
    purple:
      "bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400 border-purple-100 dark:border-purple-800/40",
  }

  return (
    <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">
          {label}
        </span>
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center border ${styles[tone]}`}>
          {icon}
        </div>
      </div>
      <p className="text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] leading-none mb-1">
        {value}
      </p>
      <p className="text-[11px] text-[#546862] dark:text-[#B6C2BC]">{sub}</p>
    </div>
  )
}

function TabButton({ active, onClick, icon, label, badge, badgeTone = "slate" }) {
  const badgeClasses = {
    red: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
    amber: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
    slate: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  }

  return (
    <button
      onClick={onClick}
      className={`flex-1 min-w-[180px] flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs md:text-sm font-bold transition-all cursor-pointer border-none ${
        active
          ? "bg-[#762F3D] text-white shadow-sm"
          : "bg-transparent text-slate-600 dark:text-slate-400 hover:bg-[#EAE4D6] dark:hover:bg-[#223530]"
      }`}
    >
      {icon}
      <span>{label}</span>
      {badge !== undefined && (
        <span
          className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
            active ? "bg-white/20 text-white" : badgeClasses[badgeTone]
          }`}
        >
          {badge}
        </span>
      )}
    </button>
  )
}

function PolicyInput({ label, hint, value, min, max, onChange }) {
  return (
    <div className="bg-[#F3EFE5] dark:bg-[#141F1C]/60 border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-xl p-3.5">
      <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
        {label}
      </label>
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(parseInt(e.target.value, 10) || min)}
        className="w-full bg-[#FAF7F0] dark:bg-[#1B2A26] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-bold text-[#263C36] dark:text-[#F3EFE5] outline-none focus:border-[#762F3D]"
      />
      <p className="text-[10px] text-[#546862] dark:text-[#B6C2BC] mt-1">{hint}</p>
    </div>
  )
}
