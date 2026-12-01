import React, { useState } from "react"
import { Link, useNavigate, useLocation } from "react-router-dom"
import {
  ArrowLeft,
  User,
  Lock,
  Loader2,
  AlertCircle,
  RotateCcw,
  Clock,
  ShieldCheck,
  X,
} from "lucide-react"
import { useAuth } from "./context/AuthContext"
import { Alert } from "./utils/alerts"

// Novo Ícone Exclusivo: Teia com a aranha descendo!
const SpiderWebIcon = ({ size = 32, className = "" }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    {/* Teia principal */}
    <path d="M12 2v10" />
    <path d="M2 12h20" />
    <path d="M4.93 4.93l14.14 14.14" />
    <path d="M19.07 4.93L4.93 19.07" />
    <path d="M12 7 L15.53 8.47 L17 12 L15.53 15.53 L12 17 L8.47 15.53 L7 12 L8.47 8.47 Z" />
    <path d="M12 3 L18.36 5.64 L21 12 L18.36 18.36 L12 21 L5.64 18.36 L3 12 L5.64 5.64 Z" />
    {/* Fio da aranha caindo */}
    <path
      d="M12 12 v7"
      strokeDasharray="2 2"
      className="animate-pulse opacity-70"
    />
    {/* Aranhazinha */}
    <circle cx="12" cy="19" r="1.5" fill="currentColor" />
    <path d="M10 18l1 1 M14 18l-1 1 M10 20l1-1 M14 20l-1-1" />
  </svg>
)

const Login = () => {
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [limboInfo, setLimboInfo] = useState(null)
  const [isRestoring, setIsRestoring] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const { login } = useAuth()

  // Verifica se a URL contém o parâmetro indicando que a sessão expirou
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
        setError("Erro de conexão. Verifique se o servidor está rodando.")
      } else if (err.response && err.response.status === 429) {
        setError("Muitas tentativas falhadas. Aguarde 1 minuto.")
      } else if (err.response && err.response.status === 401) {
        const detailMessage = err.response.data?.detail
        setError(detailMessage || "Usuário ou senha incorretos.")
      } else {
        setError("Ocorreu um erro inesperado.")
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
    <div className="min-h-screen flex flex-col justify-center items-center bg-slate-50 dark:bg-slate-950 p-4 relative overflow-hidden transition-colors duration-300">
      {/* Círculo de fundo decorativo */}
      <div className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] rounded-full bg-blue-500/10 dark:bg-blue-600/5 blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-[400px] h-[400px] rounded-full bg-emerald-500/10 dark:bg-emerald-600/5 blur-3xl pointer-events-none"></div>

      <div className="w-full max-w-[420px] z-10">
        <button
          onClick={() => navigate("/")}
          className="flex items-center gap-2 text-slate-500 dark:text-slate-400 hover:text-[#1565C0] dark:hover:text-blue-400 font-semibold text-sm mb-6 transition-colors bg-transparent border-none cursor-pointer"
        >
          <ArrowLeft size={16} /> Voltar ao Início
        </button>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-8 md:p-10">
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-blue-50 dark:bg-blue-900/30 text-[#1565C0] dark:text-blue-400 rounded-full flex items-center justify-center mx-auto mb-4 border border-blue-100 dark:border-blue-800/50">
              <SpiderWebIcon size={32} />
            </div>
            <h2 className="text-2xl font-black text-slate-900 dark:text-white mb-1 tracking-tight">
              T.E.I.A
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Tecendo Educação com Inteligência Artificial
            </p>
          </div>

          {/* AVISO DE SESSÃO EXPIRADA */}
          {isExpired && (
            <div className="mb-6 flex items-start gap-3 bg-amber-50 dark:bg-amber-900/20 border-l-4 border-amber-500 p-4 rounded-r-lg text-amber-800 dark:text-amber-300">
              <AlertCircle size={20} className="shrink-0 mt-0.5" />
              <p className="text-sm font-medium m-0 leading-relaxed">
                Sua sessão expirou por inatividade. Por favor, faça login
                novamente para continuar de onde parou.
              </p>
            </div>
          )}

          <form onSubmit={handleLogin} className="flex flex-col gap-5">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wide">
                Usuário
              </label>
              <div className="relative group">
                <User
                  size={18}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#1565C0] dark:group-focus-within:text-blue-400 transition-colors"
                />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Seu usuário"
                  required
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-10 pr-4 py-3 text-sm focus:border-[#1565C0] dark:focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none transition-all dark:text-white placeholder-slate-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wide">
                Senha
              </label>
              <div className="relative group">
                <Lock
                  size={18}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#1565C0] dark:group-focus-within:text-blue-400 transition-colors"
                />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Sua senha"
                  required
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-10 pr-4 py-3 text-sm focus:border-[#1565C0] dark:focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none transition-all dark:text-white placeholder-slate-400"
                />
              </div>
              <div className="text-right mt-2">
                <Link
                  to="/esqueceu-senha"
                  className="text-xs font-semibold text-slate-500 hover:text-[#1565C0] dark:text-slate-400 dark:hover:text-blue-400 transition-colors"
                >
                  Esqueceu a senha?
                </Link>
              </div>
            </div>

            {error && (
              <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/50 text-red-600 dark:text-red-400 p-3 rounded-lg text-sm text-center font-medium">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full flex items-center justify-center gap-2 bg-[#1565C0] hover:bg-blue-700 text-white font-bold py-3.5 rounded-xl transition-all shadow-md shadow-blue-500/20 disabled:opacity-70 disabled:cursor-not-allowed mt-2 border-none cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 size={18} className="animate-spin" /> Conectando...
                </>
              ) : (
                "Entrar"
              )}
            </button>

            <div className="text-center mt-4 border-t border-slate-100 dark:border-slate-800 pt-6">
              <span className="text-sm text-slate-500 dark:text-slate-400">
                Não tem conta?{" "}
              </span>
              <Link
                to="/register"
                className="text-sm font-bold text-[#1565C0] dark:text-blue-400 hover:underline"
              >
                Cadastre-se
              </Link>
            </div>
          </form>
        </div>
      </div>

      {/* CARD / MODAL DE PERÍODO DE ARREPENDIMENTO (CONTA NO LIMBO DE 30 DIAS) */}
      {limboInfo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="limbo-modal-title"
        >
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
            {/* Topo decorativo acolhedor */}
            <div className="bg-gradient-to-r from-[#1565C0] to-indigo-600 p-6 text-white relative">
              <button
                onClick={handleKeepDeletion}
                disabled={isRestoring}
                aria-label="Fechar"
                className="absolute top-4 right-4 text-white/80 hover:text-white bg-white/10 hover:bg-white/20 rounded-lg p-1.5 transition-colors border-none cursor-pointer"
              >
                <X size={16} />
              </button>
              <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-sm flex items-center justify-center mb-3 border border-white/20">
                <RotateCcw size={24} className="text-white" />
              </div>
              <h3
                id="limbo-modal-title"
                className="text-xl font-black tracking-tight"
              >
                Que bom ver você de volta!
              </h3>
              <p className="text-xs text-blue-100 mt-1 font-medium">
                Sua conta ainda está guardada no período de arrependimento.
              </p>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50 rounded-xl p-3.5 flex items-start gap-3">
                <Clock
                  size={18}
                  className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                />
                <div className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                  <p className="font-bold">
                    Pedido de exclusão ativo
                    {limboInfo.protocolo ? ` • ${limboInfo.protocolo}` : ""}
                  </p>
                  <p className="mt-0.5 text-amber-800/90 dark:text-amber-300/90">
                    {limboInfo.dias_restantes > 0
                      ? `Ainda restam ${limboInfo.dias_restantes} dia(s) antes do encerramento definitivo em ${formatarDataLimbo(limboInfo.expira_em)}.`
                      : "Sua conta está na fila final para encerramento definitivo, mas ainda pode ser recuperada agora."}
                  </p>
                </div>
              </div>

              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Olá, <strong className="text-slate-900 dark:text-white">{limboInfo.nome}</strong>!
                Você solicitou a exclusão da sua conta no T.E.I.A. Ao clicar em{" "}
                <strong className="text-[#1565C0] dark:text-blue-400">
                  Entrar e cancelar exclusão
                </strong>
                , o seu pedido será cancelado na hora e você terá todos os seus
                acessos, produções e conquistas reestabelecidos.
              </p>

              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed flex items-start gap-2">
                <ShieldCheck size={15} className="text-slate-400 shrink-0 mt-0.5" />
                <span>
                  Se preferir continuar com o encerramento da conta, clique em{" "}
                  <strong>Cancelar</strong> — o processo de exclusão seguirá
                  normalmente sem alterações.
                </span>
              </p>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleKeepDeletion}
                  disabled={isRestoring}
                  className="flex-1 py-3 px-4 rounded-xl text-sm font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancelar (manter exclusão)
                </button>
                <button
                  type="button"
                  onClick={handleCancelDeletionAndLogin}
                  disabled={isRestoring}
                  className="flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold bg-[#1565C0] hover:bg-blue-700 text-white shadow-md shadow-blue-500/20 transition-all border-none cursor-pointer disabled:opacity-60"
                >
                  {isRestoring ? (
                    <>
                      <Loader2 size={16} className="animate-spin" /> Reativando...
                    </>
                  ) : (
                    <>
                      <RotateCcw size={16} /> Entrar e cancelar exclusão
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Login
