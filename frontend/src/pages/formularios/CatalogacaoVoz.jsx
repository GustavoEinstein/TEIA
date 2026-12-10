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
  ArrowRight,
  Pencil,
  Check,
  Sparkles,
  BookOpen,
  Clock,
  Target,
  Lightbulb,
  MessageSquareText,
  CheckCircle2,
  HeartHandshake,
} from "lucide-react"
import api from "../../services/api"
import TeiaVoiceWave from "../../components/TeiaVoiceWave"
import {
  CATEGORIAS_OPCOES,
  NIVEIS_OPCOES,
  RECURSOS_OPCOES,
  extractLiveFieldsFromSpeech,
} from "../../utils/voiceFieldExtractor"

// 4,2 segundos de pausa natural (faixa ideal de 3 a 5s para o professor respirar e pensar sem cortes)
const SILENCE_AUTO_STOP_MS = 4200
const SILENCE_FEEDBACK_DELAY_MS = 1600
const MIN_SPEECH_BEFORE_AUTO_STOP_MS = 1200

const CALM_STRUCTURING_MESSAGES = [
  "Acolhendo o seu relato com atenção...",
  "Organizando os momentos principais da sua aula...",
  "Conectando sua prática às habilidades oficiais da BNCC...",
  "Preparando sua ficha com carinho — você poderá revisar e ajustar tudo depois.",
]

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

  // Ciclo de voz estilo Siri / Google Assistente (idle -> listening -> transcribing -> structuring)
  const [stage, setStage] = useState("idle")
  const [autoStopOnSilence, setAutoStopOnSilence] = useState(true)
  const autoStopRef = useRef(true)
  const [elapsed, setElapsed] = useState(0)
  const [voiceEnergy, setVoiceEnergy] = useState(0) // 0..100 para halo do botão
  const energyNormalizedRef = useRef(0) // 0..1 em alta frequência para o canvas Siri
  const [silenceProgress, setSilenceProgress] = useState(0)
  const [calmMsgIndex, setCalmMsgIndex] = useState(0)
  const [liveCaption, setLiveCaption] = useState("")
  const [transcript, setTranscript] = useState("")
  const transcriptRef = useRef("")
  const [telemetry, setTelemetry] = useState(null)
  const [errorMsg, setErrorMsg] = useState("")

  // Status do serviço de voz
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

  // Rotaciona mensagens acolhedoras durante o processamento para reduzir ansiedade docente
  useEffect(() => {
    if (stage !== "transcribing" && stage !== "structuring") {
      setCalmMsgIndex(0)
      return undefined
    }
    setCalmMsgIndex(stage === "transcribing" ? 0 : 1)
    const id = setInterval(() => {
      setCalmMsgIndex((prev) => (prev + 1) % CALM_STRUCTURING_MESSAGES.length)
    }, 2400)
    return () => clearInterval(id)
  }, [stage])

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
        detail: "Assistente de voz temporariamente indisponível.",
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
    energyNormalizedRef.current = 0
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
      // bônus visual
    }
  }

  const processRecordedAudio = useCallback(
    async (blob, mime) => {
      setStage("transcribing")
      setErrorMsg("")

      try {
        const ext = extensionFromMime(mime)
        const formData = new FormData()
        formData.append("audio", blob, `relato_teia.${ext}`)
        formData.append("language", "pt")

        const tResp = await api.post("api/production/transcribe-audio/", formData, {
          timeout: 60000,
        })

        const newPiece = (tResp.data?.text || "").trim()

        if (!newPiece) {
          setErrorMsg("Não conseguimos ouvir com clareza esse trecho. Sem problemas — toque no microfone e tente falar um pouco mais perto.")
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

        applyFieldPatch(extractLiveFieldsFromSpeech(fullTranscript), { overwriteAuto: false })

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
          ready: true,
        })
      } catch (err) {
        const respData = err?.response?.data || {}
        setErrorMsg(
          respData.erro ||
            respData.detail ||
            "Tivemos uma instabilidade momentânea ao organizar sua fala. Você pode tentar novamente.",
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
        analyser.smoothingTimeConstant = 0.78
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
          const normalized = Math.min(1, rms * 5.2)
          energyNormalizedRef.current = normalized
          setVoiceEnergy(Math.round(normalized * 100))

          const now = Date.now()
          const st = speechTimingRef.current

          if (rms > 0.017) {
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
            if (silentFor > SILENCE_FEEDBACK_DELAY_MS) {
              const pct = Math.min(
                100,
                Math.round(
                  ((silentFor - SILENCE_FEEDBACK_DELAY_MS) /
                    (SILENCE_AUTO_STOP_MS - SILENCE_FEEDBACK_DELAY_MS)) *
                    100,
                ),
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
      setErrorMsg("Seu navegador não permite acesso ao microfone nesta página.")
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
        setErrorMsg("Para falar, libere o acesso ao microfone no ícone do cadeado da barra de endereço.")
      } else if (err?.name === "NotFoundError") {
        setErrorMsg("Nenhum microfone foi encontrado neste dispositivo.")
      } else {
        setErrorMsg("Não foi possível iniciar o microfone agora.")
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

  const hasContent = Boolean(
    transcript.trim() || fields.titulo.trim() || fields.experiencia.trim(),
  )

  const getNextGuidance = () => {
    if (!hasContent) {
      return "Fale no seu ritmo, como se estivesse contando para um colega: turma, disciplina, ferramenta de IA usada, como foi a aula e como os alunos reagiram."
    }
    if (!fields.resultados.trim()) {
      return "Ótimo relato! Se quiser, toque no microfone para contar como os alunos reagiram nos resultados — ou siga direto para revisar."
    }
    if (!fields.modelo_ia.trim()) {
      return "Faltou só dizer qual ferramenta de IA você usou — toque no microfone para acrescentar ou edite no cartão abaixo."
    }
    if (!fields.duracao.trim()) {
      return "Se quiser, toque no microfone para informar a duração da atividade — ou revise e publique abaixo."
    }
    return "Sua prática está organizada! Revise com calma abaixo — nada é publicado sem a sua confirmação."
  }

  const bnccList = parseBnccLines(fields.bncc)
  const bnccCompList = parseBnccLines(fields.bncc_computacao)
  const isVoiceOnline = Boolean(workerStatus?.online)
  const isBusy = stage === "transcribing" || stage === "structuring"
  const waveMode = stage === "listening" ? "listening" : isBusy ? "processing" : "idle"

  const statusTooltip = isVoiceOnline
    ? "Assistente de voz ativo e pronto para ouvir seu relato."
    : "Assistente de voz temporariamente indisponível. Tente atualizar em alguns instantes."

  const telemetryTooltip = telemetry
    ? "Relato transcrito e organizado automaticamente pela IA do T.E.I.A."
    : ""

  const processingSteps = [
    { id: 1, label: "Ouvindo seu relato", done: stage === "structuring", active: stage === "transcribing" },
    { id: 2, label: "Organizando a prática", done: false, active: stage === "structuring" && calmMsgIndex < 2 },
    { id: 3, label: "Alinhando à BNCC", done: false, active: stage === "structuring" && calmMsgIndex >= 2 },
  ]

  return (
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] p-4 sm:p-6 md:p-8 pb-24 transition-colors duration-200">
      <div className="w-full max-w-4xl mx-auto space-y-6">
        {/* Topo sereno e limpo */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate("/dashboard/catalogar")}
            className="inline-flex items-center gap-2 text-[#546862] dark:text-[#B6C2BC] hover:text-[#762F3D] dark:hover:text-[#D4AD7A] font-bold text-sm transition-colors cursor-pointer"
          >
            <ArrowLeft size={17} /> Voltar aos Métodos
          </button>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-blue-50 dark:bg-blue-950/60 text-[#762F3D] dark:text-[#D4AD7A] border border-blue-200/80 dark:border-blue-800/60">
              Beta
            </span>

            <span
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border ${
                checkingStatus
                  ? "bg-[#FAF7F0] dark:bg-[#1B2A26] text-slate-500 border-[#C49A65]/40 dark:border-[#C49A65]/25"
                  : isVoiceOnline
                    ? "bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/90 dark:border-emerald-800/60"
                    : "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60"
              }`}
              title={statusTooltip}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  checkingStatus
                    ? "bg-slate-400 animate-pulse"
                    : isVoiceOnline
                      ? "bg-emerald-500"
                      : "bg-amber-500"
                }`}
              />
              {checkingStatus
                ? "Preparando assistente..."
                : isVoiceOnline
                  ? "Assistente de voz disponível"
                  : "Assistente temporariamente indisponível"}
            </span>

            <button
              type="button"
              onClick={() => fetchWorkerStatus(true)}
              disabled={checkingStatus}
              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-slate-400 hover:text-[#762F3D] transition-colors cursor-pointer disabled:opacity-50"
              title="Atualizar disponibilidade"
            >
              <RefreshCw size={13} className={checkingStatus ? "animate-spin" : ""} />
            </button>
          </div>
        </div>

        {/* PALCO DE VOZ — Visual Siri / Google Assistente com a identidade leve do T.E.I.A */}
        <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm px-5 sm:px-8 py-8 sm:py-10 flex flex-col items-center text-center relative overflow-hidden">
          {/* Halo ambiente sutil no topo */}
          <div
            className={`pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[420px] h-[220px] rounded-full blur-3xl transition-opacity duration-500 ${
              stage === "listening"
                ? "bg-gradient-to-r from-blue-300/35 via-sky-300/30 to-teal-300/30 opacity-100"
                : isBusy
                  ? "bg-gradient-to-r from-blue-200/30 via-teal-200/25 to-blue-200/30 opacity-90"
                  : "bg-blue-100/40 dark:bg-blue-950/30 opacity-60"
            }`}
          />

          <div className="relative z-10 max-w-xl">
            <div className="inline-flex items-center justify-center gap-2 mb-3 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-[#F4F7FE] dark:bg-blue-950/50 text-[#762F3D] dark:text-[#D4AD7A] border border-blue-200/70 dark:border-blue-800/60">
                <HeartHandshake size={13} /> Assistente de Voz T.E.I.A
              </span>
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-widest bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60">
                Versão Beta
              </span>
            </div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight">
              {stage === "listening"
                ? "Estou te ouvindo, professor"
                : isBusy
                  ? "Cuidando do seu relato..."
                  : hasContent
                    ? "Quer complementar algum detalhe?"
                    : "Conte como foi a sua aula"}
            </h1>
            <p className="text-sm text-[#546862] dark:text-[#B6C2BC] mt-2 leading-relaxed">
              {stage === "listening"
                ? "Fale com tranquilidade, no seu ritmo. Pode fazer pequenas pausas para pensar."
                : isBusy
                  ? CALM_STRUCTURING_MESSAGES[calmMsgIndex]
                  : getNextGuidance()}
            </p>
          </div>

          {/* Orbe Central Estilo Assistente com Halos Concêntricos T.E.I.A */}
          <div className="relative z-10 mt-7 mb-2 flex items-center justify-center h-36 w-36">
            {/* Halo externo suave (verde-azulado institucional) */}
            <span
              className={`absolute rounded-full transition-all duration-150 pointer-events-none ${
                stage === "listening"
                  ? "bg-gradient-to-tr from-[#762F3D]/20 via-[#2196F3]/20 to-[#00897B]/20"
                  : isBusy
                    ? "bg-gradient-to-tr from-[#762F3D]/15 via-[#2196F3]/15 to-[#00897B]/15 animate-pulse"
                    : "bg-[#762F3D]/8"
              }`}
              style={{
                width: stage === "listening" ? `${112 + Math.round(voiceEnergy * 0.44)}px` : "116px",
                height: stage === "listening" ? `${112 + Math.round(voiceEnergy * 0.44)}px` : "116px",
              }}
            />

            {/* Halo intermediário */}
            <span
              className={`absolute rounded-full transition-all duration-100 pointer-events-none ${
                stage === "listening"
                  ? "bg-gradient-to-br from-[#762F3D]/25 to-[#00897B]/20"
                  : "bg-blue-100/60 dark:bg-blue-900/25"
              }`}
              style={{
                width: stage === "listening" ? `${96 + Math.round(voiceEnergy * 0.28)}px` : "100px",
                height: stage === "listening" ? `${96 + Math.round(voiceEnergy * 0.28)}px` : "100px",
              }}
            />

            {/* Botão principal */}
            <button
              type="button"
              onClick={
                stage === "listening"
                  ? () => stopRecordingAndProcess(true)
                  : handleStartListening
              }
              disabled={isBusy}
              className={`relative z-10 w-[84px] h-[84px] rounded-full flex items-center justify-center text-white shadow-xl transition-all duration-200 cursor-pointer disabled:cursor-wait ${
                stage === "listening"
                  ? "bg-gradient-to-br from-[#762F3D] via-[#1976D2] to-[#00897B] shadow-blue-900/25 scale-105"
                  : isBusy
                    ? "bg-gradient-to-br from-[#762F3D] to-[#00897B] opacity-90"
                    : "bg-gradient-to-br from-[#762F3D] to-[#1E88E5] hover:from-[#0D47A1] hover:to-[#762F3D] shadow-blue-900/20 hover:scale-105"
              }`}
              title={
                stage === "listening"
                  ? "Finalizar relato agora"
                  : "Toque e comece a falar"
              }
            >
              {isBusy ? (
                <Sparkles size={30} className="animate-pulse" />
              ) : stage === "listening" ? (
                <Square size={22} fill="currentColor" className="rounded-sm" />
              ) : (
                <Mic size={34} />
              )}
            </button>
          </div>

          {/* Ondas Fluidas Estilo Siri / Google Assistente reagindo à voz */}
          <div className="relative z-10 w-full my-1">
            <TeiaVoiceWave mode={waveMode} energyRef={energyNormalizedRef} />
          </div>

          {/* Área de feedback dinâmico (legenda, pausa ou etapas calmas de organização) */}
          <div className="relative z-10 min-h-[64px] flex flex-col items-center justify-center w-full max-w-xl">
            {stage === "idle" && (
              <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                {autoStopOnSilence
                  ? "Toque uma vez para falar — quando terminar, basta fazer uma pausa de 4 segundos."
                  : "Toque para começar a falar e toque novamente quando concluir."}
              </span>
            )}

            {stage === "listening" && (
              <div className="w-full flex flex-col items-center gap-3">
                <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[#762F3D] dark:text-[#D4AD7A] bg-[#F4F7FE] dark:bg-blue-950/60 px-3 py-1 rounded-full border border-blue-100 dark:border-blue-900/50">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Escutando sua voz</span>
                  <span className="font-mono text-slate-500 dark:text-slate-300">
                    {formatTimer(elapsed)}
                  </span>
                </div>

                {/* Legenda ao vivo enquanto o professor fala */}
                {liveCaption && (
                  <p className="text-sm text-[#3B514A] dark:text-[#EAE4D6] italic leading-relaxed px-2">
                    “{liveCaption}”
                  </p>
                )}

                {/* Indicador gentil de pausa (só aparece após 1,6s em silêncio e vai até 4,2s) */}
                {autoStopOnSilence && silenceProgress > 0 && (
                  <div className="w-64 space-y-1.5">
                    <div className="h-1.5 w-full rounded-full bg-[#EAE4D6] dark:bg-[#223530] overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#762F3D] to-[#00897B] transition-all duration-100 rounded-full"
                        style={{ width: `${silenceProgress}%` }}
                      />
                    </div>
                    <p className="text-[11px] font-semibold text-slate-400">
                      Pausa percebida — continue falando ou aguarde para organizarmos.
                    </p>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => stopRecordingAndProcess(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#762F3D] hover:bg-[#5E232F] text-white text-xs font-extrabold shadow-sm transition-colors cursor-pointer"
                  >
                    <Check size={14} /> Terminei de falar
                  </button>
                  <button
                    type="button"
                    onClick={() => stopRecordingAndProcess(false)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#EAE4D6] dark:bg-[#223530] hover:bg-red-50 text-slate-500 hover:text-red-600 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <X size={13} /> Cancelar
                  </button>
                </div>
              </div>
            )}

            {/* Etapas visuais calmas e acolhedoras voltadas à docência */}
            {isBusy && (
              <div className="w-full flex flex-col items-center gap-3 mt-1">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {processingSteps.map((step) => (
                    <span
                      key={step.id}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all duration-300 ${
                        step.done
                          ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"
                          : step.active
                            ? "bg-blue-50 dark:bg-blue-950/50 text-[#762F3D] dark:text-[#D4AD7A] border-[#C49A65]/45 dark:border-[#C49A65]/30 shadow-xs"
                            : "bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 text-slate-400 dark:text-slate-500 border-slate-200/70 dark:border-slate-700"
                      }`}
                    >
                      {step.done ? (
                        <CheckCircle2 size={13} />
                      ) : step.active ? (
                        <span className="w-2 h-2 rounded-full bg-[#762F3D] animate-ping" />
                      ) : (
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
                      )}
                      {step.label}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Rodapé discreto */}
          <div className="relative z-10 mt-6 pt-4 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20 w-full flex flex-wrap items-center justify-between gap-3 text-xs">
            <label className="inline-flex items-center gap-2 text-[#4C625B] dark:text-[#B6C2BC] font-semibold cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoStopOnSilence}
                onChange={(e) => setAutoStopOnSilence(e.target.checked)}
                className="rounded border-slate-300 text-[#762F3D] focus:ring-[#762F3D]"
              />
              <span>Finalizar automaticamente após pausa (~4s)</span>
            </label>

            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
              <ShieldCheck size={14} className="text-[#762F3D] dark:text-[#D4AD7A] shrink-0" />
              <span>Privacidade garantida: nenhum áudio é armazenado (LGPD)</span>
            </span>
          </div>

          {errorMsg && (
            <div className="relative z-10 mt-4 w-full rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 flex items-center gap-2 text-xs font-medium text-amber-900 dark:text-amber-200 text-left">
              <AlertTriangle size={15} className="text-amber-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* CARTÃO PROGRESSIVO DA PRÁTICA */}
        {hasContent && (
          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm p-6 sm:p-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#C49A65]/25 dark:border-[#C49A65]/20">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-[#762F3D] dark:text-[#D4AD7A]">
                  <Sparkles size={14} /> Prática Organizada
                </span>

                {telemetry && (
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60"
                    title={telemetryTooltip}
                  >
                    <CheckCircle2 size={11} /> Pronta para sua revisão
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditing((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    isEditing
                      ? "bg-[#762F3D] text-white border-[#762F3D]"
                      : "bg-[#F3EFE5] dark:bg-[#141F1C] text-[#3B514A] dark:text-[#EAE4D6] border-[#C49A65]/40 dark:border-[#C49A65]/25 hover:border-blue-300"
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

            {!isEditing ? (
              <div className="space-y-5">
                <div>
                  <h2
                    onClick={() => setIsEditing(true)}
                    className="text-xl sm:text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight cursor-pointer hover:text-[#762F3D] transition-colors"
                    title="Clique para editar"
                  >
                    {fields.titulo || "Título em definição..."}
                  </h2>

                  <div className="flex flex-wrap items-center gap-2 mt-3">
                    {fields.disciplina && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-blue-50 dark:bg-blue-950/50 text-[#762F3D] dark:text-[#D4AD7A] border border-blue-200/80 dark:border-blue-800/60">
                        <BookOpen size={12} /> {fields.disciplina}
                      </span>
                    )}
                    {fields.nivel && (
                      <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#EAE4D6]">
                        {fields.nivel}
                      </span>
                    )}
                    {fields.categoria && (
                      <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#EAE4D6]">
                        {fields.categoria}
                      </span>
                    )}
                    {fields.modelo_ia && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/50">
                        <Sparkles size={11} /> {fields.modelo_ia}
                      </span>
                    )}
                    {fields.duracao && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-[#EAE4D6] dark:bg-[#223530] text-[#485E57] dark:text-[#C9C4B6]">
                        <Clock size={11} /> {fields.duracao}
                      </span>
                    )}
                  </div>
                </div>

                {bnccList.length > 0 && (
                  <div className="rounded-2xl bg-[#F4F7FE]/80 dark:bg-slate-800/50 border border-blue-100 dark:border-slate-700 p-4 space-y-2.5">
                    <p className="text-[11px] font-black uppercase tracking-wider text-[#762F3D] dark:text-[#D4AD7A] flex items-center gap-1.5">
                      <Target size={13} /> Habilidades Oficiais da BNCC
                    </p>
                    <div className="space-y-2">
                      {bnccList.map((item, idx) => (
                        <div key={idx} className="text-xs sm:text-sm text-[#3B514A] dark:text-[#EAE4D6] leading-relaxed">
                          {item.codigo && (
                            <span className="inline-block font-mono font-extrabold text-[11px] px-2 py-0.5 rounded-md bg-[#FAF7F0] dark:bg-[#1B2A26] text-[#762F3D] dark:text-[#D4AD7A] border border-[#C49A65]/45 dark:border-[#C49A65]/30 mr-2">
                              {item.codigo}
                            </span>
                          )}
                          <span>{item.descricao}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {bnccCompList.length > 0 && (
                  <div className="rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-200/70 dark:border-indigo-900/60 p-4 space-y-2.5">
                    <p className="text-[11px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                      <Target size={13} /> BNCC Computação
                    </p>
                    <div className="space-y-2">
                      {bnccCompList.map((item, idx) => (
                        <div key={idx} className="text-xs sm:text-sm text-[#3B514A] dark:text-[#EAE4D6] leading-relaxed">
                          {item.codigo && (
                            <span className="inline-block font-mono font-extrabold text-[11px] px-2 py-0.5 rounded-md bg-[#FAF7F0] dark:bg-[#1B2A26] text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 mr-2">
                              {item.codigo}
                            </span>
                          )}
                          <span>{item.descricao}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {fields.metodologia && (
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1.5">
                      <Lightbulb size={12} /> Metodologia
                    </p>
                    <p className="text-sm text-[#3B514A] dark:text-[#D7D2C6] leading-relaxed">
                      {fields.metodologia}
                    </p>
                  </div>
                )}

                {fields.experiencia && (
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-1.5 flex items-center gap-1.5">
                      <MessageSquareText size={12} /> Relato da Experiência
                    </p>
                    <div className="space-y-2.5 text-sm text-[#263C36] dark:text-[#F3EFE5] leading-relaxed whitespace-pre-line">
                      {fields.experiencia}
                    </div>
                  </div>
                )}

                {fields.resultados && (
                  <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-900/60 p-4">
                    <p className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-1">
                      Resultados / Avaliação
                    </p>
                    <p className="text-sm text-[#263C36] dark:text-[#F3EFE5] leading-relaxed">
                      {fields.resultados}
                    </p>
                  </div>
                )}

                {fields.recursos.length > 0 && (
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-2">
                      Recursos Utilizados
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {fields.recursos.map((r) => (
                        <span
                          key={r}
                          className="px-2.5 py-1 rounded-full text-xs font-bold bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#D7D2C6] border border-slate-200/80 dark:border-slate-700"
                        >
                          {r}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {fields.prompts_ia && (
                  <div className="rounded-2xl bg-[#F3EFE5] dark:bg-[#141F1C]/60 border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-4">
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-1">
                      Prompts de IA Utilizados
                    </p>
                    <p className="text-xs sm:text-sm font-mono text-[#3B514A] dark:text-[#D7D2C6] leading-relaxed whitespace-pre-line">
                      {fields.prompts_ia}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-extrabold text-[#3B514A] dark:text-[#D7D2C6] mb-1">
                    Título da Prática
                  </label>
                  <input
                    type="text"
                    value={fields.titulo}
                    onChange={(e) => handleManualFieldChange("titulo", e.target.value)}
                    className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-slate-50/50 dark:bg-slate-950/50 px-3.5 py-2 text-sm font-semibold text-[#263C36] dark:text-[#F3EFE5] focus:border-[#762F3D] outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-extrabold text-[#3B514A] dark:text-[#D7D2C6] mb-1">
                      Disciplina
                    </label>
                    <input
                      type="text"
                      value={fields.disciplina}
                      onChange={(e) => handleManualFieldChange("disciplina", e.target.value)}
                      className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-slate-50/50 dark:bg-slate-950/50 px-3 py-2 text-sm text-[#263C36] dark:text-[#F3EFE5] focus:border-[#762F3D] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-[#3B514A] dark:text-[#D7D2C6] mb-1">
                      Nível de Ensino
                    </label>
                    <select
                      value={fields.nivel}
                      onChange={(e) => handleManualFieldChange("nivel", e.target.value)}
                      className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-slate-50/50 dark:bg-slate-950/50 px-3 py-2 text-sm text-[#263C36] dark:text-[#F3EFE5] focus:border-[#762F3D] outline-none"
                    >
                      <option value="">Selecionar...</option>
                      {NIVEIS_OPCOES.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-[#3B514A] dark:text-[#D7D2C6] mb-1">
                      Categoria
                    </label>
                    <select
                      value={fields.categoria}
                      onChange={(e) => handleManualFieldChange("categoria", e.target.value)}
                      className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-slate-50/50 dark:bg-slate-950/50 px-3 py-2 text-sm text-[#263C36] dark:text-[#F3EFE5] focus:border-[#762F3D] outline-none"
                    >
                      <option value="">Selecionar...</option>
                      {CATEGORIAS_OPCOES.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-[#3B514A] dark:text-[#D7D2C6] mb-1">
                      Ferramenta de IA
                    </label>
                    <input
                      type="text"
                      value={fields.modelo_ia}
                      onChange={(e) => handleManualFieldChange("modelo_ia", e.target.value)}
                      className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-slate-50/50 dark:bg-slate-950/50 px-3 py-2 text-sm text-[#263C36] dark:text-[#F3EFE5] focus:border-[#762F3D] outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-extrabold text-[#3B514A] dark:text-[#D7D2C6] mb-1">
                      Duração
                    </label>
                    <input
                      type="text"
                      value={fields.duracao}
                      onChange={(e) => handleManualFieldChange("duracao", e.target.value)}
                      className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-slate-50/50 dark:bg-slate-950/50 px-3 py-2 text-sm text-[#263C36] dark:text-[#F3EFE5] focus:border-[#762F3D] outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[#3B514A] dark:text-[#D7D2C6] mb-1">
                    Metodologia
                  </label>
                  <input
                    type="text"
                    value={fields.metodologia}
                    onChange={(e) => handleManualFieldChange("metodologia", e.target.value)}
                    className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-slate-50/50 dark:bg-slate-950/50 px-3.5 py-2 text-sm text-[#263C36] dark:text-[#F3EFE5] focus:border-[#762F3D] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[#3B514A] dark:text-[#D7D2C6] mb-1.5">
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
                              ? "bg-[#762F3D] text-white border-[#762F3D]"
                              : "bg-[#F3EFE5] dark:bg-[#141F1C] text-[#485E57] dark:text-[#C9C4B6] border-[#C49A65]/40 dark:border-[#C49A65]/25"
                          }`}
                        >
                          {r}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[#3B514A] dark:text-[#D7D2C6] mb-1">
                    Habilidades BNCC
                  </label>
                  <textarea
                    rows={3}
                    value={fields.bncc}
                    onChange={(e) => handleManualFieldChange("bncc", e.target.value)}
                    className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-slate-50/50 dark:bg-slate-950/50 px-3.5 py-2 text-xs sm:text-sm text-[#263C36] dark:text-[#F3EFE5] focus:border-[#762F3D] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[#3B514A] dark:text-[#D7D2C6] mb-1">
                    Relato da Experiência
                  </label>
                  <textarea
                    rows={5}
                    value={fields.experiencia}
                    onChange={(e) => handleManualFieldChange("experiencia", e.target.value)}
                    className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-slate-50/50 dark:bg-slate-950/50 px-3.5 py-2 text-sm text-[#263C36] dark:text-[#F3EFE5] focus:border-[#762F3D] outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-extrabold text-[#3B514A] dark:text-[#D7D2C6] mb-1">
                      Resultados / Avaliação
                    </label>
                    <textarea
                      rows={3}
                      value={fields.resultados}
                      onChange={(e) => handleManualFieldChange("resultados", e.target.value)}
                      className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-slate-50/50 dark:bg-slate-950/50 px-3.5 py-2 text-sm text-[#263C36] dark:text-[#F3EFE5] focus:border-[#762F3D] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-[#3B514A] dark:text-[#D7D2C6] mb-1">
                      Prompts de IA Utilizados
                    </label>
                    <textarea
                      rows={3}
                      value={fields.prompts_ia}
                      onChange={(e) => handleManualFieldChange("prompts_ia", e.target.value)}
                      className="w-full rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-slate-50/50 dark:bg-slate-950/50 px-3.5 py-2 text-sm text-[#263C36] dark:text-[#F3EFE5] focus:border-[#762F3D] outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="pt-4 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleStartListening}
                disabled={stage !== "idle"}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F4F7FE] dark:bg-slate-800 hover:bg-blue-100/70 text-[#762F3D] dark:text-[#D4AD7A] text-sm font-extrabold border border-blue-200/70 dark:border-slate-700 transition-colors cursor-pointer disabled:opacity-40"
              >
                <Mic size={16} />
                <span>Complementar falando</span>
              </button>

              <button
                type="button"
                onClick={handleProceedToForm}
                disabled={stage !== "idle"}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#762F3D] hover:bg-[#5E232F] text-white text-sm font-extrabold shadow-sm transition-colors cursor-pointer disabled:opacity-40"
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
