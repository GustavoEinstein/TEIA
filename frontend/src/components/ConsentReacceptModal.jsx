import React, { useEffect, useState } from "react"
import { Link, useLocation } from "react-router-dom"
import { FileText, ShieldCheck, Check, Loader2 } from "lucide-react"
import api from "../services/api"
import { useAuth } from "../context/AuthContext"
import { Alert } from "../utils/alerts"

/**
 * Modal de Re-aceite Automático de Termos e Política de Privacidade (LGPD Art. 8º).
 * Só aparece para usuários autenticados quando a versão vigente no servidor for maior/diferente
 * da última versão aceita pelo titular. Permite ler os documentos antes de confirmar.
 */
export default function ConsentReacceptModal() {
  const { isAuthenticated, isInitialized } = useAuth()
  const location = useLocation()
  const [pendingUpdate, setPendingUpdate] = useState(null)
  const [acceptedCheck, setAcceptedCheck] = useState(false)
  const [saving, setSaving] = useState(false)

  // Não bloqueia enquanto o usuário estiver lendo os próprios documentos legais
  const isReadingLegalDoc =
    location.pathname === "/termos" ||
    location.pathname === "/privacidade" ||
    location.pathname === "/privacidade-detalhada" ||
    location.pathname === "/retencao"

  useEffect(() => {
    if (!isInitialized || !isAuthenticated) {
      setPendingUpdate(null)
      return
    }

    let cancelled = false
    api
      .get("api/user/consent/")
      .then((res) => {
        if (cancelled) return
        const {
          terms_version,
          privacy_version,
          current_terms_version,
          current_privacy_version,
        } = res.data || {}

        const needsTerms =
          current_terms_version && terms_version && terms_version !== current_terms_version
        const needsPrivacy =
          current_privacy_version &&
          privacy_version &&
          privacy_version !== current_privacy_version

        if (needsTerms || needsPrivacy) {
          setPendingUpdate({
            needsTerms,
            needsPrivacy,
            current_terms_version,
            current_privacy_version,
          })
        } else {
          setPendingUpdate(null)
        }
      })
      .catch(() => {
        // Silencioso em falhas momentâneas de rede
      })

    return () => {
      cancelled = true
    }
  }, [isAuthenticated, isInitialized])

  if (!pendingUpdate || isReadingLegalDoc) return null

  const handleConfirm = async () => {
    if (!acceptedCheck) return
    setSaving(true)
    try {
      const payload = {}
      if (pendingUpdate.needsTerms) {
        payload.terms_version = pendingUpdate.current_terms_version
      }
      if (pendingUpdate.needsPrivacy) {
        payload.privacy_version = pendingUpdate.current_privacy_version
      }
      await api.patch("api/user/consent/", payload)
      setPendingUpdate(null)
      Alert.sucesso(
        "Consentimento atualizado",
        "Seu aceite às versões vigentes foi registrado com sucesso.",
      )
    } catch {
      Alert.erro(
        "Erro ao registrar aceite",
        "Não foi possível salvar sua confirmação. Tente novamente.",
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[9998] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reaccept-modal-title"
    >
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden animate-fade-in">
        <div className="bg-gradient-to-r from-[#1565C0] to-indigo-600 p-5 text-white flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
            <ShieldCheck size={22} />
          </div>
          <div>
            <h3 id="reaccept-modal-title" className="text-lg font-black leading-tight">
              Atualizamos nossos termos e privacidade
            </h3>
            <p className="text-xs text-blue-100 mt-0.5">
              Para continuar usando o T.E.I.A, revise e confirme a nova versão (LGPD Art. 8º).
            </p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <div className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
            {pendingUpdate.needsTerms && (
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <span className="font-bold flex items-center gap-2">
                  <FileText size={16} className="text-[#1565C0]" /> Termos de Uso v
                  {pendingUpdate.current_terms_version}
                </span>
                <Link
                  to="/termos"
                  className="text-xs font-bold text-[#1565C0] dark:text-blue-400 hover:underline"
                >
                  Ler documento →
                </Link>
              </div>
            )}
            {pendingUpdate.needsPrivacy && (
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <span className="font-bold flex items-center gap-2">
                  <ShieldCheck size={16} className="text-emerald-600" /> Política de Privacidade v
                  {pendingUpdate.current_privacy_version}
                </span>
                <Link
                  to="/privacidade"
                  className="text-xs font-bold text-[#1565C0] dark:text-blue-400 hover:underline"
                >
                  Ler documento →
                </Link>
              </div>
            )}
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
              Você também pode consultar nossa{" "}
              <Link to="/retencao" className="text-[#1565C0] dark:text-blue-400 underline font-semibold">
                Política de Retenção de Dados
              </Link>{" "}
              a qualquer momento.
            </p>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-blue-50/70 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800/50 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptedCheck}
              onChange={(e) => setAcceptedCheck(e.target.checked)}
              className="mt-1 accent-[#1565C0]"
            />
            <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              Declaro que li e concordo com os documentos atualizados acima, de forma livre, informada e inequívoca.
            </span>
          </label>

          <button
            type="button"
            onClick={handleConfirm}
            disabled={!acceptedCheck || saving}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold bg-[#1565C0] hover:bg-blue-700 text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed border-none cursor-pointer"
          >
            {saving ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Registrando aceite...
              </>
            ) : (
              <>
                <Check size={16} /> Confirmar e continuar
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
