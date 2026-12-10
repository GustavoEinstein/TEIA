import React, { useState, useEffect, useRef } from "react"
import api from "../services/api"
import { useNavigate, useParams, Link } from "react-router-dom"
import {
  Lock,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Check,
  ArrowRight,
} from "lucide-react"
import AuthEditorialShell, {
  EditorialSpiderWebIcon,
  AUTH_INPUT_CLASS,
  AUTH_LABEL_CLASS,
} from "../components/AuthEditorialShell"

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
      const msg =
        error.response?.data?.erro ||
        "O link é inválido ou expirou. Solicite um novo link."
      setErrorMessage(msg)
    }
  }

  return (
    <AuthEditorialShell
      backTo="/login"
      backLabel="Voltar ao login"
      asideEyebrow="Segurança da Conta"
      asideTitle={
        <>
          Defina uma nova senha para{" "}
          <em className="italic font-normal text-[#E2C290]">proteger seu espaço</em>.
        </>
      }
      asideSubtitle="Escolha uma combinação única e fácil de lembrar para retomar suas atividades no T.E.I.A."
    >
      <div className="mb-7 space-y-2">
        <div className="inline-flex items-center gap-2.5 mb-1">
          <span className="w-8 h-8 rounded-full bg-[#F3EFE5] border border-[#C49A65]/55 flex items-center justify-center">
            <EditorialSpiderWebIcon size={19} />
          </span>
          <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#762F3D]">
            Nova Credencial
          </span>
        </div>
        <h2 className="font-editorial text-2xl sm:text-3xl font-medium text-[#263C36] tracking-tight">
          Definir nova senha
        </h2>
        <p className="text-sm text-[#4C625B]">
          Crie uma nova senha segura para acessar sua conta T.E.I.A.
        </p>
      </div>

      {status === "success" ? (
        <div className="bg-[#F3EFE5] border border-[#C49A65]/60 rounded-2xl p-6 text-center space-y-4 animate-fade-in">
          <div className="w-12 h-12 rounded-full bg-[#263C36] text-[#C49A65] flex items-center justify-center mx-auto">
            <CheckCircle2 size={24} />
          </div>
          <h3 className="font-editorial text-xl font-medium text-[#263C36]">
            Senha alterada com sucesso
          </h3>
          <p className="text-sm leading-relaxed text-[#3F544D]">
            Sua senha foi atualizada. Redirecionando para a tela de acesso...
          </p>
          <button
            type="button"
            onClick={() => navigate("/login")}
            className="w-full inline-flex items-center justify-center gap-2 bg-[#762F3D] hover:bg-[#5E232F] text-[#F3EFE5] font-medium py-3 px-5 rounded-full text-sm transition-colors border-none cursor-pointer"
          >
            Ir para o login agora <ArrowRight size={15} />
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <div>
            <label htmlFor="new-password" className={AUTH_LABEL_CLASS}>
              Nova Senha
            </label>
            <div className="relative group">
              <Lock
                size={17}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C8D87] group-focus-within:text-[#762F3D] transition-colors"
              />
              <input
                id="new-password"
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo de 8 caracteres"
                disabled={status === "loading"}
                className={`${AUTH_INPUT_CLASS} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7C8D87] hover:text-[#263C36] p-1 bg-transparent border-none cursor-pointer"
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="confirm-new-password" className={AUTH_LABEL_CLASS}>
              Confirmar Senha
            </label>
            <div className="relative group">
              <Lock
                size={17}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C8D87] group-focus-within:text-[#762F3D] transition-colors"
              />
              <input
                id="confirm-new-password"
                type={showConfirm ? "text" : "password"}
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Repita a nova senha"
                disabled={status === "loading"}
                className={`${AUTH_INPUT_CLASS} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                aria-label={showConfirm ? "Ocultar confirmação" : "Mostrar confirmação"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7C8D87] hover:text-[#263C36] p-1 bg-transparent border-none cursor-pointer"
              >
                {showConfirm ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          {/* Checklist editorial em tempo real */}
          <div className="bg-[#F3EFE5]/85 border border-[#C49A65]/40 rounded-xl p-3.5 space-y-1.5 text-xs">
            <div className={`flex items-center gap-2 font-medium ${hasMinLength ? "text-[#263C36]" : "text-[#7C8D87]"}`}>
              <Check size={14} className={hasMinLength ? "text-[#C49A65]" : "text-[#B6ACA0]"} />
              Pelo menos 8 caracteres
            </div>
            <div className={`flex items-center gap-2 font-medium ${passwordsMatch ? "text-[#263C36]" : "text-[#7C8D87]"}`}>
              <Check size={14} className={passwordsMatch ? "text-[#C49A65]" : "text-[#B6ACA0]"} />
              As duas senhas coincidem
            </div>
          </div>

          {status === "error" && (
            <div className="bg-[#762F3D]/8 border border-[#762F3D]/30 text-[#762F3D] p-3.5 rounded-xl text-xs font-medium space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
              <Link
                to="/esqueceu-senha"
                className="inline-block font-semibold text-[#762F3D] underline underline-offset-4 decoration-[#C49A65] ml-6"
              >
                Solicitar um novo link de recuperação →
              </Link>
            </div>
          )}

          <button
            type="submit"
            disabled={status === "loading"}
            className="w-full inline-flex items-center justify-center gap-2 bg-[#762F3D] hover:bg-[#5E232F] text-[#F3EFE5] font-medium py-3.5 rounded-full transition-colors shadow-sm disabled:opacity-65 disabled:cursor-not-allowed mt-1 border-none cursor-pointer text-sm tracking-wide"
          >
            {status === "loading" ? (
              <>
                <Loader2 size={17} className="animate-spin" /> Salvando...
              </>
            ) : (
              <>
                Alterar senha <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>
      )}
    </AuthEditorialShell>
  )
}

export default NovaSenha
