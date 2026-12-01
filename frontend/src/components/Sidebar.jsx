import React, { useState, useEffect, useCallback } from "react"
import { NavLink } from "react-router-dom"
import { useAuth } from "../context/AuthContext"
import api from "../services/api"
import {
  LayoutDashboard, FilePlus2, FolderOpen, Scale,
  LifeBuoy, MessageSquare, Settings, Trophy,
  ClipboardList, X, PanelLeftClose, PanelLeftOpen,
  User,
} from "lucide-react"

const SpiderWebIcon = ({ size = 24, className = "" }) => (
  <svg
    width={size} height={size} viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
    className={className}
  >
    <path d="M12 2v20" /> <path d="M2 12h20" />
    <path d="M4.93 4.93l14.14 14.14" /> <path d="M19.07 4.93L4.93 19.07" />
    <path d="M12 7 L15.53 8.47 L17 12 L15.53 15.53 L12 17 L8.47 15.53 L7 12 L8.47 8.47 Z" />
    <path d="M12 3 L18.36 5.64 L21 12 L18.36 18.36 L12 21 L5.64 18.36 L3 12 L5.64 5.64 Z" />
  </svg>
)

const MIN_WIDTH = 210
const MAX_WIDTH = 400
const DEFAULT_WIDTH = 276

export default function Sidebar({ isOpen, isMobile, onClose, onToggle }) {
  const { user, isAuthenticated } = useAuth()
  const isAdmin = isAuthenticated && Boolean(user?.is_superuser || user?.is_staff)

  const [desktopHidden, setDesktopHidden] = useState(false)
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem("teia_sidebar_width")
    const parsed = saved ? Number(saved) : DEFAULT_WIDTH
    return Number.isFinite(parsed) && parsed >= MIN_WIDTH && parsed <= MAX_WIDTH ? parsed : DEFAULT_WIDTH
  })
  const [isResizing, setIsResizing] = useState(false)
  const [pendingApprovals, setPendingApprovals] = useState(0)
  const [reviewQueueCount, setReviewQueueCount] = useState(0)

  const isSidebarVisible = isMobile ? isOpen : (isOpen !== undefined ? isOpen && !desktopHidden : !desktopHidden)

  useEffect(() => {
    const currentWidth = isSidebarVisible && !isMobile ? `${sidebarWidth}px` : "0px"
    document.documentElement.style.setProperty("--sidebar-width", currentWidth)
  }, [sidebarWidth, isSidebarVisible, isMobile])

  useEffect(() => {
    if (!isAuthenticated) return
    let active = true

    const loadBadges = async () => {
      try {
        const promises = [api.get("api/production/review-list/")]
        if (isAdmin) promises.push(api.get("api/admin/pending-users/"))

        const results = await Promise.allSettled(promises)
        if (!active) return
        if (results[0].status === "fulfilled" && Array.isArray(results[0].value.data)) {
          setReviewQueueCount(results[0].value.data.length)
        }
        if (isAdmin && results[1]?.status === "fulfilled" && Array.isArray(results[1].value.data)) {
          setPendingApprovals(results[1].value.data.length)
        }
      } catch {
        // Silencioso
      }
    }

    loadBadges()
    const handleRefresh = () => loadBadges()
    window.addEventListener("aprovacoesAtualizadas", handleRefresh)
    window.addEventListener("perfilAtualizado", handleRefresh)
    return () => {
      active = false
      window.removeEventListener("aprovacoesAtualizadas", handleRefresh)
      window.removeEventListener("perfilAtualizado", handleRefresh)
    }
  }, [isAuthenticated, isAdmin])

  const startResizing = useCallback((e) => {
    if (isMobile) return
    e.preventDefault()
    setIsResizing(true)
  }, [isMobile])

  useEffect(() => {
    if (!isResizing) return

    const handleMouseMove = (e) => {
      const newWidth = Math.min(Math.max(e.clientX, MIN_WIDTH), MAX_WIDTH)
      setSidebarWidth(newWidth)
      localStorage.setItem("teia_sidebar_width", String(newWidth))
    }

    const handleMouseUp = () => setIsResizing(false)

    document.body.style.userSelect = "none"
    document.body.style.cursor = "col-resize"
    window.addEventListener("mousemove", handleMouseMove)
    window.addEventListener("mouseup", handleMouseUp)

    return () => {
      document.body.style.userSelect = ""
      document.body.style.cursor = ""
      window.removeEventListener("mousemove", handleMouseMove)
      window.removeEventListener("mouseup", handleMouseUp)
    }
  }, [isResizing])

  const handleHideSidebar = () => {
    if (isMobile && onClose) onClose()
    else if (onToggle) onToggle()
    else setDesktopHidden(true)
  }

  const handleOpenSidebar = () => {
    if (onToggle) onToggle()
    else setDesktopHidden(false)
  }

  const baseLinkClass = "flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 border"
  const inactiveLinkClass = "border-transparent text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100"
  const activeLinkClass = "bg-blue-50 dark:bg-blue-900/25 border-blue-200 dark:border-blue-800/60 text-[#1565C0] dark:text-blue-400 shadow-sm"

  return (
    <>
      {/* Fallback apenas se usado fora do Dashboard controlado */}
      {!isMobile && !isSidebarVisible && !onToggle && (
        <button
          onClick={handleOpenSidebar}
          title="Mostrar menu lateral"
          className="fixed top-4 left-4 z-[999] flex items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:text-[#1565C0] dark:hover:text-blue-400 p-2.5 rounded-xl shadow-md hover:shadow-lg transition-all"
        >
          <PanelLeftOpen size={20} />
        </button>
      )}

      <aside
        style={{ width: isMobile ? "280px" : `${sidebarWidth}px` }}
        className={`fixed top-0 left-0 h-screen bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 flex flex-col z-[1000] ${
          isResizing ? "transition-none" : "transition-transform duration-300 ease-in-out"
        } ${
          isSidebarVisible ? "translate-x-0 shadow-2xl md:shadow-none" : "-translate-x-full"
        }`}
      >
        {/* Logo + Recolher */}
        <div className="h-[75px] shrink-0 flex items-center justify-between px-5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 shrink-0 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-[#1565C0] dark:text-blue-400 flex items-center justify-center border border-blue-100 dark:border-blue-800/50 shadow-sm">
              <SpiderWebIcon size={22} />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-white leading-none truncate">
                T.E.I.A
              </h1>
              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                UnB • Docentes
              </span>
            </div>
          </div>

          <button
            onClick={handleHideSidebar}
            title={isMobile ? "Fechar menu" : "Esconder barra lateral"}
            className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-colors shrink-0"
          >
            {isMobile ? <X size={20} /> : <PanelLeftClose size={20} />}
          </button>
        </div>

        {/* Navegação */}
        <nav className="flex-1 overflow-y-auto py-5 px-3.5 scrollbar-thin flex flex-col gap-6">
          <div>
            <p className="px-3.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-2.5 truncate">
              Menu Principal
            </p>
            <ul className="flex flex-col gap-1">
              <li>
                <NavLink to="/dashboard" end onClick={isMobile ? onClose : undefined} className={({ isActive }) => `${baseLinkClass} ${isActive ? activeLinkClass : inactiveLinkClass}`}>
                  <span className="flex items-center gap-3 min-w-0"><LayoutDashboard size={19} className="shrink-0" /> <span className="truncate">Início</span></span>
                </NavLink>
              </li>
              <li>
                <NavLink to="/dashboard/catalogar" onClick={isMobile ? onClose : undefined} className={({ isActive }) => `${baseLinkClass} ${isActive ? activeLinkClass : inactiveLinkClass}`}>
                  <span className="flex items-center gap-3 min-w-0"><FilePlus2 size={19} className="shrink-0" /> <span className="truncate">Catalogar Produção</span></span>
                </NavLink>
              </li>
              <li>
                <NavLink to="/dashboard/minhas-producoes" onClick={isMobile ? onClose : undefined} className={({ isActive }) => `${baseLinkClass} ${isActive ? activeLinkClass : inactiveLinkClass}`}>
                  <span className="flex items-center gap-3 min-w-0"><FolderOpen size={19} className="shrink-0" /> <span className="truncate">Minhas Produções</span></span>
                </NavLink>
              </li>
              <li>
                <NavLink to="/dashboard/revisao" onClick={isMobile ? onClose : undefined} className={({ isActive }) => `${baseLinkClass} ${isActive ? activeLinkClass : inactiveLinkClass}`}>
                  <span className="flex items-center gap-3 min-w-0"><Scale size={19} className="shrink-0" /> <span className="truncate">Revisão (Duplo-Cego)</span></span>
                  {reviewQueueCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-100 dark:bg-blue-900/50 text-[#1565C0] dark:text-blue-300 shrink-0">
                      {reviewQueueCount > 99 ? "99+" : reviewQueueCount}
                    </span>
                  )}
                </NavLink>
              </li>
              <li>
                <NavLink to="/dashboard/forum" onClick={isMobile ? onClose : undefined} className={({ isActive }) => `${baseLinkClass} ${isActive ? activeLinkClass : inactiveLinkClass}`}>
                  <span className="flex items-center gap-3 min-w-0"><MessageSquare size={19} className="shrink-0" /> <span className="truncate">Fórum e Dúvidas</span></span>
                </NavLink>
              </li>
              <li>
                <NavLink to="/dashboard/ranking" onClick={isMobile ? onClose : undefined} className={({ isActive }) => `${baseLinkClass} ${isActive ? activeLinkClass : inactiveLinkClass}`}>
                  <span className="flex items-center gap-3 min-w-0"><Trophy size={19} className="shrink-0" /> <span className="truncate">Hall da Fama</span></span>
                </NavLink>
              </li>
            </ul>
          </div>

          {isAdmin && (
            <div>
              <p className="px-3.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-2.5 truncate">
                Administração
              </p>
              <ul className="flex flex-col gap-1">
                <li>
                  <NavLink to="/dashboard/central-admin" onClick={isMobile ? onClose : undefined} className={({ isActive }) => `${baseLinkClass} ${isActive ? activeLinkClass : inactiveLinkClass}`}>
                    <span className="flex items-center gap-3 min-w-0"><Settings size={19} className="shrink-0" /> <span className="truncate">Central do Admin</span></span>
                    {pendingApprovals > 0 && (
                      <span title={`${pendingApprovals} conta(s) pendente(s)`} className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-700/60 shrink-0">
                        {pendingApprovals}
                      </span>
                    )}
                  </NavLink>
                </li>
              </ul>
            </div>
          )}

          <div className="mt-auto pt-4 border-t border-slate-100 dark:border-slate-800">
            <ul className="flex flex-col gap-1">
              <li>
                <NavLink to="/perfil" onClick={isMobile ? onClose : undefined} className={({ isActive }) => `${baseLinkClass} ${isActive ? activeLinkClass : inactiveLinkClass}`}>
                  <span className="flex items-center gap-3 min-w-0"><User size={19} className="shrink-0" /> <span className="truncate">Meu Perfil</span></span>
                </NavLink>
              </li>
              <li>
                <a href="https://forms.gle/hTbpQGN9zHkFXEHk6" target="_blank" rel="noopener noreferrer" onClick={isMobile ? onClose : undefined} className={`${baseLinkClass} ${inactiveLinkClass}`}>
                  <span className="flex items-center gap-3 min-w-0"><ClipboardList size={19} className="shrink-0" /> <span className="truncate">Avaliar o Sistema</span></span>
                </a>
              </li>
              <li>
                <NavLink to="/dashboard/ajuda" onClick={isMobile ? onClose : undefined} className={({ isActive }) => `${baseLinkClass} ${isActive ? activeLinkClass : inactiveLinkClass}`}>
                  <span className="flex items-center gap-3 min-w-0"><LifeBuoy size={19} className="shrink-0" /> <span className="truncate">Ajuda e Suporte</span></span>
                </NavLink>
              </li>
            </ul>
          </div>
        </nav>

        {/* Footer */}
        <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 shrink-0">
          <div className="w-full bg-gradient-to-br from-[#1565C0] to-blue-600 dark:from-blue-700 dark:to-blue-900 rounded-xl p-3.5 shadow-md shadow-blue-500/20 text-center relative overflow-hidden">
            <div className="absolute top-[-20%] right-[-10%] w-16 h-16 rounded-full bg-white/10 blur-xl pointer-events-none" />
            <h4 className="text-white font-black text-sm tracking-wide mb-0.5">T.E.I.A</h4>
            <p className="text-blue-100/85 text-[11px] font-medium leading-tight">
              Tecendo a Educação com Inteligência Artificial
            </p>
          </div>
        </div>

        {/* Alça de redimensionamento */}
        {!isMobile && (
          <div
            onMouseDown={startResizing}
            title="Arraste para ajustar a largura"
            className={`absolute top-0 right-0 w-1.5 h-full cursor-col-resize hover:bg-[#1565C0]/60 transition-colors ${
              isResizing ? "bg-[#1565C0]" : "bg-transparent"
            }`}
          />
        )}
      </aside>
    </>
  )
}
