import React, { useCallback, useEffect, useRef, useState } from "react"
import { Clock, LogOut, RefreshCw } from "lucide-react"
import {
  LAST_ACTIVITY_STORAGE_KEY,
  LOGOUT_BROADCAST_KEY,
  useAuth,
} from "../context/AuthContext"

// Política fixa de segurança: desconexão automática após 45 minutos de inatividade,
// com aviso regressivo nos últimos 60 segundos (minuto 44 → 45).
const INACTIVITY_TIMEOUT_MS = 45 * 60 * 1000
const WARNING_WINDOW_MS = 60 * 1000
const ACTIVITY_WRITE_THROTTLE_MS = 15 * 1000
const CHECK_INTERVAL_MS = 5 * 1000

const ACTIVITY_EVENTS = [
  "pointerdown",
  "keydown",
  "wheel",
  "touchstart",
  "scroll",
  "mousemove",
]

function readStoredLastActivity() {
  try {
    const raw = localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY)
    const parsed = raw ? Number(raw) : NaN
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null
  } catch {
    return null
  }
}

function writeStoredLastActivity(timestamp) {
  try {
    localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(timestamp))
  } catch {
    // Ignora ambientes sem localStorage
  }
}

/**
 * Monitor global de inatividade de sessão (45 minutos fixos para todos os usuários).
 * - Sincroniza atividade e logout entre todas as abas abertas via localStorage.
 * - Exibe aviso editorial nos últimos 60 segundos antes de encerrar a sessão.
 * - Ao atingir 45 minutos, invoca POST /api/logout/ (blacklist do refresh_token)
 *   e redireciona para /login?expired=true.
 */
export default function SessionInactivityGuard() {
  const { isAuthenticated, isInitialized, logout } = useAuth()
  const [warningSecondsLeft, setWarningSecondsLeft] = useState(null)

  const lastActivityRef = useRef(Date.now())
  const lastWriteRef = useRef(0)
  const warningOpenRef = useRef(false)
  const loggingOutRef = useRef(false)

  const triggerExpiredLogout = useCallback(
    (options = {}) => {
      if (loggingOutRef.current) return
      loggingOutRef.current = true
      warningOpenRef.current = false
      setWarningSecondsLeft(null)
      logout({
        redirectTo: options.redirectTo || "/login?expired=true",
        skipApiCall: Boolean(options.skipApiCall),
      })
    },
    [logout],
  )

  const recordActivity = useCallback((force = false) => {
    if (loggingOutRef.current) return
    // Enquanto o modal de aviso estiver aberto, apenas confirmação explícita
    // ("Continuar conectado") ou atividade em outra aba fecha o aviso.
    if (warningOpenRef.current && !force) return

    const now = Date.now()
    lastActivityRef.current = now

    if (force || now - lastWriteRef.current >= ACTIVITY_WRITE_THROTTLE_MS) {
      lastWriteRef.current = now
      writeStoredLastActivity(now)
    }

    if (force && warningOpenRef.current) {
      warningOpenRef.current = false
      setWarningSecondsLeft(null)
    }
  }, [])

  const evaluateInactivity = useCallback(() => {
    if (!isAuthenticated || loggingOutRef.current) return

    const stored = readStoredLastActivity()
    if (stored && stored > lastActivityRef.current) {
      lastActivityRef.current = stored
    }

    const elapsed = Date.now() - lastActivityRef.current
    const remaining = INACTIVITY_TIMEOUT_MS - elapsed

    if (remaining <= 0) {
      triggerExpiredLogout()
      return
    }

    if (remaining <= WARNING_WINDOW_MS) {
      const secs = Math.max(1, Math.ceil(remaining / 1000))
      warningOpenRef.current = true
      setWarningSecondsLeft(secs)
    } else if (warningOpenRef.current) {
      // Outra aba registrou atividade recente — cancela o aviso nesta aba
      warningOpenRef.current = false
      setWarningSecondsLeft(null)
    }
  }, [isAuthenticated, triggerExpiredLogout])

  // Efeito principal: ativa monitoramento quando o usuário está autenticado
  useEffect(() => {
    if (!isInitialized || !isAuthenticated) {
      warningOpenRef.current = false
      loggingOutRef.current = false
      setWarningSecondsLeft(null)
      return
    }

    loggingOutRef.current = false
    const now = Date.now()
    const stored = readStoredLastActivity()

    // Se o navegador ficou parado/fechado por mais de 45 min desde a última atividade,
    // encerra imediatamente a sessão.
    if (stored && now - stored >= INACTIVITY_TIMEOUT_MS) {
      triggerExpiredLogout()
      return
    }

    const baseline = stored || now
    lastActivityRef.current = baseline
    lastWriteRef.current = now
    if (!stored) {
      writeStoredLastActivity(baseline)
    }

    const handleUserActivity = () => recordActivity(false)

    ACTIVITY_EVENTS.forEach((eventName) => {
      window.addEventListener(eventName, handleUserActivity, { passive: true })
    })

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        evaluateInactivity()
      }
    }
    document.addEventListener("visibilitychange", handleVisibilityChange)

    const handleStorage = (event) => {
      if (event.key === LAST_ACTIVITY_STORAGE_KEY && event.newValue) {
        const synced = Number(event.newValue)
        if (Number.isFinite(synced) && synced > lastActivityRef.current) {
          lastActivityRef.current = synced
          if (warningOpenRef.current) {
            warningOpenRef.current = false
            setWarningSecondsLeft(null)
          }
        }
      } else if (event.key === LOGOUT_BROADCAST_KEY && event.newValue) {
        let redirectTo = "/login?expired=true"
        try {
          const parsed = JSON.parse(event.newValue)
          if (parsed?.redirectTo) redirectTo = parsed.redirectTo
        } catch {
          // Usa fallback padrão
        }
        triggerExpiredLogout({ redirectTo, skipApiCall: true })
      }
    }
    window.addEventListener("storage", handleStorage)

    const checkInterval = window.setInterval(
      evaluateInactivity,
      CHECK_INTERVAL_MS,
    )

    return () => {
      ACTIVITY_EVENTS.forEach((eventName) => {
        window.removeEventListener(eventName, handleUserActivity)
      })
      document.removeEventListener("visibilitychange", handleVisibilityChange)
      window.removeEventListener("storage", handleStorage)
      window.clearInterval(checkInterval)
    }
  }, [
    isAuthenticated,
    isInitialized,
    evaluateInactivity,
    recordActivity,
    triggerExpiredLogout,
  ])

  // Contagem regressiva precisa (1 em 1 segundo) enquanto o modal de aviso está visível
  const isWarningVisible = warningSecondsLeft !== null
  useEffect(() => {
    if (!isWarningVisible) return

    const countdownInterval = window.setInterval(evaluateInactivity, 1000)
    return () => window.clearInterval(countdownInterval)
  }, [isWarningVisible, evaluateInactivity])

  if (!isAuthenticated || warningSecondsLeft === null) {
    return null
  }

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#141F1C]/75 backdrop-blur-sm p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="inactivity-modal-title"
      aria-describedby="inactivity-modal-desc"
    >
      <div className="w-full max-w-md bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/55 rounded-2xl shadow-2xl overflow-hidden text-[#263C36] dark:text-[#F3EFE5]">
        <div className="bg-[#263C36] p-5 text-[#F3EFE5] border-b border-[#C49A65]/35 flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-[#FAF7F0]/12 border border-[#C49A65]/50 flex items-center justify-center shrink-0">
            <Clock size={20} className="text-[#C49A65]" />
          </div>
          <div>
            <h3
              id="inactivity-modal-title"
              className="font-editorial text-lg font-medium leading-tight"
            >
              Sessão prestes a expirar
            </h3>
            <p className="text-xs text-[#D7D2C6] mt-0.5">
              Proteção automática após 45 minutos de inatividade
            </p>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <p
            id="inactivity-modal-desc"
            className="text-sm leading-relaxed text-[#3B514A] dark:text-[#D7D2C6]"
          >
            Por segurança, sua sessão no T.E.I.A. será encerrada automaticamente
            em{" "}
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#762F3D]/12 dark:bg-[#762F3D]/35 text-[#762F3D] dark:text-[#F3C6CF] font-semibold tabular-nums">
              {warningSecondsLeft}s
            </span>
            . Deseja continuar conectado(a)?
          </p>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => triggerExpiredLogout({ redirectTo: "/" })}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-[#263C36]/20 dark:border-[#FAF7F0]/20 text-[#3B514A] dark:text-[#D7D2C6] hover:bg-[#263C36]/5 dark:hover:bg-[#FAF7F0]/10 transition-colors cursor-pointer"
            >
              <LogOut size={16} />
              Sair agora
            </button>
            <button
              type="button"
              onClick={() => recordActivity(true)}
              autoFocus
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium bg-[#762F3D] hover:bg-[#5E232F] text-[#FAF7F0] shadow-sm transition-colors cursor-pointer"
            >
              <RefreshCw size={16} />
              Continuar conectado
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
