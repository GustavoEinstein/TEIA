import React, { useState, useEffect, useCallback } from "react"
import { useParams, useNavigate, Link } from "react-router-dom"
import api from "../../services/api"
import { useAuth } from "../../context/AuthContext"
import { Alert } from "../../utils/alerts"
import {
  ArrowLeft, Download, CheckCircle, Trash2, Loader2, Send,
  Link2, CheckCircle2, MessageSquare, ExternalLink,
} from "lucide-react"
import Swal from "sweetalert2"
import SafeMarkdown from "../../components/SafeMarkdown"

function formatAuthorLabel(autor) {
  if (!autor) return "Docente da Comunidade"
  if (autor.toLowerCase().includes("anonimizado")) return autor
  return `Prof. ${autor}`
}

export default function TopicoDetalhe() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()

  const [topico, setTopico] = useState(null)
  const [novoComentario, setNovoComentario] = useState("")
  const [loading, setLoading] = useState(true)
  const [sendingComment, setSendingComment] = useState(false)
  const [pausarPolling, setPausarPolling] = useState(false)

  const carregarDetalhes = useCallback(async () => {
    try {
      const response = await api.get(`api/forum/topicos/${id}/`)
      setTopico(response.data)
    } catch {
      navigate("/dashboard/forum")
    } finally {
      setLoading(false)
    }
  }, [id, navigate])

  useEffect(() => {
    carregarDetalhes()
  }, [carregarDetalhes])

  // Polling inteligente: 15s, pausa se aba estiver em segundo plano ou tópico resolvido
  useEffect(() => {
    if (pausarPolling || topico?.resolvido) return undefined

    const intervalo = setInterval(() => {
      if (!document.hidden) carregarDetalhes()
    }, 15000)

    const handleVisibility = () => {
      if (!document.hidden) carregarDetalhes()
    }
    document.addEventListener("visibilitychange", handleVisibility)

    return () => {
      clearInterval(intervalo)
      document.removeEventListener("visibilitychange", handleVisibility)
    }
  }, [pausarPolling, topico?.resolvido, carregarDetalhes])

  const handleComentar = async (e) => {
    e.preventDefault()
    if (!novoComentario.trim() || sendingComment) return
    setSendingComment(true)
    try {
      await api.post(`api/forum/topicos/${id}/`, { conteudo: novoComentario.trim() })
      window.dispatchEvent(new Event("perfilAtualizado"))
      setNovoComentario("")
      await carregarDetalhes()
      Alert.toast("Comentário publicado!", "success")
    } catch (error) {
      const msg = error.response?.data?.erro || "Erro ao enviar comentário."
      Swal.fire({ icon: "error", title: "Ops...", text: msg, confirmButtonColor: "#762F3D" })
    } finally {
      setSendingComment(false)
    }
  }

  const handleResolver = async (e) => {
    e.preventDefault()
    const result = await Swal.fire({
      title: "Marcar como resolvido?",
      text: "Deseja marcar esta discussão como resolvida? Isso impedirá novos comentários.",
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#10B981",
      cancelButtonColor: "#94A3B8",
      confirmButtonText: "Sim, marcar como resolvido!",
      cancelButtonText: "Cancelar",
    })

    if (result.isConfirmed) {
      try {
        await api.put(`api/forum/topicos/${id}/`)
        carregarDetalhes()
        Alert.toast("Tópico marcado como resolvido!", "success")
      } catch {
        Swal.fire("Erro!", "Erro ao fechar o tópico.", "error")
      }
    }
  }

  const handleExcluir = async (e) => {
    e.preventDefault()
    setPausarPolling(true)

    const result = await Swal.fire({
      title: "Você tem certeza?",
      text: "Esta ação excluirá permanentemente o tópico e todos os comentários. Não é possível desfazer!",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#DC2626",
      cancelButtonColor: "#94A3B8",
      confirmButtonText: "Sim, excluir!",
      cancelButtonText: "Cancelar",
    })

    if (result.isConfirmed) {
      try {
        await api.delete(`api/forum/topicos/${id}/`)
        Alert.toast("Tópico excluído com sucesso.", "success")
        navigate("/dashboard/forum")
      } catch {
        Swal.fire("Erro!", "Erro ao excluir tópico.", "error")
        setPausarPolling(false)
      }
    } else {
      setPausarPolling(false)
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

  if (loading && !topico) {
    return (
      <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] flex flex-col items-center justify-center transition-colors duration-200">
        <Loader2 size={32} className="animate-spin text-[#762F3D] dark:text-blue-500 mb-4" />
        <p className="text-[#546862] dark:text-[#B6C2BC] font-bold">Carregando discussão...</p>
      </div>
    )
  }

  if (!topico) return null

  const authorInitial = topico.autor ? topico.autor.charAt(0).toUpperCase() : "P"
  const canDelete = Boolean(topico.is_dono_topico || user?.is_superuser)

  return (
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] transition-colors duration-200 p-4 md:p-8 pb-24">
      <div className="max-w-[900px] mx-auto">
        {/* Voltar */}
        <button
          type="button"
          onClick={() => navigate("/dashboard/forum")}
          className="flex items-center gap-2 text-[#546862] dark:text-[#B6C2BC] hover:text-[#762F3D] dark:hover:text-[#D4AD7A] font-bold text-sm mb-6 transition-colors"
        >
          <ArrowLeft size={18} /> Voltar para o Fórum
        </button>

        {/* --- TÓPICO PRINCIPAL --- */}
        <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl shadow-sm border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-6 md:p-10 mb-10">
          {/* Header do Tópico */}
          <div className="flex flex-col md:flex-row justify-between items-start gap-6 mb-8 border-b border-[#C49A65]/25 dark:border-[#C49A65]/20 pb-8">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-3 mb-4 flex-wrap">
                <span className={`px-3 py-1.5 rounded-md text-[10px] font-black uppercase tracking-wider border ${getCategoriaClass(topico.categoria)}`}>
                  {topico.categoria}
                </span>
                {topico.resolvido && (
                  <span className="flex items-center gap-1.5 bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 px-3 py-1.5 rounded-md text-[10px] font-black uppercase tracking-wider">
                    <CheckCircle size={14} /> Resolvido
                  </span>
                )}
              </div>

              <h1 className="font-editorial text-2xl md:text-3xl font-black text-[#263C36] dark:text-[#F3EFE5] leading-tight mb-4">
                {topico.titulo}
              </h1>

              <div className="flex items-center gap-3 text-sm text-[#546862] dark:text-[#B6C2BC] font-medium">
                <div className="w-8 h-8 rounded-full bg-[#EAE4D6] dark:bg-[#223530] border border-[#C49A65]/40 dark:border-[#C49A65]/25 flex items-center justify-center text-[#485E57] dark:text-[#C9C4B6] font-black text-xs shrink-0">
                  {authorInitial}
                </div>
                <span>
                  Por <strong className="text-[#263C36] dark:text-[#F3EFE5]">{formatAuthorLabel(topico.autor)}</strong> • {calcularTempoAtras(topico.data)}
                </span>
              </div>
            </div>

            {/* Ações do Dono ou Master */}
            {(topico.is_dono_topico || canDelete) && (
              <div className="flex flex-row md:flex-col gap-2.5 shrink-0 w-full md:w-auto">
                {topico.is_dono_topico && !topico.resolvido && (
                  <button
                    type="button"
                    onClick={handleResolver}
                    className="flex-1 md:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:hover:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/50 rounded-xl text-xs font-bold uppercase tracking-wider transition-colors"
                  >
                    <CheckCircle size={15} /> Resolver
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    onClick={handleExcluir}
                    className="flex-1 md:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/40 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-800/50 rounded-xl text-xs font-bold uppercase tracking-wider transition-colors"
                  >
                    <Trash2 size={15} /> Excluir
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Prática Base Vinculada (clicável!) */}
          {topico.producao_base && (
            <Link
              to={`/dashboard/producao/${topico.producao_base.id}`}
              className="bg-blue-50 hover:bg-blue-100/80 dark:bg-blue-900/20 dark:hover:bg-blue-900/30 border border-[#C49A65]/45 dark:border-[#C49A65]/30 p-5 rounded-xl mb-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm transition-colors group"
            >
              <div className="flex items-start sm:items-center gap-4 min-w-0">
                <div className="bg-white dark:bg-slate-800 p-2.5 rounded-full shrink-0 shadow-sm border border-slate-100 dark:border-slate-700">
                  <Link2 size={20} className="text-[#762F3D] dark:text-[#D4AD7A]" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-black text-[#762F3D] dark:text-[#D4AD7A] uppercase tracking-widest mb-1">
                    Prática de Referência
                  </p>
                  <p className="text-sm font-extrabold text-[#263C36] dark:text-[#F3EFE5] group-hover:text-[#762F3D] dark:group-hover:text-blue-300 leading-tight mb-1 transition-colors">
                    {topico.producao_base.titulo}
                  </p>
                  <p className="text-xs text-[#546862] dark:text-[#B6C2BC] m-0">
                    {topico.producao_base.disciplina}
                    {topico.producao_base.autor ? ` • Por ${topico.producao_base.autor}` : " • Prática da Comunidade"}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#762F3D] dark:text-[#D4AD7A] shrink-0">
                Abrir prática <ExternalLink size={13} />
              </span>
            </Link>
          )}

          {/* Corpo do Tópico (Markdown sanitizado) */}
          <SafeMarkdown mode="user" className="text-[15px] text-[#3B514A] dark:text-[#D7D2C6] leading-relaxed font-normal whitespace-pre-wrap [&>p]:mb-4 [&>ul]:list-disc [&>ul]:pl-5 [&>h1]:text-2xl [&>h1]:font-bold [&>h2]:text-xl [&>h2]:font-bold">
            {topico.conteudo}
          </SafeMarkdown>

          {/* Anexo */}
          {topico.arquivo && (
            <div className="mt-8 pt-6 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20">
              <a
                href={topico.arquivo}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[#3B514A] dark:text-[#EAE4D6] font-bold text-sm rounded-xl transition-colors border border-[#C49A65]/40 dark:border-[#C49A65]/25"
              >
                <Download size={17} /> Baixar Material Anexo
              </a>
            </div>
          )}
        </div>

        {/* --- SESSÃO DE COMENTÁRIOS --- */}
        <div className="mb-8">
          <h3 className="flex items-center gap-2 text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-6">
            <MessageSquare size={20} className="text-[#762F3D] dark:text-[#D4AD7A]" />
            Discussão ({topico.comentarios.length})
          </h3>

          {topico.comentarios.length === 0 ? (
            <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-dashed border-slate-300 dark:border-slate-800 rounded-2xl p-8 text-center mb-8">
              <p className="text-sm font-bold text-[#485E57] dark:text-[#C9C4B6] mb-1">
                Ainda não há respostas nesta discussão.
              </p>
              <p className="text-xs text-slate-400">
                Seja o primeiro docente a compartilhar sua experiência ou sugestão!
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-4 mb-8">
              {topico.comentarios.map((comentario) => {
                const isAutor = comentario.is_autor_topico
                return (
                  <div
                    key={comentario.id}
                    className={`p-5 sm:p-6 rounded-2xl border transition-colors ${
                      isAutor
                        ? "bg-blue-50/50 dark:bg-blue-900/10 border-[#C49A65]/45 dark:border-[#C49A65]/30"
                        : "bg-[#FAF7F0] dark:bg-[#1B2A26] border-[#C49A65]/35 dark:border-[#C49A65]/25 shadow-sm"
                    }`}
                  >
                    <div className="flex items-center gap-3 mb-3.5">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-xs shrink-0 ${
                        isAutor ? "bg-[#762F3D] text-white" : "bg-[#EAE4D6] dark:bg-[#223530] text-[#546862] dark:text-[#B6C2BC] border border-[#C49A65]/40 dark:border-[#C49A65]/25"
                      }`}>
                        {comentario.autor ? comentario.autor.charAt(0).toUpperCase() : "U"}
                      </div>
                      <span className="font-bold text-sm text-[#263C36] dark:text-[#F3EFE5]">
                        {comentario.autor}
                      </span>
                      {isAutor && (
                        <span className="bg-[#762F3D]/10 dark:bg-blue-500/20 text-[#762F3D] dark:text-[#D4AD7A] border border-[#762F3D]/20 dark:border-blue-500/30 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider">
                          Autor
                        </span>
                      )}
                      <span className="text-xs text-slate-400 dark:text-slate-500 font-medium ml-auto">
                        {calcularTempoAtras(comentario.data)}
                      </span>
                    </div>
                    <SafeMarkdown mode="user" className="text-[15px] text-[#485E57] dark:text-[#C9C4B6] leading-relaxed whitespace-pre-wrap">
                      {comentario.conteudo}
                    </SafeMarkdown>
                  </div>
                )
              })}
            </div>
          )}

          {/* --- FORMULÁRIO DE RESPOSTA --- */}
          {topico.resolvido ? (
            <div className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-400 p-8 rounded-2xl text-center flex flex-col items-center shadow-sm">
              <CheckCircle2 size={36} className="mb-3 text-emerald-500" />
              <p className="font-bold text-lg mb-1">Tópico Resolvido</p>
              <p className="text-sm">Esta discussão foi encerrada e não recebe mais comentários.</p>
            </div>
          ) : (
            <form onSubmit={handleComentar} className="bg-[#FAF7F0] dark:bg-[#1B2A26] p-6 md:p-8 rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 shadow-sm">
              <h4 className="font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-4">Adicionar um comentário</h4>
              <textarea
                value={novoComentario}
                onChange={(e) => setNovoComentario(e.target.value)}
                placeholder="Escreva sua sugestão, dúvida ou resposta..."
                required
                disabled={sendingComment}
                rows="4"
                className="w-full bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-xl p-4 text-[15px] focus:border-[#762F3D] dark:focus:border-[#D4AD7A] outline-none transition-all dark:text-white placeholder-slate-400 mb-4 resize-y disabled:opacity-60"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={sendingComment || !novoComentario.trim()}
                  className="flex items-center gap-2 bg-[#762F3D] hover:bg-[#5E232F] text-white font-bold py-2.5 px-6 rounded-xl transition-colors shadow-md shadow-[#762F3D]/15 disabled:opacity-60"
                >
                  {sendingComment ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  {sendingComment ? "Enviando..." : "Enviar Comentário"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
