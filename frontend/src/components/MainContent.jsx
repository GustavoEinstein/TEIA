import React, { useState, useEffect, useCallback } from "react"
import api from "../services/api"
import { useNavigate } from "react-router-dom"
import { useAuth } from "../context/AuthContext"
import { Alert } from "../utils/alerts"
import {
  Search,
  Bot,
  CheckCircle2,
  BookOpen,
  Tag,
  User,
  Link as LinkIcon,
  Plus,
  FolderOpen,
  Trophy,
  Scale,
  ArrowRight,
  Heart,
  Bookmark,
  Copy,
  SlidersHorizontal,
  X,
  ChevronLeft,
  ChevronRight,
  Sparkles,
} from "lucide-react"

const PAGE_SIZE = 12
const DEFAULT_ORDER = "populares"

const getCreatedTimestamp = (item) => {
  if (item?.data_criacao) {
    const ts = Date.parse(item.data_criacao)
    if (!Number.isNaN(ts)) return ts
  }
  return 0
}

const sortProducoes = (list, order) => {
  if (order !== "populares" && order !== "salvas") return list
  return [...list].sort((a, b) => {
    const likesDiff = (b.likes || 0) - (a.likes || 0)
    const favsDiff = (b.favorites_count || 0) - (a.favorites_count || 0)
    if (order === "populares") {
      if (likesDiff !== 0) return likesDiff
      if (favsDiff !== 0) return favsDiff
    } else {
      if (favsDiff !== 0) return favsDiff
      if (likesDiff !== 0) return likesDiff
    }
    const dateDiff = getCreatedTimestamp(b) - getCreatedTimestamp(a)
    if (dateDiff !== 0) return dateDiff
    return (b.id || 0) - (a.id || 0)
  })
}

const MainContent = () => {
  const navigate = useNavigate()
  const { user, isAuthenticated } = useAuth()

  // Filtros e paginação no servidor
  const [searchInput, setSearchInput] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [disciplinaFilter, setDisciplinaFilter] = useState("")
  const [nivelFilter, setNivelFilter] = useState("")
  const [iaFilter, setIaFilter] = useState("")
  const [bnccFilter, setBnccFilter] = useState("")
  const [orderBy, setOrderBy] = useState(DEFAULT_ORDER)
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false)
  const [page, setPage] = useState(1)

  const [producoes, setProducoes] = useState([])
  const [totalCount, setTotalCount] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [favoritesTotal, setFavoritesTotal] = useState(0)
  const [availableFilters, setAvailableFilters] = useState({
    disciplinas: [],
    niveis: [],
    modelos_ia: [],
    categorias: [],
  })
  const [isLoading, setIsLoading] = useState(true)
  const [adaptingId, setAdaptingId] = useState(null)

  const headerInfo = React.useMemo(() => {
    if (!isAuthenticated || !user) {
      return {
        firstName: "Visitante",
        disciplina: "Geral",
        pontos: 0,
        nivel: "🌱 Prof. Conectado(a)",
        progressoPct: 0,
        progressoLabel: "0 / 100 XP",
      }
    }

    const fullName = user.username || "Professor"
    const firstName = fullName.split(" ")[0]

    return {
      firstName:
        firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase(),
      disciplina:
        user.disciplina && user.disciplina !== "Outra"
          ? user.disciplina
          : "Geral",
      pontos: user.pontos || 0,
      nivel: user.nivel || "🌱 Prof. Conectado(a)",
      progressoPct: Math.min(100, Math.max(0, user.progresso?.porcentagem ?? 0)),
      progressoLabel: user.progresso?.label || `${user.pontos || 0} XP`,
    }
  }, [isAuthenticated, user])

  // Debounce da busca textual para evitar excesso de requisições
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(timer)
  }, [searchInput])

  const fetchFeed = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setIsLoading(true)
    try {
      const params = {
        paginated: 1,
        page,
        page_size: PAGE_SIZE,
        order: orderBy,
      }
      if (debouncedSearch) params.q = debouncedSearch
      if (disciplinaFilter) params.disciplina = disciplinaFilter
      if (nivelFilter) params.nivel = nivelFilter
      if (iaFilter) params.ia = iaFilter
      if (bnccFilter.trim()) params.bncc = bnccFilter.trim()
      if (onlyFavorites) params.only_favorites = 1

      const response = await api.get("api/public/feed/", { params })
      const payload = response.data
      if (Array.isArray(payload)) {
        setProducoes(payload)
        setTotalCount(payload.length)
        setTotalPages(1)
      } else {
        setProducoes(payload.results || [])
        setTotalCount(payload.count ?? 0)
        setTotalPages(payload.total_pages ?? 1)
        setFavoritesTotal(payload.favorites_total ?? 0)
        if (payload.available_filters) {
          setAvailableFilters(payload.available_filters)
        }
      }
    } catch (error) {
      console.error("Erro ao carregar feed:", error)
    } finally {
      if (!silent) setIsLoading(false)
    }
  }, [
    page,
    orderBy,
    debouncedSearch,
    disciplinaFilter,
    nivelFilter,
    iaFilter,
    bnccFilter,
    onlyFavorites,
  ])

  useEffect(() => {
    fetchFeed()
  }, [fetchFeed])

  const hasActiveFilters = Boolean(
    debouncedSearch ||
      disciplinaFilter ||
      nivelFilter ||
      iaFilter ||
      bnccFilter.trim() ||
      onlyFavorites ||
      orderBy !== DEFAULT_ORDER,
  )

  const clearAllFilters = () => {
    setSearchInput("")
    setDebouncedSearch("")
    setDisciplinaFilter("")
    setNivelFilter("")
    setIaFilter("")
    setBnccFilter("")
    setOrderBy(DEFAULT_ORDER)
    setOnlyFavorites(false)
    setPage(1)
  }

  const handleToggleLike = async (e, id) => {
    e.stopPropagation()
    // Atualização otimista + reordenação imediata conforme critério ativo
    setProducoes((prev) =>
      sortProducoes(
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                liked_by_me: !item.liked_by_me,
                likes: Math.max(0, (item.likes || 0) + (item.liked_by_me ? -1 : 1)),
              }
            : item,
        ),
        orderBy,
      ),
    )
    try {
      const res = await api.post(`api/production/${id}/like/`)
      setProducoes((prev) =>
        sortProducoes(
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  liked_by_me: res.data.liked,
                  likes: res.data.likes_count,
                }
              : item,
          ),
          orderBy,
        ),
      )
      if (totalPages > 1 && (orderBy === "populares" || orderBy === "salvas")) {
        fetchFeed({ silent: true })
      }
    } catch {
      fetchFeed()
    }
  }

  const handleToggleFavorite = async (e, id) => {
    e.stopPropagation()
    const target = producoes.find((p) => p.id === id)
    const wasFav = Boolean(target?.favorited_by_me)

    setProducoes((prev) =>
      sortProducoes(
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                favorited_by_me: !wasFav,
                favorites_count: Math.max(
                  0,
                  (item.favorites_count || 0) + (wasFav ? -1 : 1),
                ),
              }
            : item,
        ),
        orderBy,
      ),
    )
    setFavoritesTotal((prev) => Math.max(0, prev + (wasFav ? -1 : 1)))

    try {
      const res = await api.post(`api/production/${id}/favorite/`)
      if (onlyFavorites && !res.data.favorited) {
        setProducoes((prev) => prev.filter((item) => item.id !== id))
        setTotalCount((c) => Math.max(0, c - 1))
      } else {
        setProducoes((prev) =>
          sortProducoes(
            prev.map((item) =>
              item.id === id
                ? {
                    ...item,
                    favorited_by_me: res.data.favorited,
                    favorites_count: res.data.favorites_count,
                  }
                : item,
            ),
            orderBy,
          ),
        )
        if (totalPages > 1 && (orderBy === "populares" || orderBy === "salvas")) {
          fetchFeed({ silent: true })
        }
      }
    } catch {
      fetchFeed()
    }
  }

  const handleAdaptProduction = async (e, item) => {
    e.stopPropagation()
    setAdaptingId(item.id)
    try {
      const res = await api.post(`api/production/${item.id}/duplicate/`)
      Alert.toast(
        "Prática adaptada! Abrindo rascunho para sua turma...",
        "success",
      )
      navigate(`/dashboard/editar-producao/${res.data.id}`)
    } catch {
      Alert.erro(
        "Erro ao adaptar",
        "Não foi possível criar uma cópia desta prática no momento.",
      )
    } finally {
      setAdaptingId(null)
    }
  }

  return (
    <div className="w-full flex flex-col overflow-x-hidden min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] transition-colors duration-200 pb-16">
      {/* 1. BANNER EDITORIAL VERDE FLORESTA */}
      <div className="w-full bg-[#263C36] dark:bg-[#182622] text-[#F3EFE5] px-5 py-8 md:py-10 rounded-b-[20px] border-b-2 border-[#C49A65]/55 shadow-[0_6px_24px_rgba(38,60,54,0.18)] mb-6">
        <div className="max-w-[740px] w-full mx-auto text-center">
          <h1 className="font-editorial text-2xl md:text-[32px] font-medium tracking-tight mb-2.5 text-[#F3EFE5]">
            Olá, Professor(a) {headerInfo.firstName}!
          </h1>
          <p className="text-sm md:text-base text-[#D7D2C6] font-normal mb-7">
            {headerInfo.disciplina
              ? `Pronto para inovar nas aulas de ${headerInfo.disciplina}?`
              : "Explore produções validadas pela comunidade."}
          </p>

          <div className="relative w-full max-w-[640px] mx-auto">
            <input
              type="text"
              aria-label="Pesquisar produções da comunidade"
              placeholder="Pesquise por título, código BNCC (ex: EF09HI01), disciplina ou IA..."
              className="w-full bg-[#FAF7F0] dark:bg-[#141F1C] text-[#263C36] dark:text-[#F3EFE5] placeholder-[#7C8D87] rounded-full py-3.5 pl-5 pr-12 text-[15px] font-medium border border-[#C49A65]/55 shadow-[0_4px_15px_rgba(0,0,0,0.12)] outline-none focus:ring-2 focus:ring-[#C49A65]"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            {searchInput ? (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => setSearchInput("")}
                className="absolute right-4 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#7C8D87] hover:text-[#762F3D] dark:hover:text-[#D4AD7A] bg-transparent border-none cursor-pointer"
              >
                <X size={18} />
              </button>
            ) : (
              <Search
                size={20}
                className="absolute right-5 top-1/2 -translate-y-1/2 text-[#762F3D] dark:text-[#D4AD7A] pointer-events-none"
              />
            )}
          </div>
        </div>
      </div>

      {/* 2. CONTEÚDO: CENTRAL DA COMUNIDADE + 3 GADGETS LATERAIS */}
      <div className="w-full max-w-[1650px] mx-auto px-4 md:px-8 flex flex-col lg:flex-row gap-6 items-start">
        {/* ESQUERDA: Central da Comunidade */}
        <div className="flex-1 w-full min-w-0 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 shadow-[0_8px_30px_rgba(0,0,0,0.06)] p-5 md:p-7">
          {/* Cabeçalho e atalhos rápidos */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-[#C49A65]/35 dark:border-[#C49A65]/25">
            <div className="flex items-center gap-2.5">
              <BookOpen
                size={22}
                className="text-[#762F3D] dark:text-[#D4AD7A]"
              />
              <h2 className="text-lg md:text-[22px] font-extrabold text-[#263C36] dark:text-[#F3EFE5] m-0">
                Central da Comunidade
              </h2>
              <span className="bg-[#F3EFE5] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A] px-3 py-1 rounded-full text-xs font-bold">
                {totalCount}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setOnlyFavorites((v) => !v)
                  setPage(1)
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  onlyFavorites
                    ? "bg-amber-50 dark:bg-amber-900/30 border-amber-400 text-amber-700 dark:text-amber-300"
                    : "bg-[#F3EFE5] dark:bg-[#141F1C] border-[#C49A65]/40 dark:border-[#C49A65]/25 text-[#485E57] dark:text-[#C9C4B6] hover:bg-slate-100 dark:hover:bg-slate-700"
                }`}
              >
                <Bookmark
                  size={14}
                  className={onlyFavorites ? "fill-amber-500 text-amber-500" : ""}
                />
                Salvas p/ minha aula
                <span className="bg-white/80 dark:bg-slate-900/70 px-1.5 py-0.5 rounded-md text-[10px]">
                  {favoritesTotal}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowAdvancedFilters((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  showAdvancedFilters ||
                  disciplinaFilter ||
                  nivelFilter ||
                  iaFilter ||
                  bnccFilter
                    ? "bg-[#F3EFE5] dark:bg-[#223530] border-[#762F3D] text-[#762F3D] dark:text-[#D4AD7A]"
                    : "bg-[#F3EFE5] dark:bg-[#141F1C] border-[#C49A65]/40 dark:border-[#C49A65]/25 text-[#485E57] dark:text-[#C9C4B6] hover:bg-slate-100 dark:hover:bg-slate-700"
                }`}
              >
                <SlidersHorizontal size={14} /> Filtros
              </button>

              <select
                aria-label="Ordenar produções"
                value={orderBy}
                onChange={(e) => {
                  setOrderBy(e.target.value)
                  setPage(1)
                }}
                className="bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-[#3B514A] dark:text-[#EAE4D6] rounded-xl px-3 py-2 text-xs font-bold outline-none cursor-pointer"
              >
                <option value="populares">Mais curtidas</option>
                <option value="salvas">Mais salvas</option>
                <option value="recentes">Mais recentes</option>
                <option value="titulo">Ordem alfabética (A-Z)</option>
              </select>
            </div>
          </div>

          {/* Barra de filtros combinados */}
          {showAdvancedFilters && (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 bg-[#F3EFE5] dark:bg-[#141F1C]/40 p-4 rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 mb-5">
              <div>
                <label className="block text-[11px] font-bold text-[#546862] dark:text-[#B6C2BC] uppercase mb-1">
                  Disciplina
                </label>
                <select
                  value={disciplinaFilter}
                  onChange={(e) => {
                    setDisciplinaFilter(e.target.value)
                    setPage(1)
                  }}
                  className="w-full bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-lg px-3 py-2 text-xs font-semibold text-[#3B514A] dark:text-[#EAE4D6] outline-none"
                >
                  <option value="">Todas as disciplinas</option>
                  {availableFilters.disciplinas.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#546862] dark:text-[#B6C2BC] uppercase mb-1">
                  Etapa / Nível
                </label>
                <select
                  value={nivelFilter}
                  onChange={(e) => {
                    setNivelFilter(e.target.value)
                    setPage(1)
                  }}
                  className="w-full bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-lg px-3 py-2 text-xs font-semibold text-[#3B514A] dark:text-[#EAE4D6] outline-none"
                >
                  <option value="">Todos os níveis</option>
                  {availableFilters.niveis.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#546862] dark:text-[#B6C2BC] uppercase mb-1">
                  Ferramenta de IA
                </label>
                <select
                  value={iaFilter}
                  onChange={(e) => {
                    setIaFilter(e.target.value)
                    setPage(1)
                  }}
                  className="w-full bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-lg px-3 py-2 text-xs font-semibold text-[#3B514A] dark:text-[#EAE4D6] outline-none"
                >
                  <option value="">Todas as IAs</option>
                  {availableFilters.modelos_ia.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#546862] dark:text-[#B6C2BC] uppercase mb-1">
                  Código BNCC
                </label>
                <input
                  type="text"
                  placeholder="Ex: EM13LP01, EF08MA06..."
                  value={bnccFilter}
                  onChange={(e) => {
                    setBnccFilter(e.target.value)
                    setPage(1)
                  }}
                  className="w-full bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-lg px-3 py-2 text-xs font-semibold text-[#3B514A] dark:text-[#EAE4D6] outline-none"
                />
              </div>
            </div>
          )}

          {hasActiveFilters && (
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 px-1 text-xs">
              <span className="text-[#546862] dark:text-[#B6C2BC] font-medium">
                Filtros ativos — <strong>{totalCount}</strong> resultado(s)
                encontrado(s)
              </span>
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-[#762F3D] dark:text-[#D4AD7A] font-bold hover:underline bg-transparent border-none cursor-pointer flex items-center gap-1"
              >
                <X size={13} /> Limpar filtros
              </button>
            </div>
          )}

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="h-60 rounded-xl bg-[#EAE4D6] dark:bg-[#223530]/60 animate-pulse"
                />
              ))}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {producoes.length > 0 ? (
                  producoes.map((item) => (
                    <Card
                      key={item.id}
                      data={item}
                      navigate={navigate}
                      onToggleLike={handleToggleLike}
                      onToggleFavorite={handleToggleFavorite}
                      onAdapt={handleAdaptProduction}
                      isAdapting={adaptingId === item.id}
                    />
                  ))
                ) : (
                  <div className="col-span-full text-center py-14 px-4 bg-slate-50/70 dark:bg-slate-800/30 rounded-xl border border-dashed border-[#C49A65]/50 dark:border-[#C49A65]/30">
                    <Sparkles
                      size={32}
                      className="mx-auto text-slate-400 mb-3"
                    />
                    <p className="font-bold text-[#3B514A] dark:text-[#EAE4D6] text-base mb-1">
                      {onlyFavorites
                        ? "Você ainda não salvou nenhuma prática."
                        : "Nenhuma produção encontrada com esses filtros."}
                    </p>
                    <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mb-4">
                      {onlyFavorites
                        ? "Clique no ícone de marcador nos cards da comunidade para salvar ideias para suas aulas."
                        : "Tente ajustar sua busca ou limpar os filtros ativos."}
                    </p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={clearAllFilters}
                        className="px-4 py-2 rounded-lg bg-[#762F3D] text-white text-xs font-bold border-none cursor-pointer hover:bg-[#5E232F]"
                      >
                        Ver todo o acervo
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Paginação real */}
              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 mt-7 pt-5 border-t border-[#C49A65]/35 dark:border-[#C49A65]/25">
                  <span className="text-xs font-semibold text-[#546862] dark:text-[#B6C2BC]">
                    Página <strong>{page}</strong> de{" "}
                    <strong>{totalPages}</strong> ({totalCount} práticas)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => {
                        setPage((p) => Math.max(1, p - 1))
                        window.scrollTo({ top: 0, behavior: "smooth" })
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-white dark:bg-slate-800 text-[#3B514A] dark:text-[#EAE4D6] disabled:opacity-40 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700"
                    >
                      <ChevronLeft size={14} /> Anterior
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => {
                        setPage((p) => Math.min(totalPages, p + 1))
                        window.scrollTo({ top: 0, behavior: "smooth" })
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border border-[#C49A65]/40 dark:border-[#C49A65]/25 bg-white dark:bg-slate-800 text-[#3B514A] dark:text-[#EAE4D6] disabled:opacity-40 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700"
                    >
                      Próxima <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* DIREITA: Os 3 Gadgets */}
        <div className="w-full lg:w-[320px] xl:w-[340px] shrink-0 flex flex-col gap-4 lg:sticky lg:top-24">
          {/* 1. Botões: Meus Arquivos + Nova Prática */}
          <div className="flex gap-3 w-full">
            <button
              onClick={() => navigate("/dashboard/minhas-producoes")}
              className="flex-1 flex items-center justify-center gap-2 bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-[#3B514A] dark:text-[#EAE4D6] hover:bg-[#F3EFE5] dark:hover:bg-[#223530] px-4 py-3 rounded-xl font-bold text-sm transition-all shadow-sm cursor-pointer"
            >
              <FolderOpen size={16} /> Meus Arquivos
            </button>
            <button
              onClick={() => navigate("/dashboard/catalogar")}
              className="flex-1 flex items-center justify-center gap-2 bg-[#762F3D] hover:bg-[#5E232F] text-white px-4 py-3 rounded-xl font-bold text-sm transition-all shadow-md shadow-[#762F3D]/15 hover:-translate-y-0.5 cursor-pointer border-none"
            >
              <Plus size={18} /> Nova Prática
            </button>
          </div>

          {/* 2. Card: Sua Jornada (XP) com progresso real */}
          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-5 shadow-[0_8px_30px_rgba(0,0,0,0.04)]">
            <div className="flex justify-between items-start mb-4">
              <div className="flex items-center gap-3">
                <div className="bg-amber-100 dark:bg-amber-900/40 p-2.5 rounded-xl text-amber-600 dark:text-amber-400">
                  <Trophy size={20} />
                </div>
                <div>
                  <p className="text-[11px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-wider m-0">
                    Sua Jornada
                  </p>
                  <h3 className="font-extrabold text-[#263C36] dark:text-[#F3EFE5] text-base leading-tight mt-0.5 m-0">
                    {headerInfo.nivel}
                  </h3>
                </div>
              </div>
              <span className="bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#D7D2C6] px-2.5 py-1 rounded-md text-xs font-extrabold border border-[#C49A65]/40 dark:border-[#C49A65]/25">
                {headerInfo.pontos} XP
              </span>
            </div>

            <div className="w-full bg-[#EAE4D6] dark:bg-[#223530] rounded-full h-2.5 mb-2 mt-4 overflow-hidden">
              <div
                className="bg-amber-500 h-2.5 rounded-full transition-all duration-500"
                style={{ width: `${headerInfo.progressoPct}%` }}
              />
            </div>
            <p className="text-[11px] text-[#546862] dark:text-[#B6C2BC] font-medium text-right m-0">
              {headerInfo.progressoLabel} • Continue colaborando!
            </p>
          </div>

          {/* 3. Card: Duplo-Cego */}
          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-5 shadow-[0_8px_30px_rgba(0,0,0,0.04)]">
            <div className="flex items-center gap-3 mb-3">
              <div className="bg-indigo-100 dark:bg-indigo-900/40 p-2.5 rounded-xl text-indigo-600 dark:text-indigo-400">
                <Scale size={18} />
              </div>
              <h3 className="font-extrabold text-[#263C36] dark:text-[#F3EFE5] text-base m-0">
                Duplo-Cego
              </h3>
            </div>
            <p className="text-xs text-[#546862] dark:text-[#B6C2BC] leading-relaxed mb-4">
              A comunidade precisa de você! Existem práticas de{" "}
              <strong>{headerInfo.disciplina || "Geral"}</strong> aguardando
              validação por pares.
            </p>
            <button
              onClick={() => navigate("/dashboard/revisao")}
              className="w-full flex items-center justify-between bg-slate-50 hover:bg-[#EAE4D6] dark:bg-[#223530] dark:hover:bg-slate-700 text-[#3B514A] dark:text-[#EAE4D6] border border-[#C49A65]/40 dark:border-[#C49A65]/25 px-4 py-2.5 rounded-xl text-sm font-bold transition-colors cursor-pointer"
            >
              Revisar Práticas{" "}
              <ArrowRight size={16} className="text-slate-400" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

const Card = ({
  data,
  navigate,
  onToggleLike,
  onToggleFavorite,
  onAdapt,
  isAdapting,
}) => {
  const isAnonymous = data.autor === "Professor(a) Anônimo(a)"

  return (
    <div
      onClick={() => navigate(`/dashboard/producao/${data.id}`)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          navigate(`/dashboard/producao/${data.id}`)
        }
      }}
      className="group bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 shadow-[0_2px_8px_rgba(0,0,0,0.05)] hover:shadow-[0_12px_20px_rgba(0,0,0,0.1)] hover:-translate-y-1 hover:border-[#762F3D] dark:hover:border-[#D4AD7A] flex flex-col transition-all duration-300 cursor-pointer h-full p-5 focus-visible:outline-2 focus-visible:outline-[#762F3D]"
    >
      <div className="flex justify-between items-center mb-3 gap-2">
        <span className="bg-[#EAE4D6] dark:bg-[#223530] text-[#263C36] dark:text-[#F3EFE5] px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider truncate">
          {data.disciplina}
        </span>
        <div className="flex items-center gap-1 bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 text-[#546862] dark:text-[#B6C2BC] px-2 py-1 rounded-md text-[10px] font-semibold border border-[#C49A65]/40 dark:border-[#C49A65]/25 whitespace-nowrap">
          <Bot size={14} /> {data.modelo_ia}
        </div>
      </div>

      <div className="flex-1 mb-4">
        <h3 className="text-[#263C36] dark:text-[#F3EFE5] font-bold text-[17px] mb-1.5 leading-snug break-words">
          {data.titulo}
        </h3>

        {data.autor && (
          <div
            className={`flex items-center gap-1 text-xs font-semibold mb-2 ${isAnonymous ? "text-amber-600 dark:text-amber-400" : "text-[#546862] dark:text-[#B6C2BC]"}`}
          >
            <User size={12} /> {data.autor}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
          {data.nivel && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#F3EFE5] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A]">
              {data.nivel}
            </span>
          )}
          {data.producao_base && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                if (data.producao_base?.id) {
                  navigate(`/dashboard/producao/${data.producao_base.id}`)
                }
              }}
              title={`Abrir prática original: ${data.producao_base.titulo || "Releitura"}`}
              className="inline-flex items-center gap-1 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded text-[10px] font-bold border border-dashed border-indigo-400 dark:border-indigo-500 max-w-full transition-colors"
            >
              <LinkIcon size={11} className="shrink-0" />
              <span className="truncate">
                {data.producao_base.titulo
                  ? `Inspirada em: ${data.producao_base.titulo}`
                  : "Releitura"}
              </span>
            </button>
          )}
        </div>

        <p className="text-[13px] text-[#546862] dark:text-[#B6C2BC] leading-relaxed line-clamp-3 m-0">
          {data.resumo}
        </p>
      </div>

      {/* Rodapé com Curtir, Salvar e Adaptar */}
      <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#C49A65]/35 dark:border-[#C49A65]/25">
        <div className="flex items-center gap-1.5 text-[#546862] dark:text-[#B6C2BC] min-w-0">
          <Tag size={14} className="text-slate-400 shrink-0" />
          <span className="text-[11px] font-semibold text-[#3B514A] dark:text-[#D7D2C6] truncate">
            {data.categoria || "Geral"}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label={data.liked_by_me ? "Descurtir prática" : "Curtir prática"}
            onClick={(e) => onToggleLike(e, data.id)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
              data.liked_by_me
                ? "bg-rose-50 dark:bg-rose-900/30 border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400"
                : "bg-transparent border-transparent text-[#546862] dark:text-[#B6C2BC] hover:bg-[#EAE4D6] dark:hover:bg-[#223530]"
            }`}
          >
            <Heart
              size={14}
              className={data.liked_by_me ? "fill-rose-500 text-rose-500" : ""}
            />
            <span>{data.likes || 0}</span>
          </button>

          <button
            type="button"
            aria-label={
              data.favorited_by_me
                ? "Remover das práticas salvas"
                : "Salvar para minha aula"
            }
            title={
              data.favorited_by_me
                ? "Salva para minha aula"
                : "Salvar para minha aula"
            }
            onClick={(e) => onToggleFavorite(e, data.id)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
              data.favorited_by_me
                ? "bg-amber-50 dark:bg-amber-900/30 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400"
                : "bg-transparent border-transparent text-[#546862] dark:text-[#B6C2BC] hover:bg-[#EAE4D6] dark:hover:bg-[#223530]"
            }`}
          >
            <Bookmark
              size={14}
              className={
                data.favorited_by_me ? "fill-amber-500 text-amber-500" : ""
              }
            />
            <span>{data.favorites_count || 0}</span>
          </button>

          <button
            type="button"
            disabled={isAdapting}
            aria-label="Adaptar prática para minha turma"
            title="Adaptar para minha turma (cria rascunho)"
            onClick={(e) => onAdapt(e, data)}
            className="p-1.5 rounded-lg bg-transparent border border-transparent text-[#546862] dark:text-[#B6C2BC] hover:bg-[#EAE4D6] dark:hover:bg-[#263C36] hover:text-[#762F3D] dark:hover:text-[#D4AD7A] transition-colors cursor-pointer disabled:opacity-50"
          >
            <Copy size={14} />
          </button>

          <CheckCircle2
            size={16}
            title="Prática validada pela comunidade"
            className="text-emerald-600 dark:text-emerald-400 ml-0.5"
          />
        </div>
      </div>
    </div>
  )
}

export default MainContent
