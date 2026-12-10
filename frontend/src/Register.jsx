import React, { useState, useEffect } from "react"
import api from "./services/api"
import { Alert } from "./utils/alerts"
import { useNavigate, Link } from "react-router-dom"
import {
  User,
  Mail,
  Lock,
  AtSign,
  ArrowRight,
  Loader2,
  AlertCircle,
  Eye,
  EyeOff,
  BookOpen,
  School,
  ChevronDown,
  Check,
  Info,
} from "lucide-react"
import AuthEditorialShell, {
  EditorialSpiderWebIcon,
  AUTH_INPUT_CLASS,
  AUTH_LABEL_CLASS,
} from "./components/AuthEditorialShell"

const DISCIPLINAS_BASE = [
  "História", "Matemática", "Geografia", "Português", "Ciências",
  "Física", "Química", "Biologia", "Inglês", "Artes",
  "Educação Física", "Filosofia", "Sociologia", "Pedagogia",
  "Projeto de vida", "Computação",
]
const ESCOLAS_BASE = ["Universidade de Brasília", "CEMI-Gama"]

const Register = () => {
  const [formData, setFormData] = useState({
    name: "", username: "", email: "", password: "",
    confirmPassword: "", disciplina: "", escola: "",
  })
  const [disciplinas, setDisciplinas] = useState(DISCIPLINAS_BASE)
  const [escolas, setEscolas] = useState(ESCOLAS_BASE)
  const [isLoadingOptions, setIsLoadingOptions] = useState(true)
  const [error, setError] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [passwordTouched, setPasswordTouched] = useState(false)
  const [confirmTouched, setConfirmTouched] = useState(false)
  const [submittedOnce, setSubmittedOnce] = useState(false)
  const [aceitouTermos, setAceitouTermos] = useState(false)

  const navigate = useNavigate()

  useEffect(() => {
    const fetchOptions = async () => {
      try {
        const response = await api.get("api/register-options/")
        const combinedEscolas = Array.from(
          new Set([...ESCOLAS_BASE, ...(response.data.escolas || [])])
        )
        let combinedDisciplinas = Array.from(
          new Set([...DISCIPLINAS_BASE, ...(response.data.disciplinas || [])])
        )
        combinedDisciplinas = combinedDisciplinas.filter((disc) => disc !== "Outra")
        combinedEscolas.sort((a, b) => a.localeCompare(b))
        combinedDisciplinas.sort((a, b) => a.localeCompare(b))
        setEscolas(combinedEscolas)
        setDisciplinas(combinedDisciplinas)
      } catch (err) {
        console.error("Erro ao buscar opções do banco, usando apenas as fixas:", err)
      } finally {
        setIsLoadingOptions(false)
      }
    }
    fetchOptions()
  }, [])

  const handleChange = (e) => {
    const { name, value } = e.target
    if (name === "username") {
      setFormData((prev) => ({ ...prev, username: value.replace(/\s+/g, "") }))
      return
    }
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const pwd = formData.password
  const hasMinLen = pwd.length >= 8
  const hasUpper = /[A-Z]/.test(pwd)
  const hasSpecial = /[!@#$%^&*(),.?":{}|<>]/.test(pwd)
  const passwordValid = hasMinLen && hasUpper && hasSpecial
  const passwordsMatch = pwd.length > 0 && pwd === formData.confirmPassword

  const missingPasswordRules = [
    !hasMinLen && "mínimo de 8 caracteres",
    !hasUpper && "1 letra maiúscula",
    !hasSpecial && "1 símbolo especial (!@#$...)",
  ].filter(Boolean)

  const showPasswordHint =
    (passwordTouched || submittedOnce) && pwd.length > 0 && !passwordValid
  const showPasswordSuccess = passwordTouched && passwordValid
  const showConfirmError =
    (confirmTouched || submittedOnce) &&
    formData.confirmPassword.length > 0 &&
    !passwordsMatch

  const handleRegister = async (e) => {
    e.preventDefault()
    setSubmittedOnce(true)
    setError("")

    if (!formData.name.trim()) return setError("Por favor, informe seu nome completo.")
    if (!formData.username.trim()) return setError("Por favor, informe um nome de usuário.")
    if (/\s/.test(formData.username)) return setError("O nome de usuário não pode conter espaços.")
    if (!formData.email.trim()) return setError("Por favor, informe um e-mail válido.")
    if (!formData.escola) return setError("Por favor, selecione sua escola.")
    if (!formData.disciplina) return setError("Por favor, selecione sua área de atuação.")
    if (!hasMinLen) return setError("A senha precisa ter no mínimo 8 caracteres.")
    if (!hasUpper) return setError("A senha precisa ter pelo menos uma letra maiúscula.")
    if (!hasSpecial) return setError("A senha precisa ter pelo menos um símbolo especial (ex: !@#$%^&*).")
    if (!passwordsMatch) return setError("As senhas não coincidem.")
    if (!aceitouTermos) {
      return setError("Você precisa ler e concordar com os Termos de Uso e a Política de Privacidade.")
    }

    setIsLoading(true)
    try {
      const payload = {
        name: formData.name.trim(),
        username: formData.username.trim(),
        email: formData.email.trim(),
        password: formData.password,
        disciplina: formData.disciplina,
        escola: formData.escola,
        terms_version: "4.1",
        terms_accepted: aceitouTermos,
        privacy_version: "1.1",
        privacy_accepted: aceitouTermos,
        cookies_consent: true,
        analytics_consent: false,
        marketing_consent: false,
      }
      await api.post("api/register/", payload)
      await Alert.sucesso(
        "Conta criada com sucesso!",
        "Seu cadastro foi recebido. Aguarde a aprovação da coordenação para acessar o T.E.I.A.",
      )
      navigate("/login")
    } catch (err) {
      if (err.response && err.response.data?.erro) setError(err.response.data.erro)
      else if (err.code === "ERR_NETWORK") setError("Erro de conexão. Verifique se o servidor está acessível.")
      else setError("Ocorreu um erro ao criar a conta. Verifique os dados.")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AuthEditorialShell
      backTo="/login"
      backLabel="Voltar ao login"
      maxWidthClass="max-w-2xl"
      asideEyebrow="Ingresso na Comunidade"
      asideTitle={
        <>
          Junte-se a docentes que tecem a educação pública com{" "}
          <em className="italic font-normal text-[#E2C290]">rigor e autoria</em>.
        </>
      }
      asideSubtitle="Crie seu perfil docente gratuitamente para catalogar planos alinhados à BNCC, participar da revisão por pares duplo-cega e dialogar com a rede."
      asideHighlight="Os cadastros passam por validação rápida da coordenação para zelar pela qualidade e integridade do espaço."
    >
      <div className="mb-7 space-y-2">
        <div className="inline-flex items-center gap-2.5 mb-1">
          <span className="w-8 h-8 rounded-full bg-[#F3EFE5] border border-[#C49A65]/55 flex items-center justify-center">
            <EditorialSpiderWebIcon size={19} />
          </span>
          <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#762F3D]">
            Novo Cadastro Docente
          </span>
        </div>
        <h2 className="font-editorial text-2xl sm:text-3xl font-medium text-[#263C36] tracking-tight">
          Criar conta no T.E.I.A.
        </h2>
        <p className="text-sm text-[#4C625B]">
          Preencha seus dados institucionais e crie uma senha segura.
        </p>
      </div>

      <form onSubmit={handleRegister} className="flex flex-col gap-5">
        <div>
          <label htmlFor="reg-name" className={AUTH_LABEL_CLASS}>
            Nome Completo <span className="text-[#762F3D]">*</span>
          </label>
          <div className="relative group">
            <User size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C8D87] group-focus-within:text-[#762F3D] transition-colors" />
            <input
              id="reg-name"
              type="text"
              name="name"
              value={formData.name}
              onChange={handleChange}
              required
              placeholder="Como quer ser chamado(a)?"
              className={AUTH_INPUT_CLASS}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label htmlFor="reg-username" className={AUTH_LABEL_CLASS}>
              Usuário <span className="text-[#762F3D]">*</span>
            </label>
            <div className="relative group">
              <AtSign size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C8D87] group-focus-within:text-[#762F3D] transition-colors" />
              <input
                id="reg-username"
                type="text"
                name="username"
                value={formData.username}
                onChange={handleChange}
                required
                placeholder="ex: prof.maria (sem espaços)"
                className={AUTH_INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-email" className={AUTH_LABEL_CLASS}>
              E-mail <span className="text-[#762F3D]">*</span>
            </label>
            <div className="relative group">
              <Mail size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C8D87] group-focus-within:text-[#762F3D] transition-colors" />
              <input
                id="reg-email"
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                required
                placeholder="prof@escola.edu.br"
                className={AUTH_INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-escola" className={AUTH_LABEL_CLASS}>
              Sua Escola / Instituição <span className="text-[#762F3D]">*</span>
            </label>
            <div className="relative group">
              <School size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C8D87] group-focus-within:text-[#762F3D] transition-colors pointer-events-none" />
              <select
                id="reg-escola"
                name="escola"
                value={formData.escola}
                onChange={handleChange}
                required
                disabled={isLoadingOptions}
                className={`${AUTH_INPUT_CLASS} pr-10 cursor-pointer appearance-none`}
              >
                <option value="" disabled>
                  {isLoadingOptions ? "Carregando..." : "Selecione sua escola"}
                </option>
                {escolas.map((escola) => (
                  <option key={escola} value={escola}>{escola}</option>
                ))}
              </select>
              <ChevronDown size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#7C8D87] pointer-events-none" />
            </div>
          </div>

          <div>
            <label htmlFor="reg-disciplina" className={AUTH_LABEL_CLASS}>
              Disciplina / Área <span className="text-[#762F3D]">*</span>
            </label>
            <div className="relative group">
              <BookOpen size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C8D87] group-focus-within:text-[#762F3D] transition-colors pointer-events-none" />
              <select
                id="reg-disciplina"
                name="disciplina"
                value={formData.disciplina}
                onChange={handleChange}
                required
                disabled={isLoadingOptions}
                className={`${AUTH_INPUT_CLASS} pr-10 cursor-pointer appearance-none`}
              >
                <option value="" disabled>
                  {isLoadingOptions ? "Carregando..." : "Selecione a área"}
                </option>
                {disciplinas.map((disc) => (
                  <option key={disc} value={disc}>{disc}</option>
                ))}
              </select>
              <ChevronDown size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#7C8D87] pointer-events-none" />
            </div>
          </div>

          <div>
            <label htmlFor="reg-password" className={AUTH_LABEL_CLASS}>
              Senha <span className="text-[#762F3D]">*</span>
            </label>
            <div className="relative group">
              <Lock size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C8D87] group-focus-within:text-[#762F3D] transition-colors" />
              <input
                id="reg-password"
                type={showPassword ? "text" : "password"}
                name="password"
                value={formData.password}
                onChange={(e) => {
                  if (!passwordTouched) setPasswordTouched(true)
                  handleChange(e)
                }}
                required
                placeholder="Crie uma senha forte"
                className={`${AUTH_INPUT_CLASS} ${
                  showPasswordHint
                    ? "border-[#C49A65] focus:border-[#C49A65]"
                    : showPasswordSuccess
                      ? "border-[#263C36] focus:border-[#263C36]"
                      : ""
                }`}
              />
            </div>
            {showPasswordHint && (
              <p className="mt-1.5 text-xs font-medium text-[#8B5E2A] leading-snug">
                Falta incluir: {missingPasswordRules.join(", ")}.
              </p>
            )}
            {showPasswordSuccess && (
              <p className="mt-1.5 text-xs font-semibold text-[#263C36] flex items-center gap-1">
                <Check size={13} className="text-[#C49A65]" /> Senha forte!
              </p>
            )}
          </div>

          <div>
            <label htmlFor="reg-confirm" className={AUTH_LABEL_CLASS}>
              Confirmar Senha <span className="text-[#762F3D]">*</span>
            </label>
            <div className="relative group">
              <Lock size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C8D87] group-focus-within:text-[#762F3D] transition-colors" />
              <input
                id="reg-confirm"
                type={showPassword ? "text" : "password"}
                name="confirmPassword"
                value={formData.confirmPassword}
                onChange={(e) => {
                  if (!confirmTouched) setConfirmTouched(true)
                  handleChange(e)
                }}
                required
                placeholder="Repita a senha"
                className={`${AUTH_INPUT_CLASS} ${
                  showConfirmError
                    ? "border-[#762F3D] focus:border-[#762F3D]"
                    : confirmTouched && passwordsMatch
                      ? "border-[#263C36] focus:border-[#263C36]"
                      : ""
                }`}
              />
            </div>
            {showConfirmError && (
              <p className="mt-1.5 text-xs font-medium text-[#762F3D]">
                As senhas ainda não coincidem.
              </p>
            )}
            {confirmTouched && passwordsMatch && (
              <p className="mt-1.5 text-xs font-semibold text-[#263C36] flex items-center gap-1">
                <Check size={13} className="text-[#C49A65]" /> Senhas coincidem!
              </p>
            )}
          </div>
        </div>

        <div className="flex justify-end -mt-2">
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4C625B] hover:text-[#762F3D] transition-colors bg-transparent border-none cursor-pointer"
          >
            {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
            {showPassword ? "Ocultar senhas" : "Mostrar senhas"}
          </button>
        </div>

        <div className="flex items-start gap-3 bg-[#F3EFE5]/85 p-4 rounded-xl border border-[#C49A65]/40">
          <input
            type="checkbox"
            id="termos"
            checked={aceitouTermos}
            onChange={(e) => setAceitouTermos(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded border-[#C49A65] accent-[#762F3D] cursor-pointer"
          />
          <label htmlFor="termos" className="text-xs text-[#3F544D] leading-relaxed cursor-pointer select-none m-0">
            Li e concordo com os{" "}
            <Link
              to="/termos"
              target="_blank"
              className="text-[#762F3D] font-semibold underline underline-offset-4 decoration-[#C49A65] hover:text-[#5E232F]"
            >
              Termos de Uso
            </Link>{" "}
            e a{" "}
            <Link
              to="/privacidade"
              target="_blank"
              className="text-[#762F3D] font-semibold underline underline-offset-4 decoration-[#C49A65] hover:text-[#5E232F]"
            >
              Política de Privacidade
            </Link>
            .
          </label>
        </div>

        {error && (
          <div className="bg-[#762F3D]/8 border border-[#762F3D]/30 text-[#762F3D] p-3.5 rounded-xl text-xs sm:text-sm flex items-start gap-2.5 font-medium">
            <AlertCircle size={17} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={isLoading || isLoadingOptions}
          className="w-full inline-flex items-center justify-center gap-2 bg-[#762F3D] hover:bg-[#5E232F] text-[#F3EFE5] font-medium py-3.5 rounded-full transition-colors border-none disabled:opacity-65 disabled:cursor-not-allowed shadow-sm cursor-pointer text-sm tracking-wide"
        >
          {isLoading ? (
            <>
              <Loader2 size={17} className="animate-spin" /> Criando conta...
            </>
          ) : (
            <>
              Solicitar cadastro docente <ArrowRight size={16} />
            </>
          )}
        </button>

        <p className="text-[11.5px] text-[#5B6F69] flex items-center justify-center gap-1.5 text-center m-0">
          <Info size={13} className="shrink-0 text-[#C49A65]" />
          Após o envio, seu cadastro passa por aprovação da coordenação T.E.I.A.
        </p>

        <div className="text-center mt-1 border-t border-[#C49A65]/30 pt-5 text-sm text-[#4C625B]">
          Já tem uma conta?{" "}
          <Link
            to="/login"
            className="font-semibold text-[#762F3D] hover:text-[#5E232F] underline underline-offset-4 decoration-[#C49A65]"
          >
            Fazer login
          </Link>
        </div>
      </form>
    </AuthEditorialShell>
  )
}

export default Register
