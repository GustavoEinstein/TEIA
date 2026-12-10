import React, { useState } from "react"
import { Link, useNavigate, useLocation } from "react-router-dom"
import {
  User,
  Lock,
  Loader2,
  AlertCircle,
  RotateCcw,
  Clock,
  ShieldCheck,
  X,
  Eye,
  EyeOff,
  ArrowRight,
} from "lucide-react"
import { useAuth } from "./context/AuthContext"
import { Alert } from "./utils/alerts"
import AuthEditorialShell, {
  EditorialSpiderWebIcon,
  AUTH_INPUT_CLASS,
  AUTH_LABEL_CLASS,
} from "./components/AuthEditorialShell"

const Login = () => {
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [limboInfo, setLimboInfo] = useState(null)
  const [isRestoring, setIsRestoring] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const { login } = useAuth()

  const isExpired = new URLSearchParams(location.search).get("expired")

  const handleLogin = async (e) => {
    e.preventDefault()
    setError("")
    setLimboInfo(null)
    setIsLoading(true)

    try {
      await login(username, password)
      navigate("/dashboard")
    } catch (err) {
      if (
        err.response &&
        err.response.status === 409 &&
        err.response.data?.code === "ACCOUNT_IN_LIMBO"
      ) {
        setLimboInfo(err.response.data)
      } else if (err.code === "ERR_NETWORK") {
        setError("Erro de conexão. Verifique se o servidor está acessível.")
      } else if (err.response && err.response.status === 429) {
        setError("Muitas tentativas seguidas. Aguarde 1 minuto e tente novamente.")
      } else if (err.response && err.response.status === 401) {
        const detailMessage = err.response.data?.detail
        setError(detailMessage || "Usuário ou senha incorretos.")
      } else {
        setError("Ocorreu um erro inesperado ao entrar.")
      }
    } finally {
      setIsLoading(false)
    }
  }

  const handleCancelDeletionAndLogin = async () => {
    setIsRestoring(true)
    setError("")
    try {
      await login(username, password, { cancelDeletion: true })
      setLimboInfo(null)
      await Alert.sucesso(
        "Que bom ter você de volta!",
        "Seu pedido de exclusão foi cancelado e todos os seus acessos, produções e conquistas foram reestabelecidos.",
      )
      navigate("/dashboard")
    } catch (err) {
      setLimboInfo(null)
      setError(
        err.response?.data?.detail ||
          "Não foi possível cancelar a exclusão agora. Tente novamente.",
      )
    } finally {
      setIsRestoring(false)
    }
  }

  const handleKeepDeletion = () => {
    setLimboInfo(null)
    setPassword("")
  }

  const formatarDataLimbo = (iso) => {
    if (!iso) return ""
    return new Date(iso).toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    })
  }

  return (
    <>
      <AuthEditorialShell
        backTo="/"
        backLabel="Voltar ao início"
        asideEyebrow="Acesso Docente"
        asideTitle={
          <>
            Retome sua escrita pedagógica e{" "}
            <em className="italic font-normal text-[#E2C290]">colabore com a rede</em>.
          </>
        }
        asideSubtitle="Acesse suas produções, rascunhos, pareceres de revisão por pares e o acervo público alinhado à BNCC."
        asideHighlight="“Cada prática compartilhada fortalece o repertório vivo da educação pública.”"
      >
        <div className="mb-7 space-y-2">
          <div className="inline-flex items-center gap-2.5 mb-1">
            <span className="w-8 h-8 rounded-full bg-[#F3EFE5] border border-[#C49A65]/55 flex items-center justify-center">
              <EditorialSpiderWebIcon size={19} />
            </span>
            <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#762F3D]">
              Entrar no T.E.I.A.
            </span>
          </div>
          <h2 className="font-editorial text-2xl sm:text-3xl font-medium text-[#263C36] tracking-tight">
            Bem-vindo(a) de volta
          </h2>
          <p className="text-sm text-[#4C625B]">
            Informe seu usuário e senha cadastrados para continuar.
          </p>
        </div>

        {/* AVISO DE SESSÃO EXPIRADA */}
        {isExpired && (
          <div className="mb-6 flex items-start gap-3 bg-[#F3EFE5] border border-[#C49A65]/70 border-l-4 border-l-[#C49A65] p-4 rounded-xl text-[#263C36]">
            <AlertCircle size={18} className="shrink-0 mt-0.5 text-[#762F3D]" />
            <p className="text-xs sm:text-sm font-normal m-0 leading-relaxed text-[#3B514A]">
              Sua sessão expirou por inatividade. Faça login novamente para continuar de onde parou.
            </p>
          </div>
        )}

        <form onSubmit={handleLogin} className="flex flex-col gap-5">
          <div>
            <label htmlFor="login-username" className={AUTH_LABEL_CLASS}>
              Usuário
            </label>
            <div className="relative group">
              <User
                size={17}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C8D87] group-focus-within:text-[#762F3D] transition-colors"
              />
              <input
                id="login-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Seu nome de usuário"
                autoComplete="username"
                required
                className={AUTH_INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label htmlFor="login-password" className={`${AUTH_LABEL_CLASS} mb-0`}>
                Senha
              </label>
              <Link
                to="/esqueceu-senha"
                className="text-xs font-medium text-[#762F3D] hover:text-[#5E232F] underline underline-offset-4 decoration-[#C49A65]/70 transition-colors"
              >
                Esqueceu a senha?
              </Link>
            </div>
            <div className="relative group">
              <Lock
                size={17}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C8D87] group-focus-within:text-[#762F3D] transition-colors"
              />
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Sua senha"
                autoComplete="current-password"
                required
                className={`${AUTH_INPUT_CLASS} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7C8D87] hover:text-[#263C36] p-1 bg-transparent border-none cursor-pointer transition-colors"
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          {error && (
            <div className="bg-[#762F3D]/8 border border-[#762F3D]/30 text-[#762F3D] p-3.5 rounded-xl text-xs sm:text-sm flex items-start gap-2.5 font-medium">
              <AlertCircle size={17} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="w-full inline-flex items-center justify-center gap-2 bg-[#762F3D] hover:bg-[#5E232F] text-[#F3EFE5] font-medium py-3.5 rounded-full transition-colors shadow-sm disabled:opacity-65 disabled:cursor-not-allowed mt-1 border-none cursor-pointer text-sm tracking-wide"
          >
            {isLoading ? (
              <>
                <Loader2 size={17} className="animate-spin" /> Conectando...
              </>
            ) : (
              <>
                Entrar na plataforma <ArrowRight size={16} />
              </>
            )}
          </button>

          <div className="text-center mt-2 border-t border-[#C49A65]/30 pt-5 text-sm text-[#4C625B]">
            Ainda não tem conta?{" "}
            <Link
              to="/register"
              className="font-semibold text-[#762F3D] hover:text-[#5E232F] underline underline-offset-4 decoration-[#C49A65]"
            >
              Solicitar cadastro
            </Link>
          </div>
        </form>
      </AuthEditorialShell>

      {/* MODAL DE PERÍODO DE ARREPENDIMENTO (CONTA NO LIMBO DE 30 DIAS) */}
      {limboInfo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#182823]/70 backdrop-blur-sm p-4 animate-fade-in font-sans-clean"
          role="dialog"
          aria-modal="true"
          aria-labelledby="limbo-modal-title"
        >
          <div className="w-full max-w-md bg-[#FAF7F0] border border-[#C49A65]/55 rounded-2xl shadow-2xl overflow-hidden text-[#263C36]">
            {/* Topo acolhedor em Verde Floresta */}
            <div className="bg-[#263C36] p-6 text-[#F3EFE5] relative border-b border-[#C49A65]/35">
              <button
                onClick={handleKeepDeletion}
                disabled={isRestoring}
                aria-label="Fechar"
                className="absolute top-4 right-4 text-[#F3EFE5]/80 hover:text-white bg-white/10 hover:bg-white/20 rounded-lg p-1.5 transition-colors border-none cursor-pointer"
              >
                <X size={16} />
              </button>
              <div className="w-11 h-11 rounded-full bg-[#FAF7F0]/12 border border-[#C49A65]/50 flex items-center justify-center mb-3">
                <RotateCcw size={21} className="text-[#C49A65]" />
              </div>
              <h3
                id="limbo-modal-title"
                className="font-editorial text-xl font-medium tracking-tight"
              >
                Que bom ver você de volta!
              </h3>
              <p className="text-xs text-[#D7D2C6] mt-1">
                Sua conta ainda está guardada no período de arrependimento.
              </p>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-[#F3EFE5] border border-[#C49A65]/60 rounded-xl p-3.5 flex items-start gap-3">
                <Clock size={18} className="text-[#762F3D] shrink-0 mt-0.5" />
                <div className="text-xs text-[#263C36] leading-relaxed">
                  <p className="font-semibold">
                    Pedido de exclusão ativo
                    {limboInfo.protocolo ? ` · ${limboInfo.protocolo}` : ""}
                  </p>
                  <p className="mt-0.5 text-[#485E57]">
                    {limboInfo.dias_restantes > 0
                      ? `Ainda restam ${limboInfo.dias_restantes} dia(s) antes do encerramento definitivo em ${formatarDataLimbo(limboInfo.expira_em)}.`
                      : "Sua conta está na fila final para encerramento definitivo, mas ainda pode ser recuperada agora."}
                  </p>
                </div>
              </div>

              <p className="text-sm text-[#3F544D] leading-relaxed">
                Olá, <strong className="text-[#263C36]">{limboInfo.nome}</strong>!
                Você solicitou a exclusão da sua conta no T.E.I.A. Ao clicar em{" "}
                <strong className="text-[#762F3D]">Entrar e cancelar exclusão</strong>, o
                pedido será cancelado imediatamente e todos os seus acessos, produções e
                conquistas serão reestabelecidos.
              </p>

              <p className="text-xs text-[#546862] leading-relaxed flex items-start gap-2">
                <ShieldCheck size={15} className="text-[#C49A65] shrink-0 mt-0.5" />
                <span>
                  Se preferir manter o encerramento da conta, clique em{" "}
                  <strong>Cancelar</strong> — o processo seguirá normalmente sem alterações.
                </span>
              </p>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleKeepDeletion}
                  disabled={isRestoring}
                  className="flex-1 py-3 px-4 rounded-full text-xs sm:text-sm font-medium bg-transparent hover:bg-[#263C36]/5 text-[#263C36] border border-[#263C36]/30 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Manter exclusão
                </button>
                <button
                  type="button"
                  onClick={handleCancelDeletionAndLogin}
                  disabled={isRestoring}
                  className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-full text-xs sm:text-sm font-medium bg-[#762F3D] hover:bg-[#5E232F] text-[#F3EFE5] transition-colors border-none cursor-pointer disabled:opacity-60"
                >
                  {isRestoring ? (
                    <>
                      <Loader2 size={15} className="animate-spin" /> Reativando...
                    </>
                  ) : (
                    <>
                      <RotateCcw size={15} /> Entrar e cancelar
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default Login
