import React, { useState, useEffect, useRef, useCallback } from "react"
import { useNavigate, useLocation } from "react-router-dom"
import {
  Menu, PanelLeftOpen, Trophy, LogOut, Bell, Star, ArrowUpCircle,
  Medal, CheckCircle2, AlertCircle, CheckCheck, Trash2, MessageSquare,
  ShieldCheck, Megaphone, ChevronRight,
} from "lucide-react"
import api from "../services/api"
import ThemeToggle from "./ThemeToggle"
import Swal from "sweetalert2"
import { useAuth } from "../context/AuthContext"
import { escapeHtml } from "../utils/sanitize"

function resolvePageTitle(pathname) {
  const exactTitles = {
    "/dashboard": { section: "Dashboard", title: "Comunidade & Visão Geral" },
    "/dashboard/catalogar": { section: "Práticas", title: "Catalogar Prática" },
    "/dashboard/catalogar/manual": { section: "Práticas", title: "Catalogação Manual" },
    "/dashboard/catalogar/assistido": { section: "Práticas", title: "Catalogação com IA" },
    "/dashboard/catalogar/base": { section: "Práticas", title: "Basear em Prática Existente" },
    "/dashboard/minhas-producoes": { section: "Práticas", title: "Minhas Produções" },
    "/dashboard/revisao": { section: "Qualidade", title: "Revisão (Duplo-Cego)" },
    "/dashboard/ajuda": { section: "Suporte", title: "Ajuda e Suporte" },
    "/dashboard/forum": { section: "Comunidade", title: "Fórum e Dúvidas" },
    "/dashboard/ranking": { section: "Gamificação", title: "Hall da Fama" },
    "/dashboard/central-admin": { section: "Administração", title: "Central Administrativa" },
    "/dashboard/aprovacoes": { section: "Administração", title: "Aprovação de Contas" },
    "/dashboard/admin": { section: "Administração", title: "Auditoria de Dados" },
    "/dashboard/admin/gamificacao": { section: "Administração", title: "Gamificação & Medalhas" },
    "/dashboard/admin/diario": { section: "Administração", title: "Diário de Operações" },
    "/dashboard/admin/configuracoes": { section: "Administração", title: "Configurações do Sistema" },
    "/dashboard/admin/lgpd": { section: "Administração", title: "LGPD, Exclusões & Retenção" },
    "/dashboard/admin/impacto": { section: "Administração", title: "Impacto Pedagógico" },
    "/dashboard/admin/arquitetura-mas": { section: "Administração", title: "Observabilidade MAS & AUML" },
    "/perfil": { section: "Conta", title: "Meu Perfil" },
    "/privacidade/preferencias": { section: "LGPD", title: "Preferências de Privacidade" },
  }

  if (exactTitles[pathname]) return exactTitles[pathname]
  if (pathname.startsWith("/dashboard/producao/")) return { section: "Comunidade", title: "Detalhes da Prática" }
  if (pathname.startsWith("/dashboard/minha-producao/")) return { section: "Práticas", title: "Minha Prática" }
  if (pathname.startsWith("/dashboard/editar-producao/")) return { section: "Práticas", title: "Editar Produção" }
  if (pathname.startsWith("/dashboard/revisao/")) return { section: "Qualidade", title: "Avaliar Produção" }
  if (pathname.startsWith("/dashboard/forum/")) return { section: "Comunidade", title: "Discussão no Fórum" }
  if (pathname.startsWith("/dashboard/admin/diario/")) return { section: "Administração", title: "Detalhes da Operação" }

  return { section: "T.E.I.A", title: "Plataforma Docente" }
}

function resolveNotificationRoute(n, isAdmin) {
  const texto = `${n.titulo || ""} ${n.mensagem || ""}`.toLowerCase()
  if (n.tipo === "MEDALHA") return "/perfil"
  if (n.tipo === "AVALIACAO") return "/dashboard/minhas-producoes"
  if (n.tipo === "NIVEL") return "/dashboard/ranking"
  if (texto.includes("fórum") || texto.includes("tópico")) return "/dashboard/forum"
  if (isAdmin && (texto.includes("cadastro") || texto.includes("aguardando aprovação"))) return "/dashboard/aprovacoes"
  if (n.tipo === "XP") return "/dashboard/ranking"
  return "/dashboard"
}

function Header({ onToggleMenu, showMenuButton, isMobile = false }) {
  const navigate = useNavigate()
  const location = useLocation()
  const dropdownRef = useRef(null)
  const { user, isAuthenticated, updateUser, logout } = useAuth()

  const isAdmin = Boolean(user?.is_superuser || user?.is_staff)
  const { section, title: currentTitle } = resolvePageTitle(location.pathname)

  const [userPontos, setUserPontos] = useState(
    user?.pontos ?? Number(localStorage.getItem("user_pontos") || 0)
  )
  const [userNivel, setUserNivel] = useState(
    user?.nivel || localStorage.getItem("user_nivel") || "Prof. Conectado(a)"
  )

  const [notifications, setNotifications] = useState([])
  const [showNotifications, setShowNotifications] = useState(false)
  const [notifTab, setNotifTab] = useState("todas")
  const [markingAll, setMarkingAll] = useState(false)
  const [clearingRead, setClearingRead] = useState(false)

  const unreadCount = notifications.filter((n) => !n.lida).length
  const readCount = notifications.filter((n) => n.lida).length
  const displayedNotifs = notifTab === "nao_lidas"
    ? notifications.filter((n) => !n.lida)
    : notifications

  const isInitialMount = useRef(true)
  const knownNotifIds = useRef(new Set())

  const dispararToastNotificacao = useCallback((n) => {
    let iconEmoji = "🔔"
    let borderColor = "#762F3D"

    if (n.tipo === "XP") { iconEmoji = "⭐"; borderColor = "#C49A65" }
    else if (n.tipo === "NIVEL") { iconEmoji = "🚀"; borderColor = "#263C36" }
    else if (n.tipo === "MEDALHA") { iconEmoji = "🏅"; borderColor = "#762F3D" }
    else if (n.tipo === "AVALIACAO") { iconEmoji = "✅"; borderColor = "#263C36" }

    const safeTitle = escapeHtml(n.titulo || "Nova notificação")
    const safeMsg = escapeHtml(n.mensagem || "")
    const targetRoute = resolveNotificationRoute(n, isAdmin)

    Swal.fire({
      toast: true,
      position: "bottom-end",
      showConfirmButton: false,
      timer: 6500,
      timerProgressBar: true,
      background: document.documentElement.classList.contains("dark") ? "#1B2A26" : "#FAF7F0",
      color: document.documentElement.classList.contains("dark") ? "#F3EFE5" : "#263C36",
      html: `
        <div style="display:flex;align-items:center;gap:12px;text-align:left;cursor:pointer;">
          <div style="font-size:26px;line-height:1;">${iconEmoji}</div>
          <div style="min-width:0;">
            <strong style="display:block;font-size:14px;margin-bottom:2px;">${safeTitle}</strong>
            <span style="font-size:12px;opacity:0.82;display:block;">${safeMsg}</span>
          </div>
        </div>
      `,
      didOpen: (toast) => {
        toast.style.borderLeft = `5px solid ${borderColor}`
        toast.addEventListener("mouseenter", Swal.stopTimer)
        toast.addEventListener("mouseleave", Swal.resumeTimer)
        toast.addEventListener("click", () => {
          Swal.close()
          navigate(targetRoute)
        })
      },
    })
  }, [isAdmin, navigate])

  const buscarDadosENotificacoes = useCallback(async () => {
    if (!isAuthenticated) return
    try {
      const [resPerfil, resNotif] = await Promise.all([
        api.get("api/user/me/"),
        api.get("api/notificacoes/"),
      ])

      const data = resPerfil.data
      if (data) {
        localStorage.setItem("user_pontos", String(data.pontos ?? 0))
        localStorage.setItem("user_nivel", data.nivel || "")
        if (data.first_name) localStorage.setItem("user_name", data.first_name)
        setUserPontos(data.pontos ?? 0)
        setUserNivel(data.nivel || "Prof. Conectado(a)")
        updateUser((prev) => (prev ? { ...prev, ...data } : data))
      }

      const fetchedNotifs = Array.isArray(resNotif.data) ? resNotif.data : []
      setNotifications(fetchedNotifs)

      if (isInitialMount.current) {
        fetchedNotifs.forEach((n) => knownNotifIds.current.add(n.id))
        isInitialMount.current = false
      } else {
        fetchedNotifs.forEach((n) => {
          if (!n.lida && !knownNotifIds.current.has(n.id)) {
            knownNotifIds.current.add(n.id)
            dispararToastNotificacao(n)
          }
        })
      }
    } catch {
      // Silencioso para não poluir console quando sessão expira
    }
  }, [isAuthenticated, updateUser, dispararToastNotificacao])

  useEffect(() => {
    if (!isAuthenticated) return

    buscarDadosENotificacoes()

    const handleRefresh = () => buscarDadosENotificacoes()
    const handleVisibility = () => {
      if (!document.hidden) buscarDadosENotificacoes()
    }

    window.addEventListener("perfilAtualizado", handleRefresh)
    window.addEventListener("notificacoesAtualizadas", handleRefresh)
    document.addEventListener("visibilitychange", handleVisibility)

    const interval = setInterval(() => {
      if (!document.hidden) buscarDadosENotificacoes()
    }, 30000)

    return () => {
      window.removeEventListener("perfilAtualizado", handleRefresh)
      window.removeEventListener("notificacoesAtualizadas", handleRefresh)
      document.removeEventListener("visibilitychange", handleVisibility)
      clearInterval(interval)
    }
  }, [isAuthenticated, buscarDadosENotificacoes])

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setShowNotifications(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  const handleLogout = async (e) => {
    e.stopPropagation()
    await logout()
  }

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || markingAll) return
    setMarkingAll(true)
    try {
      await api.post("api/notificacoes/ler/")
      setNotifications((prev) => prev.map((n) => ({ ...n, lida: true })))
    } catch {
      // ignore
    } finally {
      setMarkingAll(false)
    }
  }

  const handleClearRead = async () => {
    if (readCount === 0 || clearingRead) return
    setClearingRead(true)
    try {
      await api.delete("api/notificacoes/limpar/")
      setNotifications((prev) => prev.filter((n) => !n.lida))
    } catch {
      // ignore
    } finally {
      setClearingRead(false)
    }
  }

  const handleNotificationClick = async (n) => {
    setShowNotifications(false)
    if (!n.lida) {
      setNotifications((prev) =>
        prev.map((item) => (item.id === n.id ? { ...item, lida: true } : item))
      )
      try {
        await api.post(`api/notificacoes/${n.id}/ler/`)
      } catch {
        // ignore
      }
    }
    const route = resolveNotificationRoute(n, isAdmin)
    navigate(route)
  }

  const fullUserName = user?.first_name || user?.username || localStorage.getItem("user_name") || ""
  const getFirstName = (fullName) => {
    if (!fullName) return "Docente"
    const first = fullName.trim().split(" ")[0]
    return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase()
  }

  const displayName = getFirstName(fullUserName)
  const userInitial = displayName ? displayName.charAt(0).toUpperCase() : "P"
  const userAvatar = user?.avatar || localStorage.getItem("user_avatar")

  const getNotifIcon = (n) => {
    const texto = `${n.titulo || ""} ${n.mensagem || ""}`.toLowerCase()
    if (n.tipo === "XP") return <Star size={17} className="text-amber-500" />
    if (n.tipo === "NIVEL") return <ArrowUpCircle size={17} className="text-emerald-500" />
    if (n.tipo === "MEDALHA") return <Medal size={17} className="text-violet-500" />
    if (n.tipo === "AVALIACAO") return <CheckCircle2 size={17} className="text-blue-500" />
    if (texto.includes("fórum") || texto.includes("tópico")) return <MessageSquare size={17} className="text-indigo-500" />
    if (texto.includes("cadastro") || texto.includes("aprovação")) return <ShieldCheck size={17} className="text-emerald-600" />
    if (n.titulo?.includes("📢")) return <Megaphone size={17} className="text-purple-500" />
    return <AlertCircle size={17} className="text-slate-400" />
  }

  return (
    <header className="sticky top-0 z-[900] w-full h-[75px] bg-[#FAF7F0]/95 dark:bg-[#182622]/95 backdrop-blur-md border-b border-[#C49A65]/35 dark:border-[#C49A65]/25 flex items-center justify-between px-4 md:px-8 transition-colors duration-200">
      <div className="flex items-center gap-3 min-w-0">
        {showMenuButton && (
          <button
            onClick={onToggleMenu}
            title={isMobile ? "Abrir menu" : "Mostrar menu lateral"}
            className="p-2 rounded-xl text-[#485E57] hover:text-[#762F3D] hover:bg-[#F3EFE5] dark:text-[#C9C4B6] dark:hover:text-[#D4AD7A] dark:hover:bg-[#223530] transition-colors shrink-0"
          >
            {isMobile ? <Menu size={22} /> : <PanelLeftOpen size={20} />}
          </button>
        )}
        <div className="flex items-center text-sm font-medium min-w-0 truncate">
          <span className="hidden sm:inline text-[#7C8D87] dark:text-[#8E9E98] mr-2 shrink-0">{section} /</span>
          <span className="font-editorial text-base text-[#762F3D] dark:text-[#D4AD7A] font-semibold truncate">{currentTitle}</span>
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-4 md:gap-5 shrink-0">
        <ThemeToggle />

        {/* Central de Notificações */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setShowNotifications((prev) => !prev)}
            title="Central de Notificações"
            aria-label="Central de Notificações"
            className={`relative p-2.5 rounded-full border transition-all ${
              showNotifications
                ? "bg-[#F3EFE5] dark:bg-[#263C36] border-[#C49A65]/70 text-[#762F3D] dark:text-[#D4AD7A]"
                : "bg-[#F3EFE5]/80 dark:bg-[#223530] border-[#C49A65]/35 text-[#485E57] dark:text-[#D7D2C6] hover:bg-[#EAE4D6] dark:hover:bg-[#263C36]"
            }`}
          >
            <Bell size={19} />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 bg-[#762F3D] text-[#F3EFE5] text-[10px] font-bold min-w-[20px] h-5 px-1 rounded-full flex items-center justify-center border-2 border-[#FAF7F0] dark:border-[#182622]">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div className="absolute top-14 right-0 w-[340px] sm:w-[390px] max-w-[calc(100vw-24px)] bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/45 rounded-2xl shadow-2xl overflow-hidden z-50 origin-top-right">
              {/* Cabeçalho do Dropdown */}
              <div className="bg-[#F3EFE5] dark:bg-[#141F1C] border-b border-[#C49A65]/30 px-4 py-3.5">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2">
                    <h3 className="font-editorial font-semibold text-sm text-[#263C36] dark:text-[#F3EFE5] m-0">
                      Notificações
                    </h3>
                    {unreadCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#762F3D]/12 dark:bg-[#762F3D]/40 text-[#762F3D] dark:text-[#F2C9CE]">
                        {unreadCount} nova{unreadCount > 1 ? "s" : ""}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {unreadCount > 0 && (
                      <button
                        onClick={handleMarkAllRead}
                        disabled={markingAll}
                        title="Marcar todas como lidas"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-[#762F3D] dark:text-[#D4AD7A] hover:bg-[#EAE4D6] dark:hover:bg-[#223530] transition-colors disabled:opacity-50"
                      >
                        <CheckCheck size={13} /> Ler todas
                      </button>
                    )}
                    {readCount > 0 && (
                      <button
                        onClick={handleClearRead}
                        disabled={clearingRead}
                        title="Limpar notificações já lidas"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-[#546862] hover:text-[#762F3D] hover:bg-[#EAE4D6] dark:hover:bg-[#223530] transition-colors disabled:opacity-50"
                      >
                        <Trash2 size={12} /> Limpar
                      </button>
                    )}
                  </div>
                </div>

                {/* Tabs Todas / Não lidas */}
                <div className="flex gap-1.5">
                  <button
                    onClick={() => setNotifTab("todas")}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      notifTab === "todas"
                        ? "bg-[#FAF7F0] dark:bg-[#223530] text-[#263C36] dark:text-[#F3EFE5] shadow-xs border border-[#C49A65]/40"
                        : "text-[#546862] hover:text-[#263C36] dark:hover:text-[#F3EFE5]"
                    }`}
                  >
                    Todas ({notifications.length})
                  </button>
                  <button
                    onClick={() => setNotifTab("nao_lidas")}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      notifTab === "nao_lidas"
                        ? "bg-[#FAF7F0] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A] shadow-xs border border-[#C49A65]/40"
                        : "text-[#546862] hover:text-[#263C36] dark:hover:text-[#F3EFE5]"
                    }`}
                  >
                    Não lidas ({unreadCount})
                  </button>
                </div>
              </div>

              {/* Lista */}
              <div className="max-h-[380px] overflow-y-auto scrollbar-thin divide-y divide-[#C49A65]/20">
                {displayedNotifs.length === 0 ? (
                  <div className="p-10 text-center">
                    <Bell size={28} className="mx-auto text-[#C49A65]/60 mb-2" />
                    <p className="text-sm font-semibold text-[#263C36] dark:text-[#F3EFE5] mb-0.5">
                      {notifTab === "nao_lidas" ? "Tudo em dia!" : "Nenhuma notificação ainda"}
                    </p>
                    <p className="text-xs text-[#6A7B75]">
                      {notifTab === "nao_lidas"
                        ? "Você já leu todas as suas notificações."
                        : "Avisos de revisões, medalhas, XP e comunicados aparecem aqui."}
                    </p>
                  </div>
                ) : (
                  displayedNotifs.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => handleNotificationClick(n)}
                      className={`w-full text-left flex items-start gap-3.5 p-4 transition-colors hover:bg-[#F3EFE5] dark:hover:bg-[#223530] group ${
                        n.lida ? "bg-[#FAF7F0] dark:bg-[#1B2A26]" : "bg-[#F3EFE5]/80 dark:bg-[#263C36]/55"
                      }`}
                    >
                      <div className="shrink-0 w-9 h-9 rounded-xl bg-[#FAF7F0] dark:bg-[#141F1C] border border-[#C49A65]/40 flex items-center justify-center shadow-xs mt-0.5">
                        {getNotifIcon(n)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <p className={`text-xs leading-tight mb-1 ${n.lida ? "font-semibold text-[#3F544D] dark:text-[#D7D2C6]" : "font-bold text-[#263C36] dark:text-[#F3EFE5]"}`}>
                            {n.titulo}
                          </p>
                          {!n.lida && (
                            <span className="w-2 h-2 rounded-full bg-[#762F3D] dark:bg-[#D4AD7A] shrink-0 mt-1" />
                          )}
                        </div>
                        <p className="text-xs text-[#546862] dark:text-[#B6C2BC] leading-snug mb-1.5 line-clamp-3">
                          {n.mensagem}
                        </p>
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-[#7C8D87] font-medium">{n.data}</span>
                          <span className="text-[10px] font-semibold text-[#762F3D] dark:text-[#D4AD7A] opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-0.5">
                            Abrir <ChevronRight size={11} />
                          </span>
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Perfil */}
        <div
          onClick={() => navigate("/perfil")}
          className="flex items-center gap-3 pl-3 md:pl-5 border-l border-[#C49A65]/35 cursor-pointer group"
          title="Ir para meu perfil"
        >
          <div className="hidden md:flex flex-col items-end justify-center">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[#263C36] dark:text-[#F3EFE5] group-hover:text-[#762F3D] dark:group-hover:text-[#D4AD7A] transition-colors">
                Prof. {displayName}
              </span>
              <span className="text-[#C49A65]/60">|</span>
              <span
                onClick={handleLogout}
                className="flex items-center text-xs font-medium text-[#6A7B75] hover:text-[#762F3D] transition-colors"
              >
                Sair <LogOut size={12} className="ml-1" />
              </span>
            </div>
            <div className="flex items-center gap-1.5 bg-[#F3EFE5] dark:bg-[#263C36] border border-[#C49A65]/45 text-[#8A6130] dark:text-[#D4AD7A] px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider mt-1">
              <Trophy size={10} />
              <span>{userNivel} • {userPontos} XP</span>
            </div>
          </div>

          <div className="w-10 h-10 sm:w-11 sm:h-11 bg-[#762F3D] text-[#F3EFE5] rounded-full flex items-center justify-center font-editorial font-semibold text-base sm:text-lg overflow-hidden border-2 border-[#C49A65]/60 shadow-xs group-hover:scale-105 transition-transform shrink-0">
            {userAvatar && userAvatar !== "null" ? (
              <img src={userAvatar} alt="Perfil" className="w-full h-full object-cover" />
            ) : (
              <span>{userInitial}</span>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}

export default Header
