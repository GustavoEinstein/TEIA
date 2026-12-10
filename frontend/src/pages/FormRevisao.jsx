import React, { useState, useEffect, useMemo } from "react"
import api from "../services/api"
import ParecerTecnico from "../components/ParecerTecnico"
import { useParams, useNavigate } from "react-router-dom"
import Swal from "sweetalert2"
import { Alert } from "../utils/alerts"
import {
  Star,
  CheckCircle2,
  Bot,
  Download,
  ArrowLeft,
  Clock,
  Wrench,
  BookOpen,
  Target,
  Lightbulb,
  ThumbsUp,
  AlertTriangle,
  Lock,
  PenTool,
  Cpu,
  Terminal,
  ExternalLink,
  Package,
  User,
  ShieldCheck,
  FileText,
  Sparkles,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from "lucide-react"

const SCORE_LABELS = {
  1: {
    text: "Insuficiente",
    badge: "bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800",
  },
  2: {
    text: "Precisa de ajustes",
    badge: "bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800",
  },
  3: {
    text: "Adequado",
    badge: "bg-[#F3EFE5] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A] border-[#C49A65]/45 dark:border-[#C49A65]/30",
  },
  4: {
    text: "Muito bom",
    badge: "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
  },
  5: {
    text: "Excelente",
    badge: "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700",
  },
}

const CRITERIA_LIST = [
  {
    fieldName: "notaCoerencia",
    label: "Coerência Pedagógica",
    description: "Objetivos claros e bem alinhados à BNCC?",
  },
  {
    fieldName: "notaQualidade",
    label: "Qualidade do Prompt",
    description: "O uso da IA foi intencional e bem estruturado?",
  },
  {
    fieldName: "notaMetodologia",
    label: "Metodologia Ativa",
    description: "O estudante atuou como protagonista da aula?",
  },
  {
    fieldName: "notaAvaliacao",
    label: "Critérios de Avaliação",
    description: "Há formas claras de verificar a aprendizagem?",
  },
  {
    fieldName: "notaInclusao",
    label: "Inclusão e Acessibilidade",
    description: "A prática acolhe diferentes perfis de estudantes?",
  },
  {
    fieldName: "notaInovacao",
    label: "Inovação e Criatividade",
    description: "Traz abordagem original e replicável na disciplina?",
  },
]

const QUICK_STRENGTHS = [
  "Alinhamento claro com a BNCC.",
  "Uso intencional e bem estruturado da IA.",
  "Metodologia ativa com protagonismo estudantil.",
  "Relato claro e replicável por outros docentes.",
]

const QUICK_IMPROVEMENTS = [
  "Detalhar melhor os prompts utilizados na IA.",
  "Explicitar os critérios de avaliação da aprendizagem.",
  "Incluir estratégias de acessibilidade e inclusão.",
  "Ampliar o relato de resultados obtidos em sala.",
]

const MIN_APPROVAL_AVERAGE = 3.5

const CriteriaRow = ({ criterion, value, hoveredValue, onHover, onLeave, onSelect }) => {
  const displayValue = hoveredValue || value
  const scoreInfo = displayValue > 0 ? SCORE_LABELS[displayValue] : null

  return (
    <div
      className={`p-3.5 rounded-xl border transition-all ${
        value === 1
          ? "bg-red-50/50 dark:bg-red-950/20 border-red-200 dark:border-red-900/60"
          : value > 0
            ? "bg-slate-50/80 dark:bg-slate-800/50 border-[#C49A65]/40 dark:border-[#C49A65]/25"
            : "bg-[#FAF7F0] dark:bg-[#1B2A26] border-[#C49A65]/35 dark:border-[#C49A65]/25 hover:border-blue-300 dark:hover:border-blue-700"
      }`}
    >
      <div className="flex items-start justify-between gap-2 mb-1.5">
        <div className="min-w-0">
          <span className="block text-xs font-extrabold text-[#263C36] dark:text-[#F3EFE5] leading-snug">
            {criterion.label}
          </span>
          <span className="block text-[11px] text-[#546862] dark:text-[#B6C2BC] leading-snug mt-0.5">
            {criterion.description}
          </span>
        </div>
        {scoreInfo ? (
          <span
            className={`shrink-0 px-2 py-0.5 rounded-md text-[10px] font-bold border ${scoreInfo.badge}`}
          >
            {displayValue}/5 • {scoreInfo.text}
          </span>
        ) : (
          <span className="shrink-0 text-[10px] font-bold text-slate-400 dark:text-slate-500 px-2 py-0.5">
            Pendente
          </span>
        )}
      </div>

      <div
        className="flex items-center gap-1 pt-1"
        onMouseLeave={onLeave}
        role="radiogroup"
        aria-label={criterion.label}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const isFilled = star <= displayValue
          const starColor =
            isFilled && displayValue === 1
              ? "fill-red-500 text-red-500"
              : isFilled && displayValue === 2
                ? "fill-amber-500 text-amber-500"
                : isFilled
                  ? "fill-amber-400 text-amber-400"
                  : "fill-slate-200 text-slate-200 dark:fill-slate-700 dark:text-slate-600"

          return (
            <button
              key={star}
              type="button"
              aria-label={`${star} de 5 — ${SCORE_LABELS[star].text}`}
              title={`${star}/5 — ${SCORE_LABELS[star].text}`}
              onClick={() => onSelect(criterion.fieldName, star)}
              onMouseEnter={() => onHover(criterion.fieldName, star)}
              className="p-1 rounded-md hover:scale-110 transition-transform bg-transparent border-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[#762F3D]"
            >
              <Star size={20} className={`${starColor} transition-colors`} />
            </button>
          )
        })}
      </div>
    </div>
  )
}

const Revisao = () => {
  const { id } = useParams()
  const navigate = useNavigate()

  const [producaoEmRevisao, setProducaoEmRevisao] = useState(null)
  const [loading, setLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [mobileTab, setMobileTab] = useState("material")
  const [showAdminHistory, setShowAdminHistory] = useState(false)
  const [hoveredStar, setHoveredStar] = useState({ field: null, value: 0 })

  const [avaliacao, setAvaliacao] = useState({
    notaCoerencia: 0,
    notaQualidade: 0,
    notaMetodologia: 0,
    notaAvaliacao: 0,
    notaInclusao: 0,
    notaInovacao: 0,
    pontosFortes: "",
    pontosMelhoria: "",
  })

  useEffect(() => {
    let active = true
    const fetchDetails = async () => {
      try {
        const response = await api.get(`api/production/${id}/`)
        if (active) setProducaoEmRevisao(response.data)
      } catch (err) {
        Alert.erro(
          "Acesso indisponível",
          err.response?.data?.erro || "Não foi possível carregar os detalhes desta produção.",
        )
        navigate("/dashboard/revisao")
      } finally {
        if (active) setLoading(false)
      }
    }
    fetchDetails()
    return () => {
      active = false
    }
  }, [id, navigate])

  const scoreMetrics = useMemo(() => {
    const entries = CRITERIA_LIST.map((c) => ({
      ...c,
      score: avaliacao[c.fieldName] || 0,
    }))
    const filled = entries.filter((e) => e.score > 0)
    const filledCount = filled.length
    const isComplete = filledCount === CRITERIA_LIST.length
    const average =
      filledCount > 0
        ? filled.reduce((acc, item) => acc + item.score, 0) / filledCount
        : 0
    const criticalCriteria = entries.filter((e) => e.score === 1)
    const attentionCriteria = entries.filter((e) => e.score === 2)
    const hasCriticalFail = criticalCriteria.length > 0
    const belowMinAverage = isComplete && average < MIN_APPROVAL_AVERAGE
    const canApprove = isComplete && !hasCriticalFail && !belowMinAverage

    return {
      filledCount,
      remaining: CRITERIA_LIST.length - filledCount,
      isComplete,
      average,
      criticalCriteria,
      attentionCriteria,
      hasCriticalFail,
      belowMinAverage,
      canApprove,
    }
  }, [avaliacao])

  const handleScoreChange = (campo, valor) =>
    setAvaliacao((prev) => ({ ...prev, [campo]: valor }))

  const appendChip = (field, phrase) => {
    setAvaliacao((prev) => {
      const current = prev[field] || ""
      if (current.includes(phrase)) return prev
      const next = current.trim() ? `${current.trim()}\n${phrase}` : phrase
      return { ...prev, [field]: next }
    })
  }

  const handleDownload = async () => {
    if (!producaoEmRevisao?.arquivo) return
    try {
      const fileUrl = producaoEmRevisao.arquivo
      const rawName = decodeURIComponent(fileUrl.split("/").pop()?.split("?")[0] || "")
      const fileName = rawName || `producao-${producaoEmRevisao.id}`

      const response = await api.get(fileUrl, { responseType: "blob" })
      const blobUrl = window.URL.createObjectURL(new Blob([response.data]))
      const link = document.createElement("a")
      link.href = blobUrl
      link.setAttribute("download", fileName)
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(blobUrl)
    } catch {
      window.open(producaoEmRevisao.arquivo, "_blank", "noopener,noreferrer")
    }
  }

  const handleSubmit = async (veredito) => {
    if (!scoreMetrics.isComplete) return

    if (veredito === true && !scoreMetrics.canApprove) {
      Alert.aviso(
        "Aprovação bloqueada pela rubrica",
        "Para aprovar, a prática precisa de média mínima 3,5 e nenhuma nota 1 (Insuficiente). Utilize 'Solicitar Ajustes'.",
      )
      return
    }

    if (veredito === false && avaliacao.pontosMelhoria.trim().length < 10) {
      Alert.aviso(
        "Oriente o colega",
        "Para solicitar ajustes, escreva pelo menos 10 caracteres nas Sugestões de Melhoria explicando o que deve ser aprimorado.",
      )
      return
    }

    if (veredito === true && avaliacao.pontosFortes.trim().length < 10) {
      Alert.aviso(
        "Registre um ponto forte",
        "O colega dedicou tempo a esta prática. Escreva pelo menos 10 caracteres nos Pontos Fortes antes de aprovar.",
      )
      return
    }

    const avgStr = scoreMetrics.average.toFixed(1).replace(".", ",")
    const confirmResult = await Swal.fire({
      title: veredito ? "Confirmar aprovação?" : "Confirmar solicitação de ajustes?",
      html: `
        <div style="text-align:left;font-size:14px;line-height:1.6;">
          <p><strong>Média atribuída:</strong> ${avgStr} / 5,0</p>
          <p><strong>Decisão:</strong> ${
            veredito
              ? '<span style="color:#059669;font-weight:700;">Aprovar Prática</span>'
              : '<span style="color:#dc2626;font-weight:700;">Solicitar Ajustes ao Autor</span>'
          }</p>
          <p style="font-size:12px;color:#64748b;margin-top:8px;">
            Seu parecer será enviado de forma 100% anônima (revisão duplo-cego) e não poderá ser alterado após o envio.
          </p>
        </div>
      `,
      icon: veredito ? "question" : "warning",
      showCancelButton: true,
      confirmButtonColor: veredito ? "#059669" : "#D97706",
      cancelButtonColor: "#64748b",
      confirmButtonText: veredito ? "Sim, aprovar" : "Sim, solicitar ajustes",
      cancelButtonText: "Revisar parecer",
    })

    if (!confirmResult.isConfirmed) return

    setIsSubmitting(true)
    try {
      const response = await api.post(`api/production/${id}/review/`, {
        aprovado: veredito,
        pontos_fortes: avaliacao.pontosFortes.trim(),
        pontos_melhoria: avaliacao.pontosMelhoria.trim(),
        nota_coerencia: avaliacao.notaCoerencia,
        nota_qualidade: avaliacao.notaQualidade,
        nota_metodologia: avaliacao.notaMetodologia,
        nota_avaliacao: avaliacao.notaAvaliacao,
        nota_inclusao: avaliacao.notaInclusao,
        nota_inovacao: avaliacao.notaInovacao,
      })

      window.dispatchEvent(new Event("perfilAtualizado"))

      if (veredito) {
        const publicada = response.data?.status === "Aprovado"
        await Swal.fire({
          icon: "success",
          title: publicada ? "Prática Publicada!" : "Aprovação Registrada!",
          text:
            response.data?.mensagem ||
            "Excelente! Sua avaliação foi registrada com sucesso.",
          confirmButtonColor: "#059669",
          confirmButtonText: "Voltar à fila",
        })
      } else {
        await Swal.fire({
          icon: "info",
          title: "Ajustes Solicitados",
          text:
            response.data?.mensagem ||
            "A prática foi devolvida ao autor com suas sugestões construtivas.",
          confirmButtonColor: "#762F3D",
          confirmButtonText: "Voltar à fila",
        })
      }
      navigate("/dashboard/revisao")
    } catch (err) {
      Alert.erro(
        "Não foi possível enviar",
        err.response?.data?.erro || "Ocorreu um problema ao salvar sua revisão. Tente novamente.",
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] flex justify-center items-center">
        <div className="animate-pulse text-slate-400 font-bold flex items-center gap-2">
          <Clock className="animate-spin" size={22} /> Carregando sala de revisão...
        </div>
      </div>
    )
  }

  if (!producaoEmRevisao) return null

  const hasAdminPreviousReviews =
    Boolean(producaoEmRevisao.is_admin) &&
    Array.isArray(producaoEmRevisao.avaliacoes_detalhadas) &&
    producaoEmRevisao.avaliacoes_detalhadas.length > 0

  const progressPct = Math.round((scoreMetrics.filledCount / CRITERIA_LIST.length) * 100)
  const fortesLen = avaliacao.pontosFortes.trim().length
  const melhoriaLen = avaliacao.pontosMelhoria.trim().length

  return (
    <div className="w-full min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] transition-colors duration-200 p-4 md:p-6 lg:p-8 pb-20">
      <div className="max-w-[1440px] mx-auto">
        {/* Cabeçalho Superior */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-5 pb-5 border-b border-[#C49A65]/35 dark:border-[#C49A65]/25">
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => navigate("/dashboard/revisao")}
              className="inline-flex items-center gap-2 text-[#546862] dark:text-[#B6C2BC] hover:text-[#762F3D] dark:hover:text-[#D4AD7A] font-bold text-xs transition-colors bg-transparent border-none cursor-pointer w-fit p-0"
            >
              <ArrowLeft size={16} /> Voltar à Fila de Validação
            </button>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-editorial text-2xl md:text-3xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight m-0">
                Sala de Revisão
              </h1>
              <span className="inline-flex items-center gap-1.5 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-widest border border-indigo-200 dark:border-indigo-800/50">
                <Lock size={11} /> Duplo-Cego
              </span>
              {typeof producaoEmRevisao.aprovacoes_necessarias === "number" && (
                <span className="inline-flex items-center gap-1 bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#D7D2C6] px-2.5 py-1 rounded-md text-[11px] font-bold border border-[#C49A65]/40 dark:border-[#C49A65]/25">
                  {producaoEmRevisao.total_aprovacoes || 0}/{producaoEmRevisao.aprovacoes_necessarias} aprovações
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 bg-indigo-50/80 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/50 px-3.5 py-2.5 rounded-xl max-w-md">
            <ShieldCheck size={18} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
            <p className="text-[11px] text-indigo-900/90 dark:text-indigo-200/90 leading-snug m-0">
              <strong>Sigilo garantido:</strong> a autoria está oculta para você e sua identidade permanece anônima para o autor.
            </p>
          </div>
        </div>

        {/* Seletor Mobile (Material vs Avaliação) */}
        <div className="flex lg:hidden gap-2 mb-5 bg-[#FAF7F0] dark:bg-[#1B2A26] p-1.5 rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25">
          <button
            type="button"
            onClick={() => setMobileTab("material")}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-xs font-extrabold transition-all border-none cursor-pointer ${
              mobileTab === "material"
                ? "bg-[#762F3D] text-white shadow-sm"
                : "bg-transparent text-[#485E57] dark:text-[#C9C4B6]"
            }`}
          >
            <FileText size={15} /> Material da Prática
          </button>
          <button
            type="button"
            onClick={() => setMobileTab("avaliacao")}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-xs font-extrabold transition-all border-none cursor-pointer ${
              mobileTab === "avaliacao"
                ? "bg-[#762F3D] text-white shadow-sm"
                : "bg-transparent text-[#485E57] dark:text-[#C9C4B6]"
            }`}
          >
            <PenTool size={15} /> Avaliação ({scoreMetrics.filledCount}/6)
          </button>
        </div>

        {/* LAYOUT SPLIT-SCREEN (Desktop: 2 colunas; Mobile: alterna abas) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-7 items-start">
          {/* ================= COLUNA ESQUERDA: MATERIAL A SER REVISADO ================= */}
          <div
            className={`lg:col-span-7 space-y-6 ${
              mobileTab !== "material" ? "hidden lg:block" : ""
            }`}
          >
            <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl shadow-sm border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-6 md:p-8">
              {/* Título e Metadados do Topo */}
              <div className="border-b border-[#C49A65]/25 dark:border-[#C49A65]/20 pb-6 mb-6 flex flex-col sm:flex-row justify-between items-start gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap gap-2 mb-3">
                    <span className="bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#D7D2C6] px-2.5 py-1 rounded-md text-[11px] font-black uppercase tracking-wider">
                      {producaoEmRevisao.disciplina}
                    </span>
                    {producaoEmRevisao.nivel && (
                      <span className="bg-[#F3EFE5] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A] px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider border border-[#C49A65]/35 dark:border-[#C49A65]/25">
                        {producaoEmRevisao.nivel}
                      </span>
                    )}
                    {producaoEmRevisao.categoria && (
                      <span className="bg-[#F3EFE5] dark:bg-[#141F1C]/70 text-[#485E57] dark:text-[#C9C4B6] px-2.5 py-1 rounded-md text-[11px] font-bold border border-[#C49A65]/40 dark:border-[#C49A65]/25">
                        {producaoEmRevisao.categoria}
                      </span>
                    )}
                  </div>

                  <h2 className="text-2xl md:text-3xl font-black text-[#263C36] dark:text-[#F3EFE5] leading-tight mb-3 break-words">
                    {producaoEmRevisao.titulo}
                  </h2>

                  <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                    <span className="inline-flex items-center gap-1.5 text-[#485E57] dark:text-[#C9C4B6] bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 px-3 py-1.5 rounded-lg border border-[#C49A65]/40 dark:border-[#C49A65]/25">
                      <Bot size={14} className="text-[#762F3D] dark:text-[#D4AD7A]" />
                      {producaoEmRevisao.modelo_ia || "IA não informada"}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[#546862] dark:text-[#B6C2BC]">
                      <User size={14} /> Autor(a) Anônimo(a)
                    </span>
                    {producaoEmRevisao.data && (
                      <span className="text-slate-400 dark:text-slate-500">
                        • Enviada em {producaoEmRevisao.data}
                      </span>
                    )}
                  </div>
                </div>

                {/* Ações de Anexo / Link */}
                {(producaoEmRevisao.arquivo || producaoEmRevisao.link_material) && (
                  <div className="flex flex-row sm:flex-col gap-2 shrink-0 w-full sm:w-auto">
                    {producaoEmRevisao.arquivo && (
                      <button
                        type="button"
                        onClick={handleDownload}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 bg-[#762F3D] hover:bg-[#5E232F] text-white px-4 py-2.5 rounded-xl font-bold text-xs transition-all shadow-sm border-none cursor-pointer"
                      >
                        <Download size={15} /> Baixar Anexo
                      </button>
                    )}
                    {producaoEmRevisao.link_material && (
                      <a
                        href={producaoEmRevisao.link_material}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl font-bold text-xs transition-all shadow-sm no-underline"
                      >
                        <ExternalLink size={15} /> Material Externo
                      </a>
                    )}
                  </div>
                )}
              </div>

              {/* Metadados Pedagógicos */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 mb-8 bg-[#F3EFE5] dark:bg-[#141F1C]/30 p-4 rounded-xl border border-[#C49A65]/25 dark:border-[#C49A65]/20">
                <div className="flex gap-2.5 items-start">
                  <div className="bg-white dark:bg-slate-800 p-2 rounded-lg shadow-sm shrink-0">
                    <Wrench size={16} className="text-[#762F3D] dark:text-[#D4AD7A]" />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      Metodologia
                    </span>
                    <span className="text-xs font-bold text-[#263C36] dark:text-[#F3EFE5] break-words">
                      {producaoEmRevisao.metodologia || "Não informada"}
                    </span>
                  </div>
                </div>

                <div className="flex gap-2.5 items-start">
                  <div className="bg-white dark:bg-slate-800 p-2 rounded-lg shadow-sm shrink-0">
                    <Clock size={16} className="text-[#762F3D] dark:text-[#D4AD7A]" />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      Duração
                    </span>
                    <span className="text-xs font-bold text-[#263C36] dark:text-[#F3EFE5]">
                      {producaoEmRevisao.duracao || "Não informada"}
                    </span>
                  </div>
                </div>

                <div className="flex gap-2.5 items-start">
                  <div className="bg-white dark:bg-slate-800 p-2 rounded-lg shadow-sm shrink-0">
                    <Package size={16} className="text-[#762F3D] dark:text-[#D4AD7A]" />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      Recursos
                    </span>
                    <span className="text-xs font-bold text-[#263C36] dark:text-[#F3EFE5] break-words">
                      {Array.isArray(producaoEmRevisao.recursos) &&
                      producaoEmRevisao.recursos.length > 0
                        ? producaoEmRevisao.recursos.join(", ")
                        : typeof producaoEmRevisao.recursos === "string" &&
                            producaoEmRevisao.recursos.trim()
                          ? producaoEmRevisao.recursos
                          : "Não informados"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Blocos de Conteúdo */}
              <div className="space-y-7">
                <section>
                  <h3 className="flex items-center gap-2 text-base font-extrabold text-[#762F3D] dark:text-[#D4AD7A] mb-3">
                    <BookOpen size={18} /> Alinhamento BNCC
                  </h3>
                  <div className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border-l-4 border-[#762F3D] dark:border-[#D4AD7A] p-4 rounded-r-xl">
                    <p className="text-[#3B514A] dark:text-[#D7D2C6] leading-relaxed whitespace-pre-wrap text-sm m-0">
                      {producaoEmRevisao.bncc || "Não informado."}
                    </p>
                  </div>
                </section>

                {producaoEmRevisao.bncc_computacao && (
                  <section>
                    <h3 className="flex items-center gap-2 text-base font-extrabold text-indigo-600 dark:text-indigo-400 mb-3">
                      <Cpu size={18} /> BNCC Computação
                    </h3>
                    <div className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border-l-4 border-indigo-500 p-4 rounded-r-xl">
                      <p className="text-[#3B514A] dark:text-[#D7D2C6] leading-relaxed whitespace-pre-wrap text-sm m-0">
                        {producaoEmRevisao.bncc_computacao}
                      </p>
                    </div>
                  </section>
                )}

                <section>
                  <h3 className="flex items-center gap-2 text-base font-extrabold text-[#3B514A] dark:text-[#D7D2C6] mb-3">
                    <Terminal size={18} /> Prompts na IA
                  </h3>
                  <div className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border-l-4 border-slate-400 p-4 rounded-r-xl font-mono text-xs md:text-sm text-[#3B514A] dark:text-[#D7D2C6] whitespace-pre-wrap leading-relaxed">
                    {producaoEmRevisao.prompts_ia || "Nenhum prompt registrado."}
                  </div>
                </section>

                <section>
                  <h3 className="flex items-center gap-2 text-base font-extrabold text-amber-600 dark:text-amber-400 mb-3">
                    <Lightbulb size={18} /> Relato de Experiência
                  </h3>
                  <div className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border-l-4 border-amber-500 p-4 rounded-r-xl">
                    <p className="text-[#3B514A] dark:text-[#D7D2C6] leading-relaxed whitespace-pre-wrap text-sm md:text-[15px] m-0">
                      {producaoEmRevisao.experiencia ||
                        producaoEmRevisao.relato ||
                        "Não informado."}
                    </p>
                  </div>
                </section>

                <section>
                  <h3 className="flex items-center gap-2 text-base font-extrabold text-emerald-600 dark:text-emerald-400 mb-3">
                    <Target size={18} /> Resultados e Aprendizagens
                  </h3>
                  <div className="bg-emerald-50/70 dark:bg-emerald-900/10 border-l-4 border-emerald-500 p-4 rounded-r-xl">
                    <p className="text-emerald-900 dark:text-emerald-200 leading-relaxed whitespace-pre-wrap text-sm m-0">
                      {producaoEmRevisao.resultados || "Sem resultados registrados."}
                    </p>
                  </div>
                </section>
              </div>

              {/* Visão EXCLUSIVA do Administrador Master (controle mínimo de qualidade antes da avaliação) */}
              {hasAdminPreviousReviews && (
                <div className="mt-8 pt-6 border-t border-[#C49A65]/35 dark:border-[#C49A65]/25">
                  <button
                    type="button"
                    onClick={() => setShowAdminHistory((v) => !v)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <ShieldCheck size={18} className="text-amber-600 dark:text-amber-400 shrink-0" />
                      <div>
                        <span className="block text-xs font-black text-amber-800 dark:text-amber-300 uppercase tracking-wider">
                          Visão exclusiva do Administrador Master
                        </span>
                        <span className="block text-[11px] text-amber-700/90 dark:text-amber-400/90">
                          {producaoEmRevisao.avaliacoes_detalhadas.length} parecer(es) anterior(es) disponível(is) para controle de qualidade (oculto para revisores comuns).
                        </span>
                      </div>
                    </div>
                    {showAdminHistory ? (
                      <ChevronUp size={18} className="text-amber-700 dark:text-amber-300 shrink-0" />
                    ) : (
                      <ChevronDown size={18} className="text-amber-700 dark:text-amber-300 shrink-0" />
                    )}
                  </button>

                  {showAdminHistory && (
                    <div className="mt-2">
                      <ParecerTecnico producao={producaoEmRevisao} />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Botão auxiliar no mobile para ir direto à avaliação ao terminar de ler */}
            <div className="lg:hidden">
              <button
                type="button"
                onClick={() => {
                  setMobileTab("avaliacao")
                  window.scrollTo({ top: 0, behavior: "smooth" })
                }}
                className="w-full py-3.5 rounded-xl bg-[#762F3D] text-white font-extrabold text-sm shadow-md border-none cursor-pointer flex items-center justify-center gap-2"
              >
                <PenTool size={16} /> Ir para a Rubrica de Avaliação
              </button>
            </div>
          </div>

          {/* ================= COLUNA DIREITA: PAINEL DE AVALIAÇÃO STICKY ================= */}
          <div
            className={`lg:col-span-5 lg:sticky lg:top-6 ${
              mobileTab !== "avaliacao" ? "hidden lg:block" : ""
            }`}
          >
            <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl shadow-lg shadow-[#762F3D]/5 border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-5 md:p-6">
              {/* Cabeçalho + Progresso + Média ao Vivo */}
              <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                  <h3 className="text-lg font-black text-[#263C36] dark:text-[#F3EFE5] flex items-center gap-2 m-0">
                    <PenTool size={18} className="text-[#762F3D] dark:text-[#D4AD7A]" />
                    Rubrica de Avaliação
                  </h3>
                  <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-0.5 m-0">
                    Avalie os 6 eixos (média ≥ 3,5 e sem nota 1 para aprovar).
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <span className="block text-[10px] font-black text-slate-400 uppercase tracking-wider">
                    Média
                  </span>
                  <span
                    className={`text-xl font-black ${
                      scoreMetrics.filledCount === 0
                        ? "text-slate-300 dark:text-slate-600"
                        : scoreMetrics.hasCriticalFail ||
                            (scoreMetrics.isComplete && scoreMetrics.belowMinAverage)
                          ? "text-red-600 dark:text-red-400"
                          : scoreMetrics.average >= MIN_APPROVAL_AVERAGE
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {scoreMetrics.filledCount > 0
                      ? scoreMetrics.average.toFixed(1).replace(".", ",")
                      : "—"}
                    <span className="text-xs font-bold text-slate-400">/5</span>
                  </span>
                </div>
              </div>

              {/* Barra de progresso dos critérios */}
              <div className="mb-5">
                <div className="flex justify-between items-center text-[11px] font-bold text-[#546862] dark:text-[#B6C2BC] mb-1.5">
                  <span>
                    {scoreMetrics.filledCount} de {CRITERIA_LIST.length} critérios avaliados
                  </span>
                  <span>{progressPct}%</span>
                </div>
                <div className="w-full h-2 bg-[#EAE4D6] dark:bg-[#223530] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      scoreMetrics.isComplete
                        ? scoreMetrics.canApprove
                          ? "bg-emerald-500"
                          : "bg-amber-500"
                        : "bg-[#762F3D]"
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* Lista dos 6 Critérios */}
              <div className="space-y-2.5 mb-5">
                {CRITERIA_LIST.map((criterion) => (
                  <CriteriaRow
                    key={criterion.fieldName}
                    criterion={criterion}
                    value={avaliacao[criterion.fieldName]}
                    hoveredValue={
                      hoveredStar.field === criterion.fieldName ? hoveredStar.value : 0
                    }
                    onHover={(field, val) => setHoveredStar({ field, value: val })}
                    onLeave={() => setHoveredStar({ field: null, value: 0 })}
                    onSelect={handleScoreChange}
                  />
                ))}
              </div>

              {/* Banner explicativo da regra pedagógica */}
              {scoreMetrics.isComplete && !scoreMetrics.canApprove && (
                <div className="mb-5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60 flex items-start gap-2.5">
                  <AlertTriangle size={17} className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-red-800 dark:text-red-200 leading-relaxed">
                    <strong>Aprovação indisponível pela rubrica:</strong>{" "}
                    {scoreMetrics.hasCriticalFail
                      ? `nota 1 (Insuficiente) em ${scoreMetrics.criticalCriteria.map((c) => c.label).join(", ")}.`
                      : `média atual (${scoreMetrics.average.toFixed(1).replace(".", ",")}) abaixo do mínimo de 3,5.`}{" "}
                    Utilize <strong>Solicitar Ajustes</strong> para orientar o colega.
                  </div>
                </div>
              )}

              {scoreMetrics.canApprove && scoreMetrics.attentionCriteria.length > 0 && (
                <div className="mb-5 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/60 flex items-start gap-2.5">
                  <Sparkles size={16} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed m-0">
                    Média suficiente para aprovação, com ponto de atenção (nota 2) em{" "}
                    <strong>
                      {scoreMetrics.attentionCriteria.map((c) => c.label).join(", ")}
                    </strong>
                    . Vale deixar uma dica construtiva abaixo!
                  </p>
                </div>
              )}

              {/* Parecer Descritivo + Chips de Apoio */}
              <div className="space-y-4 mb-6">
                <div className="bg-emerald-50/60 dark:bg-emerald-950/15 border border-emerald-200/80 dark:border-emerald-900/50 p-3.5 rounded-xl">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label
                      htmlFor="pontos-fortes"
                      className="flex items-center gap-1.5 text-[11px] font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-wider"
                    >
                      <ThumbsUp size={14} /> Pontos Fortes
                    </label>
                    <span
                      className={`text-[10px] font-bold ${
                        fortesLen >= 10
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-slate-400"
                      }`}
                    >
                      {fortesLen}/10 mín. p/ aprovar
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {QUICK_STRENGTHS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => appendChip("pontosFortes", chip)}
                        className="text-[10px] font-semibold px-2 py-1 rounded-md bg-[#FAF7F0] dark:bg-[#1B2A26] border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/30 transition-colors cursor-pointer"
                      >
                        + {chip}
                      </button>
                    ))}
                  </div>
                  <textarea
                    id="pontos-fortes"
                    className="w-full bg-[#FAF7F0] dark:bg-[#1B2A26] border border-emerald-200 dark:border-emerald-800/60 rounded-lg p-3 text-xs md:text-sm focus:border-emerald-500 outline-none transition-all dark:text-emerald-50 placeholder-slate-400 resize-y min-h-[82px]"
                    placeholder="O que se destacou positivamente nesta prática? (Obrigatório para aprovar)"
                    value={avaliacao.pontosFortes}
                    onChange={(e) =>
                      setAvaliacao((prev) => ({ ...prev, pontosFortes: e.target.value }))
                    }
                  />
                </div>

                <div className="bg-amber-50/50 dark:bg-red-950/15 border border-amber-200/80 dark:border-red-900/50 p-3.5 rounded-xl">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label
                      htmlFor="pontos-melhoria"
                      className="flex items-center gap-1.5 text-[11px] font-black text-amber-800 dark:text-amber-300 uppercase tracking-wider"
                    >
                      <AlertTriangle size={14} /> Sugestões de Melhoria
                    </label>
                    <span
                      className={`text-[10px] font-bold ${
                        melhoriaLen >= 10
                          ? "text-amber-700 dark:text-amber-300"
                          : "text-slate-400"
                      }`}
                    >
                      {melhoriaLen}/10 mín. p/ ajustes
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {QUICK_IMPROVEMENTS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => appendChip("pontosMelhoria", chip)}
                        className="text-[10px] font-semibold px-2 py-1 rounded-md bg-[#FAF7F0] dark:bg-[#1B2A26] border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-amber-900/30 transition-colors cursor-pointer"
                      >
                        + {chip}
                      </button>
                    ))}
                  </div>
                  <textarea
                    id="pontos-melhoria"
                    className="w-full bg-[#FAF7F0] dark:bg-[#1B2A26] border border-amber-200 dark:border-amber-800/60 rounded-lg p-3 text-xs md:text-sm focus:border-amber-500 outline-none transition-all dark:text-slate-100 placeholder-slate-400 resize-y min-h-[82px]"
                    placeholder="O que pode ser aprimorado antes ou depois da publicação? (Obrigatório para solicitar ajustes)"
                    value={avaliacao.pontosMelhoria}
                    onChange={(e) =>
                      setAvaliacao((prev) => ({ ...prev, pontosMelhoria: e.target.value }))
                    }
                  />
                </div>
              </div>

              {/* Botões de Decisão */}
              <div className="pt-4 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20">
                {!scoreMetrics.isComplete ? (
                  <button
                    type="button"
                    disabled
                    className="w-full flex items-center justify-center gap-2 px-5 py-3.5 bg-[#EAE4D6] dark:bg-[#223530] border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-xl font-bold text-xs md:text-sm text-slate-400 dark:text-slate-500 cursor-not-allowed"
                  >
                    <Lock size={16} /> Avalie os {scoreMetrics.remaining} critério(s) restante(s) para liberar a decisão
                  </button>
                ) : (
                  <div className="flex flex-col sm:flex-row gap-3">
                    <button
                      type="button"
                      onClick={() => handleSubmit(false)}
                      disabled={isSubmitting}
                      className={`flex-1 flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl font-extrabold text-xs md:text-sm transition-all cursor-pointer disabled:opacity-60 ${
                        !scoreMetrics.canApprove
                          ? "bg-amber-600 hover:bg-amber-700 text-white border-none shadow-md shadow-amber-600/20"
                          : "bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                      }`}
                    >
                      <RotateCcw size={17} /> Solicitar Ajustes
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSubmit(true)}
                      disabled={isSubmitting || !scoreMetrics.canApprove}
                      className={`flex-1 flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl font-extrabold text-xs md:text-sm transition-all border-none ${
                        scoreMetrics.canApprove
                          ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20 cursor-pointer"
                          : "bg-[#EAE4D6] dark:bg-[#223530] text-slate-400 dark:text-slate-500 cursor-not-allowed"
                      }`}
                    >
                      <CheckCircle2 size={17} /> Aprovar Prática
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Revisao
