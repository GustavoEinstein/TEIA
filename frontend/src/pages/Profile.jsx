import React, { useState, useEffect, useCallback } from "react"
import { useAuth } from "../context/AuthContext"
import api from "../services/api"
import { Alert } from "../utils/alerts"
import BadgeEmblem from "../components/BadgeEmblem"
import {
  User,
  Mail,
  ArrowLeft,
  BookOpen,
  School,
  Trophy,
  Zap,
  Star,
  History,
  LogOut,
  Trash2,
  AlertTriangle,
  Shield,
  RotateCcw,
  Check,
  Download,
  ToggleRight,
  Cookie,
  Database,
  Megaphone,
  Clock,
  ChevronRight,
  ExternalLink,
  Scale,
  Lock,
  Pencil,
  Save,
  Camera,
  EyeOff,
  Bell,
  Sparkles,
} from "lucide-react"
import { useNavigate, useLocation } from "react-router-dom"

const VALID_TABS = [
  "dados",
  "conquistas",
  "notificacoes",
  "privacidade",
  "meus-dados",
  "conta",
]

const DISCIPLINAS_PADRAO = [
  "História",
  "Matemática",
  "Geografia",
  "Português",
  "Ciências",
  "Física",
  "Química",
  "Biologia",
  "Inglês",
  "Artes",
  "Educação Física",
  "Filosofia",
  "Sociologia",
  "Pedagogia",
  "Projeto de vida",
  "Computação",
  "Outra",
]

const Profile = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const { isAuthenticated, logout, updateUser } = useAuth()

  const initialTabFromUrl = () => {
    const tabParam = new URLSearchParams(location.search).get("tab")
    return VALID_TABS.includes(tabParam) ? tabParam : "dados"
  }

  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState(initialTabFromUrl)
  const [userData, setUserData] = useState({
    username: "",
    email: "",
    disciplina: "",
    escola: "",
    avatar: null,
    pontos: 0,
    nivel: "",
    progresso: { porcentagem: 0, falta: 0, proximo_marco: 0, label: "" },
    conquistas: [],
  })

  // Consentimento granular
  const [consentData, setConsentData] = useState({
    terms_version: null,
    terms_accepted_at: null,
    privacy_version: null,
    privacy_accepted_at: null,
    cookies_accepted_at: null,
    cookies_consent: false,
    analytics_consent: false,
    marketing_consent: false,
    aparecer_no_ranking: true,
    current_terms_version: "4.1",
    current_privacy_version: "1.1",
  })
  const [consentLoading, setConsentLoading] = useState(false)
  const [consentSaving, setConsentSaving] = useState({
    analytics: false,
    marketing: false,
    aparecer_no_ranking: false,
  })
  const [diasLimboPadrao, setDiasLimboPadrao] = useState(30)

  // Edição de dados pessoais (Direito de Retificação - Art. 18, III LGPD)
  const [isEditingProfile, setIsEditingProfile] = useState(false)
  const [editForm, setEditForm] = useState({ username: "", disciplina: "", escola: "" })
  const [avatarFile, setAvatarFile] = useState(null)
  const [avatarPreview, setAvatarPreview] = useState(null)
  const [savingProfile, setSavingProfile] = useState(false)
  const [savingNotifField, setSavingNotifField] = useState(null)
  const [reopeningTour, setReopeningTour] = useState(false)

  const handleToggleEmailNotif = async (field) => {
    const newVal = !userData[field]
    setSavingNotifField(field)
    try {
      const res = await api.put("api/user/me/", { [field]: newVal })
      const updated = { ...userData, ...res.data }
      setUserData(updated)
      updateUser(updated)
      Alert.toast("Preferência de e-mail atualizada!", "success")
    } catch {
      Alert.erro("Erro", "Não foi possível salvar sua preferência de e-mail.")
    } finally {
      setSavingNotifField(null)
    }
  }

  const handleReplayOnboarding = async () => {
    setReopeningTour(true)
    try {
      await api.post("api/user/onboarding-complete/", { reset: true })
      updateUser({ onboarding_concluido: false })
      navigate("/dashboard")
    } catch {
      Alert.erro("Erro", "Não foi possível reabrir o guia inicial.")
    } finally {
      setReopeningTour(false)
    }
  }

  // Portabilidade
  const [exportLoading, setExportLoading] = useState(false)

  // Exclusão de conta com limbo de 30 dias (2 etapas + confirmação com protocolo)
  const [deleteStep, setDeleteStep] = useState(0) // 0 = info, 1 = confirmação email/motivo, 2 = protocolo gerado
  const [deleteEmail, setDeleteEmail] = useState("")
  const [deleteReason, setDeleteReason] = useState("")
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [deleteError, setDeleteError] = useState("")
  const [deleteResult, setDeleteResult] = useState(null)

  useEffect(() => {
    const tabParam = new URLSearchParams(location.search).get("tab")
    if (tabParam && VALID_TABS.includes(tabParam)) {
      setActiveTab(tabParam)
    }
  }, [location.search])

  const fetchProfile = useCallback(async () => {
    try {
      const response = await api.get("api/user/me/")
      setUserData(response.data)
      setEditForm({
        username: response.data.username || "",
        disciplina: response.data.disciplina || "Outra",
        escola: response.data.escola || "",
      })
      updateLocalStorage(response.data)
    } catch (error) {
      console.error("Erro ao carregar perfil:", error)
      if (error.response && error.response.status === 401) {
        await logout()
      }
    } finally {
      setLoading(false)
    }
  }, [logout])

  const fetchConsent = useCallback(async () => {
    setConsentLoading(true)
    try {
      const response = await api.get("api/user/consent/")
      setConsentData(response.data)
    } catch (err) {
      console.error("Erro ao buscar consentimentos:", err)
    } finally {
      setConsentLoading(false)
    }
  }, [])

  const fetchAccountStatus = useCallback(async () => {
    try {
      const response = await api.get("api/user/account-status/")
      if (response.data?.dias_limbo_padrao) {
        setDiasLimboPadrao(response.data.dias_limbo_padrao)
      }
    } catch {
      // mantém fallback de 30 dias
    }
  }, [])

  useEffect(() => {
    if (!isAuthenticated) {
      navigate("/")
      return
    }
    fetchProfile()
    fetchConsent()
    fetchAccountStatus()
  }, [isAuthenticated, navigate, fetchProfile, fetchConsent, fetchAccountStatus])

  const updateConsent = async (field, value) => {
    setConsentSaving((prev) => ({ ...prev, [field]: true }))
    try {
      await api.patch("api/user/consent/", { [field]: value })
      setConsentData((prev) => ({ ...prev, [field]: value }))
    } catch (err) {
      console.error(`Erro ao atualizar ${field}:`, err)
      Alert.erro("Erro ao salvar", "Não foi possível atualizar sua preferência. Tente novamente.")
      setConsentData((prev) => ({ ...prev, [field]: !value }))
    } finally {
      setConsentSaving((prev) => ({ ...prev, [field]: false }))
    }
  }

  const updateLocalStorage = (data) => {
    localStorage.setItem("user_name", data.username)
    localStorage.setItem("user_pontos", data.pontos)
    localStorage.setItem("user_nivel", data.nivel)
    window.dispatchEvent(new Event("storage"))
  }

  const handleAvatarChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const validTypes = ["image/jpeg", "image/png"]
    if (!validTypes.includes(file.type)) {
      Alert.aviso("Formato inválido", "Envie uma imagem JPG ou PNG.")
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      Alert.aviso("Arquivo muito grande", "O avatar deve ter no máximo 5 MB.")
      return
    }
    setAvatarFile(file)
    setAvatarPreview(URL.createObjectURL(file))
  }

  const handleSaveProfile = async (e) => {
    e.preventDefault()
    if (!editForm.username.trim()) {
      Alert.aviso("Campo obrigatório", "Informe seu nome de exibição.")
      return
    }
    setSavingProfile(true)
    try {
      const formData = new FormData()
      formData.append("username", editForm.username.trim())
      formData.append("disciplina", editForm.disciplina)
      formData.append("escola", editForm.escola.trim())
      if (avatarFile) {
        formData.append("avatar", avatarFile)
      }
      const res = await api.put("api/user/me/", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      const updated = { ...userData, ...res.data }
      setUserData(updated)
      updateLocalStorage(updated)
      updateUser(updated)
      setIsEditingProfile(false)
      setAvatarFile(null)
      setAvatarPreview(null)
      Alert.sucesso("Perfil atualizado!", "Seus dados pessoais foram retificados com sucesso.")
    } catch (err) {
      Alert.erro(
        "Erro ao salvar",
        err.response?.data?.erro || "Não foi possível atualizar seu perfil.",
      )
    } finally {
      setSavingProfile(false)
    }
  }

  const handleLogout = async () => {
    localStorage.removeItem("user_pontos")
    localStorage.removeItem("user_nivel")
    await logout()
  }

  const handleExportData = async () => {
    setExportLoading(true)
    try {
      const response = await api.get("api/user/export-data/")
      const blob = new Blob([JSON.stringify(response.data, null, 2)], {
        type: "application/json",
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `teia-dados-${userData.username}-${new Date().toISOString().split("T")[0]}.json`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      Alert.sucesso("Download iniciado", "Seus dados pessoais foram exportados em formato JSON.")
    } catch (err) {
      console.error("Erro ao exportar dados:", err)
      Alert.erro("Erro ao exportar", "Não foi possível gerar o arquivo de exportação.")
    } finally {
      setExportLoading(false)
    }
  }

  const handleDeleteAccount = async () => {
    if (deleteEmail.trim() !== userData.email) {
      setDeleteError("O e-mail não confere. Digite exatamente seu e-mail cadastrado.")
      return
    }
    setDeleteLoading(true)
    setDeleteError("")
    try {
      const res = await api.delete("api/user/delete-account/", {
        data: { confirm: true, reason: deleteReason.trim() },
      })
      setDeleteResult(res.data)
      localStorage.removeItem("user_name")
      localStorage.removeItem("user_pontos")
      localStorage.removeItem("user_nivel")
      setDeleteStep(2)
    } catch (err) {
      console.error("Erro ao solicitar exclusão de conta:", err)
      if (err.response?.data?.erro) {
        setDeleteError(err.response.data.erro)
      } else if (err.code === "ERR_NETWORK") {
        setDeleteError("Erro de conexão. Verifique se o servidor está rodando.")
      } else {
        setDeleteError("Erro ao registrar pedido de exclusão. Tente novamente.")
      }
    } finally {
      setDeleteLoading(false)
    }
  }

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId)
    if (tabId !== "conta") {
      setDeleteStep(0)
      setDeleteError("")
    }
  }

  const navGroups = [
    {
      title: "Conta & Perfil",
      items: [
        {
          id: "dados",
          label: "Dados Pessoais",
          desc: "Nome, e-mail, disciplina e escola",
          icon: User,
        },
        {
          id: "conquistas",
          label: "Conquistas & XP",
          desc: "Nível atual, progresso e medalhas",
          icon: Trophy,
        },
        {
          id: "notificacoes",
          label: "Notificações & Tour",
          desc: "Preferências de e-mail (opt-in) e guia inicial",
          icon: Bell,
        },
      ],
    },
    {
      title: "Privacidade & LGPD",
      items: [
        {
          id: "privacidade",
          label: "Privacidade & Cookies",
          desc: "Consentimentos e histórico Art. 8º",
          icon: Cookie,
        },
        {
          id: "meus-dados",
          label: "Meus Dados (LGPD)",
          desc: "Portabilidade JSON e direitos Art. 18",
          icon: Download,
        },
      ],
    },
    {
      title: "Segurança da Conta",
      items: [
        {
          id: "conta",
          label: "Encerramento de Conta",
          desc: `Quarentena de ${diasLimboPadrao} dias e anonimização`,
          icon: Trash2,
          danger: true,
        },
      ],
    },
  ]

  const allNavItems = navGroups.flatMap((g) => g.items)

  const renderContent = () => {
    if (activeTab === "dados") {
      return (
        <div className="space-y-6 animate-fade-in">
          <div className="pb-4 border-b border-[#C49A65]/25 dark:border-[#C49A65]/20 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight">
                Dados Pessoais
              </h2>
              <p className="text-xs md:text-sm text-[#546862] dark:text-[#B6C2BC] mt-1">
                Consulte ou retifique suas informações cadastrais (Art. 18, III da LGPD).
              </p>
            </div>
            {!isEditingProfile && (
              <button
                type="button"
                onClick={() => {
                  setEditForm({
                    username: userData.username || "",
                    disciplina: userData.disciplina || "Outra",
                    escola: userData.escola || "",
                  })
                  setIsEditingProfile(true)
                }}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#762F3D] hover:bg-[#5E232F] text-white transition-colors border-none cursor-pointer"
              >
                <Pencil size={14} /> Editar dados
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-5 p-5 rounded-2xl bg-[#F3EFE5] dark:bg-[#141F1C]/40 border border-[#C49A65]/35 dark:border-[#C49A65]/25">
            <div className="relative shrink-0">
              {avatarPreview || userData.avatar ? (
                <img
                  src={avatarPreview || userData.avatar}
                  alt="Avatar"
                  className="w-20 h-20 rounded-full object-cover border-4 border-white dark:border-slate-900 shadow-md"
                />
              ) : (
                <div className="w-20 h-20 rounded-full bg-[#762F3D] text-white flex items-center justify-center text-3xl font-black border-4 border-white dark:border-slate-900 shadow-md">
                  {userData.username?.charAt(0).toUpperCase()}
                </div>
              )}
              {isEditingProfile ? (
                <label className="absolute -bottom-1 -right-1 bg-[#762F3D] hover:bg-[#5E232F] text-white p-1.5 rounded-full border-2 border-white dark:border-slate-900 shadow cursor-pointer">
                  <Camera size={13} />
                  <input
                    type="file"
                    accept="image/jpeg,image/png"
                    onChange={handleAvatarChange}
                    className="hidden"
                  />
                </label>
              ) : (
                <div className="absolute bottom-0 right-0 bg-amber-500 p-1 rounded-full border-2 border-white dark:border-slate-900">
                  <Star size={12} className="text-white fill-white" />
                </div>
              )}
            </div>
            <div className="text-center sm:text-left flex-1">
              <h3 className="text-xl font-black text-[#263C36] dark:text-[#F3EFE5] capitalize">
                {userData.username}
              </h3>
              <p className="text-sm text-[#546862] dark:text-[#B6C2BC]">
                {userData.disciplina || "Área não informada"} •{" "}
                {userData.escola || "Escola não informada"}
              </p>
              <div className="mt-2 inline-flex items-center gap-1.5 bg-[#F3EFE5] dark:bg-[#263C36] text-[#762F3D] dark:text-[#D4AD7A] px-3 py-1 rounded-full text-xs font-bold border border-[#C49A65]/45 dark:border-[#C49A65]/30">
                <Zap size={13} className="fill-current" />
                <span>
                  {userData.nivel} • {userData.pontos} XP
                </span>
              </div>
            </div>
          </div>

          {isEditingProfile ? (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1.5 uppercase tracking-wide">
                  Nome de Exibição
                </label>
                <input
                  type="text"
                  value={editForm.username}
                  onChange={(e) => setEditForm((f) => ({ ...f, username: e.target.value }))}
                  required
                  className="w-full bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-xl px-4 py-3 text-sm dark:text-white focus:border-[#762F3D] outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1.5 uppercase tracking-wide">
                    Área de Atuação / Disciplina
                  </label>
                  <select
                    value={editForm.disciplina}
                    onChange={(e) => setEditForm((f) => ({ ...f, disciplina: e.target.value }))}
                    className="w-full bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-xl px-4 py-3 text-sm dark:text-white focus:border-[#762F3D] outline-none"
                  >
                    {Array.from(new Set([...DISCIPLINAS_PADRAO, editForm.disciplina].filter(Boolean))).map(
                      (disc) => (
                        <option key={disc} value={disc}>
                          {disc}
                        </option>
                      ),
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1.5 uppercase tracking-wide">
                    Instituição de Ensino (Opcional)
                  </label>
                  <input
                    type="text"
                    value={editForm.escola}
                    onChange={(e) => setEditForm((f) => ({ ...f, escola: e.target.value }))}
                    placeholder="Ex: CEF 01, UnB..."
                    className="w-full bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-xl px-4 py-3 text-sm dark:text-white focus:border-[#762F3D] outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingProfile(false)
                    setAvatarFile(null)
                    setAvatarPreview(null)
                  }}
                  className="flex-1 py-2.5 px-4 rounded-xl text-sm font-bold bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#D7D2C6] border border-[#C49A65]/40 dark:border-[#C49A65]/25 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-bold bg-emerald-600 hover:bg-emerald-700 text-white border-none cursor-pointer disabled:opacity-50"
                >
                  <Save size={15} /> {savingProfile ? "Salvando..." : "Salvar alterações"}
                </button>
              </div>
            </form>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              <InfoItem icon={<User size={18} />} label="Nome de Exibição" value={userData.username} />
              <InfoItem icon={<Mail size={18} />} label="E-mail Cadastrado" value={userData.email} />
              <InfoItem icon={<School size={18} />} label="Instituição de Ensino" value={userData.escola} />
              <InfoItem icon={<BookOpen size={18} />} label="Área de Atuação" value={userData.disciplina} />
            </div>
          )}
        </div>
      )
    }

    if (activeTab === "conquistas") {
      return (
        <div className="space-y-6 animate-fade-in">
          <SectionHeader
            title="Conquistas & Gamificação"
            subtitle="Acompanhe sua jornada colaborativa, nível atual e medalhas conquistadas."
          />

          <div className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-2xl p-6">
            <div className="flex justify-between items-start mb-5">
              <div>
                <span className="text-[10px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-widest block mb-1">
                  Nível Atual
                </span>
                <h3 className="text-xl font-black text-[#263C36] dark:text-[#F3EFE5] leading-none">
                  {userData.nivel}
                </h3>
              </div>
              <div className="flex items-center gap-1.5 bg-[#F3EFE5] dark:bg-[#263C36] text-[#762F3D] dark:text-[#D4AD7A] px-3 py-1.5 rounded-full text-xs font-bold border border-[#C49A65]/45 dark:border-[#C49A65]/30">
                <Zap size={14} className="fill-current" />
                <span>{userData.pontos} XP</span>
              </div>
            </div>

            <div className="w-full">
              <div className="h-2.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden mb-2">
                <div
                  className="h-full bg-gradient-to-r from-[#762F3D] to-blue-400 dark:from-blue-600 dark:to-blue-400 rounded-full transition-all duration-1000 ease-out"
                  style={{ width: `${userData.progresso?.porcentagem || 0}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase">
                <span>{userData.progresso?.label}</span>
                <span>Faltam {userData.progresso?.falta} XP</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            {userData.conquistas && userData.conquistas.length > 0 ? (
              userData.conquistas.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-4 p-4 rounded-xl bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border border-[#C49A65]/40 dark:border-[#C49A65]/25"
                >
                  <div className="shrink-0">
                    <BadgeEmblem icone={item.icone} size={52} />
                  </div>
                  <div className="flex-1">
                    <h4 className="font-bold text-[#263C36] dark:text-[#F3EFE5] text-[15px] mb-0.5 leading-tight">
                      {item.nome}
                    </h4>
                    <p className="text-xs text-[#546862] dark:text-[#B6C2BC] leading-snug mb-1.5">
                      {item.descricao}
                    </p>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                      Desbloqueado em: {item.data}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="py-12 flex flex-col items-center justify-center text-center border border-dashed border-[#C49A65]/50 dark:border-[#C49A65]/30 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C]/30">
                <History size={40} className="text-slate-300 dark:text-slate-600 mb-4" />
                <p className="font-bold text-[#485E57] dark:text-[#C9C4B6] text-sm max-w-[280px]">
                  Suas medalhas aparecerão aqui à medida que você catalogar e revisar práticas na comunidade!
                </p>
              </div>
            )}
          </div>
        </div>
      )
    }

    if (activeTab === "privacidade") {
      return (
        <div className="space-y-6 animate-fade-in">
          <SectionHeader
            title="Privacidade & Consentimento de Cookies"
            subtitle="Gerencie suas preferências conforme o Art. 8º §5º da LGPD. Você pode revogar ou ajustar a qualquer momento."
          />

          {consentLoading ? (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin h-7 w-7 border-2 border-[#762F3D] border-t-transparent rounded-full" />
            </div>
          ) : (
            <div className="space-y-3">
              {/* Essenciais */}
              <div className="flex items-center justify-between p-4 rounded-xl bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800/50">
                <div className="flex items-center gap-3">
                  <div className="bg-green-100 dark:bg-green-900/40 p-2 rounded-lg">
                    <Shield size={18} className="text-green-600 dark:text-green-400" />
                  </div>
                  <div>
                    <p className="font-bold text-green-800 dark:text-green-300 text-sm">
                      Cookies Essenciais
                    </p>
                    <p className="text-xs text-green-700 dark:text-green-400">
                      Sessão segura (HttpOnly), proteção CSRF e autenticação
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[10px] font-bold text-green-600 dark:text-green-400 bg-green-100 dark:bg-green-900/30 px-2 py-0.5 rounded">
                    Sempre ativo
                  </span>
                  <ToggleRight size={20} className="text-green-600 dark:text-green-400" />
                </div>
              </div>

              {/* Analytics */}
              <div className="flex items-center justify-between p-4 rounded-xl bg-[#F3EFE5] dark:bg-[#223530] border border-[#C49A65]/45 dark:border-[#C49A65]/30">
                <div className="flex items-center gap-3 pr-3">
                  <div className="bg-[#F3EFE5] dark:bg-[#263C36] p-2 rounded-lg shrink-0">
                    <Database size={18} className="text-[#762F3D] dark:text-[#D4AD7A]" />
                  </div>
                  <div>
                    <p className="font-bold text-blue-800 dark:text-blue-300 text-sm">
                      Análise e Desempenho
                    </p>
                    <p className="text-xs text-blue-700 dark:text-blue-400">
                      Ajuda a melhorar a plataforma com métricas anonimizadas
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => updateConsent("analytics_consent", !consentData.analytics_consent)}
                  disabled={consentSaving.analytics}
                  className={`relative shrink-0 w-12 h-7 rounded-full transition-colors flex items-center p-1 border-none cursor-pointer ${
                    consentData.analytics_consent
                      ? "bg-blue-600"
                      : "bg-slate-300 dark:bg-slate-600"
                  }`}
                  role="switch"
                  aria-checked={consentData.analytics_consent}
                  aria-label="Alternar cookies de análise"
                >
                  <span
                    className={`w-5 h-5 bg-white rounded-full shadow transition-transform ${
                      consentData.analytics_consent ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Marketing */}
              <div className="flex items-center justify-between p-4 rounded-xl bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800/50">
                <div className="flex items-center gap-3 pr-3">
                  <div className="bg-purple-100 dark:bg-purple-900/40 p-2 rounded-lg shrink-0">
                    <Megaphone size={18} className="text-purple-600 dark:text-purple-400" />
                  </div>
                  <div>
                    <p className="font-bold text-purple-800 dark:text-purple-300 text-sm">
                      Comunicação e Novidades
                    </p>
                    <p className="text-xs text-purple-700 dark:text-purple-400">
                      Avisos sobre eventos e novidades da comunidade T.E.I.A
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => updateConsent("marketing_consent", !consentData.marketing_consent)}
                  disabled={consentSaving.marketing}
                  className={`relative shrink-0 w-12 h-7 rounded-full transition-colors flex items-center p-1 border-none cursor-pointer ${
                    consentData.marketing_consent
                      ? "bg-purple-600"
                      : "bg-slate-300 dark:bg-slate-600"
                  }`}
                  role="switch"
                  aria-checked={consentData.marketing_consent}
                  aria-label="Alternar cookies de comunicação"
                >
                  <span
                    className={`w-5 h-5 bg-white rounded-full shadow transition-transform ${
                      consentData.marketing_consent ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Opt-out do Ranking Público (Oposição ao perfilamento - Art. 18 LGPD) */}
              <div className="flex items-center justify-between p-4 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50">
                <div className="flex items-center gap-3 pr-3">
                  <div className="bg-amber-100 dark:bg-amber-900/40 p-2 rounded-lg shrink-0">
                    <EyeOff size={18} className="text-amber-600 dark:text-amber-400" />
                  </div>
                  <div>
                    <p className="font-bold text-amber-900 dark:text-amber-200 text-sm">
                      Aparecer no Ranking Público (Hall da Fama)
                    </p>
                    <p className="text-xs text-amber-800/90 dark:text-amber-300/90">
                      Desative para exercer seu direito de oposição ao perfilamento (Art. 18 LGPD) e ocultar seu nome dos rankings.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() =>
                    updateConsent("aparecer_no_ranking", !consentData.aparecer_no_ranking)
                  }
                  disabled={consentSaving.aparecer_no_ranking}
                  className={`relative shrink-0 w-12 h-7 rounded-full transition-colors flex items-center p-1 border-none cursor-pointer ${
                    consentData.aparecer_no_ranking
                      ? "bg-amber-500"
                      : "bg-slate-300 dark:bg-slate-600"
                  }`}
                  role="switch"
                  aria-checked={consentData.aparecer_no_ranking}
                  aria-label="Alternar exibição no ranking público"
                >
                  <span
                    className={`w-5 h-5 bg-white rounded-full shadow transition-transform ${
                      consentData.aparecer_no_ranking ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            </div>
          )}

          {/* Histórico de consentimento */}
          <div className="bg-[#F3EFE5] dark:bg-[#141F1C]/40 border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5">
            <p className="text-xs font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-3">
              Histórico de Consentimento (Art. 8º LGPD)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-3 rounded-xl">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-[#263C36] dark:text-[#F3EFE5]">Termos de Uso</p>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300">
                    <Check size={11} /> Aceito
                  </span>
                </div>
                <p className="text-[#546862] dark:text-[#B6C2BC] mt-1">
                  v{consentData.terms_version || consentData.current_terms_version}
                  {consentData.terms_accepted_at
                    ? ` • Aceito em ${new Date(consentData.terms_accepted_at).toLocaleDateString("pt-BR")}`
                    : " • Aceito no cadastro"}
                </p>
              </div>
              <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-3 rounded-xl">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-[#263C36] dark:text-[#F3EFE5]">
                    Política de Privacidade
                  </p>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300">
                    <Check size={11} /> Aceito
                  </span>
                </div>
                <p className="text-[#546862] dark:text-[#B6C2BC] mt-1">
                  v{consentData.privacy_version || consentData.current_privacy_version}
                  {consentData.privacy_accepted_at
                    ? ` • Aceito em ${new Date(consentData.privacy_accepted_at).toLocaleDateString("pt-BR")}`
                    : " • Aceito no cadastro"}
                </p>
              </div>
              <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-3 rounded-xl">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-[#263C36] dark:text-[#F3EFE5]">Cookies Essenciais</p>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300">
                    <Check size={11} /> Aceito
                  </span>
                </div>
                <p className="text-[#546862] dark:text-[#B6C2BC] mt-1">
                  {consentData.cookies_accepted_at
                    ? `Atualizado em ${new Date(consentData.cookies_accepted_at).toLocaleDateString("pt-BR")}`
                    : "Aceito no cadastro"}
                </p>
              </div>
              <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-3 rounded-xl">
                <p className="font-bold text-[#263C36] dark:text-[#F3EFE5]">Versões Vigentes</p>
                <p className="text-[#546862] dark:text-[#B6C2BC] mt-1">
                  Termos v{consentData.current_terms_version} • Privacidade v
                  {consentData.current_privacy_version}
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-4">
              <button
                onClick={() => navigate("/privacidade/preferencias")}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#762F3D] dark:text-[#D4AD7A] hover:underline bg-transparent border-none cursor-pointer p-0"
              >
                Ver painel completo de Preferências <ExternalLink size={13} />
              </button>
              <button
                onClick={() => navigate("/retencao")}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#485E57] dark:text-[#C9C4B6] hover:text-[#762F3D] dark:hover:text-[#D4AD7A] hover:underline bg-transparent border-none cursor-pointer p-0"
              >
                Política de Retenção de Dados <ExternalLink size={13} />
              </button>
            </div>
          </div>
        </div>
      )
    }

    if (activeTab === "meus-dados") {
      return (
        <div className="space-y-6 animate-fade-in">
          <SectionHeader
            title="Meus Dados & Direitos (LGPD)"
            subtitle="Exerça seu direito à portabilidade e consulte os direitos assegurados pela Lei nº 13.709/2018."
          />

          {/* Portabilidade */}
          <div className="bg-[#F3EFE5] dark:bg-[#141F1C]/40 border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5">
            <div className="flex items-center gap-3 mb-2">
              <div className="bg-[#F3EFE5] dark:bg-[#263C36] p-2 rounded-lg">
                <Download size={18} className="text-[#762F3D] dark:text-[#D4AD7A]" />
              </div>
              <div>
                <h3 className="font-bold text-[#263C36] dark:text-[#F3EFE5] text-base">
                  Portabilidade de Dados (Art. 18, V)
                </h3>
                <p className="text-xs text-[#546862] dark:text-[#B6C2BC]">
                  Baixe uma cópia estruturada em JSON com perfil, produções, avaliações, fórum, XP, conquistas e consentimentos.
                </p>
              </div>
            </div>
            <button
              onClick={handleExportData}
              disabled={exportLoading}
              className="mt-4 w-full flex items-center justify-center gap-2 bg-[#762F3D] hover:bg-[#5E232F] text-white font-bold py-3 px-4 rounded-xl transition-colors disabled:opacity-50 border-none cursor-pointer text-sm"
            >
              {exportLoading ? (
                <>
                  <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
                  Preparando arquivo JSON...
                </>
              ) : (
                <>
                  <Download size={17} /> Baixar todos os meus dados (JSON)
                </>
              )}
            </button>
          </div>

          {/* Direitos Art. 18 */}
          <div className="bg-[#F3EFE5] dark:bg-[#223530] border border-[#C49A65]/45 dark:border-[#C49A65]/30 rounded-2xl p-5">
            <div className="flex items-center gap-3 mb-3">
              <div className="bg-[#F3EFE5] dark:bg-[#263C36] p-2 rounded-lg">
                <Scale size={18} className="text-[#762F3D] dark:text-[#D4AD7A]" />
              </div>
              <h3 className="font-bold text-blue-900 dark:text-blue-200 text-base">
                Seus Direitos como Titular (Art. 18 LGPD)
              </h3>
            </div>
            <ul className="space-y-2 text-sm text-blue-800 dark:text-blue-300">
              <li className="flex items-start gap-2">
                <Check size={16} className="shrink-0 mt-0.5" /> Confirmação e acesso aos seus dados pessoais
              </li>
              <li className="flex items-start gap-2">
                <Check size={16} className="shrink-0 mt-0.5" /> Correção de dados incompletos, inexatos ou desatualizados
              </li>
              <li className="flex items-start gap-2">
                <Check size={16} className="shrink-0 mt-0.5" /> Anonimização irreversível (Art. 12), bloqueio ou eliminação
              </li>
              <li className="flex items-start gap-2">
                <Check size={16} className="shrink-0 mt-0.5" /> Portabilidade dos dados em formato aberto (JSON)
              </li>
              <li className="flex items-start gap-2">
                <Check size={16} className="shrink-0 mt-0.5" /> Revogação do consentimento a qualquer momento
              </li>
            </ul>
            <div className="mt-4 pt-3 border-t border-blue-200/70 dark:border-blue-800/50 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-700 dark:text-blue-400">
              <span>
                Encarregado (DPO): <strong>Prof. Edison Ishikawa</strong> •{" "}
                <a href="mailto:ishikawa@unb.br" className="underline font-bold">
                  ishikawa@unb.br
                </a>
              </span>
              <button
                onClick={() => navigate("/privacidade")}
                className="font-bold underline bg-transparent border-none text-blue-800 dark:text-blue-300 cursor-pointer p-0"
              >
                Ler Política de Privacidade
              </button>
            </div>
          </div>
        </div>
      )
    }

    if (activeTab === "notificacoes") {
      const emailOptions = [
        {
          field: "notif_email_aprovacao_conta",
          title: "Aprovação de conta",
          desc: "Avisar por e-mail sobre atualizações de status da sua conta docente.",
        },
        {
          field: "notif_email_revisao_producao",
          title: "Revisões e aprovações de práticas",
          desc: "Receber e-mail quando uma produção sua for aprovada na comunidade ou receber sugestões de melhoria.",
        },
        {
          field: "notif_email_forum_respostas",
          title: "Respostas no Fórum",
          desc: "Receber e-mail quando outro(a) docente responder a um tópico criado por você.",
        },
      ]

      return (
        <div className="space-y-6 animate-fade-in">
          <SectionHeader
            title="Notificações por E-mail & Preferências"
            subtitle="Você escolhe exatamente quais avisos deseja receber por e-mail (opt-in configurável)."
          />

          <div className="space-y-3">
            {emailOptions.map((opt) => {
              const enabled = userData[opt.field] !== false
              const isSaving = savingNotifField === opt.field
              return (
                <div
                  key={opt.field}
                  className="flex items-center justify-between gap-4 p-4 rounded-xl bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border border-[#C49A65]/35 dark:border-[#C49A65]/25"
                >
                  <div>
                    <h4 className="font-bold text-sm text-[#263C36] dark:text-[#F3EFE5] m-0">
                      {opt.title}
                    </h4>
                    <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-1 mb-0">
                      {opt.desc}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label={opt.title}
                    disabled={isSaving}
                    onClick={() => handleToggleEmailNotif(opt.field)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer border-none ${
                      enabled
                        ? "bg-[#762F3D]"
                        : "bg-slate-300 dark:bg-slate-700"
                    } disabled:opacity-50`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                        enabled ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              )
            })}
          </div>

          <div className="pt-4 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h4 className="font-bold text-sm text-[#263C36] dark:text-[#F3EFE5] m-0 flex items-center gap-2">
                <Sparkles size={16} className="text-[#762F3D] dark:text-[#D4AD7A]" />
                Guia de Boas-vindas do T.E.I.A
              </h4>
              <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-1 mb-0">
                Quer rever o tour rápido de 3 passos sobre criação com IA, revisão duplo-cego e XP?
              </p>
            </div>
            <button
              type="button"
              disabled={reopeningTour}
              onClick={handleReplayOnboarding}
              className="px-4 py-2.5 rounded-xl text-xs font-bold bg-[#F3EFE5] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A] border border-[#C49A65]/45 dark:border-[#C49A65]/30 hover:bg-blue-100 cursor-pointer disabled:opacity-50"
            >
              {reopeningTour ? "Abrindo..." : "Rever Guia Inicial"}
            </button>
          </div>
        </div>
      )
    }

    // activeTab === 'conta'
    return (
      <div className="space-y-6 animate-fade-in">
        <SectionHeader
          title="Encerramento de Conta & Segurança"
          subtitle={`Solicite a exclusão dos seus dados com período de arrependimento de ${diasLimboPadrao} dias (LGPD Art. 18).`}
        />

        <div className="bg-red-50 dark:bg-red-900/15 border border-red-200 dark:border-red-800/50 rounded-2xl p-5 md:p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="bg-red-100 dark:bg-red-900/40 p-2 rounded-lg">
              <Trash2 size={20} className="text-red-600 dark:text-red-400" />
            </div>
            <div>
              <h3 className="font-black text-red-900 dark:text-red-200 text-base md:text-lg">
                Solicitar exclusão da minha conta
              </h3>
              <p className="text-xs text-red-700 dark:text-red-400">
                Processo protegido com quarentena de {diasLimboPadrao} dias antes da remoção definitiva
              </p>
            </div>
          </div>

          {deleteStep === 0 && (
            <div className="space-y-4">
              {/* Explicação clara do limbo de 30 dias */}
              <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50 p-4 rounded-xl flex items-start gap-3">
                <Clock
                  size={20}
                  className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                />
                <div className="text-sm text-amber-900 dark:text-amber-200">
                  <p className="font-bold mb-1">
                    Você terá {diasLimboPadrao} dias para mudar de ideia!
                  </p>
                  <p className="text-xs leading-relaxed text-amber-800/90 dark:text-amber-300/90">
                    Sua conta não é apagada imediatamente: ela fica suspensa em quarentena por{" "}
                    <strong>{diasLimboPadrao} dias</strong>. Se quiser voltar durante esse período, basta tentar fazer login normalmente — o sistema permitirá cancelar o pedido e restabelecer todos os seus acessos na hora.
                  </p>
                </div>
              </div>

              <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] p-4 rounded-xl border border-red-100 dark:border-red-900/30">
                <p className="text-sm font-bold text-[#263C36] dark:text-[#F3EFE5] mb-2.5">
                  O que acontece após os {diasLimboPadrao} dias (exclusão definitiva):
                </p>
                <ul className="space-y-2 text-xs md:text-sm text-[#4C625B] dark:text-[#B6C2BC] pl-4 list-disc">
                  <li>
                    Seus dados pessoais (nome, e-mail, escola, avatar, histórico de XP e conquistas) serão{" "}
                    <strong className="text-red-700 dark:text-red-400">eliminados permanentemente</strong>.
                  </li>
                  <li>
                    Suas <strong>produções aprovadas na comunidade</strong> continuarão disponíveis no acervo educacional, porém passarão por{" "}
                    <strong>anonimização irreversível (Art. 12 LGPD)</strong> — seu nome, e-mail e escola serão dissociados para sempre.
                  </li>
                  <li>
                    Produções não aprovadas (rascunhos ou em revisão) serão excluídas definitivamente junto com seus anexos.
                  </li>
                  <li>
                    Suas avaliações e participações no fórum serão dissociadas do seu perfil (exibidas como autor anonimizado).
                  </li>
                </ul>
              </div>

              <button
                onClick={() => setDeleteStep(1)}
                className="w-full flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 text-white font-bold py-3 px-4 rounded-xl transition-colors border-none cursor-pointer text-sm"
              >
                <AlertTriangle size={17} /> Entendi, quero solicitar a exclusão da minha conta
              </button>
            </div>
          )}

          {deleteStep === 1 && (
            <div className="space-y-4 animate-fade-in">
              <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] p-4 rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-1.5 uppercase tracking-wide">
                    Motivo da saída (opcional)
                  </label>
                  <textarea
                    rows={3}
                    value={deleteReason}
                    onChange={(e) => setDeleteReason(e.target.value)}
                    placeholder="Conte-nos rapidamente o motivo (ajuda a melhorar o T.E.I.A)..."
                    className="w-full bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-lg px-3.5 py-2.5 text-sm focus:border-[#762F3D] focus:outline-none dark:text-white placeholder-slate-400 resize-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-red-700 dark:text-red-400 mb-1.5 uppercase tracking-wide">
                    Confirmação — Digite seu e-mail cadastrado ({userData.email}):
                  </label>
                  <input
                    type="email"
                    value={deleteEmail}
                    onChange={(e) => setDeleteEmail(e.target.value)}
                    placeholder={userData.email}
                    className="w-full bg-[#FAF7F0] dark:bg-[#141F1C] border border-red-300 dark:border-red-700 rounded-lg px-4 py-3 text-sm focus:border-red-500 focus:outline-none dark:text-white placeholder-slate-400"
                    autoFocus
                  />
                </div>

                {deleteError && (
                  <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1.5 font-medium">
                    <AlertTriangle size={14} /> {deleteError}
                  </p>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  onClick={() => {
                    setDeleteStep(0)
                    setDeleteEmail("")
                    setDeleteError("")
                  }}
                  className="flex-1 flex items-center justify-center gap-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 text-[#3B514A] dark:text-[#D7D2C6] font-bold py-3 px-4 rounded-xl transition-colors cursor-pointer text-sm"
                >
                  <RotateCcw size={16} /> Cancelar
                </button>
                <button
                  onClick={handleDeleteAccount}
                  disabled={deleteLoading || deleteEmail.trim() !== userData.email}
                  className="flex-1 flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 text-white font-bold py-3 px-4 rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed border-none cursor-pointer text-sm"
                >
                  {deleteLoading ? (
                    <>
                      <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
                      Registrando pedido...
                    </>
                  ) : (
                    <>
                      <Trash2 size={16} /> Confirmar pedido de exclusão
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {deleteStep === 2 && (
            <div className="text-center py-6 space-y-4 animate-fade-in">
              <div className="bg-amber-100 dark:bg-amber-900/40 p-3 rounded-full w-16 h-16 mx-auto flex items-center justify-center">
                <Clock size={32} className="text-amber-600 dark:text-amber-400" />
              </div>
              <h4 className="font-black text-[#263C36] dark:text-[#F3EFE5] text-lg">
                Pedido de exclusão registrado!
              </h4>
              {deleteResult?.protocolo && (
                <div className="inline-block font-mono text-xs font-bold px-3 py-1.5 rounded-lg bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-[#263C36] dark:text-[#F3EFE5]">
                  Protocolo: {deleteResult.protocolo}
                </div>
              )}
              <p className="text-sm text-[#485E57] dark:text-[#C9C4B6] max-w-md mx-auto leading-relaxed">
                {deleteResult?.mensagem ||
                  `Sua conta entrou em período de arrependimento de ${diasLimboPadrao} dias. Se mudar de ideia antes do prazo, basta tentar entrar novamente no T.E.I.A para cancelar a exclusão.`}
              </p>
              <button
                onClick={handleLogout}
                className="bg-[#762F3D] hover:bg-[#5E232F] text-white font-bold py-3 px-8 rounded-xl transition-colors border-none cursor-pointer text-sm"
              >
                Encerrar sessão e voltar ao início
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[#F3EFE5] dark:bg-[#141F1C] transition-colors duration-200">
        <Zap size={32} className="text-[#762F3D] dark:text-blue-500 animate-pulse" />
        <p className="text-[#546862] dark:text-[#B6C2BC] font-bold text-sm">
          Sincronizando seu perfil...
        </p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] transition-colors duration-200 pb-16">
      {/* Header fixo superior */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-[#C49A65]/35 dark:border-[#C49A65]/25">
        <div className="max-w-5xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate("/dashboard")}
              className="flex items-center gap-2 text-[#546862] dark:text-[#B6C2BC] hover:text-[#762F3D] dark:hover:text-[#D4AD7A] font-bold text-sm transition-colors bg-transparent border-none cursor-pointer"
            >
              <ArrowLeft size={18} /> Painel Principal
            </button>
            <div className="hidden sm:block w-px h-5 bg-slate-200 dark:bg-slate-800" />
            <span className="hidden sm:block text-sm font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight">
              Central de Contas & Privacidade
            </span>
          </div>

          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 text-xs font-bold text-red-500 hover:text-red-600 bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/30 px-3 py-2 rounded-lg transition-colors border-none cursor-pointer"
          >
            <LogOut size={15} /> Sair
          </button>
        </div>
      </header>

      {/* Container principal com Sidebar Estilo Instagram/Facebook */}
      <div className="max-w-5xl mx-auto px-4 md:px-6 py-6 md:py-8">
        {/* Navegação horizontal compacta no mobile */}
        <div className="md:hidden mb-5 overflow-x-auto pb-1">
          <div className="flex gap-2 min-w-max">
            {allNavItems.map((item) => {
              const Icon = item.icon
              const isActive = activeTab === item.id
              return (
                <button
                  key={item.id}
                  onClick={() => handleSelectTab(item.id)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
                    isActive
                      ? item.danger
                        ? "bg-red-600 text-white border-red-600"
                        : "bg-[#762F3D] text-white border-[#762F3D]"
                      : "bg-[#FAF7F0] dark:bg-[#1B2A26] text-[#485E57] dark:text-[#C9C4B6] border-[#C49A65]/35 dark:border-[#C49A65]/25"
                  }`}
                >
                  <Icon size={15} />
                  {item.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-6 items-start">
          {/* Sidebar esquerda (Desktop) */}
          <aside className="hidden md:flex flex-col w-72 shrink-0 sticky top-24 bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl shadow-sm overflow-hidden">
            {/* Mini-card do usuário */}
            <div className="p-5 border-b border-[#C49A65]/25 dark:border-[#C49A65]/20 flex items-center gap-3.5 bg-slate-50/70 dark:bg-slate-800/30">
              {userData.avatar ? (
                <img
                  src={userData.avatar}
                  alt="Avatar"
                  className="w-12 h-12 rounded-full object-cover border-2 border-white dark:border-slate-800 shadow-sm shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-[#762F3D] text-white flex items-center justify-center text-lg font-black shrink-0 shadow-sm">
                  {userData.username?.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="font-black text-sm text-[#263C36] dark:text-[#F3EFE5] truncate capitalize">
                  {userData.username}
                </p>
                <p className="text-[11px] text-[#546862] dark:text-[#B6C2BC] truncate">
                  {userData.nivel || "Docente T.E.I.A"}
                </p>
              </div>
            </div>

            {/* Grupos de navegação */}
            <nav className="p-3 space-y-5" aria-label="Configurações do perfil">
              {navGroups.map((group) => (
                <div key={group.title}>
                  <p className="px-3 mb-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">
                    {group.title}
                  </p>
                  <div className="space-y-1">
                    {group.items.map((item) => {
                      const Icon = item.icon
                      const isActive = activeTab === item.id
                      return (
                        <button
                          key={item.id}
                          onClick={() => handleSelectTab(item.id)}
                          aria-current={isActive ? "page" : undefined}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all border-none cursor-pointer ${
                            isActive
                              ? item.danger
                                ? "bg-red-50 dark:bg-red-900/25 text-red-700 dark:text-red-300"
                                : "bg-blue-50 dark:bg-blue-900/25 text-[#762F3D] dark:text-[#D4AD7A]"
                              : "bg-transparent text-[#3B514A] dark:text-[#D7D2C6] hover:bg-[#EAE4D6] dark:hover:bg-[#223530]/70"
                          }`}
                        >
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              isActive
                                ? item.danger
                                  ? "bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400"
                                  : "bg-[#F3EFE5] dark:bg-[#263C36] text-[#762F3D] dark:text-[#D4AD7A]"
                                : "bg-[#EAE4D6] dark:bg-[#223530] text-[#546862] dark:text-[#B6C2BC]"
                            }`}
                          >
                            <Icon size={16} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold leading-tight truncate">
                              {item.label}
                            </p>
                            <p className="text-[10px] text-[#546862] dark:text-[#B6C2BC] truncate mt-0.5">
                              {item.desc}
                            </p>
                          </div>
                          <ChevronRight
                            size={14}
                            className={isActive ? "opacity-80" : "opacity-30"}
                          />
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </nav>

            {/* Rodapé da sidebar */}
            <div className="p-3 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20 space-y-1.5">
              <button
                onClick={() => navigate("/privacidade/preferencias")}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-[#4C625B] dark:text-[#B6C2BC] hover:bg-[#EAE4D6] dark:hover:bg-[#223530] transition-colors bg-transparent border-none cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Lock size={14} /> Central de Privacidade
                </span>
                <ExternalLink size={12} />
              </button>

              <button
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-red-200 dark:border-red-900/40 bg-[#FAF7F0] dark:bg-[#1B2A26] text-red-600 dark:text-red-400 text-xs font-extrabold hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors cursor-pointer"
              >
                <LogOut size={15} /> Sair da Conta
              </button>
            </div>
          </aside>

          {/* Conteúdo principal à direita */}
          <main className="flex-1 min-w-0 w-full bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl shadow-sm border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-6 md:p-8">
            {renderContent()}
          </main>
        </div>
      </div>
    </div>
  )
}

const SectionHeader = ({ title, subtitle }) => (
  <div className="pb-4 border-b border-[#C49A65]/25 dark:border-[#C49A65]/20">
    <h2 className="text-xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight">
      {title}
    </h2>
    <p className="text-xs md:text-sm text-[#546862] dark:text-[#B6C2BC] mt-1">
      {subtitle}
    </p>
  </div>
)

const InfoItem = ({ icon, label, value }) => (
  <div className="flex items-center gap-4 p-4 rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 bg-slate-50/50 dark:bg-slate-800/20">
    <div className="text-slate-400 dark:text-slate-500 shrink-0">{icon}</div>
    <div className="min-w-0">
      <p className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-0.5">
        {label}
      </p>
      <p className="font-bold text-sm text-[#263C36] dark:text-[#F3EFE5] truncate">
        {value || "Não informado"}
      </p>
    </div>
  </div>
)

export default Profile
