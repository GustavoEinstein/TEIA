import React, { useEffect, useRef, useState } from "react"
import {
  Mic,
  Check,
  X,
  Pause,
  Play,
  Loader2,
  Upload,
  AlertCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react"
import api from "../services/api"

const WAVE_BARS = 24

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

const VoiceDictationBar = ({
  onTranscribed,
  onLivePreviewChange,
  compact = false,
  workerStatus = null,
  onRefreshStatus,
}) => {
  const [phase, setPhase] = useState("idle") // idle | recording | paused | transcribing
  const [elapsed, setElapsed] = useState(0)
  const [levels, setLevels] = useState(() => Array(WAVE_BARS).fill(14))
  const [livePreview, setLivePreview] = useState("")
  const [errorMsg, setErrorMsg] = useState("")
  const [fallbackDraft, setFallbackDraft] = useState("")

  const mediaRecorderRef = useRef(null)
  const streamRef = useRef(null)
  const chunksRef = useRef([])
  const mimeRef = useRef("")
  const shouldUploadRef = useRef(false)

  const audioCtxRef = useRef(null)
  const analyserRef = useRef(null)
  const rafRef = useRef(null)
  const timerRef = useRef(null)

  const speechRecRef = useRef(null)
  const liveFinalRef = useRef("")
  const livePreviewRef = useRef("")
  const fileInputRef = useRef(null)

  const updatePreview = (text) => {
    livePreviewRef.current = text
    setLivePreview(text)
    if (onLivePreviewChange) onLivePreviewChange(text)
  }

  const stopVisualizersAndStream = () => {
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
      streamRef.current.getTracks().forEach((track) => track.stop())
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
  }

  useEffect(() => {
    return () => {
      shouldUploadRef.current = false
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop()
        } catch {
          // ignora
        }
      }
      stopVisualizersAndStream()
    }
  }, [])

  const startWaveformLoop = (stream) => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext
      if (!AudioCtx) return
      const ctx = new AudioCtx()
      const source = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 64
      analyser.smoothingTimeConstant = 0.78
      source.connect(analyser)

      audioCtxRef.current = ctx
      analyserRef.current = analyser
      const freqData = new Uint8Array(analyser.frequencyBinCount)

      const tick = () => {
        if (!analyserRef.current) return
        analyserRef.current.getByteFrequencyData(freqData)
        const nextBars = Array.from({ length: WAVE_BARS }, (_, idx) => {
          const bin = Math.min(freqData.length - 1, Math.floor((idx / WAVE_BARS) * (freqData.length * 0.75)))
          const normalized = freqData[bin] / 255
          return Math.max(12, Math.min(100, Math.round(14 + normalized * 86)))
        })
        setLevels(nextBars)
        rafRef.current = requestAnimationFrame(tick)
      }
      rafRef.current = requestAnimationFrame(tick)
    } catch {
      // fallback silencioso se AudioContext falhar
    }
  }

  const startBrowserLivePreview = () => {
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
        updatePreview(combined)
      }

      rec.onerror = () => {
        // prévia local é apenas bônus; não interrompe gravação principal
      }

      rec.start()
      speechRecRef.current = rec
    } catch {
      // ignora se navegador bloquear SpeechRecognition
    }
  }

  const sendAudioBlobToWorker = async (blob, filename) => {
    setPhase("transcribing")
    setErrorMsg("")
    setFallbackDraft("")

    const formData = new FormData()
    formData.append("audio", blob, filename)
    formData.append("language", "pt")

    try {
      const response = await api.post("api/production/transcribe-audio/", formData, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 60000,
      })

      const text = (response.data?.text || "").trim()
      if (!text) {
        setErrorMsg("Nenhuma fala clara foi detectada no áudio. Tente falar mais perto do microfone.")
      } else if (onTranscribed) {
        onTranscribed(text, {
          duration_seconds: response.data?.duration_seconds,
          processing_seconds: response.data?.processing_seconds,
          model: response.data?.model,
        })
      }
      updatePreview("")
    } catch (err) {
      const respData = err.response?.data || {}
      const msg =
        respData.erro ||
        respData.detail ||
        "Não foi possível transcrever o áudio agora."
      setErrorMsg(msg)

      if (respData.offline && livePreviewRef.current.trim()) {
        setFallbackDraft(livePreviewRef.current.trim())
      }
      if (respData.offline && onRefreshStatus) {
        onRefreshStatus()
      }
      updatePreview("")
    } finally {
      setPhase("idle")
      setElapsed(0)
      setLevels(Array(WAVE_BARS).fill(14))
    }
  }

  const startRecording = async () => {
    setErrorMsg("")
    setFallbackDraft("")
    updatePreview("")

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
      chunksRef.current = []
      shouldUploadRef.current = false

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
        const shouldSend = shouldUploadRef.current
        const effectiveMime = recorder.mimeType || mimeRef.current || "audio/webm"
        const blob = new Blob(chunksRef.current, { type: effectiveMime })
        chunksRef.current = []
        stopVisualizersAndStream()

        if (shouldSend && blob.size > 0) {
          const ext = extensionFromMime(effectiveMime)
          sendAudioBlobToWorker(blob, `relato_teia.${ext}`)
        } else {
          updatePreview("")
          setPhase("idle")
          setElapsed(0)
          setLevels(Array(WAVE_BARS).fill(14))
        }
      }

      mediaRecorderRef.current = recorder
      recorder.start(250)
      setPhase("recording")
      setElapsed(0)

      timerRef.current = setInterval(() => {
        setElapsed((prev) => prev + 1)
      }, 1000)

      startWaveformLoop(stream)
      startBrowserLivePreview()
    } catch (err) {
      stopVisualizersAndStream()
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        setErrorMsg("Permissão de microfone negada. Libere o microfone na barra de endereço do navegador.")
      } else if (err?.name === "NotFoundError") {
        setErrorMsg("Nenhum microfone foi encontrado neste dispositivo.")
      } else {
        setErrorMsg("Não foi possível acessar o microfone. Verifique as permissões do navegador.")
      }
    }
  }

  const handlePauseResume = () => {
    const rec = mediaRecorderRef.current
    if (!rec) return
    if (rec.state === "recording") {
      rec.pause()
      if (timerRef.current) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop()
        } catch {
          // ignora
        }
        speechRecRef.current = null
      }
      setPhase("paused")
      setLevels(Array(WAVE_BARS).fill(14))
    } else if (rec.state === "paused") {
      rec.resume()
      timerRef.current = setInterval(() => {
        setElapsed((prev) => prev + 1)
      }, 1000)
      startBrowserLivePreview()
      setPhase("recording")
    }
  }

  const handleCancel = () => {
    shouldUploadRef.current = false
    const rec = mediaRecorderRef.current
    if (rec && rec.state !== "inactive") {
      rec.stop()
    } else {
      stopVisualizersAndStream()
      updatePreview("")
      setPhase("idle")
      setElapsed(0)
    }
  }

  const handleConfirm = () => {
    shouldUploadRef.current = true
    const rec = mediaRecorderRef.current
    if (rec && rec.state !== "inactive") {
      rec.stop()
    }
  }

  const handleFileUpload = (ev) => {
    const file = ev.target.files?.[0]
    ev.target.value = ""
    if (!file) return
    sendAudioBlobToWorker(file, file.name)
  }

  const handleApplyFallbackDraft = () => {
    if (!fallbackDraft) return
    if (onTranscribed) {
      onTranscribed(fallbackDraft, {
        model: "ditado-local-navegador",
        processing_seconds: 0,
      })
    }
    setFallbackDraft("")
    setErrorMsg("")
  }

  const workerOffline = workerStatus && workerStatus.configured && !workerStatus.online

  return (
    <div className="w-full space-y-2.5">
      {/* Barra principal */}
      {phase === "idle" && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border transition-all ${
            compact
              ? "bg-[#F4F7FE]/80 dark:bg-slate-900/70 border-blue-200/80 dark:border-slate-700 px-3 py-2"
              : "bg-[#F4F7FE] dark:bg-slate-900/80 border-blue-200 dark:border-slate-700 px-4 py-3"
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={startRecording}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-sm font-bold shadow-sm transition-all cursor-pointer"
            >
              <Mic size={16} />
              <span>{compact ? "Ditar por voz" : "Começar a falar"}</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.webm,.ogg,.mp4,.m4a,.wav,.mp3"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold transition-colors cursor-pointer"
              title="Enviar arquivo de áudio para transcrever na GPU"
            >
              <Upload size={14} />
              <span>Enviar áudio</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <ShieldCheck size={14} className="text-[#1565C0] dark:text-blue-400 shrink-0" />
            <span>
              {workerOffline
                ? "Worker GPU offline (verifique o PC Windows)"
                : "Áudio descartado logo após transcrever (LGPD)"}
            </span>
          </div>
        </div>
      )}

      {/* Gravando / Pausado — estilo ChatGPT / Gemini */}
      {(phase === "recording" || phase === "paused") && (
        <div className="rounded-xl border-2 border-[#1565C0]/40 bg-[#F4F7FE] dark:bg-slate-900 px-4 py-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Indicador + Timer */}
            <div className="flex items-center gap-2.5 min-w-[115px]">
              <span className="relative flex h-3 w-3">
                {phase === "recording" && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-3 w-3 ${
                    phase === "recording" ? "bg-red-500" : "bg-amber-500"
                  }`}
                />
              </span>
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                {phase === "recording" ? "Ouvindo" : "Pausado"}
              </span>
              <span className="font-mono text-xs font-bold text-[#1565C0] dark:text-blue-400 bg-white dark:bg-slate-800 px-2 py-0.5 rounded-md border border-blue-100 dark:border-slate-700">
                {formatTimer(elapsed)}
              </span>
            </div>

            {/* Waveform ao vivo */}
            <div
              className="flex-1 min-w-[140px] h-8 flex items-center justify-center gap-[3px] px-2"
              aria-hidden="true"
            >
              {levels.map((heightPct, idx) => (
                <span
                  key={idx}
                  className={`w-[3px] rounded-full transition-all duration-75 ${
                    phase === "recording"
                      ? "bg-[#1565C0] dark:bg-blue-400"
                      : "bg-slate-300 dark:bg-slate-600"
                  }`}
                  style={{ height: `${Math.max(14, heightPct)}%` }}
                />
              ))}
            </div>

            {/* Controles Cancelar / Pausar / Concluir */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/40 text-slate-500 hover:text-red-600 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                title="Cancelar gravação"
              >
                <X size={17} />
              </button>

              <button
                type="button"
                onClick={handlePauseResume}
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                title={phase === "recording" ? "Pausar" : "Retomar"}
              >
                {phase === "recording" ? <Pause size={16} /> : <Play size={16} />}
              </button>

              <button
                type="button"
                onClick={handleConfirm}
                className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-extrabold shadow-sm transition-colors cursor-pointer"
                title="Finalizar e transcrever na GPU"
              >
                <Check size={16} />
                <span>Transcrever</span>
              </button>
            </div>
          </div>

          {/* Prévia leve em tempo real (quando navegador suportar SpeechRecognition) */}
          {livePreview && (
            <div className="mt-2.5 pt-2.5 border-t border-blue-200/60 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400 italic leading-relaxed">
                <span className="not-italic font-bold text-[#1565C0] dark:text-blue-400 mr-1.5">
                  Prévia ao vivo:
                </span>
                “{livePreview}”
              </p>
            </div>
          )}
        </div>
      )}

      {/* Transcrevendo na RTX 3050 */}
      {phase === "transcribing" && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 dark:border-blue-800/60 bg-[#F4F7FE] dark:bg-blue-950/30 px-4 py-3">
          <div className="flex items-center gap-2.5 text-sm font-bold text-[#1565C0] dark:text-blue-300">
            <Loader2 size={18} className="animate-spin" />
            <span>Transcrevendo áudio com Whisper Large v3 Turbo na GPU...</span>
          </div>
          <Sparkles size={16} className="text-[#1565C0] dark:text-blue-400 shrink-0" />
        </div>
      )}

      {/* Mensagem de erro + fallback opcional se o navegador capturou rascunho */}
      {errorMsg && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2 text-xs font-medium text-amber-900 dark:text-amber-200">
            <AlertCircle size={15} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          {fallbackDraft && (
            <button
              type="button"
              onClick={handleApplyFallbackDraft}
              className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Usar prévia do navegador
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export default VoiceDictationBar
