import React, { useState, useEffect, useRef } from "react"
import api from "../services/api"
import { useNavigate, useParams, Link } from "react-router-dom"
import {
  Lock, CheckCircle2, AlertCircle, ArrowLeft, Eye, EyeOff,
  Loader2, Check,
} from "lucide-react"

const NovaSenha = () => {
  const { uid, token } = useParams()
  const navigate = useNavigate()
  const redirectTimerRef = useRef(null)

  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [status, setStatus] = useState("idle")
  const [errorMessage, setErrorMessage] = useState("")

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current)
    }
  }, [])

  const hasMinLength = password.length >= 8
  const passwordsMatch = password.length > 0 && password === confirm

  const handleSubmit = async (e) => {
    e.preventDefault()

    if (!hasMinLength) {
      setErrorMessage("A senha deve ter no mínimo 8 caracteres.")
      setStatus("error")
      return
    }
    if (!passwordsMatch) {
      setErrorMessage("As senhas não coincidem.")
      setStatus("error")
      return
    }

    setStatus("loading")
    setErrorMessage("")

    try {
      await api.post(`api/password_reset_confirm/${uid}/${token}/`, { password })
      setStatus("success")
      redirectTimerRef.current = setTimeout(() => navigate("/login"), 3000)
    } catch (error) {
      setStatus("error")
      const msg = error.response?.data?.erro || "O link é inválido ou expirou. Solicite um novo link."
      setErrorMessage(msg)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-center items-center p-4 transition-colors duration-300">
      <div className="w-full max-w-[430px] mb-6">
        <button
          type="button"
          onClick={() => navigate("/login")}
          className="flex items-center gap-2 text-slate-500 dark:text-slate-400 hover:text-[#1565C0] dark:hover:text-blue-400 font-semibold text-sm transition-colors"
        >
          <ArrowLeft size={16} /> Voltar ao Login
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl w-full max-w-[430px] p-8 md:p-10 text-center">
        <h2 className="text-2xl font-black text-slate-900 dark:text-white mb-2 tracking-tight">
          Definir Nova Senha
        </h2>

        {status === "success" ? (
          <div className="mt-6 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-400 p-6 rounded-xl flex flex-col items-center">
            <CheckCircle2 size={46} className="mb-3 text-emerald-500" />
            <h3 className="text-xl font-bold mb-2">Senha Alterada!</h3>
            <p className="text-sm leading-relaxed mb-5">
              Sua senha foi atualizada com sucesso.
              <br />
              Redirecionando para o login...
            </p>
            <button
              type="button"
              onClick={() => navigate("/login")}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 px-4 rounded-xl text-sm transition-colors"
            >
              Ir para o Login agora
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-5 text-left">
            <p className="text-sm text-slate-500 dark:text-slate-400 text-center mb-1">
              Crie uma nova senha segura para acessar sua conta T.E.I.A.
            </p>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wide">
                Nova Senha
              </label>
              <div className="relative group">
                <Lock size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#1565C0] dark:group-focus-within:text-blue-400 transition-colors" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo de 8 caracteres"
                  disabled={status === "loading"}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-10 pr-11 py-3 text-sm focus:border-[#1565C0] dark:focus:border-blue-500 outline-none transition-all dark:text-white placeholder-slate-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wide">
                Confirmar Senha
              </label>
              <div className="relative group">
                <Lock size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#1565C0] dark:group-focus-within:text-blue-400 transition-colors" />
                <input
                  type={showConfirm ? "text" : "password"}
                  required
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Repita a nova senha"
                  disabled={status === "loading"}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-10 pr-11 py-3 text-sm focus:border-[#1565C0] dark:focus:border-blue-500 outline-none transition-all dark:text-white placeholder-slate-400"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  aria-label={showConfirm ? "Ocultar confirmação" : "Mostrar confirmação"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
                >
                  {showConfirm ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            {/* Checklist em tempo real */}
            <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-1.5 text-xs">
              <div className={`flex items-center gap-2 font-bold ${hasMinLength ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"}`}>
                <Check size={14} /> Pelo menos 8 caracteres
              </div>
              <div className={`flex items-center gap-2 font-bold ${passwordsMatch ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"}`}>
                <Check size={14} /> As duas senhas coincidem
              </div>
            </div>

            {status === "error" && (
              <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/50 text-red-600 dark:text-red-400 p-3.5 rounded-xl text-xs font-medium space-y-2">
                <div className="flex items-start gap-2">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
                <Link
                  to="/esqueceu-senha"
                  className="inline-block font-extrabold text-[#1565C0] dark:text-blue-400 hover:underline ml-6"
                >
                  Solicitar um novo link de recuperação →
                </Link>
              </div>
            )}

            <button
              type="submit"
              disabled={status === "loading"}
              className="w-full inline-flex items-center justify-center gap-2 bg-[#1565C0] hover:bg-blue-700 text-white font-bold py-3.5 rounded-xl transition-all shadow-md shadow-blue-500/20 disabled:opacity-70 disabled:cursor-not-allowed mt-1"
            >
              {status === "loading" && <Loader2 size={17} className="animate-spin" />}
              {status === "loading" ? "Salvando..." : "Alterar Senha"}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

export default NovaSenha
