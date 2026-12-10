import React, { useState } from "react"
import api from "../services/api"
import { Mail, CheckCircle2, AlertCircle, Loader2, ArrowRight } from "lucide-react"
import AuthEditorialShell, {
  EditorialSpiderWebIcon,
  AUTH_INPUT_CLASS,
  AUTH_LABEL_CLASS,
} from "../components/AuthEditorialShell"

const EsqueceuSenha = () => {
  const [email, setEmail] = useState("")
  const [status, setStatus] = useState("idle")
  const [errorMessage, setErrorMessage] = useState("")

  const handleSubmit = async (e) => {
    e.preventDefault()
    setStatus("loading")
    setErrorMessage("")

    try {
      await api.post("api/password_reset/", { email: email.trim() })
      setStatus("success")
    } catch (error) {
      console.error(error)
      setStatus("error")
      if (error.code === "ERR_NETWORK") {
        setErrorMessage("Sem conexão com o servidor. Verifique sua internet e tente novamente.")
      } else if (error.response?.status === 429) {
        setErrorMessage("Muitas solicitações de recuperação nesta hora. Aguarde alguns minutos antes de tentar novamente.")
      } else if (error.response?.data?.erro) {
        setErrorMessage(error.response.data.erro)
      } else {
        setErrorMessage("Ocorreu um erro ao tentar enviar o e-mail. Tente novamente mais tarde.")
      }
    }
  }

  return (
    <AuthEditorialShell
      backTo="/login"
      backLabel="Voltar ao login"
      asideEyebrow="Recuperação de Acesso"
      asideTitle={
        <>
          Reencontre o fio da sua conta com{" "}
          <em className="italic font-normal text-[#E2C290]">segurança</em>.
        </>
      }
      asideSubtitle="Enviaremos um link temporário e criptografado para o e-mail vinculado ao seu perfil docente."
      asideHighlight="Por privacidade, confirmamos o envio sem expor se um endereço está ou não cadastrado."
    >
      <div className="mb-7 space-y-2">
        <div className="inline-flex items-center gap-2.5 mb-1">
          <span className="w-8 h-8 rounded-full bg-[#F3EFE5] border border-[#C49A65]/55 flex items-center justify-center">
            <EditorialSpiderWebIcon size={19} />
          </span>
          <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#762F3D]">
            Redefinição de Senha
          </span>
        </div>
        <h2 className="font-editorial text-2xl sm:text-3xl font-medium text-[#263C36] tracking-tight">
          Recuperar acesso
        </h2>
        <p className="text-sm text-[#4C625B] leading-relaxed">
          Informe seu e-mail cadastrado para receber as instruções de redefinição.
        </p>
      </div>

      {status === "success" ? (
        <div className="bg-[#F3EFE5] border border-[#C49A65]/60 rounded-2xl p-6 text-center space-y-3 animate-fade-in">
          <div className="w-12 h-12 rounded-full bg-[#263C36] text-[#C49A65] flex items-center justify-center mx-auto">
            <CheckCircle2 size={24} />
          </div>
          <h3 className="font-editorial text-xl font-medium text-[#263C36]">
            Instruções enviadas
          </h3>
          <p className="text-sm leading-relaxed text-[#3F544D]">
            Se o e-mail <strong className="text-[#263C36]">{email}</strong> estiver em nossa base, você receberá um link de redefinição em instantes.
          </p>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#762F3D] pt-1">
            Verifique também sua caixa de spam
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <div>
            <label htmlFor="reset-email" className={AUTH_LABEL_CLASS}>
              E-mail Cadastrado
            </label>
            <div className="relative group">
              <Mail
                size={17}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C8D87] group-focus-within:text-[#762F3D] transition-colors"
              />
              <input
                id="reset-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ex: professor@escola.edu.br"
                disabled={status === "loading"}
                className={AUTH_INPUT_CLASS}
              />
            </div>
          </div>

          {status === "error" && (
            <div className="bg-[#762F3D]/8 border border-[#762F3D]/30 text-[#762F3D] p-3.5 rounded-xl text-xs sm:text-sm font-medium flex items-start gap-2.5">
              <AlertCircle size={17} className="shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={status === "loading"}
            className="w-full inline-flex items-center justify-center gap-2 bg-[#762F3D] hover:bg-[#5E232F] text-[#F3EFE5] font-medium py-3.5 rounded-full transition-colors shadow-sm disabled:opacity-65 disabled:cursor-not-allowed mt-1 border-none cursor-pointer text-sm tracking-wide"
          >
            {status === "loading" ? (
              <>
                <Loader2 size={17} className="animate-spin" /> Enviando...
              </>
            ) : (
              <>
                Enviar link de recuperação <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>
      )}
    </AuthEditorialShell>
  )
}

export default EsqueceuSenha
