import React, { useState, useEffect } from "react"
import api from "./services/api"
import { Alert } from "./utils/alerts"
import { useNavigate, Link } from "react-router-dom"
import {
  User, Mail, Lock, AtSign, ArrowRight, Loader2, AlertCircle,
  Eye, EyeOff, BookOpen, School, ArrowLeft, ChevronDown, Check, Info,
} from "lucide-react"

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
      else if (err.code === "ERR_NETWORK") setError("Erro de conexão. Verifique se o servidor Django está rodando.")
      else setError("Ocorreu um erro ao criar a conta. Verifique os dados.")
    } finally {
      setIsLoading(false)
    }
  }

  const inputClass =
    "w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl pl-10 pr-4 py-3 text-sm focus:border-[#1565C0] dark:focus:border-blue-500 outline-none transition-all dark:text-white placeholder-slate-400"
  const labelClass =
    "block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wide"

  return (
    <div className="min-h-screen flex flex-col justify-center items-center bg-slate-50 dark:bg-slate-950 p-4 md:py-12 relative overflow-hidden transition-colors duration-300">
      <div className="absolute top-[-5%] right-[-5%] w-[400px] h-[400px] rounded-full bg-blue-500/10 dark:bg-blue-600/5 blur-3xl pointer-events-none" />

      <div className="w-full max-w-2xl z-10">
        <button
          type="button"
          onClick={() => navigate("/login")}
          className="flex items-center gap-2 text-slate-500 dark:text-slate-400 hover:text-[#1565C0] dark:hover:text-blue-400 font-bold text-sm mb-6 transition-colors bg-transparent border-none"
        >
          <ArrowLeft size={16} /> Voltar ao Login
        </button>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden p-7 md:p-10">
          <div className="text-center mb-8">
            <h2 className="text-3xl font-black text-slate-900 dark:text-white tracking-tight">Criar Conta</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
              Preencha todos os seus dados para entrar na comunidade T.E.I.A.
            </p>
          </div>

          <form onSubmit={handleRegister} className="flex flex-col gap-5">
            <div>
              <label className={labelClass}>
                Nome Completo <span className="text-red-500">*</span>
              </label>
              <div className="relative group">
                <User size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#1565C0] transition-colors" />
                <input
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  required
                  placeholder="Como quer ser chamado(a)?"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className={labelClass}>
                  Usuário <span className="text-red-500">*</span>
                </label>
                <div className="relative group">
                  <AtSign size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#1565C0] transition-colors" />
                  <input
                    type="text"
                    name="username"
                    value={formData.username}
                    onChange={handleChange}
                    required
                    placeholder="ex: prof.maria (sem espaços)"
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className={labelClass}>
                  E-mail <span className="text-red-500">*</span>
                </label>
                <div className="relative group">
                  <Mail size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#1565C0] transition-colors" />
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    required
                    placeholder="prof@escola.com"
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className={labelClass}>
                  Sua Escola <span className="text-red-500">*</span>
                </label>
                <div className="relative group">
                  <School size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#1565C0] transition-colors pointer-events-none" />
                  <select
                    name="escola"
                    value={formData.escola}
                    onChange={handleChange}
                    required
                    disabled={isLoadingOptions}
                    className={`${inputClass} pr-10 cursor-pointer appearance-none`}
                  >
                    <option value="" disabled>
                      {isLoadingOptions ? "Carregando..." : "Selecione sua escola"}
                    </option>
                    {escolas.map((escola) => (
                      <option key={escola} value={escola}>{escola}</option>
                    ))}
                  </select>
                  <ChevronDown size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className={labelClass}>
                  Disciplina / Área <span className="text-red-500">*</span>
                </label>
                <div className="relative group">
                  <BookOpen size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#1565C0] transition-colors pointer-events-none" />
                  <select
                    name="disciplina"
                    value={formData.disciplina}
                    onChange={handleChange}
                    required
                    disabled={isLoadingOptions}
                    className={`${inputClass} pr-10 cursor-pointer appearance-none`}
                  >
                    <option value="" disabled>
                      {isLoadingOptions ? "Carregando..." : "Selecione a área"}
                    </option>
                    {disciplinas.map((disc) => (
                      <option key={disc} value={disc}>{disc}</option>
                    ))}
                  </select>
                  <ChevronDown size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className={labelClass}>
                  Senha <span className="text-red-500">*</span>
                </label>
                <div className="relative group">
                  <Lock size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#1565C0] transition-colors" />
                  <input
                    type={showPassword ? "text" : "password"}
                    name="password"
                    value={formData.password}
                    onChange={(e) => {
                      if (!passwordTouched) setPasswordTouched(true)
                      handleChange(e)
                    }}
                    required
                    placeholder="Crie uma senha forte"
                    className={`${inputClass} ${
                      showPasswordHint
                        ? "border-amber-400 dark:border-amber-500 focus:border-amber-500"
                        : showPasswordSuccess
                          ? "border-emerald-400 dark:border-emerald-600 focus:border-emerald-500"
                          : ""
                    }`}
                  />
                </div>
                {showPasswordHint && (
                  <p className="mt-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 leading-snug">
                    Falta incluir: {missingPasswordRules.join(", ")}.
                  </p>
                )}
                {showPasswordSuccess && (
                  <p className="mt-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <Check size={13} /> Senha forte!
                  </p>
                )}
              </div>

              <div>
                <label className={labelClass}>
                  Confirmar Senha <span className="text-red-500">*</span>
                </label>
                <div className="relative group">
                  <Lock size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#1565C0] transition-colors" />
                  <input
                    type={showPassword ? "text" : "password"}
                    name="confirmPassword"
                    value={formData.confirmPassword}
                    onChange={(e) => {
                      if (!confirmTouched) setConfirmTouched(true)
                      handleChange(e)
                    }}
                    required
                    placeholder="Repita a senha"
                    className={`${inputClass} ${
                      showConfirmError
                        ? "border-red-400 dark:border-red-500 focus:border-red-500"
                        : confirmTouched && passwordsMatch
                          ? "border-emerald-400 dark:border-emerald-600 focus:border-emerald-500"
                          : ""
                    }`}
                  />
                </div>
                {showConfirmError && (
                  <p className="mt-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                    As senhas ainda não coincidem.
                  </p>
                )}
                {confirmTouched && passwordsMatch && (
                  <p className="mt-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <Check size={13} /> Senhas coincidem!
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end -mt-2">
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-[#1565C0] dark:text-slate-400 transition-colors bg-transparent border-none"
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                {showPassword ? "Ocultar senhas" : "Mostrar senhas"}
              </button>
            </div>

            <div className="flex items-start gap-3 bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <input
                type="checkbox"
                id="termos"
                checked={aceitouTermos}
                onChange={(e) => setAceitouTermos(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#1565C0] focus:ring-[#1565C0] cursor-pointer"
              />
              <label htmlFor="termos" className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed cursor-pointer select-none m-0">
                Li e concordo com os{" "}
                <Link to="/termos" target="_blank" className="text-[#1565C0] dark:text-blue-400 font-bold hover:underline">
                  Termos de Uso
                </Link>{" "}
                e a{" "}
                <Link to="/privacidade" target="_blank" className="text-[#1565C0] dark:text-blue-400 font-bold hover:underline">
                  Política de Privacidade
                </Link>.
              </label>
            </div>

            {error && (
              <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/50 text-red-600 dark:text-red-400 p-3.5 rounded-xl text-sm flex items-center gap-2 font-bold">
                <AlertCircle size={16} className="shrink-0" /> <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading || isLoadingOptions}
              className="w-full flex items-center justify-center gap-2 bg-[#1565C0] hover:bg-blue-700 text-white font-bold py-3.5 rounded-xl transition-colors border-none disabled:opacity-70 disabled:cursor-not-allowed shadow-md shadow-blue-500/20"
            >
              {isLoading ? (
                <><Loader2 size={18} className="animate-spin" /> Criando conta...</>
              ) : (
                <>Cadastrar <ArrowRight size={18} /></>
              )}
            </button>

            <p className="text-[11px] text-slate-400 dark:text-slate-500 flex items-center justify-center gap-1.5 text-center m-0">
              <Info size={13} className="shrink-0" />
              Após o envio, seu cadastro passa por aprovação rápida da coordenação T.E.I.A.
            </p>

            <div className="text-center mt-1 border-t border-slate-200 dark:border-slate-800 pt-5">
              <span className="text-sm text-slate-500 dark:text-slate-400">Já tem uma conta? </span>
              <Link to="/login" className="text-sm font-bold text-[#1565C0] dark:text-blue-400 hover:underline">
                Fazer Login
              </Link>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

export default Register
