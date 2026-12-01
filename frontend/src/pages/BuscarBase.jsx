import React, { useState, useEffect } from "react"
import { useNavigate } from "react-router-dom"
import api from "../services/api"
import Swal from "sweetalert2"
import {
  ArrowLeft, Search, GitMerge, Bot, Heart, Bookmark,
  Eye, X, Loader2, Tag, Sparkles, BookOpen, Filter,
} from "lucide-react"

const BuscarBase = () => {
  const navigate = useNavigate()
  const [busca, setBusca] = useState("")
  const [disciplina, setDisciplina] = useState("")
  const [nivel, setNivel] = useState("")
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [order, setOrder] = useState("populares")

  const [resultados, setResultados] = useState([])
  const [filterOptions, setFilterOptions] = useState({ disciplinas: [], niveis: [] })
  const [totalCount, setTotalCount] = useState(0)
  const [loading, setLoading] = useState(true)

  // Modal de pré-visualização
  const [previewItem, setPreviewItem] = useState(null)
  const [loadingPreview, setLoadingPreview] = useState(false)

  useEffect(() => {
    let active = true
    const delay = setTimeout(async () => {
      setLoading(true)
      try {
        const params = new URLSearchParams()
        params.set("paginated", "1")
        params.set("page_size", "24")
        params.set("order", order)
        if (busca.trim()) params.set("q", busca.trim())
        if (disciplina) params.set("disciplina", disciplina)
        if (nivel) params.set("nivel", nivel)
        if (onlyFavorites) params.set("only_favorites", "1")

        const response = await api.get(`api/public/feed/?${params.toString()}`)
        if (!active) return

        const data = response.data
        if (Array.isArray(data)) {
          setResultados(data)
          setTotalCount(data.length)
        } else {
          setResultados(data.results || [])
          setTotalCount(data.count ?? (data.results || []).length)
          if (data.filters) {
            setFilterOptions({
              disciplinas: data.filters.disciplinas || [],
              niveis: data.filters.niveis || [],
            })
          }
        }
      } catch (error) {
        console.error("Erro ao buscar práticas base:", error)
      } finally {
        if (active) setLoading(false)
      }
    }, busca.trim() ? 350 : 0)

    return () => {
      active = false
      clearTimeout(delay)
    }
  }, [busca, disciplina, nivel, onlyFavorites, order])

  const handleOpenPreview = async (prod) => {
    setPreviewItem({ ...prod, _partial: true })
    setLoadingPreview(true)
    try {
      const res = await api.get(`api/production/${prod.id}/`)
      setPreviewItem(res.data)
    } catch {
      // mantém dados parciais do card
    } finally {
      setLoadingPreview(false)
    }
  }

  const handleSelect = (prod) => {
    Swal.fire({
      title: "Usar como base para Releitura?",
      text: `Você vai criar uma nova prática inspirada em "${prod.titulo}".`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Sim, usar esta",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#1565C0",
    }).then((result) => {
      if (result.isConfirmed) {
        setPreviewItem(null)
        navigate("/dashboard/catalogar/manual", {
          state: { baseData: prod },
        })
      }
    })
  }

  const clearFilters = () => {
    setBusca("")
    setDisciplina("")
    setNivel("")
    setOnlyFavorites(false)
    setOrder("populares")
  }

  const hasActiveFilter = Boolean(busca.trim() || disciplina || nivel || onlyFavorites)

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4 sm:p-6 md:p-8 pb-20 transition-colors duration-200">
      <div className="w-full max-w-5xl mx-auto">
        {/* Voltar */}
        <div className="mb-6">
          <button
            type="button"
            onClick={() => navigate("/dashboard/catalogar")}
            className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400 hover:text-[#1565C0] dark:hover:text-blue-400 font-bold text-sm transition-colors"
          >
            <ArrowLeft size={17} /> Voltar aos Métodos
          </button>
        </div>

        {/* Título */}
        <div className="mb-8">
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight mb-2">
            Escolher Prática Base para Releitura
          </h2>
          <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 leading-relaxed">
            Explore o acervo validado pela comunidade, pré-visualize o conteúdo e selecione a prática que vai adaptar para a sua turma.
          </p>
        </div>

        {/* Barra de Busca e Filtros */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm mb-6 space-y-3.5">
          <div className="relative group">
            <Search
              size={19}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#1565C0] dark:group-focus-within:text-blue-400 transition-colors"
            />
            <input
              type="text"
              placeholder="Buscar por título, disciplina, código BNCC, metodologia ou modelo de IA..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-11 pr-24 py-3 text-sm font-medium focus:border-[#1565C0] dark:focus:border-blue-500 outline-none transition-all dark:text-white placeholder-slate-400"
            />
            {loading && (
              <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-xs font-bold text-[#1565C0] dark:text-blue-400">
                <Loader2 size={14} className="animate-spin" /> Buscando
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 mr-1">
              <Filter size={13} /> Filtros:
            </div>

            <select
              value={disciplina}
              onChange={(e) => setDisciplina(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none focus:border-[#1565C0]"
            >
              <option value="">Todas as disciplinas</option>
              {filterOptions.disciplinas.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>

            <select
              value={nivel}
              onChange={(e) => setNivel(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none focus:border-[#1565C0]"
            >
              <option value="">Todos os níveis</option>
              {filterOptions.niveis.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>

            <select
              value={order}
              onChange={(e) => setOrder(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none focus:border-[#1565C0]"
            >
              <option value="populares">Mais curtidas</option>
              <option value="recentes">Mais recentes</option>
              <option value="titulo">Ordem alfabética</option>
            </select>

            <button
              type="button"
              onClick={() => setOnlyFavorites((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
                onlyFavorites
                  ? "bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700"
                  : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-amber-300"
              }`}
            >
              <Bookmark size={13} className={onlyFavorites ? "fill-current" : ""} /> Apenas minhas salvas
            </button>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs font-bold text-slate-500 hover:text-red-500 px-2 py-1 transition-colors"
              >
                Limpar
              </button>
            )}

            <span className="ml-auto text-xs font-bold text-slate-400">
              {totalCount} prática{totalCount === 1 ? "" : "s"} disponíve{totalCount === 1 ? "l" : "is"}
            </span>
          </div>
        </div>

        {/* Lista de Resultados */}
        {loading && resultados.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center text-slate-400">
            <Loader2 size={28} className="animate-spin text-[#1565C0] mb-3" />
            <p className="text-sm font-bold">Carregando práticas da comunidade...</p>
          </div>
        ) : resultados.length === 0 ? (
          <div className="text-center py-14 bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400">
            <BookOpen size={34} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
            <p className="font-extrabold text-base text-slate-700 dark:text-slate-200 mb-1">
              {onlyFavorites ? "Você ainda não salvou práticas compatíveis com este filtro." : "Nenhuma prática encontrada."}
            </p>
            <p className="text-xs mb-4">Tente ajustar os filtros ou usar outros termos de busca.</p>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={clearFilters}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200"
              >
                Ver todo o acervo
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {resultados.map((prod) => (
              <div
                key={prod.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 p-5 rounded-2xl flex flex-col justify-between gap-4 shadow-sm hover:shadow-md transition-all"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-2.5">
                    <span className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider">
                      {prod.disciplina}
                    </span>
                    {prod.modelo_ia && (
                      <span className="inline-flex items-center gap-1 bg-blue-50 dark:bg-blue-900/30 text-[#1565C0] dark:text-blue-300 px-2.5 py-0.5 rounded-md text-[10px] font-bold border border-blue-100 dark:border-blue-800/60">
                        <Bot size={11} /> {prod.modelo_ia}
                      </span>
                    )}
                    {prod.favorited_by_me && (
                      <span className="inline-flex items-center gap-1 bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 px-2 py-0.5 rounded-md text-[10px] font-bold">
                        <Bookmark size={10} className="fill-current" /> Salva
                      </span>
                    )}
                    <span className="ml-auto inline-flex items-center gap-1 text-xs font-bold text-slate-400">
                      <Heart size={12} className={prod.liked_by_me ? "text-rose-500 fill-rose-500" : ""} /> {prod.likes ?? 0}
                    </span>
                  </div>

                  <h4 className="text-base font-extrabold text-slate-900 dark:text-white mb-1.5 leading-snug line-clamp-2">
                    {prod.titulo}
                  </h4>

                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-3 mb-3">
                    {prod.resumo || "Clique em Pré-visualizar para ler os detalhes pedagógicos desta prática."}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-400">
                    <span>{prod.nivel}</span>
                    {prod.categoria && (
                      <>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1"><Tag size={11} /> {prod.categoria}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleOpenPreview(prod)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors"
                  >
                    <Eye size={14} /> Pré-visualizar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelect(prod)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#1565C0] hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-colors"
                  >
                    <GitMerge size={14} /> Usar como base
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal de Pré-visualização */}
      {previewItem && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 w-full max-w-2xl rounded-2xl shadow-2xl p-6 sm:p-7 relative border border-slate-200 dark:border-slate-800 max-h-[88vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewItem(null)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors"
            >
              <X size={20} />
            </button>

            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className="px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                {previewItem.disciplina}
              </span>
              {previewItem.nivel && (
                <span className="px-2.5 py-1 rounded-md text-[10px] font-bold bg-blue-50 dark:bg-blue-900/30 text-[#1565C0] dark:text-blue-300">
                  {previewItem.nivel}
                </span>
              )}
              {previewItem.modelo_ia && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300">
                  <Sparkles size={11} /> {previewItem.modelo_ia}
                </span>
              )}
            </div>

            <h3 className="text-xl font-black text-slate-900 dark:text-white mb-4 pr-8">
              {previewItem.titulo}
            </h3>

            {loadingPreview ? (
              <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-400 font-bold">
                <Loader2 size={18} className="animate-spin text-[#1565C0]" /> Carregando detalhes completos...
              </div>
            ) : (
              <div className="space-y-4 text-sm text-slate-600 dark:text-slate-300">
                {previewItem.metodologia && (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-1">Metodologia</p>
                    <p className="font-semibold text-slate-800 dark:text-slate-100 m-0">{previewItem.metodologia}</p>
                  </div>
                )}
                {previewItem.bncc && (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-1">Alinhamento BNCC</p>
                    <p className="whitespace-pre-line m-0">{previewItem.bncc}</p>
                  </div>
                )}
                {(previewItem.experiencia || previewItem.resumo) && (
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-1">Relato da Experiência</p>
                    <p className="whitespace-pre-line leading-relaxed m-0">
                      {previewItem.experiencia || previewItem.resumo}
                    </p>
                  </div>
                )}
                {previewItem.resultados && (
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-1">Resultados Observados</p>
                    <p className="whitespace-pre-line leading-relaxed m-0">{previewItem.resultados}</p>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row justify-end gap-2.5 mt-6 pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="px-4 py-2.5 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => handleSelect(previewItem)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#1565C0] hover:bg-blue-700 text-white text-sm font-bold shadow-sm transition-colors"
              >
                <GitMerge size={16} /> Usar esta prática como base
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default BuscarBase
