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
      confirmButtonColor: "#762F3D",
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
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] p-4 sm:p-6 md:p-8 pb-20 transition-colors duration-200">
      <div className="w-full max-w-5xl mx-auto">
        {/* Voltar */}
        <div className="mb-6">
          <button
            type="button"
            onClick={() => navigate("/dashboard/catalogar")}
            className="inline-flex items-center gap-2 text-[#546862] dark:text-[#B6C2BC] hover:text-[#762F3D] dark:hover:text-[#D4AD7A] font-bold text-sm transition-colors"
          >
            <ArrowLeft size={17} /> Voltar aos Métodos
          </button>
        </div>

        {/* Título */}
        <div className="mb-8">
          <h2 className="text-2xl sm:text-3xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight mb-2">
            Escolher Prática Base para Releitura
          </h2>
          <p className="text-sm sm:text-base text-[#546862] dark:text-[#B6C2BC] leading-relaxed">
            Explore o acervo validado pela comunidade, pré-visualize o conteúdo e selecione a prática que vai adaptar para a sua turma.
          </p>
        </div>

        {/* Barra de Busca e Filtros */}
        <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4 sm:p-5 shadow-sm mb-6 space-y-3.5">
          <div className="relative group">
            <Search
              size={19}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#762F3D] dark:group-focus-within:text-blue-400 transition-colors"
            />
            <input
              type="text"
              placeholder="Buscar por título, disciplina, código BNCC, metodologia ou modelo de IA..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="w-full bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-xl pl-11 pr-24 py-3 text-sm font-medium focus:border-[#762F3D] dark:focus:border-[#D4AD7A] outline-none transition-all dark:text-white placeholder-slate-400"
            />
            {loading && (
              <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-xs font-bold text-[#762F3D] dark:text-[#D4AD7A]">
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
              className="px-3 py-2 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-xs font-bold text-[#3B514A] dark:text-[#EAE4D6] outline-none focus:border-[#762F3D]"
            >
              <option value="">Todas as disciplinas</option>
              {filterOptions.disciplinas.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>

            <select
              value={nivel}
              onChange={(e) => setNivel(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-xs font-bold text-[#3B514A] dark:text-[#EAE4D6] outline-none focus:border-[#762F3D]"
            >
              <option value="">Todos os níveis</option>
              {filterOptions.niveis.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>

            <select
              value={order}
              onChange={(e) => setOrder(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-xs font-bold text-[#3B514A] dark:text-[#EAE4D6] outline-none focus:border-[#762F3D]"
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
                  : "bg-[#F3EFE5] dark:bg-[#141F1C] text-[#485E57] dark:text-[#C9C4B6] border-[#C49A65]/35 dark:border-[#C49A65]/25 hover:border-amber-300"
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
            <Loader2 size={28} className="animate-spin text-[#762F3D] mb-3" />
            <p className="text-sm font-bold">Carregando práticas da comunidade...</p>
          </div>
        ) : resultados.length === 0 ? (
          <div className="text-center py-14 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-dashed border-[#C49A65]/50 dark:border-[#C49A65]/30 text-[#546862] dark:text-[#B6C2BC]">
            <BookOpen size={34} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
            <p className="font-extrabold text-base text-[#3B514A] dark:text-[#EAE4D6] mb-1">
              {onlyFavorites ? "Você ainda não salvou práticas compatíveis com este filtro." : "Nenhuma prática encontrada."}
            </p>
            <p className="text-xs mb-4">Tente ajustar os filtros ou usar outros termos de busca.</p>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={clearFilters}
                className="px-4 py-2 rounded-xl bg-[#EAE4D6] dark:bg-[#223530] text-xs font-bold text-[#3B514A] dark:text-[#EAE4D6] hover:bg-slate-200"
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
                className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 hover:border-blue-300 dark:hover:border-blue-700 p-5 rounded-2xl flex flex-col justify-between gap-4 shadow-sm hover:shadow-md transition-all"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-2.5">
                    <span className="bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#D7D2C6] px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider">
                      {prod.disciplina}
                    </span>
                    {prod.modelo_ia && (
                      <span className="inline-flex items-center gap-1 bg-[#F3EFE5] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A] px-2.5 py-0.5 rounded-md text-[10px] font-bold border border-blue-100 dark:border-blue-800/60">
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

                  <h4 className="text-base font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-1.5 leading-snug line-clamp-2">
                    {prod.titulo}
                  </h4>

                  <p className="text-xs text-[#546862] dark:text-[#B6C2BC] leading-relaxed line-clamp-3 mb-3">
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

                <div className="flex items-center gap-2 pt-3 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20">
                  <button
                    type="button"
                    onClick={() => handleOpenPreview(prod)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-50 hover:bg-[#EAE4D6] dark:bg-[#223530] dark:hover:bg-slate-700 border border-[#C49A65]/40 dark:border-[#C49A65]/25 text-[#3B514A] dark:text-[#EAE4D6] text-xs font-bold transition-colors"
                  >
                    <Eye size={14} /> Pré-visualizar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelect(prod)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#762F3D] hover:bg-[#5E232F] text-white text-xs font-bold shadow-sm transition-colors"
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
            className="bg-[#FAF7F0] dark:bg-[#1B2A26] w-full max-w-2xl rounded-2xl shadow-2xl p-6 sm:p-7 relative border border-[#C49A65]/35 dark:border-[#C49A65]/25 max-h-[88vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewItem(null)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:bg-[#EAE4D6] dark:hover:bg-[#223530] rounded-full transition-colors"
            >
              <X size={20} />
            </button>

            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className="px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#D7D2C6]">
                {previewItem.disciplina}
              </span>
              {previewItem.nivel && (
                <span className="px-2.5 py-1 rounded-md text-[10px] font-bold bg-[#F3EFE5] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A]">
                  {previewItem.nivel}
                </span>
              )}
              {previewItem.modelo_ia && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300">
                  <Sparkles size={11} /> {previewItem.modelo_ia}
                </span>
              )}
            </div>

            <h3 className="text-xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-4 pr-8">
              {previewItem.titulo}
            </h3>

            {loadingPreview ? (
              <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-400 font-bold">
                <Loader2 size={18} className="animate-spin text-[#762F3D]" /> Carregando detalhes completos...
              </div>
            ) : (
              <div className="space-y-4 text-sm text-[#485E57] dark:text-[#C9C4B6]">
                {previewItem.metodologia && (
                  <div className="p-3.5 rounded-xl bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border border-[#C49A65]/35 dark:border-[#C49A65]/25">
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-1">Metodologia</p>
                    <p className="font-semibold text-[#263C36] dark:text-[#F3EFE5] m-0">{previewItem.metodologia}</p>
                  </div>
                )}
                {previewItem.bncc && (
                  <div className="p-3.5 rounded-xl bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border border-[#C49A65]/35 dark:border-[#C49A65]/25">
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

            <div className="flex flex-col sm:flex-row justify-end gap-2.5 mt-6 pt-4 border-t border-[#C49A65]/35 dark:border-[#C49A65]/25">
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="px-4 py-2.5 rounded-xl text-sm font-bold text-[#485E57] dark:text-[#C9C4B6] hover:bg-[#EAE4D6] dark:hover:bg-[#223530]"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => handleSelect(previewItem)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#762F3D] hover:bg-[#5E232F] text-white text-sm font-bold shadow-sm transition-colors"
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
