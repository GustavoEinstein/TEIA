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
import { EditorialSpiderWebIcon } from "./AuthEditorialShell"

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

  const baseLinkClass = "flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 border"
  const inactiveLinkClass = "border-transparent text-[#485E57] dark:text-[#B6C2BC] hover:bg-[#F3EFE5] dark:hover:bg-[#223530] hover:text-[#263C36] dark:hover:text-[#F3EFE5]"
  const activeLinkClass = "bg-[#F3EFE5] dark:bg-[#263C36] border-[#C49A65]/55 dark:border-[#C49A65]/40 text-[#762F3D] dark:text-[#D4AD7A] font-semibold shadow-xs"

  return (
    <>
      {/* Fallback apenas se usado fora do Dashboard controlado */}
      {!isMobile && !isSidebarVisible && !onToggle && (
        <button
          onClick={handleOpenSidebar}
          title="Mostrar menu lateral"
          className="fixed top-4 left-4 z-[999] flex items-center gap-2 bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/45 text-[#263C36] dark:text-[#F3EFE5] hover:text-[#762F3D] dark:hover:text-[#D4AD7A] p-2.5 rounded-xl shadow-md hover:shadow-lg transition-all"
        >
          <PanelLeftOpen size={20} />
        </button>
      )}

      <aside
        style={{ width: isMobile ? "280px" : `${sidebarWidth}px` }}
        className={`fixed top-0 left-0 h-screen bg-[#FAF7F0] dark:bg-[#182622] border-r border-[#C49A65]/35 dark:border-[#C49A65]/25 flex flex-col z-[1000] ${
          isResizing ? "transition-none" : "transition-transform duration-300 ease-in-out"
        } ${
          isSidebarVisible ? "translate-x-0 shadow-2xl md:shadow-none" : "-translate-x-full"
        }`}
      >
        {/* Logo + Recolher */}
        <div className="h-[75px] shrink-0 flex items-center justify-between px-5 border-b border-[#C49A65]/30 dark:border-[#C49A65]/20">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 shrink-0 rounded-full bg-[#F3EFE5] dark:bg-[#263C36] flex items-center justify-center border border-[#C49A65]/60 shadow-xs">
              <EditorialSpiderWebIcon size={24} />
            </div>
            <div className="min-w-0">
              <h1 className="font-editorial text-xl font-semibold tracking-wide text-[#263C36] dark:text-[#F3EFE5] leading-none truncate">
                T.E.I.A.
              </h1>
              <span className="text-[10px] font-medium text-[#6A7B75] dark:text-[#9AA8A2] uppercase tracking-[0.16em]">
                UnB · Docentes
              </span>
            </div>
          </div>

          <button
            onClick={handleHideSidebar}
            title={isMobile ? "Fechar menu" : "Esconder barra lateral"}
            className="p-2 rounded-lg text-[#6A7B75] hover:bg-[#F3EFE5] dark:hover:bg-[#223530] hover:text-[#263C36] dark:hover:text-[#F3EFE5] transition-colors shrink-0"
          >
            {isMobile ? <X size={20} /> : <PanelLeftClose size={20} />}
          </button>
        </div>

        {/* Navegação */}
        <nav className="flex-1 overflow-y-auto py-5 px-3.5 scrollbar-thin flex flex-col gap-6">
          <div>
            <p className="px-3.5 text-[10px] font-semibold text-[#7C8D87] dark:text-[#8E9E98] uppercase tracking-[0.16em] mb-2.5 truncate">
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
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#762F3D]/12 dark:bg-[#762F3D]/40 text-[#762F3D] dark:text-[#F2C9CE] border border-[#762F3D]/25 shrink-0">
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
              <p className="px-3.5 text-[10px] font-semibold text-[#7C8D87] dark:text-[#8E9E98] uppercase tracking-[0.16em] mb-2.5 truncate">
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

          <div className="mt-auto pt-4 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20">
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
        <div className="p-3.5 border-t border-[#C49A65]/30 dark:border-[#C49A65]/20 shrink-0">
          <div className="w-full bg-[#263C36] dark:bg-[#141F1C] border border-[#C49A65]/40 rounded-xl p-3.5 text-center relative overflow-hidden">
            <div className="absolute top-[-25%] right-[-10%] w-16 h-16 rounded-full border border-[#C49A65]/25 pointer-events-none" />
            <h4 className="font-editorial text-[#F3EFE5] font-semibold text-sm tracking-wide mb-0.5">T.E.I.A.</h4>
            <p className="text-[#D7D2C6] text-[11px] font-normal leading-tight">
              Tecendo a Educação com Inteligência Artificial
            </p>
          </div>
        </div>

        {/* Alça de redimensionamento */}
        {!isMobile && (
          <div
            onMouseDown={startResizing}
            title="Arraste para ajustar a largura"
            className={`absolute top-0 right-0 w-1.5 h-full cursor-col-resize hover:bg-[#C49A65]/60 transition-colors ${
              isResizing ? "bg-[#762F3D]" : "bg-transparent"
            }`}
          />
        )}
      </aside>
    </>
  )
}
