import React, { useState, useEffect, useMemo } from "react"
import api from "../services/api"
import { useNavigate } from "react-router-dom"
import { useAuth } from "../context/AuthContext"
import {
  Clock, Bot, ArrowRight, Tag, Lock, Scale, CheckCircle2,
  FileText, Calendar, Search, ClipboardCheck, ShieldCheck,
} from "lucide-react"

const RevisaoDuploCego = () => {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [producoes, setProducoes] = useState([])
  const [loading, setLoading] = useState(true)
  const [busca, setBusca] = useState("")
  const [filtroNivel, setFiltroNivel] = useState("")
  const [filtroIA, setFiltroIA] = useState("")

  const userDisciplina = user?.disciplina || localStorage.getItem("user_disciplina") || "Geral"

  useEffect(() => {
    let active = true
    const fetchReviewQueue = async () => {
      try {
        const response = await api.get("api/production/review-list/")
        if (active) setProducoes(Array.isArray(response.data) ? response.data : [])
      } catch (error) {
        console.error("Erro ao buscar fila de revisão:", error)
      } finally {
        if (active) setLoading(false)
      }
    }
    fetchReviewQueue()
    return () => { active = false }
  }, [])

  const niveisDisponiveis = useMemo(
    () => Array.from(new Set(producoes.map((p) => p.nivel).filter(Boolean))).sort(),
    [producoes]
  )

  const modelosDisponiveis = useMemo(
    () => Array.from(new Set(producoes.map((p) => p.modelo_ia).filter(Boolean))).sort(),
    [producoes]
  )

  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return producoes.filter((item) => {
      if (filtroNivel && item.nivel !== filtroNivel) return false
      if (filtroIA && item.modelo_ia !== filtroIA) return false
      if (!q) return true
      return (
        (item.titulo || "").toLowerCase().includes(q) ||
        (item.categoria || "").toLowerCase().includes(q) ||
        (item.modelo_ia || "").toLowerCase().includes(q)
      )
    })
  }, [producoes, busca, filtroNivel, filtroIA])

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] flex justify-center items-center">
        <div className="animate-pulse text-slate-400 font-bold flex items-center gap-2">
          <Scale className="animate-pulse" /> Carregando fila de validação...
        </div>
      </div>
    )
  }

  return (
    <div className="w-full min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] transition-colors duration-200 p-4 md:p-8 pb-20">
      <div className="max-w-[1040px] mx-auto">
        {/* Cabeçalho */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-5 mb-6 pb-6 border-b border-[#C49A65]/35 dark:border-[#C49A65]/25">
          <div>
            <div className="inline-flex items-center gap-1.5 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-400 px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-widest mb-3 border border-indigo-200 dark:border-indigo-800/50">
              <Lock size={12} /> Revisão Duplo-Cego
            </div>
            <h1 className="font-editorial text-2xl md:text-3xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight mb-1.5">
              Fila de Validação por Pares
            </h1>
            <p className="text-sm text-[#546862] dark:text-[#B6C2BC]">
              Produções anônimas de <strong className="text-[#263C36] dark:text-[#F3EFE5]">{userDisciplina}</strong> aguardando o seu parecer pedagógico.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate("/dashboard/minhas-producoes", { state: { initialTab: "revisadas" } })}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-xs font-extrabold text-[#3B514A] dark:text-[#EAE4D6] hover:border-indigo-300 dark:hover:border-indigo-700 shadow-sm transition-colors"
            >
              <ClipboardCheck size={15} className="text-indigo-500" /> Meu Histórico de Revisões
            </button>
            <div className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 shadow-sm border ${
              producoes.length > 0
                ? "bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/50"
                : "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/50"
            }`}>
              <Clock size={15} /> {producoes.length} Pendente{producoes.length === 1 ? "" : "s"}
            </div>
          </div>
        </div>

        {/* Aviso institucional de duplo-cego */}
        <div className="mb-6 bg-indigo-50/70 dark:bg-indigo-950/20 border border-indigo-200/80 dark:border-indigo-800/50 rounded-2xl px-4 py-3.5 flex items-start gap-3">
          <ShieldCheck size={18} className="text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
          <p className="text-xs text-indigo-900/90 dark:text-indigo-200/90 leading-relaxed m-0">
            Para assegurar rigor pedagógico e imparcialidade, você avalia apenas práticas da sua área (<strong>{userDisciplina}</strong>), sem visualização do nome do autor. Seu parecer ajuda a fortalecer a qualidade do acervo da rede.
          </p>
        </div>

        {/* Busca e Filtros (quando houver itens) */}
        {producoes.length > 0 && (
          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4 mb-6 grid grid-cols-1 md:grid-cols-12 gap-3 shadow-sm">
            <div className="md:col-span-6 relative">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar por título, categoria ou modelo de IA..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-sm outline-none focus:border-indigo-500 dark:text-white"
              />
            </div>
            <div className="md:col-span-3">
              <select
                value={filtroNivel}
                onChange={(e) => setFiltroNivel(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-xs font-bold text-[#3B514A] dark:text-[#EAE4D6] outline-none focus:border-indigo-500"
              >
                <option value="">Todos os níveis</option>
                {niveisDisponiveis.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3">
              <select
                value={filtroIA}
                onChange={(e) => setFiltroIA(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#F3EFE5] dark:bg-[#141F1C] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-xs font-bold text-[#3B514A] dark:text-[#EAE4D6] outline-none focus:border-indigo-500"
              >
                <option value="">Todos os modelos de IA</option>
                {modelosDisponiveis.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Lista de Fila */}
        <div className="flex flex-col gap-4">
          {filtradas.length > 0 ? (
            filtradas.map((item) => (
              <ReviewCard key={item.id} data={item} onClick={() => navigate(`/dashboard/revisao/${item.id}`)} />
            ))
          ) : producoes.length > 0 ? (
            <div className="text-center py-14 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-dashed border-slate-300 dark:border-slate-800">
              <p className="font-bold text-[#3B514A] dark:text-[#EAE4D6] mb-1">Nenhuma prática corresponde aos filtros.</p>
              <button
                type="button"
                onClick={() => { setBusca(""); setFiltroNivel(""); setFiltroIA("") }}
                className="mt-2 px-4 py-2 rounded-xl bg-[#EAE4D6] dark:bg-[#223530] text-xs font-bold text-[#3B514A] dark:text-[#EAE4D6]"
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            <EmptyState disciplina={userDisciplina} />
          )}
        </div>
      </div>
    </div>
  )
}

const ReviewCard = ({ data, onClick }) => {
  return (
    <div
      onClick={onClick}
      className="group flex flex-col md:flex-row bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 cursor-pointer transition-all hover:shadow-lg hover:-translate-y-0.5 hover:border-indigo-300 dark:hover:border-indigo-700 overflow-hidden"
    >
      <div className="flex-1 p-5 md:p-7 flex flex-col justify-center">
        <div className="flex items-center gap-2.5 mb-3.5 flex-wrap">
          <span className="bg-[#EAE4D6] dark:bg-[#223530] text-[#3B514A] dark:text-[#D7D2C6] px-2.5 py-1 rounded-md text-[11px] font-black uppercase tracking-wider">
            {data.disciplina}
          </span>
          <div className="flex items-center gap-1.5 bg-[#F3EFE5] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A] px-2.5 py-1 rounded-md text-[11px] font-bold border border-blue-100 dark:border-blue-900/50">
            <Bot size={13} /> {data.modelo_ia || "IA"}
          </div>
          {data.data && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400">
              <Calendar size={13} /> Enviada em {data.data}
            </span>
          )}
          <div className="ml-auto flex items-center gap-2">
            {typeof data.aprovacoes_necessarias === "number" && (
              <span className="bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 px-2.5 py-1 rounded-full text-[11px] font-bold border border-indigo-200 dark:border-indigo-800">
                {data.aprovacoes_atuais || 0}/{data.aprovacoes_necessarias} aprovações
              </span>
            )}
          </div>
        </div>

        <h3 className="text-lg sm:text-xl font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-3.5 leading-snug group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
          {data.titulo}
        </h3>

        <div className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border-l-4 border-indigo-300 dark:border-indigo-700 py-2.5 px-4 mb-4 rounded-r-lg flex items-center gap-2">
          <FileText size={15} className="text-slate-400 shrink-0" />
          <span className="text-xs sm:text-sm text-[#546862] dark:text-[#B6C2BC] font-medium">
            Clique para abrir a prática completa e preencher a Rúbrica de 6 Eixos.
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider flex-wrap">
          <div className="flex items-center gap-1.5"><Tag size={13} /> {data.categoria || "Atividade Prática"}</div>
          <span>•</span>
          <div>{data.nivel || "Geral"}</div>
        </div>
      </div>

      <div className="bg-[#F3EFE5] dark:bg-[#141F1C]/30 md:border-l border-t md:border-t-0 border-[#C49A65]/25 dark:border-[#C49A65]/20 p-5 md:p-7 flex items-center justify-center min-w-[220px]">
        <button
          type="button"
          className="w-full flex items-center justify-center gap-2 bg-[#762F3D] hover:bg-[#5E232F] text-white font-bold py-3 px-5 rounded-xl transition-all shadow-md shadow-[#762F3D]/15 group-hover:scale-[1.03] text-sm"
        >
          Avaliar Prática <ArrowRight size={17} />
        </button>
      </div>
    </div>
  )
}

const EmptyState = ({ disciplina }) => (
  <div className="text-center py-20 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 flex flex-col items-center shadow-sm px-6">
    <div className="bg-emerald-50 dark:bg-emerald-900/20 p-5 rounded-full mb-5 shadow-sm border border-emerald-100 dark:border-emerald-800/50">
      <CheckCircle2 size={38} className="text-emerald-500 dark:text-emerald-400" />
    </div>
    <h3 className="text-xl font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-2 tracking-tight">Tudo em dia!</h3>
    <p className="text-[#546862] dark:text-[#B6C2BC] text-sm max-w-sm leading-relaxed">
      Não há novas produções de <strong className="text-[#3B514A] dark:text-[#D7D2C6]">{disciplina}</strong> aguardando revisão no momento. Ótimo trabalho!
    </p>
  </div>
)

export default RevisaoDuploCego
