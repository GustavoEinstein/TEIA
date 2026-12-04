import React, { useCallback, useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  ArrowLeft,
  Mic,
  Square,
  Sparkles,
  RefreshCw,
  Trash2,
  ShieldCheck,
  CheckCircle2,
  Circle,
  AlertTriangle,
  Loader2,
  ArrowRight,
  Wand2,
} from "lucide-react"
import api from "../../services/api"
import {
  CATEGORIAS_OPCOES,
  NIVEIS_OPCOES,
  RECURSOS_OPCOES,
  extractLiveFieldsFromSpeech,
} from "../../utils/voiceFieldExtractor"

const WAVE_BARS = 22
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

const CatalogacaoVoz = () => {
  const navigate = useNavigate()

  // Estado da ficha de catalogação preenchida ao vivo
  const [fields, setFields] = useState(EMPTY_FIELDS)
  const fieldsRef = useRef(EMPTY_FIELDS)
  const manualEditedRef = useRef(new Set())
  const [highlightedFields, setHighlightedFields] = useState({})

  // Estado de gravação, transcrição ao vivo e refinamento
  const [isListening, setIsListening] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [levels, setLevels] = useState(() => Array(WAVE_BARS).fill(14))
  const [transcript, setTranscript] = useState("")
  const transcriptRef = useRef("")
  const [pendingChunks, setPendingChunks] = useState(0)
  const [extractingAI, setExtractingAI] = useState(false)
  const [errorMsg, setErrorMsg] = useState("")
  const [statusNote, setStatusNote] = useState("")

  // Status do worker GPU
  const [workerStatus, setWorkerStatus] = useState(null)
  const [checkingStatus, setCheckingStatus] = useState(true)

  // Refs de áudio e fila FIFO de transcrição
  const isListeningRef = useRef(false)
  const streamRef = useRef(null)
  const recorderRef = useRef(null)
  const mimeRef = useRef("")
  const audioCtxRef = useRef(null)
  const analyserRef = useRef(null)
  const rafRef = useRef(null)
  const timerRef = useRef(null)
  const uploadQueueRef = useRef(Promise.resolve())
  const segmentStateRef = useRef({
    startedAt: 0,
    lastSpeechAt: 0,
    hasSpeech: false,
    rotating: false,
  })
  const highlightTimersRef = useRef({})

  useEffect(() => {
    fieldsRef.current = fields
  }, [fields])

  const flashFields = useCallback((keys) => {
    if (!keys || keys.length === 0) return
    setHighlightedFields((prev) => {
      const next = { ...prev }
      keys.forEach((k) => {
        next[k] = true
      })
      return next
    })
    keys.forEach((k) => {
      if (highlightTimersRef.current[k]) {
        clearTimeout(highlightTimersRef.current[k])
      }
      highlightTimersRef.current[k] = setTimeout(() => {
        setHighlightedFields((prev) => {
          const copy = { ...prev }
          delete copy[k]
          return copy
        })
      }, 2200)
    })
  }, [])

  const applyAutoPatch = useCallback(
    (patch, { overwriteAuto = false } = {}) => {
      if (!patch || typeof patch !== "object") return
      const changedKeys = []

      setFields((prev) => {
        const next = { ...prev }
        Object.entries(patch).forEach(([key, incoming]) => {
          if (!(key in next)) return
          if (manualEditedRef.current.has(key)) return

          if (key === "recursos") {
            if (!Array.isArray(incoming) || incoming.length === 0) return
            const merged = Array.from(new Set([...(prev.recursos || []), ...incoming]))
            if (merged.length !== (prev.recursos || []).length) {
              next.recursos = merged
              changedKeys.push(key)
            }
            return
          }

          const clean = typeof incoming === "string" ? incoming.trim() : ""
          if (!clean) return
          const existing = typeof prev[key] === "string" ? prev[key].trim() : ""

          if (!existing || overwriteAuto || key === "experiencia") {
            if (existing !== clean) {
              next[key] = clean
              changedKeys.push(key)
            }
          }
        })
        fieldsRef.current = next
        return next
      })

      if (changedKeys.length > 0) {
        flashFields(changedKeys)
      }
    },
    [flashFields],
  )

  const handleFieldManualChange = (key, value) => {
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

  const cleanupAudioResources = useCallback(() => {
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
  }, [])

  useEffect(() => {
    const timers = highlightTimersRef.current
    return () => {
      isListeningRef.current = false
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop()
        } catch {
          // ignora
        }
      }
      cleanupAudioResources()
      Object.values(timers).forEach(clearTimeout)
    }
  }, [cleanupAudioResources])

  const enqueueChunkTranscription = useCallback(
    (blob, mime) => {
      if (!blob || blob.size < 1200) return
      setPendingChunks((c) => c + 1)

      uploadQueueRef.current = uploadQueueRef.current
        .then(async () => {
          const ext = extensionFromMime(mime)
          const formData = new FormData()
          formData.append("audio", blob, `trecho_teia.${ext}`)
          formData.append("language", "pt")

          const resp = await api.post("api/production/transcribe-audio/", formData, {
            headers: { "Content-Type": "multipart/form-data" },
            timeout: 60000,
          })

          const chunkText = (resp.data?.text || "").trim()
          if (chunkText) {
            const updatedTranscript = transcriptRef.current
              ? `${transcriptRef.current} ${chunkText}`
              : chunkText
            transcriptRef.current = updatedTranscript
            setTranscript(updatedTranscript)

            // Preenchimento imediato (<1ms) enquanto o professor ainda fala
            const livePatch = extractLiveFieldsFromSpeech(updatedTranscript)
            applyAutoPatch(livePatch, { overwriteAuto: false })

            const gpuSec = resp.data?.processing_seconds
            if (typeof gpuSec === "number") {
              setStatusNote(`Trecho transcrito na GPU em ${gpuSec}s`)
            }
          }
        })
        .catch((err) => {
          const respData = err?.response?.data || {}
          setErrorMsg(
            respData.erro ||
              respData.detail ||
              "Falha ao transcrever trecho na GPU remota.",
          )
          if (respData.offline) {
            fetchWorkerStatus(true)
          }
        })
        .finally(() => {
          setPendingChunks((c) => Math.max(0, c - 1))
        })
    },
    [applyAutoPatch, fetchWorkerStatus],
  )

  const runAIFieldRefinement = useCallback(async () => {
    const fullText = transcriptRef.current.trim()
    if (!fullText) return

    setExtractingAI(true)
    setErrorMsg("")
    setStatusNote("Organizando e completando todos os campos com a IA do T.E.I.A...")

    try {
      const resp = await api.post(
        "api/production/voice-extract/",
        {
          transcript: fullText,
          current_fields: fieldsRef.current,
        },
        { timeout: 90000 },
      )
      const extracted = resp.data?.fields
      if (extracted) {
        applyAutoPatch(extracted, { overwriteAuto: true })
        setStatusNote(
          resp.data?.source === "llm"
            ? "Campos preenchidos automaticamente pela IA!"
            : "Campos preenchidos automaticamente a partir da fala!",
        )
      }
    } catch (err) {
      const respData = err?.response?.data || {}
      setErrorMsg(
        respData.erro ||
          "A transcrição foi mantida, mas não foi possível refinar os campos automaticamente agora.",
      )
    } finally {
      setExtractingAI(false)
    }
  }, [applyAutoPatch])

  const spawnSegmentRecorder = useCallback(
    (stream) => {
      const mime = mimeRef.current
      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream)
      const chunks = []

      segmentStateRef.current = {
        startedAt: Date.now(),
        lastSpeechAt: Date.now(),
        hasSpeech: false,
        rotating: false,
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data)
        }
      }

      recorder.onstop = () => {
        const effectiveMime = recorder.mimeType || mime || "audio/webm"
        const hadSpeech = segmentStateRef.current.hasSpeech
        const shouldContinue = isListeningRef.current && streamRef.current

        if (chunks.length > 0 && hadSpeech) {
          const blob = new Blob(chunks, { type: effectiveMime })
          enqueueChunkTranscription(blob, effectiveMime)
        }

        if (shouldContinue) {
          spawnSegmentRecorder(streamRef.current)
        }
      }

      recorderRef.current = recorder
      recorder.start()
    },
    [enqueueChunkTranscription],
  )

  const startVoiceLoop = useCallback(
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

        const freqData = new Uint8Array(analyser.frequencyBinCount)
        const timeData = new Uint8Array(analyser.fftSize)

        const tick = () => {
          if (!analyserRef.current || !isListeningRef.current) return

          analyserRef.current.getByteFrequencyData(freqData)
          analyserRef.current.getByteTimeDomainData(timeData)

          // Onda sonora visual
          const bars = Array.from({ length: WAVE_BARS }, (_, idx) => {
            const bin = Math.min(
              freqData.length - 1,
              Math.floor((idx / WAVE_BARS) * (freqData.length * 0.65)),
            )
            return Math.max(12, Math.min(100, Math.round(14 + (freqData[bin] / 255) * 86)))
          })
          setLevels(bars)

          // Detecção leve de fala/pausa para rotacionar e transcrever ao vivo
          let sumSq = 0
          for (let i = 0; i < timeData.length; i += 1) {
            const centered = (timeData[i] - 128) / 128
            sumSq += centered * centered
          }
          const rms = Math.sqrt(sumSq / timeData.length)
          const now = Date.now()
          const seg = segmentStateRef.current

          if (rms > 0.018) {
            seg.hasSpeech = true
            seg.lastSpeechAt = now
          }

          const elapsedSeg = now - seg.startedAt
          const silenceDur = now - seg.lastSpeechAt
          const pauseTriggered = seg.hasSpeech && elapsedSeg >= 1400 && silenceDur >= 1700
          const maxWindowTriggered = seg.hasSpeech && elapsedSeg >= 10000

          if (
            (pauseTriggered || maxWindowTriggered) &&
            !seg.rotating &&
            recorderRef.current &&
            recorderRef.current.state === "recording"
          ) {
            seg.rotating = true
            recorderRef.current.stop()
          }

          rafRef.current = requestAnimationFrame(tick)
        }

        rafRef.current = requestAnimationFrame(tick)
      } catch {
        // fallback silencioso se AudioContext falhar
      }
    },
    [],
  )

  const handleStartListening = async () => {
    setErrorMsg("")
    setStatusNote("")

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg("Seu navegador não suporta gravação de microfone nesta página (exige HTTPS).")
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
      mimeRef.current = pickSupportedAudioMime()
      isListeningRef.current = true
      setIsListening(true)
      setElapsed(0)

      timerRef.current = setInterval(() => {
        setElapsed((prev) => prev + 1)
      }, 1000)

      spawnSegmentRecorder(stream)
      startVoiceLoop(stream)
    } catch (err) {
      cleanupAudioResources()
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        setErrorMsg("Permissão de microfone negada. Libere o microfone na barra de endereço do navegador.")
      } else if (err?.name === "NotFoundError") {
        setErrorMsg("Nenhum microfone foi encontrado neste dispositivo.")
      } else {
        setErrorMsg("Não foi possível acessar o microfone.")
      }
    }
  }

  const handleStopListening = async () => {
    isListeningRef.current = false
    setIsListening(false)
    setLevels(Array(WAVE_BARS).fill(14))

    // Garante envio do último trecho falado antes de parar
    segmentStateRef.current.hasSpeech = true
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop()
      } catch {
        // ignora
      }
    }

    cleanupAudioResources()

    // Aguarda finalizar o último trecho na RTX 3050 e então refina todos os campos automaticamente
    setTimeout(async () => {
      await uploadQueueRef.current
      if (transcriptRef.current.trim()) {
        await runAIFieldRefinement()
      }
    }, 180)
  }

  const handleResetAll = () => {
    if (isListeningRef.current) {
      isListeningRef.current = false
      setIsListening(false)
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop()
        } catch {
          // ignora
        }
      }
      cleanupAudioResources()
    }
    transcriptRef.current = ""
    manualEditedRef.current = new Set()
    fieldsRef.current = EMPTY_FIELDS
    setTranscript("")
    setFields(EMPTY_FIELDS)
    setHighlightedFields({})
    setErrorMsg("")
    setStatusNote("")
    setElapsed(0)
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

  const fieldRingClass = (key) =>
    highlightedFields[key]
      ? "border-[#1565C0] ring-2 ring-[#1565C0]/25 bg-blue-50/40 dark:bg-blue-950/30"
      : "border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 focus:bg-white dark:focus:bg-slate-900 focus:border-[#1565C0]"

  const checklistItems = [
    { key: "titulo", label: "Título", done: Boolean(fields.titulo.trim()) },
    { key: "disciplina", label: "Disciplina", done: Boolean(fields.disciplina.trim()) },
    { key: "nivel", label: "Nível", done: Boolean(fields.nivel.trim()) },
    { key: "modelo_ia", label: "IA usada", done: Boolean(fields.modelo_ia.trim()) },
    { key: "bncc", label: "BNCC", done: Boolean(fields.bncc.trim() || fields.bncc_computacao.trim()) },
    { key: "experiencia", label: "Relato", done: Boolean(fields.experiencia.trim()) },
    { key: "resultados", label: "Resultados", done: Boolean(fields.resultados.trim()) },
  ]
  const filledCount = checklistItems.filter((i) => i.done).length
  const hasAnyContent = Boolean(transcript.trim() || fields.titulo.trim() || fields.experiencia.trim())
  const isOnline = Boolean(workerStatus?.online)

  return (
    <div className="min-h-screen bg-[#F4F7FE] dark:bg-slate-950 p-4 sm:p-6 md:p-8 pb-20 transition-colors duration-200">
      <div className="w-full max-w-6xl mx-auto">
        {/* Topo */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <button
            type="button"
            onClick={() => navigate("/dashboard/catalogar")}
            className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400 hover:text-[#1565C0] dark:hover:text-blue-400 font-bold text-sm transition-colors cursor-pointer"
          >
            <ArrowLeft size={17} /> Voltar aos Métodos
          </button>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-blue-100/80 dark:bg-blue-900/30 text-[#1565C0] dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
              Beta • Superusuário
            </span>

            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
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
                  ? `GPU Online • ${workerStatus?.model || "whisper"}`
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

        {/* Layout 2 colunas: Esquerda (Microfone fixo) | Direita (Campos preenchendo ao vivo) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* COLUNA ESQUERDA: Painel de Voz */}
          <div className="lg:col-span-4 lg:sticky lg:top-6 space-y-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm p-5">
              <h1 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
                Catalogação por Voz
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Aperte o microfone e conte sua aula naturalmente. Os campos ao lado se preenchem
                sozinhos conforme você fala.
              </p>

              {/* Botão Central do Microfone */}
              <div className="mt-5 flex flex-col items-center justify-center py-5 px-4 rounded-2xl bg-[#F4F7FE] dark:bg-slate-950/70 border border-blue-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={isListening ? handleStopListening : handleStartListening}
                  disabled={extractingAI}
                  className={`relative w-20 h-20 rounded-full flex items-center justify-center text-white shadow-lg transition-all cursor-pointer disabled:opacity-50 ${
                    isListening
                      ? "bg-red-500 hover:bg-red-600 shadow-red-500/25 scale-105"
                      : "bg-[#1565C0] hover:bg-[#0D47A1] shadow-blue-900/20 hover:scale-105"
                  }`}
                  title={isListening ? "Parar e completar campos" : "Começar a falar"}
                >
                  {isListening && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-30" />
                  )}
                  {isListening ? <Square size={26} fill="currentColor" /> : <Mic size={32} />}
                </button>

                <p className="mt-3 text-sm font-extrabold text-slate-800 dark:text-white">
                  {isListening
                    ? `Ouvindo... ${formatTimer(elapsed)}`
                    : extractingAI
                      ? "Completando campos com a IA..."
                      : transcript
                        ? "Toque para complementar falando"
                        : "Toque no microfone e comece a falar"}
                </p>

                {/* Waveform ao vivo */}
                <div
                  className="mt-3 w-full h-9 flex items-center justify-center gap-[3px]"
                  aria-hidden="true"
                >
                  {levels.map((pct, idx) => (
                    <span
                      key={idx}
                      className={`w-[3px] rounded-full transition-all duration-75 ${
                        isListening
                          ? "bg-[#1565C0] dark:bg-blue-400"
                          : "bg-slate-300/70 dark:bg-slate-700"
                      }`}
                      style={{ height: `${Math.max(14, pct)}%` }}
                    />
                  ))}
                </div>

                {/* Indicador discreto de atividade */}
                {(pendingChunks > 0 || extractingAI) && (
                  <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-bold text-[#1565C0] dark:text-blue-400">
                    <Loader2 size={13} className="animate-spin" />
                    <span>
                      {extractingAI
                        ? "Estruturando título, BNCC e resultados..."
                        : "Transcrevendo trecho na GPU..."}
                    </span>
                  </div>
                )}

                {!isListening && !extractingAI && statusNote && (
                  <p className="mt-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 text-center">
                    {statusNote}
                  </p>
                )}
              </div>

              {/* Erro se houver */}
              {errorMsg && (
                <div className="mt-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 px-3 py-2.5 flex items-start gap-2 text-xs font-medium text-amber-900 dark:text-amber-200">
                  <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Checklist rápido de completude */}
              <div className="mt-5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                    Campos preenchidos
                  </span>
                  <span className="text-xs font-extrabold text-[#1565C0] dark:text-blue-400">
                    {filledCount}/{checklistItems.length}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {checklistItems.map((item) => (
                    <span
                      key={item.key}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                        item.done
                          ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"
                          : "bg-slate-50 dark:bg-slate-800/60 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      {item.done ? <CheckCircle2 size={11} /> : <Circle size={11} />}
                      {item.label}
                    </span>
                  ))}
                </div>
              </div>

              {/* O que a IA ouviu (discreto) */}
              {transcript && (
                <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                      Fala captada
                    </span>
                    <button
                      type="button"
                      onClick={handleResetAll}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 hover:text-red-500 transition-colors cursor-pointer"
                    >
                      <Trash2 size={12} /> Limpar
                    </button>
                  </div>
                  <p className="max-h-32 overflow-y-auto text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950/60 rounded-xl p-2.5 border border-slate-100 dark:border-slate-800 leading-relaxed">
                    {transcript}
                  </p>
                </div>
              )}

              <div className="mt-4 flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                <ShieldCheck size={13} className="text-[#1565C0] dark:text-blue-400 shrink-0" />
                <span>Áudio descartado na hora após transcrever (LGPD).</span>
              </div>
            </div>
          </div>

          {/* COLUNA DIREITA: Campos da Catalogação preenchendo automaticamente */}
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-black text-slate-900 dark:text-white">
                  Ficha da Prática Pedagógica
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Preenchida automaticamente pela sua fala — você pode editar qualquer campo a qualquer momento.
                </p>
              </div>
              {transcript.trim() && !isListening && (
                <button
                  type="button"
                  onClick={runAIFieldRefinement}
                  disabled={extractingAI}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-[#1565C0] dark:text-blue-300 text-xs font-extrabold border border-blue-200/80 dark:border-blue-800/60 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {extractingAI ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />}
                  <span>Refinar campos com IA</span>
                </button>
              )}
            </div>

            {/* Título */}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">
                Título da Prática
              </label>
              <input
                type="text"
                value={fields.titulo}
                onChange={(e) => handleFieldManualChange("titulo", e.target.value)}
                placeholder="Preenchido automaticamente quando você concluir a fala..."
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-semibold text-slate-900 dark:text-white placeholder-slate-400 outline-none transition-all ${fieldRingClass("titulo")}`}
              />
            </div>

            {/* Grade de metadados */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">
                  Disciplina
                </label>
                <input
                  type="text"
                  value={fields.disciplina}
                  onChange={(e) => handleFieldManualChange("disciplina", e.target.value)}
                  placeholder="Ex: História, Matemática..."
                  className={`w-full rounded-xl border px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 outline-none transition-all ${fieldRingClass("disciplina")}`}
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">
                  Nível de Ensino
                </label>
                <select
                  value={fields.nivel}
                  onChange={(e) => handleFieldManualChange("nivel", e.target.value)}
                  className={`w-full rounded-xl border px-3 py-2 text-sm text-slate-900 dark:text-white outline-none transition-all ${fieldRingClass("nivel")}`}
                >
                  <option value="">Detectar automaticamente...</option>
                  {NIVEIS_OPCOES.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">
                  Categoria
                </label>
                <select
                  value={fields.categoria}
                  onChange={(e) => handleFieldManualChange("categoria", e.target.value)}
                  className={`w-full rounded-xl border px-3 py-2 text-sm text-slate-900 dark:text-white outline-none transition-all ${fieldRingClass("categoria")}`}
                >
                  <option value="">Detectar automaticamente...</option>
                  {CATEGORIAS_OPCOES.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">
                  Ferramenta / IA Utilizada
                </label>
                <input
                  type="text"
                  value={fields.modelo_ia}
                  onChange={(e) => handleFieldManualChange("modelo_ia", e.target.value)}
                  placeholder="Ex: ChatGPT, Gemini, Claude..."
                  className={`w-full rounded-xl border px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 outline-none transition-all ${fieldRingClass("modelo_ia")}`}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">
                  Duração
                </label>
                <input
                  type="text"
                  value={fields.duracao}
                  onChange={(e) => handleFieldManualChange("duracao", e.target.value)}
                  placeholder="Ex: 2 aulas de 50 minutos"
                  className={`w-full rounded-xl border px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 outline-none transition-all ${fieldRingClass("duracao")}`}
                />
              </div>
            </div>

            {/* Metodologia */}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">
                Metodologia
              </label>
              <input
                type="text"
                value={fields.metodologia}
                onChange={(e) => handleFieldManualChange("metodologia", e.target.value)}
                placeholder="Resumo da abordagem pedagógica utilizada..."
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 outline-none transition-all ${fieldRingClass("metodologia")}`}
              />
            </div>

            {/* Recursos (Chips selecionados automaticamente conforme citados) */}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-2">
                Recursos Utilizados
              </label>
              <div className="flex flex-wrap gap-2">
                {RECURSOS_OPCOES.map((recurso) => {
                  const selected = fields.recursos.includes(recurso)
                  return (
                    <button
                      key={recurso}
                      type="button"
                      onClick={() => toggleRecurso(recurso)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                        selected
                          ? "bg-[#1565C0] text-white border-[#1565C0] shadow-sm"
                          : "bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-300"
                      }`}
                    >
                      {recurso}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Habilidades BNCC */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className={fields.bncc_computacao ? "" : "md:col-span-2"}>
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">
                  Habilidades BNCC
                </label>
                <textarea
                  rows={3}
                  value={fields.bncc}
                  onChange={(e) => handleFieldManualChange("bncc", e.target.value)}
                  placeholder="Códigos citados na fala aparecem na hora; descrições oficiais são completadas pela IA..."
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 leading-relaxed outline-none transition-all resize-y ${fieldRingClass("bncc")}`}
                />
              </div>

              {fields.bncc_computacao && (
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">
                    BNCC Computação
                  </label>
                  <textarea
                    rows={3}
                    value={fields.bncc_computacao}
                    onChange={(e) => handleFieldManualChange("bncc_computacao", e.target.value)}
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white leading-relaxed outline-none transition-all resize-y ${fieldRingClass("bncc_computacao")}`}
                  />
                </div>
              )}
            </div>

            {/* Relato da Experiência */}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">
                Relato da Experiência
              </label>
              <textarea
                rows={5}
                value={fields.experiencia}
                onChange={(e) => handleFieldManualChange("experiencia", e.target.value)}
                placeholder="Vai sendo preenchido ao vivo conforme você conta como conduziu a atividade com os alunos..."
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 leading-relaxed outline-none transition-all resize-y ${fieldRingClass("experiencia")}`}
              />
            </div>

            {/* Resultados + Prompts */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">
                  Resultados / Avaliação
                </label>
                <textarea
                  rows={3}
                  value={fields.resultados}
                  onChange={(e) => handleFieldManualChange("resultados", e.target.value)}
                  placeholder="Como os alunos reagiram e o que aprenderam na prática..."
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 leading-relaxed outline-none transition-all resize-y ${fieldRingClass("resultados")}`}
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1.5">
                  Prompts de IA Utilizados (se houver)
                </label>
                <textarea
                  rows={3}
                  value={fields.prompts_ia}
                  onChange={(e) => handleFieldManualChange("prompts_ia", e.target.value)}
                  placeholder="Comandos ou prompts usados na ferramenta de IA..."
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 leading-relaxed outline-none transition-all resize-y ${fieldRingClass("prompts_ia")}`}
                />
              </div>
            </div>

            {/* Barra Final */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                <Sparkles size={14} className="text-[#1565C0] dark:text-blue-400" />
                <span>Campos editados manualmente nunca são sobrescritos pela IA.</span>
              </p>

              <button
                type="button"
                onClick={handleProceedToForm}
                disabled={!hasAnyContent || isListening || extractingAI}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-sm font-extrabold shadow-sm transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span>Revisar e Publicar no Formulário</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default CatalogacaoVoz
