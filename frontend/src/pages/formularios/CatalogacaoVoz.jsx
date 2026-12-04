import React, { useCallback, useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  ArrowLeft,
  Mic,
  Square,
  X,
  RefreshCw,
  Trash2,
  ShieldCheck,
  AlertTriangle,
  Loader2,
  ArrowRight,
  Pencil,
  Check,
  Sparkles,
  BookOpen,
  Clock,
  Cpu,
  Target,
  Lightbulb,
  MessageSquareText,
} from "lucide-react"
import api from "../../services/api"
import {
  CATEGORIAS_OPCOES,
  NIVEIS_OPCOES,
  RECURSOS_OPCOES,
  extractLiveFieldsFromSpeech,
} from "../../utils/voiceFieldExtractor"

const SILENCE_AUTO_STOP_MS = 2300
const MIN_SPEECH_BEFORE_AUTO_STOP_MS = 1200

const EMPTY_FIELDS = {
  titulo: "",
  disciplina: "",
  nivel: "",
  categoria: "",
  modelo_ia: "",
  duracao: "",
  metodologia: "",
  recursos: [],
  bncc: "",
  bncc_computacao: "",
  experiencia: "",
  resultados: "",
  prompts_ia: "",
}

function formatTimer(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60)
  const secs = totalSeconds % 60
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
}

function pickSupportedAudioMime() {
  if (typeof window === "undefined" || typeof window.MediaRecorder === "undefined") {
    return ""
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ]
  for (const mime of candidates) {
    try {
      if (window.MediaRecorder.isTypeSupported(mime)) return mime
    } catch {
      // ignora
    }
  }
  return ""
}

function extensionFromMime(mime) {
  if (!mime) return "webm"
  if (mime.includes("ogg")) return "ogg"
  if (mime.includes("mp4")) return "m4a"
  if (mime.includes("wav")) return "wav"
  return "webm"
}

function parseBnccLines(rawBncc) {
  if (!rawBncc || !rawBncc.trim()) return []
  return rawBncc
    .split(/\n\s*\n|\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^((?:EF|EM|EI)\d{2}[A-Z]{2,4}\d{2,3})\s*[-–:]?\s*(.*)$/i)
      if (m) {
        return { codigo: m[1].toUpperCase(), descricao: m[2].trim() }
      }
      return { codigo: "", descricao: line }
    })
}

const CatalogacaoVoz = () => {
  const navigate = useNavigate()

  // Ficha estruturada
  const [fields, setFields] = useState(EMPTY_FIELDS)
  const fieldsRef = useRef(EMPTY_FIELDS)
  const manualEditedRef = useRef(new Set())
  const [isEditing, setIsEditing] = useState(false)

  // Ciclo de voz estilo Gemini (idle -> listening -> transcribing -> structuring)
  const [stage, setStage] = useState("idle")
  const [autoStopOnSilence, setAutoStopOnSilence] = useState(true)
  const autoStopRef = useRef(true)
  const [elapsed, setElapsed] = useState(0)
  const [voiceEnergy, setVoiceEnergy] = useState(0) // 0..100 para anel reativo
  const [silenceProgress, setSilenceProgress] = useState(0) // 0..100 barra de envio automático
  const [liveCaption, setLiveCaption] = useState("")
  const [transcript, setTranscript] = useState("")
  const transcriptRef = useRef("")
  const [telemetry, setTelemetry] = useState(null)
  const [errorMsg, setErrorMsg] = useState("")

  // Status do worker GPU (Whisper + Ollama)
  const [workerStatus, setWorkerStatus] = useState(null)
  const [checkingStatus, setCheckingStatus] = useState(true)

  // Refs de captura
  const streamRef = useRef(null)
  const recorderRef = useRef(null)
  const chunksRef = useRef([])
  const mimeRef = useRef("")
  const shouldProcessRef = useRef(false)
  const audioCtxRef = useRef(null)
  const analyserRef = useRef(null)
  const rafRef = useRef(null)
  const timerRef = useRef(null)
  const speechRecRef = useRef(null)
  const liveFinalRef = useRef("")
  const speechTimingRef = useRef({
    startedAt: 0,
    firstSpeechAt: 0,
    lastSpeechAt: 0,
    hasSpeech: false,
    autoStopping: false,
  })

  useEffect(() => {
    fieldsRef.current = fields
  }, [fields])

  useEffect(() => {
    autoStopRef.current = autoStopOnSilence
  }, [autoStopOnSilence])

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
        llm_online: false,
        detail: "Não foi possível consultar o status do worker de voz.",
      })
    } finally {
      setCheckingStatus(false)
    }
  }, [])

  useEffect(() => {
    fetchWorkerStatus(false)
  }, [fetchWorkerStatus])

  const cleanupAudio = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {})
      audioCtxRef.current = null
    }
    analyserRef.current = null
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (speechRecRef.current) {
      try {
        speechRecRef.current.onend = null
        speechRecRef.current.stop()
      } catch {
        // ignora
      }
      speechRecRef.current = null
    }
    setVoiceEnergy(0)
    setSilenceProgress(0)
  }, [])

  useEffect(() => {
    return () => {
      shouldProcessRef.current = false
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop()
        } catch {
          // ignora
        }
      }
      cleanupAudio()
    }
  }, [cleanupAudio])

  const applyFieldPatch = useCallback((patch, { overwriteAuto = false } = {}) => {
    if (!patch || typeof patch !== "object") return
    setFields((prev) => {
      const next = { ...prev }
      Object.entries(patch).forEach(([key, incoming]) => {
        if (!(key in next)) return
        if (manualEditedRef.current.has(key)) return

        if (key === "recursos") {
          if (!Array.isArray(incoming) || incoming.length === 0) return
          next.recursos = Array.from(new Set([...(prev.recursos || []), ...incoming]))
          return
        }

        const clean = typeof incoming === "string" ? incoming.trim() : ""
        if (!clean) return
        const existing = typeof prev[key] === "string" ? prev[key].trim() : ""
        if (!existing || overwriteAuto) {
          next[key] = clean
        }
      })
      fieldsRef.current = next
      return next
    })
  }, [])

  const handleManualFieldChange = (key, value) => {
    manualEditedRef.current.add(key)
    setFields((prev) => {
      const next = { ...prev, [key]: value }
      fieldsRef.current = next
      return next
    })
  }

  const toggleRecurso = (recurso) => {
    manualEditedRef.current.add("recursos")
    setFields((prev) => {
      const exists = prev.recursos.includes(recurso)
      const nextRecursos = exists
        ? prev.recursos.filter((item) => item !== recurso)
        : [...prev.recursos, recurso]
      const next = { ...prev, recursos: nextRecursos }
      fieldsRef.current = next
      return next
    })
  }

  const startBrowserLiveCaption = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRec) return
    try {
      const rec = new SpeechRec()
      rec.lang = "pt-BR"
      rec.continuous = true
      rec.interimResults = true
      liveFinalRef.current = ""

      rec.onresult = (event) => {
        let interim = ""
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const piece = event.results[i][0]?.transcript || ""
          if (event.results[i].isFinal) {
            liveFinalRef.current = `${liveFinalRef.current} ${piece}`.trim()
          } else {
            interim = `${interim} ${piece}`.trim()
          }
        }
        const combined = `${liveFinalRef.current} ${interim}`.trim()
        setLiveCaption(combined)
      }
      rec.onerror = () => {}
      rec.start()
      speechRecRef.current = rec
    } catch {
      // bônus visual; não bloqueia se não suportado
    }
  }

  const processRecordedAudio = useCallback(
    async (blob, mime) => {
      setStage("transcribing")
      setErrorMsg("")

      let voiceSeconds = null
      try {
        const ext = extensionFromMime(mime)
        const formData = new FormData()
        formData.append("audio", blob, `relato_teia.${ext}`)
        formData.append("language", "pt")

        const tResp = await api.post("api/production/transcribe-audio/", formData, {
          headers: { "Content-Type": "multipart/form-data" },
          timeout: 60000,
        })

        const newPiece = (tResp.data?.text || "").trim()
        voiceSeconds = tResp.data?.processing_seconds ?? null

        if (!newPiece) {
          setErrorMsg("Não captei fala clara nesse trecho. Tente falar um pouco mais perto do microfone.")
          setStage("idle")
          setLiveCaption("")
          return
        }

        const fullTranscript = transcriptRef.current
          ? `${transcriptRef.current}\n\n${newPiece}`
          : newPiece
        transcriptRef.current = fullTranscript
        setTranscript(fullTranscript)
        setLiveCaption("")

        // Preenchimento instantâneo imediato (<1ms) enquanto a IA organiza o restante
        applyFieldPatch(extractLiveFieldsFromSpeech(fullTranscript), { overwriteAuto: false })

        // Refinamento estruturado + BNCC oficial (GPU remota com fallback automático para servidor)
        setStage("structuring")
        const eResp = await api.post(
          "api/production/voice-extract/",
          {
            transcript: fullTranscript,
            current_fields: fieldsRef.current,
          },
          { timeout: 90000 },
        )

        if (eResp.data?.fields) {
          applyFieldPatch(eResp.data.fields, { overwriteAuto: true })
        }

        setTelemetry({
          voiceSeconds,
          llmSeconds: eResp.data?.processing_seconds ?? null,
          llmBackend: eResp.data?.llm_backend || eResp.data?.source || "llm",
          model: eResp.data?.model || "",
        })
      } catch (err) {
        const respData = err?.response?.data || {}
        setErrorMsg(
          respData.erro ||
            respData.detail ||
            "Não foi possível processar a gravação agora.",
        )
        if (respData.offline) {
          fetchWorkerStatus(true)
        }
      } finally {
        setStage("idle")
        setElapsed(0)
        setLiveCaption("")
      }
    },
    [applyFieldPatch, fetchWorkerStatus],
  )

  const stopRecordingAndProcess = useCallback((shouldSend = true) => {
    shouldProcessRef.current = shouldSend
    const rec = recorderRef.current
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop()
      } catch {
        cleanupAudio()
        setStage("idle")
      }
    } else {
      cleanupAudio()
      setStage("idle")
    }
  }, [cleanupAudio])

  const startAudioMonitor = useCallback(
    (stream) => {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext
        if (!AudioCtx) return
        const ctx = new AudioCtx()
        const source = ctx.createMediaStreamSource(stream)
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 256
        analyser.smoothingTimeConstant = 0.8
        source.connect(analyser)

        audioCtxRef.current = ctx
        analyserRef.current = analyser
        const timeData = new Uint8Array(analyser.fftSize)

        speechTimingRef.current = {
          startedAt: Date.now(),
          firstSpeechAt: 0,
          lastSpeechAt: Date.now(),
          hasSpeech: false,
          autoStopping: false,
        }

        const tick = () => {
          if (!analyserRef.current) return
          analyserRef.current.getByteTimeDomainData(timeData)

          let sumSq = 0
          for (let i = 0; i < timeData.length; i += 1) {
            const centered = (timeData[i] - 128) / 128
            sumSq += centered * centered
          }
          const rms = Math.sqrt(sumSq / timeData.length)
          const normalizedEnergy = Math.min(100, Math.round(rms * 420))
          setVoiceEnergy(normalizedEnergy)

          const now = Date.now()
          const st = speechTimingRef.current

          if (rms > 0.018) {
            if (!st.hasSpeech) {
              st.hasSpeech = true
              st.firstSpeechAt = now
            }
            st.lastSpeechAt = now
            setSilenceProgress(0)
          } else if (
            autoStopRef.current &&
            st.hasSpeech &&
            !st.autoStopping &&
            now - st.firstSpeechAt >= MIN_SPEECH_BEFORE_AUTO_STOP_MS
          ) {
            const silentFor = now - st.lastSpeechAt
            if (silentFor > 450) {
              const pct = Math.min(
                100,
                Math.round(((silentFor - 450) / (SILENCE_AUTO_STOP_MS - 450)) * 100),
              )
              setSilenceProgress(pct)
            }
            if (silentFor >= SILENCE_AUTO_STOP_MS) {
              st.autoStopping = true
              stopRecordingAndProcess(true)
              return
            }
          }

          rafRef.current = requestAnimationFrame(tick)
        }

        rafRef.current = requestAnimationFrame(tick)
      } catch {
        // fallback silencioso
      }
    },
    [stopRecordingAndProcess],
  )

  const handleStartListening = async () => {
    if (stage !== "idle") return
    setErrorMsg("")
    setLiveCaption("")

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg("Seu navegador não suporta microfone nesta página (exige HTTPS).")
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      streamRef.current = stream
      chunksRef.current = []
      shouldProcessRef.current = false

      const mime = pickSupportedAudioMime()
      mimeRef.current = mime
      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream)

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data)
        }
      }

      recorder.onstop = () => {
        const shouldSend = shouldProcessRef.current
        const effectiveMime = recorder.mimeType || mimeRef.current || "audio/webm"
        const blob = new Blob(chunksRef.current, { type: effectiveMime })
        chunksRef.current = []
        cleanupAudio()

        if (shouldSend && blob.size > 0) {
          processRecordedAudio(blob, effectiveMime)
        } else {
          setStage("idle")
          setElapsed(0)
          setLiveCaption("")
        }
      }

      recorderRef.current = recorder
      recorder.start(250)
      setStage("listening")
      setElapsed(0)

      timerRef.current = setInterval(() => {
        setElapsed((prev) => prev + 1)
      }, 1000)

      startAudioMonitor(stream)
      startBrowserLiveCaption()
    } catch (err) {
      cleanupAudio()
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        setErrorMsg("Permissão de microfone negada. Libere o microfone na barra de endereço do navegador.")
      } else if (err?.name === "NotFoundError") {
        setErrorMsg("Nenhum microfone foi encontrado neste dispositivo.")
      } else {
        setErrorMsg("Não foi possível acessar o microfone.")
      }
    }
  }

  const handleResetAll = () => {
    if (stage === "listening") {
      stopRecordingAndProcess(false)
    }
    transcriptRef.current = ""
    manualEditedRef.current = new Set()
    fieldsRef.current = EMPTY_FIELDS
    setTranscript("")
    setFields(EMPTY_FIELDS)
    setTelemetry(null)
    setErrorMsg("")
    setLiveCaption("")
    setIsEditing(false)
  }

  const handleProceedToForm = () => {
    navigate("/dashboard/catalogar/manual", {
      state: {
        initialData: {
          ...fields,
          possui_computacao: Boolean(fields.bncc_computacao?.trim()),
          avaliacao: fields.resultados,
        },
      },
    })
  }

  // Sugestão inteligente do próximo passo (modo entrevista natural)
  const hasContent = Boolean(
    transcript.trim() || fields.titulo.trim() || fields.experiencia.trim(),
  )

  const getNextGuidance = () => {
    if (!hasContent) {
      return "Conte naturalmente qual foi a turma, a disciplina, a IA usada, como conduziu a aula e os resultados."
    }
    if (!fields.resultados.trim()) {
      return "Ficou faltando contar os resultados — toque no microfone para complementar ou avance para publicar."
    }
    if (!fields.modelo_ia.trim()) {
      return "Quer tocar no microfone e citar qual ferramenta de IA (ChatGPT, Gemini, Claude...) foi usada?"
    }
    if (!fields.duracao.trim()) {
      return "Se quiser, toque no microfone para informar a duração da aula — ou revise e publique abaixo."
    }
    return "Sua prática está completa! Revise o cartão abaixo ou clique em Continuar para Publicar."
  }

  const bnccList = parseBnccLines(fields.bncc)
  const isVoiceOnline = Boolean(workerStatus?.online)
  const isLlmGpuOnline = Boolean(workerStatus?.llm_online)
  const isBusy = stage === "transcribing" || stage === "structuring"

  return (
    <div className="min-h-screen bg-[#F4F7FE] dark:bg-slate-950 p-4 sm:p-6 md:p-8 pb-24 transition-colors duration-200">
      <div className="w-full max-w-4xl mx-auto space-y-6">
        {/* Topo enxuto */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate("/dashboard/catalogar")}
            className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400 hover:text-[#1565C0] dark:hover:text-blue-400 font-bold text-sm transition-colors cursor-pointer"
          >
            <ArrowLeft size={17} /> Voltar aos Métodos
          </button>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-blue-100/80 dark:bg-blue-900/30 text-[#1565C0] dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
              Beta • Superusuário
            </span>

            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                checkingStatus
                  ? "bg-white dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-700"
                  : isVoiceOnline && isLlmGpuOnline
                    ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"
                    : isVoiceOnline
                      ? "bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/60"
                      : "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60"
              }`}
              title={workerStatus?.detail || ""}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  checkingStatus
                    ? "bg-slate-400 animate-pulse"
                    : isVoiceOnline && isLlmGpuOnline
                      ? "bg-emerald-500"
                      : isVoiceOnline
                        ? "bg-sky-500"
                        : "bg-amber-500"
                }`}
              />
              {checkingStatus
                ? "Verificando GPU..."
                : isVoiceOnline && isLlmGpuOnline
                  ? "Voz GPU + IA GPU Online"
                  : isVoiceOnline
                    ? "Voz GPU • IA Servidor"
                    : "Worker GPU offline"}
            </span>

            <button
              type="button"
              onClick={() => fetchWorkerStatus(true)}
              disabled={checkingStatus}
              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#1565C0] transition-colors cursor-pointer disabled:opacity-50"
              title="Atualizar status da GPU"
            >
              <RefreshCw size={13} className={checkingStatus ? "animate-spin" : ""} />
            </button>
          </div>
        </div>

        {/* PALCO DE VOZ — Estilo Gemini (limpo, centrado, mãos livres) */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm px-6 py-8 sm:py-10 flex flex-col items-center text-center">
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            {hasContent ? "Continue falando para complementar" : "Conte como foi a sua aula"}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 max-w-xl leading-relaxed">
            {getNextGuidance()}
          </p>

          {/* Orbe Central de Voz com Anel Reativo */}
          <div className="relative mt-8 mb-5 flex items-center justify-center">
            {stage === "listening" && (
              <span
                className="absolute rounded-full bg-[#1565C0]/15 dark:bg-blue-400/20 transition-all duration-75 pointer-events-none"
                style={{
                  width: `${104 + Math.round(voiceEnergy * 0.55)}px`,
                  height: `${104 + Math.round(voiceEnergy * 0.55)}px`,
                }}
              />
            )}

            <button
              type="button"
              onClick={
                stage === "listening"
                  ? () => stopRecordingAndProcess(true)
                  : handleStartListening
              }
              disabled={isBusy}
              className={`relative z-10 w-24 h-24 rounded-full flex items-center justify-center text-white shadow-lg transition-all duration-200 cursor-pointer disabled:opacity-70 disabled:cursor-wait ${
                stage === "listening"
                  ? "bg-[#1565C0] hover:bg-[#0D47A1] shadow-blue-900/25 scale-105"
                  : isBusy
                    ? "bg-[#1565C0]/90"
                    : "bg-[#1565C0] hover:bg-[#0D47A1] shadow-blue-900/20 hover:scale-105"
              }`}
              title={
                stage === "listening"
                  ? "Parar agora e organizar"
                  : "Clique e comece a falar"
              }
            >
              {isBusy ? (
                <Loader2 size={34} className="animate-spin" />
              ) : stage === "listening" ? (
                <Square size={26} fill="currentColor" />
              ) : (
                <Mic size={36} />
              )}
            </button>
          </div>

          {/* Estado atual + Barra sutil de auto-envio no silêncio */}
          <div className="min-h-[44px] flex flex-col items-center justify-center w-full max-w-lg">
            {stage === "idle" && (
              <span className="text-xs font-bold text-slate-400 dark:text-slate-500">
                {autoStopOnSilence
                  ? "Toque uma vez para falar — ao terminar, basta pausar que eu processo sozinho."
                  : "Toque para começar e toque novamente quando terminar."}
              </span>
            )}

            {stage === "listening" && (
              <div className="w-full flex flex-col items-center gap-2.5">
                <div className="inline-flex items-center gap-2 text-sm font-extrabold text-[#1565C0] dark:text-blue-400">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                  <span>Ouvindo...</span>
                  <span className="font-mono text-xs bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded-full">
                    {formatTimer(elapsed)}
                  </span>
                </div>

                {/* Legenda ao vivo enquanto fala */}
                {liveCaption && (
                  <p className="text-sm text-slate-700 dark:text-slate-200 italic leading-relaxed max-w-xl">
                    “{liveCaption}”
                  </p>
                )}

                {/* Barra discreta mostrando auto-envio ao pausar */}
                {autoStopOnSilence && silenceProgress > 0 && (
                  <div className="w-48 space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-[#1565C0] transition-all duration-100 rounded-full"
                        style={{ width: `${silenceProgress}%` }}
                      />
                    </div>
                    <p className="text-[11px] font-semibold text-slate-400">
                      Pausa detectada — processando em instantes...
                    </p>
                  </div>
                )}

                <div className="flex items-center gap-2 mt-1">
                  <button
                    type="button"
                    onClick={() => stopRecordingAndProcess(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 text-[#1565C0] dark:text-blue-300 text-xs font-extrabold transition-colors cursor-pointer"
                  >
                    <Check size={14} /> Concluir agora
                  </button>
                  <button
                    type="button"
                    onClick={() => stopRecordingAndProcess(false)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-red-50 text-slate-500 hover:text-red-600 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <X size={13} /> Cancelar
                  </button>
                </div>
              </div>
            )}

            {stage === "transcribing" && (
              <p className="text-sm font-bold text-[#1565C0] dark:text-blue-400">
                Transcrevendo sua fala na RTX 3050...
              </p>
            )}

            {stage === "structuring" && (
              <p className="text-sm font-bold text-[#1565C0] dark:text-blue-400">
                Montando sua prática e cruzando com a BNCC oficial...
              </p>
            )}
          </div>

          {/* Rodapé discreto do palco: switch mãos livres + LGPD */}
          <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 w-full flex flex-wrap items-center justify-between gap-3 text-xs">
            <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-400 font-semibold cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoStopOnSilence}
                onChange={(e) => setAutoStopOnSilence(e.target.checked)}
                className="rounded border-slate-300 text-[#1565C0] focus:ring-[#1565C0]"
              />
              <span>Enviar automaticamente ao pausar a fala</span>
            </label>

            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
              <ShieldCheck size={14} className="text-[#1565C0] dark:text-blue-400 shrink-0" />
              <span>Áudio descartado imediatamente após transcrever (LGPD)</span>
            </span>
          </div>

          {errorMsg && (
            <div className="mt-4 w-full rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 flex items-center gap-2 text-xs font-medium text-amber-900 dark:text-amber-200 text-left">
              <AlertTriangle size={15} className="text-amber-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* CARTÃO PROGRESSIVO DA PRÁTICA (aparece limpo assim que o professor fala) */}
        {hasContent && (
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm p-6 sm:p-7 space-y-5">
            {/* Cabeçalho do Cartão */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-[#1565C0] dark:text-blue-400">
                  <Sparkles size={14} /> Prática Montada por Voz
                </span>

                {telemetry && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    <Cpu size={11} />
                    {telemetry.voiceSeconds !== null && `Voz ${telemetry.voiceSeconds}s`}
                    {telemetry.llmSeconds !== null && ` · IA ${telemetry.llmSeconds}s`}
                    {telemetry.llmBackend === "gpu_remota"
                      ? " (RTX 3050)"
                      : telemetry.llmBackend === "servidor_local"
                        ? " (Servidor)"
                        : ""}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditing((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    isEditing
                      ? "bg-[#1565C0] text-white border-[#1565C0]"
                      : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-300"
                  }`}
                >
                  {isEditing ? <Check size={13} /> : <Pencil size={13} />}
                  <span>{isEditing ? "Concluir edição" : "Editar campos"}</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetAll}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                  title="Começar do zero"
                >
                  <Trash2 size={13} /> Limpar
                </button>
              </div>
            </div>

            {/* MODO VISUALIZAÇÃO LIMPA (Cartão bonito estilo T.E.I.A) */}
            {!isEditing ? (
              <div className="space-y-5">
                {/* Título + Chips de Metadados */}
                <div>
                  <h2
                    onClick={() => setIsEditing(true)}
                    className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight cursor-pointer hover:text-[#1565C0] transition-colors"
                    title="Clique para editar"
                  >
                    {fields.titulo || "Título em definição..."}
                  </h2>

                  <div className="flex flex-wrap items-center gap-2 mt-3">
                    {fields.disciplina && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-blue-50 dark:bg-blue-950/50 text-[#1565C0] dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60">
                        <BookOpen size={12} /> {fields.disciplina}
                      </span>
                    )}
                    {fields.nivel && (
                      <span className="px-3 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                        {fields.nivel}
                      </span>
                    )}
                    {fields.categoria && (
                      <span className="px-3 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                        {fields.categoria}
                      </span>
                    )}
                    {fields.modelo_ia && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/50">
                        <Sparkles size={11} /> {fields.modelo_ia}
                      </span>
                    )}
                    {fields.duracao && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        <Clock size={11} /> {fields.duracao}
                      </span>
                    )}
                  </div>
                </div>

                {/* Habilidades BNCC Oficiais */}
                {bnccList.length > 0 && (
                  <div className="rounded-2xl bg-[#F4F7FE]/80 dark:bg-slate-800/50 border border-blue-100 dark:border-slate-700 p-4 space-y-2.5">
                    <p className="text-[11px] font-black uppercase tracking-wider text-[#1565C0] dark:text-blue-400 flex items-center gap-1.5">
                      <Target size={13} /> Habilidades Oficiais da BNCC
                    </p>
                    <div className="space-y-2">
                      {bnccList.map((item, idx) => (
                        <div key={idx} className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                          {item.codigo && (
                            <span className="inline-block font-mono font-extrabold text-[11px] px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 text-[#1565C0] dark:text-blue-300 border border-blue-200 dark:border-blue-800 mr-2">
                              {item.codigo}
                            </span>
                          )}
                          <span>{item.descricao}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Metodologia */}
                {fields.metodologia && (
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1.5">
                      <Lightbulb size={12} /> Metodologia
                    </p>
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {fields.metodologia}
                    </p>
                  </div>
                )}

                {/* Relato da Experiência */}
                {fields.experiencia && (
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-1.5 flex items-center gap-1.5">
                      <MessageSquareText size={12} /> Relato da Experiência
                    </p>
                    <div className="space-y-2.5 text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                      {fields.experiencia}
                    </div>
                  </div>
                )}

                {/* Resultados */}
                {fields.resultados && (
                  <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-900/60 p-4">
                    <p className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-1">
                      Resultados / Avaliação
                    </p>
                    <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                      {fields.resultados}
                    </p>
                  </div>
                )}

                {/* Recursos */}
                {fields.recursos.length > 0 && (
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-2">
                      Recursos Utilizados
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {fields.recursos.map((r) => (
                        <span
                          key={r}
                          className="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700"
                        >
                          {r}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Prompts de IA */}
                {fields.prompts_ia && (
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-4">
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-1">
                      Prompts de IA Utilizados
                    </p>
                    <p className="text-xs sm:text-sm font-mono text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                      {fields.prompts_ia}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              /* MODO EDIÇÃO INLINE (só aparece quando o usuário clica em "Editar campos") */
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                    Título da Prática
                  </label>
                  <input
                    type="text"
                    value={fields.titulo}
                    onChange={(e) => handleManualFieldChange("titulo", e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 px-3.5 py-2 text-sm font-semibold text-slate-900 dark:text-white focus:border-[#1565C0] outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                      Disciplina
                    </label>
                    <input
                      type="text"
                      value={fields.disciplina}
                      onChange={(e) => handleManualFieldChange("disciplina", e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-[#1565C0] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                      Nível de Ensino
                    </label>
                    <select
                      value={fields.nivel}
                      onChange={(e) => handleManualFieldChange("nivel", e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-[#1565C0] outline-none"
                    >
                      <option value="">Selecionar...</option>
                      {NIVEIS_OPCOES.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                      Categoria
                    </label>
                    <select
                      value={fields.categoria}
                      onChange={(e) => handleManualFieldChange("categoria", e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-[#1565C0] outline-none"
                    >
                      <option value="">Selecionar...</option>
                      {CATEGORIAS_OPCOES.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                      Ferramenta de IA
                    </label>
                    <input
                      type="text"
                      value={fields.modelo_ia}
                      onChange={(e) => handleManualFieldChange("modelo_ia", e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-[#1565C0] outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                      Duração
                    </label>
                    <input
                      type="text"
                      value={fields.duracao}
                      onChange={(e) => handleManualFieldChange("duracao", e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-[#1565C0] outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                    Metodologia
                  </label>
                  <input
                    type="text"
                    value={fields.metodologia}
                    onChange={(e) => handleManualFieldChange("metodologia", e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-[#1565C0] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">
                    Recursos Utilizados
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {RECURSOS_OPCOES.map((r) => {
                      const active = fields.recursos.includes(r)
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => toggleRecurso(r)}
                          className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                            active
                              ? "bg-[#1565C0] text-white border-[#1565C0]"
                              : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                          }`}
                        >
                          {r}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                    Habilidades BNCC
                  </label>
                  <textarea
                    rows={3}
                    value={fields.bncc}
                    onChange={(e) => handleManualFieldChange("bncc", e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-white focus:border-[#1565C0] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                    Relato da Experiência
                  </label>
                  <textarea
                    rows={5}
                    value={fields.experiencia}
                    onChange={(e) => handleManualFieldChange("experiencia", e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-[#1565C0] outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                      Resultados / Avaliação
                    </label>
                    <textarea
                      rows={3}
                      value={fields.resultados}
                      onChange={(e) => handleManualFieldChange("resultados", e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-[#1565C0] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                      Prompts de IA Utilizados
                    </label>
                    <textarea
                      rows={3}
                      value={fields.prompts_ia}
                      onChange={(e) => handleManualFieldChange("prompts_ia", e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-[#1565C0] outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Barra de ações finais */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleStartListening}
                disabled={stage !== "idle"}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F4F7FE] dark:bg-slate-800 hover:bg-blue-100/70 text-[#1565C0] dark:text-blue-300 text-sm font-extrabold border border-blue-200/70 dark:border-slate-700 transition-colors cursor-pointer disabled:opacity-40"
              >
                <Mic size={16} />
                <span>Complementar falando</span>
              </button>

              <button
                type="button"
                onClick={handleProceedToForm}
                disabled={stage !== "idle"}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-sm font-extrabold shadow-sm transition-colors cursor-pointer disabled:opacity-40"
              >
                <span>Revisar e Publicar</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default CatalogacaoVoz
