import React, { useEffect, useState, useCallback } from "react"
import { Link, useNavigate } from "react-router-dom"
import api from "../services/api"
import { useAuth } from "../context/AuthContext"
import {
  Cookie,
  X,
  Check,
  SlidersHorizontal,
  Shield,
  Database,
  Megaphone,
  Loader2,
  ChevronDown,
  ChevronUp,
} from "lucide-react"

const STORAGE_KEY = "teia_cookie_consent"
const CURRENT_CONSENT_VERSION = "1.1"

const readStoredConsent = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && parsed.accepted === true && parsed.version === CURRENT_CONSENT_VERSION) {
      return parsed
    }
    return null
  } catch {
    return null
  }
}

const writeStoredConsent = (data) => {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        accepted: true,
        version: CURRENT_CONSENT_VERSION,
        cookies_consent: true,
        analytics_consent: Boolean(data.analytics_consent),
        marketing_consent: Boolean(data.marketing_consent),
        synced: Boolean(data.synced),
        timestamp: new Date().toISOString(),
      }),
    )
  } catch {
    // Ignora falha de storage em modo privado restrito
  }
}

/**
 * Banner de Consentimento de Cookies — LGPD (Art. 8º) & Guia ANPD
 *
 * Correções aplicadas:
 * - Aguarda isInitialized do AuthContext para evitar piscar na troca/recarga de página.
 * - Mantém localStorage sincronizado (sem apagar no login), evitando reaparecimento após aceite.
 * - Contas já existentes com cookies_consent=true no backend sincronizam direto e nunca reexibem o banner.
 * - Permite personalização real com switches individuais dentro do próprio banner.
 */
const CookieConsentBanner = () => {
  const [showBanner, setShowBanner] = useState(false)
  const [showCustomize, setShowCustomize] = useState(false)
  const [saving, setSaving] = useState(false)
  const [prefs, setPrefs] = useState({
    analytics_consent: false,
    marketing_consent: false,
  })

  const { isAuthenticated, isInitialized } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    // Não decide nada antes da sessão silenciosa terminar de inicializar
    if (!isInitialized) return

    let cancelled = false
    const stored = readStoredConsent()

    const checkConsent = async () => {
      // Usuário deslogado: localStorage é a fonte da verdade
      if (!isAuthenticated) {
        if (!cancelled) {
          setShowBanner(!stored)
        }
        return
      }

      // Se o usuário já aceitou anonimamente neste navegador e acabou de logar, sincroniza no backend sem apagar localStorage
      if (stored && !stored.synced) {
        try {
          await api.patch("api/user/consent/", {
            cookies_consent: true,
            analytics_consent: Boolean(stored.analytics_consent),
            marketing_consent: Boolean(stored.marketing_consent),
          })
          writeStoredConsent({ ...stored, synced: true })
        } catch {
          // Mantém o aceite local mesmo em caso de falha momentânea
        }
        if (!cancelled) setShowBanner(false)
        return
      }

      // Se já está aceito e sincronizado localmente, não incomoda novamente
      if (stored && stored.synced) {
        if (!cancelled) setShowBanner(false)
        return
      }

      // Usuário logado sem registro local neste navegador -> consulta backend
      try {
        const response = await api.get("api/user/consent/")
        const { cookies_consent, cookies_accepted_at, analytics_consent, marketing_consent } =
          response.data || {}

        if (cookies_consent || cookies_accepted_at) {
          writeStoredConsent({
            analytics_consent: Boolean(analytics_consent),
            marketing_consent: Boolean(marketing_consent),
            synced: true,
          })
          if (!cancelled) setShowBanner(false)
        } else if (!cancelled) {
          setPrefs({
            analytics_consent: Boolean(analytics_consent),
            marketing_consent: Boolean(marketing_consent),
          })
          setShowBanner(true)
        }
      } catch {
        // Só mostra se não houver registro local
        if (!cancelled) setShowBanner(!stored)
      }
    }

    checkConsent()
    return () => {
      cancelled = true
    }
  }, [isAuthenticated, isInitialized])

  const saveConsent = useCallback(
    async (consentData) => {
      setSaving(true)
      const payload = {
        cookies_consent: true,
        analytics_consent: Boolean(consentData.analytics_consent),
        marketing_consent: Boolean(consentData.marketing_consent),
      }

      // Persiste imediatamente no navegador para garantir que nunca reapareça
      writeStoredConsent({ ...payload, synced: false })

      try {
        if (isAuthenticated) {
          await api.patch("api/user/consent/", payload)
          writeStoredConsent({ ...payload, synced: true })
        }
      } catch (err) {
        console.error("Erro ao sincronizar consentimento com o servidor:", err)
      } finally {
        setSaving(false)
        setShowBanner(false)
        setShowCustomize(false)
      }
    },
    [isAuthenticated],
  )

  const acceptAll = () =>
    saveConsent({ analytics_consent: true, marketing_consent: true })

  const rejectNonEssential = () =>
    saveConsent({ analytics_consent: false, marketing_consent: false })

  const saveCustom = () => saveConsent(prefs)

  const goToSettings = () => {
    setShowBanner(false)
    navigate(isAuthenticated ? "/perfil?tab=privacidade" : "/privacidade")
  }

  if (!showBanner) return null

  return (
    <div
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:w-[420px] z-[9999]"
      role="dialog"
      aria-label="Preferências de cookies e privacidade"
      aria-describedby="cookie-banner-desc"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden animate-fade-in">
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3 p-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center shrink-0">
              <Cookie size={18} className="text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <h3
                id="cookie-banner-desc"
                className="font-black text-slate-900 dark:text-white text-sm leading-tight"
              >
                Sua privacidade no T.E.I.A
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Usamos cookies essenciais para segurança e sessão. Opcionais dependem da sua escolha.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowCustomize((prev) => !prev)}
            className="flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-slate-400 hover:text-[#1565C0] dark:hover:text-blue-400 px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer shrink-0 transition-colors"
            aria-expanded={showCustomize}
          >
            <SlidersHorizontal size={12} />
            <span>{showCustomize ? "Ocultar" : "Personalizar"}</span>
            {showCustomize ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        </div>

        {/* Personalização granular real */}
        {showCustomize && (
          <div className="p-4 bg-slate-50/70 dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800 space-y-2.5 max-h-[45vh] overflow-y-auto">
            {/* Essenciais */}
            <div className="flex items-start justify-between gap-3 p-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/50">
              <div className="flex items-start gap-2.5">
                <Shield size={16} className="text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Essenciais <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 ml-1">Sempre ativo</span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Autenticação JWT (HttpOnly), proteção CSRF e funcionamento básico.
                  </p>
                </div>
              </div>
              <Check size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-1" />
            </div>

            {/* Análise */}
            <div className="flex items-start justify-between gap-3 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="flex items-start gap-2.5">
                <Database size={16} className="text-[#1565C0] dark:text-blue-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Análise e Desempenho
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Métricas anonimizadas para melhorar a estabilidade e a experiência.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.analytics_consent}
                aria-label="Ativar cookies de análise"
                onClick={() =>
                  setPrefs((p) => ({ ...p, analytics_consent: !p.analytics_consent }))
                }
                className={`relative shrink-0 w-10 h-6 rounded-full transition-colors p-0.5 border-none cursor-pointer ${
                  prefs.analytics_consent ? "bg-[#1565C0]" : "bg-slate-300 dark:bg-slate-700"
                }`}
              >
                <span
                  className={`block w-5 h-5 bg-white rounded-full shadow transition-transform ${
                    prefs.analytics_consent ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {/* Comunicação */}
            <div className="flex items-start justify-between gap-3 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="flex items-start gap-2.5">
                <Megaphone size={16} className="text-purple-600 dark:text-purple-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Comunicação e Novidades
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Avisos sobre novidades, oficinas e eventos da comunidade T.E.I.A.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.marketing_consent}
                aria-label="Ativar cookies de comunicação"
                onClick={() =>
                  setPrefs((p) => ({ ...p, marketing_consent: !p.marketing_consent }))
                }
                className={`relative shrink-0 w-10 h-6 rounded-full transition-colors p-0.5 border-none cursor-pointer ${
                  prefs.marketing_consent ? "bg-purple-600" : "bg-slate-300 dark:bg-slate-700"
                }`}
              >
                <span
                  className={`block w-5 h-5 bg-white rounded-full shadow transition-transform ${
                    prefs.marketing_consent ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            <button
              type="button"
              onClick={saveCustom}
              disabled={saving}
              className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 transition-opacity border-none cursor-pointer disabled:opacity-50"
            >
              {saving ? "Salvando..." : "Salvar minhas preferências"}
            </button>
          </div>
        )}

        {/* Ações principais — mesma prominência (Guia ANPD) */}
        <div className="p-4 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={rejectNonEssential}
              disabled={saving}
              className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-600 transition-colors cursor-pointer disabled:opacity-50"
            >
              <X size={14} /> Rejeitar opcionais
            </button>
            <button
              type="button"
              onClick={acceptAll}
              disabled={saving}
              className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold bg-[#1565C0] hover:bg-blue-700 text-white border border-[#1565C0] transition-colors cursor-pointer disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Salvando...
                </>
              ) : (
                <>
                  <Check size={14} /> Aceitar todos
                </>
              )}
            </button>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center leading-relaxed">
            Consulte nossa{" "}
            <Link to="/privacidade" className="text-[#1565C0] dark:text-blue-400 font-semibold hover:underline">
              Política de Privacidade
            </Link>
            ,{" "}
            <Link to="/retencao" className="text-[#1565C0] dark:text-blue-400 font-semibold hover:underline">
              Retenção de Dados
            </Link>{" "}
            ou ajuste depois em{" "}
            <button
              type="button"
              onClick={goToSettings}
              className="text-[#1565C0] dark:text-blue-400 font-semibold hover:underline bg-transparent border-none p-0 cursor-pointer"
            >
              Configurações
            </button>
            .
          </p>
        </div>
      </div>
    </div>
  )
}

export default CookieConsentBanner
