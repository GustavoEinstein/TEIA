import React, { useCallback, useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  ArrowLeft,
  Mic,
  Sparkles,
  RefreshCw,
  Trash2,
  FileEdit,
  ShieldCheck,
  Cpu,
  Clock,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react"
import api from "../../services/api"
import VoiceDictationBar from "../../components/VoiceDictationBar"

const CatalogacaoVoz = () => {
  const navigate = useNavigate()
  const [transcript, setTranscript] = useState("")
  const [livePreview, setLivePreview] = useState("")
  const [lastMeta, setLastMeta] = useState(null)
  const [workerStatus, setWorkerStatus] = useState(null)
  const [checkingStatus, setCheckingStatus] = useState(true)

  const fetchWorkerStatus = useCallback(async (forceRefresh = false) => {
    setCheckingStatus(true)
    try {
      const url = forceRefresh
        ? "api/production/voice-status/?refresh=1"
        : "api/production/voice-status/"
      const resp = await api.get(url)
      setWorkerStatus(resp.data)
    } catch {
      setWorkerStatus({
        configured: false,
        online: false,
        detail: "Não foi possível consultar o status do worker de voz.",
      })
    } finally {
      setCheckingStatus(false)
    }
  }, [])

  useEffect(() => {
    fetchWorkerStatus(false)
  }, [fetchWorkerStatus])

  const handleTranscribed = (newText, meta) => {
    setTranscript((prev) => {
      const cleanPrev = prev.trim()
      if (!cleanPrev) return newText
      return `${cleanPrev}\n\n${newText}`
    })
    setLastMeta(meta || null)
  }

  const handleSendToAIAssistant = () => {
    const clean = transcript.trim()
    if (!clean) return
    try {
      const existing = JSON.parse(localStorage.getItem("teia_assistido_draft") || "{}")
      localStorage.setItem(
        "teia_assistido_draft",
        JSON.stringify({ ...existing, promptTexto: clean }),
      )
    } catch {
      // ignora erro de storage
    }
    navigate("/dashboard/catalogar/assistido", {
      state: { initialPrompt: clean },
    })
  }

  const handleSendToManualForm = () => {
    const clean = transcript.trim()
    if (!clean) return
    navigate("/dashboard/catalogar/manual", {
      state: {
        initialData: {
          experiencia: clean,
        },
      },
    })
  }

  const isOnline = Boolean(workerStatus?.online)
  const isConfigured = Boolean(workerStatus?.configured)

  return (
    <div className="min-h-screen bg-[#F4F7FE] dark:bg-slate-950 p-4 sm:p-6 md:p-10 pb-20 transition-colors duration-200">
      <div className="w-full max-w-4xl mx-auto">
        {/* Topo */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <button
            type="button"
            onClick={() => navigate("/dashboard/catalogar")}
            className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400 hover:text-[#1565C0] dark:hover:text-blue-400 font-bold text-sm transition-colors cursor-pointer"
          >
            <ArrowLeft size={17} /> Voltar aos Métodos
          </button>

          {/* Badge de status do Worker GPU */}
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border ${
                checkingStatus
                  ? "bg-white dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-700"
                  : isOnline
                    ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"
                    : "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60"
              }`}
              title={workerStatus?.detail || ""}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  checkingStatus
                    ? "bg-slate-400 animate-pulse"
                    : isOnline
                      ? "bg-emerald-500"
                      : "bg-amber-500"
                }`}
              />
              {checkingStatus
                ? "Verificando GPU..."
                : isOnline
                  ? `GPU Online • ${workerStatus?.model || "whisper"} (${workerStatus?.device || "cuda"})`
                  : isConfigured
                    ? "Worker GPU offline"
                    : "Worker GPU não configurado"}
            </span>

            <button
              type="button"
              onClick={() => fetchWorkerStatus(true)}
              disabled={checkingStatus}
              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#1565C0] transition-colors cursor-pointer disabled:opacity-50"
              title="Atualizar status da GPU remota"
            >
              <RefreshCw size={14} className={checkingStatus ? "animate-spin" : ""} />
            </button>
          </div>
        </div>

        {/* Cabeçalho */}
        <div className="mb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-blue-100/80 dark:bg-blue-900/30 text-[#1565C0] dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 mb-3">
            <Mic size={12} /> Beta • Acesso restrito a Superusuário
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            Catalogação por Voz
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
            Conte naturalmente como foi (ou como pretende aplicar) a sua aula. A GPU dedicada transcreve
            o relato com pontuação e termos da BNCC para você revisar e estruturar com 1 clique.
          </p>
        </div>

        {/* Aviso quando ainda não configurado no .env */}
        {!checkingStatus && !isOnline && (
          <div className="mb-5 rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/90 dark:bg-amber-950/30 p-4 flex items-start gap-3">
            <AlertTriangle size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              <p className="font-bold mb-0.5">
                {isConfigured
                  ? "O PC com a RTX 3050 não respondeu no túnel Tailscale."
                  : "Falta conectar o PC Windows com a RTX 3050."}
              </p>
              <p className="opacity-90">
                {workerStatus?.detail ||
                  "Verifique se o Tailscale e o script iniciar_worker.bat estão rodando no PC Windows e se VOICE_API_URL e VOICE_API_KEY estão definidos no .env do servidor."}
              </p>
            </div>
          </div>
        )}

        {/* Cartão Principal (Composer estilo ChatGPT/Gemini com identidade T.E.I.A) */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm p-5 sm:p-6 space-y-5">
          {/* Barra de ditado */}
          <VoiceDictationBar
            onTranscribed={handleTranscribed}
            onLivePreviewChange={setLivePreview}
            workerStatus={workerStatus}
            onRefreshStatus={() => fetchWorkerStatus(true)}
          />

          {/* Telemetria útil na fase de testes */}
          {lastMeta && (
            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/50 rounded-xl px-3.5 py-2">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} /> Transcrição inserida
              </span>
              {typeof lastMeta.duration_seconds === "number" && lastMeta.duration_seconds > 0 && (
                <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                  <Clock size={13} /> Áudio: {lastMeta.duration_seconds}s
                </span>
              )}
              {typeof lastMeta.processing_seconds === "number" && lastMeta.processing_seconds > 0 && (
                <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                  <Cpu size={13} /> GPU: {lastMeta.processing_seconds}s
                </span>
              )}
              {lastMeta.model && (
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-emerald-200/60 dark:border-slate-700">
                  {lastMeta.model}
                </span>
              )}
            </div>
          )}

          {/* Editor da Transcrição */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label
                htmlFor="teia-voice-transcript"
                className="text-sm font-extrabold text-slate-800 dark:text-slate-200"
              >
                Texto transcrito (você pode editar ou continuar ditando novos trechos)
              </label>
              {transcript.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setTranscript("")
                    setLastMeta(null)
                  }}
                  className="inline-flex items-center gap-1 text-xs font-bold text-slate-400 hover:text-red-500 transition-colors cursor-pointer"
                >
                  <Trash2 size={13} /> Limpar
                </button>
              )}
            </div>

            <textarea
              id="teia-voice-transcript"
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              rows={8}
              placeholder={
                livePreview
                  ? livePreview
                  : "Clique em 'Começar a falar' acima e conte sua prática pedagógica: qual era a turma, qual ferramenta de IA usou, como os alunos reagiram e quais resultados observou..."
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/60 px-4 py-3.5 text-sm sm:text-base text-slate-900 dark:text-white placeholder-slate-400 leading-relaxed focus:bg-white dark:focus:bg-slate-900 focus:border-[#1565C0] outline-none transition-all resize-y"
            />
          </div>

          {/* Ações finais */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck size={15} className="text-[#1565C0] dark:text-blue-400 shrink-0" />
              <span>Nenhum arquivo de áudio é armazenado no T.E.I.A nem no PC de transcrição.</span>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={handleSendToManualForm}
                disabled={!transcript.trim()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <FileEdit size={16} />
                <span>Levar ao Formulário Manual</span>
              </button>

              <button
                type="button"
                onClick={handleSendToAIAssistant}
                disabled={!transcript.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-sm font-extrabold shadow-sm transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Sparkles size={16} />
                <span>Estruturar com IA do T.E.I.A</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default CatalogacaoVoz
