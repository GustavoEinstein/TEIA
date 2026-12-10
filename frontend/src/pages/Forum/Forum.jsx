import React, { useState, useEffect, useMemo, useCallback } from "react"
import { Link } from "react-router-dom"
import api from "../../services/api"
import Swal from "sweetalert2"
import { Alert } from "../../utils/alerts"
import {
  MessageSquare, PlusCircle, Paperclip, CheckCircle, Filter,
  Search, ChevronDown, Loader2, MessagesSquare, Link2, X,
  ArrowUpDown,
} from "lucide-react"

const CATEGORIAS_DISPONIVEIS = [
  "Todas",
  "Dúvida BNCC",
  "Metodologia",
  "Uso de IA",
  "Sugestão",
  "Geral",
]

function formatAuthorLabel(autor) {
  if (!autor) return "Docente da Comunidade"
  if (autor.toLowerCase().includes("anonimizado")) return autor
  return `Prof. ${autor}`
}

export default function Forum() {
  const [topicos, setTopicos] = useState([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const [filtroCategoria, setFiltroCategoria] = useState("Todas")
  const [filtroStatus, setFiltroStatus] = useState("todos")
  const [ordenacao, setOrdenacao] = useState("recentes")
  const [busca, setBusca] = useState("")

  const [titulo, setTitulo] = useState("")
  const [conteudo, setConteudo] = useState("")
  const [categoria, setCategoria] = useState("Geral")
  const [arquivo, setArquivo] = useState(null)

  const [buscaBase, setBuscaBase] = useState("")
  const [resultadosBase, setResultadosBase] = useState([])
  const [loadingBusca, setLoadingBusca] = useState(false)
  const [producaoSelecionada, setProducaoSelecionada] = useState(null)

  const carregarTopicos = useCallback(async () => {
    try {
      const response = await api.get("api/forum/topicos/")
      setTopicos(Array.isArray(response.data) ? response.data : [])
    } catch (error) {
      console.error("Erro ao buscar tópicos", error)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    carregarTopicos()
  }, [carregarTopicos])

  useEffect(() => {
    const termo = buscaBase.trim()
    if (!termo) {
      setResultadosBase([])
      setLoadingBusca(false)
      return
    }
    let active = true
    setLoadingBusca(true)
    const delayBusca = setTimeout(async () => {
      try {
        const response = await api.get(`api/public/feed/?search=${encodeURIComponent(termo)}`)
        if (active) setResultadosBase(response.data.results || response.data || [])
      } catch (error) {
        console.error(error)
      } finally {
        if (active) setLoadingBusca(false)
      }
    }, 400)
    return () => {
      active = false
      clearTimeout(delayBusca)
    }
  }, [buscaBase])

  const resetModal = () => {
    setTitulo("")
    setConteudo("")
    setCategoria("Geral")
    setArquivo(null)
    setBuscaBase("")
    setResultadosBase([])
    setProducaoSelecionada(null)
  }

  const handleCriarTopico = async (e) => {
    e.preventDefault()
    if (submitting) return

    if (!titulo.trim() || !conteudo.trim()) {
      Alert.erro("Campos obrigatórios", "Preencha o título e o conteúdo do tópico.")
      return
    }

    setSubmitting(true)
    const formData = new FormData()
    formData.append("titulo", titulo.trim())
    formData.append("conteudo", conteudo.trim())
    formData.append("categoria", categoria)

    if (arquivo) formData.append("arquivo", arquivo)
    if (producaoSelecionada) formData.append("producao_base_id", producaoSelecionada.id)

    try {
      await api.post("api/forum/topicos/", formData)
      window.dispatchEvent(new Event("perfilAtualizado"))
      setShowModal(false)
      resetModal()
      carregarTopicos()
      Alert.toast("Tópico publicado com sucesso!", "success")
    } catch (error) {
      const msg = error.response?.data?.erro || "Ocorreu um problema ao criar o tópico."
      Swal.fire("Erro!", msg, "error")
    } finally {
      setSubmitting(false)
    }
  }

  const calcularTempoAtras = (dataString) => {
    if (!dataString) return ""
    try {
      const [data, hora] = dataString.split(" ")
      const [dia, mes, ano] = data.split("/")
      const [h, m] = hora.split(":")
      const dataObj = new Date(ano, mes - 1, dia, h, m)
      const diffSegundos = Math.floor((new Date() - dataObj) / 1000)
      if (diffSegundos < 60) return "agora mesmo"
      if (diffSegundos < 3600) return `há ${Math.floor(diffSegundos / 60)} min`
      if (diffSegundos < 86400) return `há ${Math.floor(diffSegundos / 3600)}h`
      if (diffSegundos < 604800) return `há ${Math.floor(diffSegundos / 86400)} dias`
      return dataString
    } catch {
      return dataString
    }
  }

  const getCategoriaClass = (cat) => {
    switch (cat) {
      case "Dúvida BNCC": return "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400 border-[#C49A65]/45 dark:border-[#C49A65]/30"
      case "Metodologia": return "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400 border-amber-200 dark:border-amber-800"
      case "Uso de IA": return "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-400 border-purple-200 dark:border-purple-800"
      case "Sugestão": return "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800"
      default: return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-[#C49A65]/40 dark:border-[#C49A65]/25"
    }
  }

  const topicosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    const filtered = topicos.filter((t) => {
      if (filtroCategoria !== "Todas" && t.categoria !== filtroCategoria) return false
      if (filtroStatus === "abertos" && t.resolvido) return false
      if (filtroStatus === "resolvidos" && !t.resolvido) return false
      if (filtroStatus === "sem_resposta" && (t.resolvido || (t.total_comentarios || 0) > 0)) return false
      if (!q) return true
      return (
        (t.titulo || "").toLowerCase().includes(q) ||
        (t.autor || "").toLowerCase().includes(q)
      )
    })

    if (ordenacao === "comentados") {
      return [...filtered].sort((a, b) => (b.total_comentarios || 0) - (a.total_comentarios || 0))
    }
    return filtered
  }, [topicos, filtroCategoria, filtroStatus, ordenacao, busca])

  const inputClass =
    "w-full bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-xl px-4 py-2.5 text-sm focus:border-[#762F3D] dark:focus:border-[#D4AD7A] outline-none transition-all dark:text-white placeholder-slate-400"

  return (
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] p-4 md:p-8 transition-colors duration-200 pb-20">
      <div className="max-w-[1040px] mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
          <div>
            <h1 className="font-editorial text-2xl md:text-3xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight mb-1">
              Fórum de Discussões
            </h1>
            <p className="text-sm text-[#546862] dark:text-[#B6C2BC]">
              Debata ideias, tire dúvidas sobre BNCC e IA e colabore com outros professores.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="flex items-center gap-2 bg-[#762F3D] hover:bg-[#5E232F] text-white px-5 py-2.5 rounded-xl font-bold text-sm transition-all shadow-md shadow-[#762F3D]/15 hover:-translate-y-0.5 whitespace-nowrap"
          >
            <PlusCircle size={18} /> Novo Tópico
          </button>
        </div>

        {/* Toolbar de Busca, Categoria, Status e Ordenação */}
        <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4 mb-6 shadow-sm space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-6 relative">
              <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar discussão por título ou autor..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className={`${inputClass} pl-10`}
              />
            </div>

            <div className="md:col-span-3 relative">
              <Filter size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <select
                value={filtroCategoria}
                onChange={(e) => setFiltroCategoria(e.target.value)}
                className={`${inputClass} pl-10 pr-8 appearance-none cursor-pointer`}
              >
                {CATEGORIAS_DISPONIVEIS.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === "Todas" ? "Todas as Categorias" : cat}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>

            <div className="md:col-span-3 relative">
              <ArrowUpDown size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <select
                value={ordenacao}
                onChange={(e) => setOrdenacao(e.target.value)}
                className={`${inputClass} pl-10 pr-8 appearance-none cursor-pointer`}
              >
                <option value="recentes">Mais recentes</option>
                <option value="comentados">Mais comentados</option>
              </select>
              <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: "todos", label: "Todos" },
                { id: "abertos", label: "Abertos" },
                { id: "sem_resposta", label: "Sem resposta" },
                { id: "resolvidos", label: "Resolvidos" },
              ].map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFiltroStatus(chip.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    filtroStatus === chip.id
                      ? "bg-[#762F3D] text-white"
                      : "bg-[#EAE4D6] dark:bg-[#223530] text-[#485E57] dark:text-[#C9C4B6] hover:bg-[#DFD7C5] dark:hover:bg-[#2A403A]"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
            <span className="text-xs font-bold text-slate-400">
              {topicosFiltrados.length} tópico{topicosFiltrados.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>

        {/* Lista de Tópicos */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400">
            <Loader2 size={32} className="animate-spin mb-4 text-[#762F3D]" />
            <p className="font-bold">Carregando discussões...</p>
          </div>
        ) : topicosFiltrados.length === 0 ? (
          <div className="text-center py-20 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 flex flex-col items-center shadow-sm px-6">
            <div className="bg-[#EAE4D6] dark:bg-[#223530] p-4 rounded-full mb-4">
              <MessagesSquare size={32} className="text-slate-400" />
            </div>
            <h3 className="text-xl font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-2">
              Nenhum tópico encontrado
            </h3>
            <p className="text-sm text-[#546862] dark:text-[#B6C2BC] max-w-sm">
              Tente mudar os filtros de busca ou inicie uma nova discussão!
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {topicosFiltrados.map((topico) => (
              <Link to={`/dashboard/forum/${topico.id}`} key={topico.id} className="block group">
                <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-5 md:p-6 rounded-2xl shadow-sm hover:shadow-md hover:border-[#762F3D]/50 dark:hover:border-blue-500/50 transition-all">
                  <div className="flex items-center gap-2.5 mb-3 flex-wrap">
                    <span className={`px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider border ${getCategoriaClass(topico.categoria)}`}>
                      {topico.categoria}
                    </span>
                    {topico.resolvido && (
                      <span className="flex items-center gap-1 bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider">
                        <CheckCircle size={12} /> Resolvido
                      </span>
                    )}
                    {!topico.resolvido && (topico.total_comentarios || 0) === 0 && (
                      <span className="px-2.5 py-1 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                        Aguardando 1ª resposta
                      </span>
                    )}
                  </div>

                  <h3 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-3 group-hover:text-[#762F3D] dark:group-hover:text-[#D4AD7A] transition-colors leading-snug">
                    {topico.titulo}
                  </h3>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20/80 pt-3.5 mt-2">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 text-[#485E57] dark:text-[#C9C4B6] flex items-center justify-center text-xs font-black">
                        {topico.autor ? topico.autor.charAt(0).toUpperCase() : "P"}
                      </div>
                      <span className="text-xs font-medium text-[#546862] dark:text-[#B6C2BC]">
                        Por <strong className="text-[#3B514A] dark:text-[#D7D2C6]">{formatAuthorLabel(topico.autor)}</strong> • {calcularTempoAtras(topico.data)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#546862] dark:text-[#B6C2BC] bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 px-3 py-1.5 rounded-lg border border-[#C49A65]/40 dark:border-[#C49A65]/25 w-fit">
                      <MessageSquare size={14} /> {topico.total_comentarios} {topico.total_comentarios === 1 ? "Resposta" : "Respostas"}
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* MODAL: CRIAR TÓPICO */}
      {showModal && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[1000] flex items-center justify-center p-4"
          onClick={() => !submitting && setShowModal(false)}
        >
          <form
            onSubmit={handleCriarTopico}
            className="bg-[#FAF7F0] dark:bg-[#1B2A26] w-full max-w-2xl rounded-2xl shadow-2xl p-6 md:p-8 relative overflow-hidden flex flex-col max-h-[90vh] border border-[#C49A65]/35 dark:border-[#C49A65]/25"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              disabled={submitting}
              onClick={() => setShowModal(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:bg-[#EAE4D6] dark:hover:bg-[#223530] rounded-full transition-colors"
            >
              <X size={20} />
            </button>
            <h2 className="text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-6">Novo Tópico</h2>

            <div className="overflow-y-auto pr-1 scrollbar-thin flex-1 flex flex-col gap-5">
              <div>
                <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-2 uppercase tracking-wide">
                  Categoria
                </label>
                <select
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value)}
                  className={`${inputClass} appearance-none cursor-pointer`}
                >
                  {CATEGORIAS_DISPONIVEIS.filter((c) => c !== "Todas").map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-2 uppercase tracking-wide">
                  Título <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  required
                  placeholder="Ex: Como avaliar competências com a BNCC?"
                  className={inputClass}
                />
              </div>

              <div className="bg-[#F3EFE5] dark:bg-[#141F1C]/30 border border-dashed border-[#C49A65]/50 dark:border-[#C49A65]/30 p-4 rounded-xl">
                <label className="text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-2.5 uppercase tracking-wide flex items-center gap-2">
                  <Link2 size={15} className="text-[#762F3D] dark:text-[#D4AD7A]" /> Vincular Prática Base (Opcional)
                </label>

                {producaoSelecionada ? (
                  <div className="flex justify-between items-center bg-[#F3EFE5] dark:bg-[#223530] border border-[#C49A65]/45 dark:border-[#C49A65]/30 p-3 rounded-xl">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#762F3D] dark:text-[#D4AD7A] mb-0.5 truncate">
                        {producaoSelecionada.titulo}
                      </div>
                      <div className="text-xs text-blue-600/70 dark:text-blue-300/70">
                        {producaoSelecionada.disciplina}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setProducaoSelecionada(null)}
                      className="text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 p-2 rounded-full transition-colors shrink-0"
                    >
                      <X size={16} />
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Busque por título ou disciplina para vincular..."
                      value={buscaBase}
                      onChange={(e) => setBuscaBase(e.target.value)}
                      className={`${inputClass} pl-10 bg-[#FAF7F0] dark:bg-[#1B2A26]`}
                    />
                    {loadingBusca && (
                      <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-[#762F3D] uppercase tracking-widest animate-pulse">
                        Buscando...
                      </span>
                    )}
                    {resultadosBase.length > 0 && buscaBase.trim() !== "" && (
                      <div className="absolute top-full left-0 w-full mt-2 bg-white dark:bg-slate-800 border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-xl shadow-xl max-h-48 overflow-y-auto z-50">
                        {resultadosBase.map((prod) => (
                          <div
                            key={prod.id}
                            onClick={() => {
                              setProducaoSelecionada(prod)
                              setBuscaBase("")
                              setResultadosBase([])
                            }}
                            className="p-3 border-b border-slate-100 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-slate-700 cursor-pointer transition-colors"
                          >
                            <div className="font-bold text-sm text-[#263C36] dark:text-[#F3EFE5] mb-0.5">{prod.titulo}</div>
                            <div className="text-xs text-[#546862] dark:text-[#B6C2BC]">{prod.disciplina}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] mb-2 uppercase tracking-wide">
                  Sua dúvida ou contexto <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={conteudo}
                  onChange={(e) => setConteudo(e.target.value)}
                  required
                  rows="5"
                  placeholder="Explique os detalhes para a comunidade..."
                  className={inputClass}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#EAE4D6] dark:bg-[#223530] border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-xl text-sm font-bold text-[#3B514A] dark:text-[#D7D2C6] hover:bg-[#DFD7C5] dark:hover:bg-[#2A403A] cursor-pointer transition-colors w-fit">
                  <Paperclip size={16} className="text-[#762F3D] dark:text-[#D4AD7A]" /> Anexar Arquivo (Opcional)
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                    onChange={(e) => setArquivo(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                {arquivo && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    {arquivo.name}
                    <button
                      type="button"
                      onClick={() => setArquivo(null)}
                      title="Remover anexo"
                      className="text-emerald-600 hover:text-red-500 ml-1"
                    >
                      <X size={14} />
                    </button>
                  </span>
                )}
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20 flex justify-end gap-3 shrink-0">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowModal(false)}
                className="px-5 py-2.5 rounded-xl font-bold text-sm text-[#485E57] dark:text-[#C9C4B6] bg-[#EAE4D6] dark:bg-[#223530] hover:bg-[#DFD7C5] dark:hover:bg-[#2A403A] transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-sm text-white bg-[#762F3D] hover:bg-[#5E232F] transition-colors shadow-md shadow-[#762F3D]/15 disabled:opacity-60"
              >
                {submitting && <Loader2 size={16} className="animate-spin" />}
                {submitting ? "Publicando..." : "Publicar Tópico"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
