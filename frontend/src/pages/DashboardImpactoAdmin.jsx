import React, { useState, useEffect, useCallback } from "react"
import { useNavigate } from "react-router-dom"
import api from "../services/api"
import { Alert } from "../utils/alerts"
import {
  ArrowLeft,
  BarChart3,
  School,
  Users,
  CheckCircle2,
  GitBranch,
  Star,
  Bot,
  BookOpen,
  Clock,
  AlertTriangle,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Loader2,
  ShieldCheck,
  Heart,
  Bookmark,
  MessageSquare,
  Layers,
  GraduationCap,
  Sparkles,
} from "lucide-react"

const PERIOD_OPTIONS = [
  { id: "all", label: "Todo o histórico" },
  { id: "365d", label: "Últimos 12 meses" },
  { id: "180d", label: "Últimos 6 meses" },
  { id: "90d", label: "Últimos 90 dias" },
  { id: "30d", label: "Últimos 30 dias" },
]

export default function DashboardImpactoAdmin() {
  const navigate = useNavigate()
  const [period, setPeriod] = useState("all")
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [exportingPdf, setExportingPdf] = useState(false)
  const [exportingCsv, setExportingCsv] = useState(false)

  const fetchImpactData = useCallback(
    async (selectedPeriod, isRefresh = false) => {
      if (isRefresh) setRefreshing(true)
      else setLoading(true)
      try {
        const response = await api.get("api/admin/impact/overview/", {
          params: { period: selectedPeriod },
        })
        setData(response.data)
      } catch (err) {
        if (err.response?.status === 403) {
          Alert.erro(
            "Acesso Restrito",
            "Este painel é exclusivo para o Administrador Master / Coordenação.",
          )
          navigate("/dashboard/central-admin")
        } else {
          Alert.erro(
            "Erro ao carregar painel",
            "Não foi possível obter os indicadores de impacto pedagógico.",
          )
        }
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [navigate],
  )

  useEffect(() => {
    fetchImpactData(period)
  }, [period, fetchImpactData])

  const handleDownloadBlob = async (endpoint, filename, setFlag, successMsg) => {
    setFlag(true)
    try {
      const response = await api.get(endpoint, {
        params: { period },
        responseType: "blob",
      })
      const url = window.URL.createObjectURL(new Blob([response.data]))
      const link = document.createElement("a")
      link.href = url
      link.setAttribute("download", filename)
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
      Alert.toast(successMsg, "success")
    } catch {
      Alert.erro("Erro na exportação", "Não foi possível gerar o arquivo agora.")
    } finally {
      setFlag(false)
    }
  }

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] flex flex-col items-center justify-center gap-3">
        <Loader2 className="animate-spin text-[#762F3D]" size={32} />
        <p className="text-sm font-bold text-[#546862] dark:text-[#B6C2BC]">
          Consolidando indicadores de impacto pedagógico...
        </p>
      </div>
    )
  }

  const kpis = data?.kpis || {}
  const evolucao = data?.evolucao_mensal || []
  const maxMensal = Math.max(
    1,
    ...evolucao.map((m) => Math.max(m.producoes, m.aprovadas, m.docentes)),
  )
  const dimensoes = data?.qualidade_dimensoes || []
  const porDisciplina = data?.por_disciplina || []
  const maxDisc = Math.max(1, ...porDisciplina.map((d) => d.total))
  const porNivel = data?.por_nivel || []
  const topBncc = data?.top_bncc || []
  const porModeloIa = data?.por_modelo_ia || []
  const porCategoria = data?.por_categoria || []
  const topEscolas = data?.top_escolas || []
  const saude = data?.saude_revisao || {
    tempo_medio_horas: 0,
    tempo_medio_dias: 0,
    fila_atual: 0,
    gargalos_por_disciplina: [],
  }

  return (
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] transition-colors duration-200 pb-20">
      {/* Cabeçalho Institucional */}
      <div className="bg-gradient-to-r from-[#0F172A] via-[#1E3A8A] to-[#762F3D] text-white px-4 md:px-8 pt-6 pb-10 rounded-b-[28px] shadow-lg mb-8">
        <div className="max-w-[1320px] mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <button
              type="button"
              onClick={() => navigate("/dashboard/central-admin")}
              className="inline-flex items-center gap-2 text-blue-100 hover:text-white font-bold text-xs md:text-sm bg-white/10 hover:bg-white/20 px-3.5 py-2 rounded-xl border border-white/15 cursor-pointer transition-colors"
            >
              <ArrowLeft size={16} /> Central Admin
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Selecionar período de análise"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                className="bg-white/15 backdrop-blur-md text-white border border-white/25 rounded-xl px-3.5 py-2 text-xs md:text-sm font-bold outline-none cursor-pointer [&>option]:text-slate-900"
              >
                {PERIOD_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={refreshing}
                onClick={() => fetchImpactData(period, true)}
                className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-white border border-white/20 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
                Atualizar
              </button>

              <button
                type="button"
                disabled={exportingCsv}
                onClick={() =>
                  handleDownloadBlob(
                    "api/admin/impact/export-csv/",
                    `impacto_teia_${period}.csv`,
                    setExportingCsv,
                    "CSV anonimizado baixado com sucesso!",
                  )
                }
                className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-600 text-white border-none px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer shadow-md disabled:opacity-50"
              >
                {exportingCsv ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <FileSpreadsheet size={15} />
                )}
                Exportar CSV (Anonimizado)
              </button>

              <button
                type="button"
                disabled={exportingPdf}
                onClick={() =>
                  handleDownloadBlob(
                    "api/admin/impact/export-pdf/",
                    `Relatorio_Impacto_TEIA_${period}.pdf`,
                    setExportingPdf,
                    "Relatório PDF institucional gerado!",
                  )
                }
                className="inline-flex items-center gap-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 border-none px-4 py-2 rounded-xl text-xs font-black cursor-pointer shadow-md disabled:opacity-50"
              >
                {exportingPdf ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Download size={15} />
                )}
                Baixar Relatório PDF (UnB)
              </button>
            </div>
          </div>

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 bg-white/15 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-widest text-sky-200 mb-2">
                <Sparkles size={13} /> Painel Gerencial Master • Extensão &amp; Pesquisa UnB
              </div>
              <h1 className="font-editorial text-2xl md:text-4xl font-black tracking-tight m-0">
                Dashboard de Impacto Pedagógico
              </h1>
              <p className="text-xs md:text-sm text-blue-100/85 mt-1.5 mb-0 max-w-2xl">
                Indicadores agregados e 100% anonimizados (LGPD) sobre alcance escolar, cobertura BNCC, uso de IA em sala de aula, reuso pedagógico e qualidade das revisões por pares.
              </p>
            </div>

            <div className="inline-flex items-center gap-2 bg-emerald-500/20 border border-emerald-300/30 text-emerald-100 px-3.5 py-2 rounded-xl text-xs font-bold shrink-0">
              <ShieldCheck size={16} /> Zero dados pessoais (PII) • Pronto para artigos e GDF
            </div>
          </div>
        </div>
      </div>

      {/* Corpo Principal */}
      <div className="max-w-[1320px] mx-auto px-4 md:px-8 space-y-6">
        {/* 1. GRADE DE KPIs PRINCIPAIS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            icon={School}
            color="blue"
            label="Escolas Atendidas"
            value={kpis.escolas_atendidas ?? 0}
            sub={`${kpis.docentes_ativos ?? 0} docentes ativos aprovados`}
          />
          <KpiCard
            icon={CheckCircle2}
            color="emerald"
            label="Práticas Aprovadas"
            value={kpis.producoes_aprovadas ?? 0}
            sub={`de ${kpis.total_producoes ?? 0} submetidas • ${kpis.taxa_aprovacao ?? 0}% aprovação`}
          />
          <KpiCard
            icon={GitBranch}
            color="indigo"
            label="Reuso Pedagógico"
            value={kpis.total_releituras ?? 0}
            sub={`${kpis.taxa_reuso ?? 0}% são releituras/adaptações`}
          />
          <KpiCard
            icon={Star}
            color="amber"
            label="Qualidade Média (Duplo-Cego)"
            value={`${kpis.media_qualidade_geral ?? 0}/5`}
            sub={`${kpis.total_avaliacoes ?? 0} pareceres concluídos`}
          />
        </div>

        {/* Mini-faixa de Engajamento & BNCC */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <MiniStat
            icon={BookOpen}
            label="Códigos BNCC únicos"
            value={kpis.total_codigos_bncc_unicos ?? 0}
            accent="text-[#762F3D] dark:text-[#D4AD7A]"
          />
          <MiniStat
            icon={Heart}
            label="Curtidas na Comunidade"
            value={kpis.total_curtidas ?? 0}
            accent="text-rose-600 dark:text-rose-400"
          />
          <MiniStat
            icon={Bookmark}
            label="Salvas p/ minha aula"
            value={kpis.total_favoritos ?? 0}
            accent="text-amber-600 dark:text-amber-400"
          />
          <MiniStat
            icon={MessageSquare}
            label="Interações no Fórum"
            value={(kpis.total_topicos_forum ?? 0) + (kpis.total_comentarios_forum ?? 0)}
            accent="text-purple-600 dark:text-purple-400"
          />
        </div>

        {/* 2. EVOLUÇÃO MENSAL + QUALIDADE PEDAGÓGICA (6 DIMENSÕES) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Evolução Mensal */}
          <div className="lg:col-span-7 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
              <div>
                <h2 className="text-base md:text-lg font-black text-[#263C36] dark:text-[#F3EFE5] m-0 flex items-center gap-2">
                  <BarChart3 size={20} className="text-[#762F3D] dark:text-[#D4AD7A]" />
                  Evolução Mensal da Rede
                </h2>
                <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-0.5 mb-0">
                  Submissões, aprovações e novos docentes por mês
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-bold">
                <span className="inline-flex items-center gap-1.5 text-[#485E57] dark:text-[#C9C4B6]">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#762F3D]" /> Produções
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#485E57] dark:text-[#C9C4B6]">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Aprovadas
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#485E57] dark:text-[#C9C4B6]">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" /> Docentes
                </span>
              </div>
            </div>

            <div className="h-56 flex items-end gap-2 md:gap-3 pt-4 border-b border-[#C49A65]/35 dark:border-[#C49A65]/25 pb-2 overflow-x-auto">
              {evolucao.map((m) => {
                const hProd = Math.max(4, Math.round((m.producoes / maxMensal) * 165))
                const hAprov = Math.max(4, Math.round((m.aprovadas / maxMensal) * 165))
                const hDoc = Math.max(4, Math.round((m.docentes / maxMensal) * 165))
                return (
                  <div
                    key={m.chave}
                    className="flex-1 min-w-[44px] flex flex-col items-center group"
                    title={`${m.label}: ${m.producoes} produções, ${m.aprovadas} aprovadas, ${m.docentes} novos docentes`}
                  >
                    <div className="flex items-end gap-1 h-[170px]">
                      <div
                        style={{ height: m.producoes > 0 ? `${hProd}px` : "4px" }}
                        className="w-2.5 md:w-3.5 rounded-t bg-[#762F3D] dark:bg-blue-500 transition-all group-hover:opacity-90"
                      />
                      <div
                        style={{ height: m.aprovadas > 0 ? `${hAprov}px` : "4px" }}
                        className="w-2.5 md:w-3.5 rounded-t bg-emerald-500 transition-all group-hover:opacity-90"
                      />
                      <div
                        style={{ height: m.docentes > 0 ? `${hDoc}px` : "4px" }}
                        className="w-2.5 md:w-3.5 rounded-t bg-amber-400 transition-all group-hover:opacity-90"
                      />
                    </div>
                    <span className="text-[10px] font-bold text-[#546862] dark:text-[#B6C2BC] mt-2">
                      {m.label}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>

          {/* 6 Dimensões de Qualidade Pedagógica */}
          <div className="lg:col-span-5 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-6 shadow-sm">
            <h2 className="text-base md:text-lg font-black text-[#263C36] dark:text-[#F3EFE5] m-0 flex items-center gap-2">
              <Star size={20} className="text-amber-500" />
              Qualidade Pedagógica (6 Dimensões)
            </h2>
            <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-0.5 mb-5">
              Média das notas atribuídas na Revisão Duplo-Cego (escala 0–5)
            </p>

            <div className="space-y-3.5">
              {dimensoes.map((dim) => (
                <div key={dim.chave}>
                  <div className="flex items-center justify-between text-xs font-bold mb-1">
                    <span className="text-[#3B514A] dark:text-[#EAE4D6]">
                      {dim.label}
                    </span>
                    <span className="text-[#263C36] dark:text-[#F3EFE5] font-black">
                      {dim.media.toFixed(2)} / 5
                    </span>
                  </div>
                  <div className="w-full bg-[#EAE4D6] dark:bg-[#223530] h-2.5 rounded-full overflow-hidden">
                    <div
                      className="h-2.5 rounded-full bg-gradient-to-r from-[#762F3D] to-indigo-500 transition-all duration-500"
                      style={{ width: `${dim.percentual}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 3. MAPA DE USO DE IA + COBERTURA BNCC */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Modelos de IA e Categorias */}
          <div className="lg:col-span-6 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-6 shadow-sm space-y-6">
            <div>
              <h2 className="text-base md:text-lg font-black text-[#263C36] dark:text-[#F3EFE5] m-0 flex items-center gap-2">
                <Bot size={20} className="text-purple-600 dark:text-purple-400" />
                Mapa de Uso de IA na Sala de Aula
              </h2>
              <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-0.5 mb-4">
                Ferramentas e modelos mais escolhidos pelos professores
              </p>

              {porModeloIa.length === 0 ? (
                <EmptyHint text="Sem dados de ferramentas de IA neste período." />
              ) : (
                <div className="space-y-3">
                  {porModeloIa.map((item) => (
                    <div key={item.modelo}>
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span className="text-[#3B514A] dark:text-[#EAE4D6] truncate">
                          {item.modelo}
                        </span>
                        <span className="text-[#546862] dark:text-[#B6C2BC] whitespace-nowrap ml-2">
                          <strong className="text-[#263C36] dark:text-[#F3EFE5]">
                            {item.total}
                          </strong>{" "}
                          ({item.percentual}%)
                        </span>
                      </div>
                      <div className="w-full bg-[#EAE4D6] dark:bg-[#223530] h-2 rounded-full overflow-hidden">
                        <div
                          className="h-2 rounded-full bg-purple-600 dark:bg-purple-500"
                          style={{ width: `${Math.max(4, item.percentual)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-5 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20">
              <h3 className="text-sm font-extrabold text-[#263C36] dark:text-[#F3EFE5] m-0 mb-3 flex items-center gap-2">
                <Layers size={16} className="text-indigo-500" />
                Tipos de Produção Mais Criados
              </h3>
              <div className="flex flex-wrap gap-2">
                {porCategoria.length === 0 ? (
                  <EmptyHint text="Sem categorias registradas." />
                ) : (
                  porCategoria.map((c) => (
                    <span
                      key={c.categoria}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800"
                    >
                      {c.categoria}
                      <span className="bg-white/80 dark:bg-slate-900 px-1.5 py-0.5 rounded-md text-[10px]">
                        {c.total}
                      </span>
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Cobertura Curricular: BNCC + Níveis + Disciplinas */}
          <div className="lg:col-span-6 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-6 shadow-sm space-y-6">
            <div>
              <h2 className="text-base md:text-lg font-black text-[#263C36] dark:text-[#F3EFE5] m-0 flex items-center gap-2">
                <GraduationCap size={20} className="text-emerald-600 dark:text-emerald-400" />
                Cobertura Curricular (BNCC &amp; Etapas)
              </h2>
              <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-0.5 mb-4">
                Códigos BNCC mais frequentes nas práticas catalogadas
              </p>

              {topBncc.length === 0 ? (
                <EmptyHint text="Nenhum código BNCC padronizado (ex: EF09HI01, EM13LP01) encontrado neste período." />
              ) : (
                <div className="flex flex-wrap gap-2">
                  {topBncc.map((b) => (
                    <span
                      key={b.codigo}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold bg-emerald-50 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                    >
                      {b.codigo}
                      <span className="bg-emerald-600 text-white text-[10px] font-black px-1.5 py-0.2 rounded-full">
                        {b.ocorrencias}
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-5 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20">
              <h3 className="text-sm font-extrabold text-[#263C36] dark:text-[#F3EFE5] m-0 mb-3">
                Distribuição por Etapa / Nível de Ensino
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                {porNivel.map((n) => (
                  <div
                    key={n.nivel}
                    className="p-3 rounded-xl bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border border-[#C49A65]/35 dark:border-[#C49A65]/25 flex items-center justify-between"
                  >
                    <span className="text-xs font-bold text-[#3B514A] dark:text-[#EAE4D6] truncate">
                      {n.nivel}
                    </span>
                    <span className="text-xs font-black text-[#762F3D] dark:text-[#D4AD7A] ml-2">
                      {n.total} ({n.percentual}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-5 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20">
              <h3 className="text-sm font-extrabold text-[#263C36] dark:text-[#F3EFE5] m-0 mb-3">
                Produções por Disciplina
              </h3>
              <div className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
                {porDisciplina.map((d) => (
                  <div key={d.disciplina} className="flex items-center gap-3">
                    <span className="w-28 text-xs font-bold text-[#3B514A] dark:text-[#D7D2C6] truncate shrink-0">
                      {d.disciplina}
                    </span>
                    <div className="flex-1 bg-[#EAE4D6] dark:bg-[#223530] h-2.5 rounded-full overflow-hidden">
                      <div
                        className="h-2.5 rounded-full bg-[#762F3D] dark:bg-blue-500"
                        style={{
                          width: `${Math.max(5, Math.round((d.total / maxDisc) * 100))}%`,
                        }}
                      />
                    </div>
                    <span className="text-[11px] font-bold text-[#546862] dark:text-[#B6C2BC] whitespace-nowrap">
                      <strong className="text-[#263C36] dark:text-[#F3EFE5]">{d.aprovadas}</strong>/{d.total} aprov.
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 4. ALCANCE POR ESCOLA + SAÚDE DA REVISÃO DUPLO-CEGO */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Top 10 Escolas */}
          <div className="lg:col-span-7 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-6 shadow-sm">
            <h2 className="text-base md:text-lg font-black text-[#263C36] dark:text-[#F3EFE5] m-0 flex items-center gap-2">
              <School size={20} className="text-[#762F3D] dark:text-[#D4AD7A]" />
              Alcance por Instituição de Ensino (Top 10)
            </h2>
            <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-0.5 mb-4">
              Escolas com maior participação e práticas validadas na rede
            </p>

            {topEscolas.length === 0 ? (
              <EmptyHint text="Nenhuma escola informada no período selecionado." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#C49A65]/35 dark:border-[#C49A65]/25 text-[11px] uppercase tracking-wider text-[#546862] dark:text-[#B6C2BC]">
                      <th className="py-2.5 pr-3 font-black">Escola</th>
                      <th className="py-2.5 px-3 font-black text-center">Docentes</th>
                      <th className="py-2.5 px-3 font-black text-center">Produções</th>
                      <th className="py-2.5 pl-3 font-black text-right">Aprovadas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#C49A65]/25 dark:divide-[#C49A65]/20 text-xs">
                    {topEscolas.map((esc, idx) => (
                      <tr key={esc.escola} className="hover:bg-[#F3EFE5] dark:hover:bg-[#223530]/40">
                        <td className="py-3 pr-3 font-bold text-slate-800 dark:text-slate-200">
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#EAE4D6] dark:bg-[#223530] text-[10px] font-black text-slate-500 mr-2">
                            {idx + 1}
                          </span>
                          {esc.escola}
                        </td>
                        <td className="py-3 px-3 text-center font-semibold text-[#485E57] dark:text-[#C9C4B6]">
                          {esc.docentes}
                        </td>
                        <td className="py-3 px-3 text-center font-semibold text-[#485E57] dark:text-[#C9C4B6]">
                          {esc.producoes}
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full font-black bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300">
                            {esc.aprovadas}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Saúde da Revisão Duplo-Cego */}
          <div className="lg:col-span-5 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-6 shadow-sm flex flex-col justify-between">
            <div>
              <h2 className="text-base md:text-lg font-black text-[#263C36] dark:text-[#F3EFE5] m-0 flex items-center gap-2">
                <Clock size={20} className="text-amber-500" />
                Saúde da Revisão Duplo-Cego
              </h2>
              <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-0.5 mb-5">
                Velocidade de resposta e disciplinas precisando de revisores
              </p>

              <div className="grid grid-cols-2 gap-3 mb-5">
                <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200/70 dark:border-blue-800/50">
                  <span className="block text-[10px] font-black uppercase text-blue-700 dark:text-blue-400">
                    Tempo Médio 1ª Revisão
                  </span>
                  <span className="block text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mt-1">
                    {saude.tempo_medio_horas >= 24
                      ? `${saude.tempo_medio_dias} dias`
                      : `${saude.tempo_medio_horas}h`}
                  </span>
                </div>
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200/70 dark:border-amber-800/50">
                  <span className="block text-[10px] font-black uppercase text-amber-700 dark:text-amber-400">
                    Fila Atual (Em Revisão)
                  </span>
                  <span className="block text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mt-1">
                    {saude.fila_atual}
                  </span>
                </div>
              </div>

              <h3 className="text-xs font-black uppercase tracking-wider text-[#546862] dark:text-[#B6C2BC] mb-3 flex items-center gap-1.5">
                <AlertTriangle size={14} className="text-amber-500" />
                Gargalos por Disciplina
              </h3>

              {saude.gargalos_por_disciplina.length === 0 ? (
                <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/50 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 size={16} /> Nenhuma disciplina com fila pendente!
                </div>
              ) : (
                <div className="space-y-2">
                  {saude.gargalos_por_disciplina.map((g) => (
                    <div
                      key={g.disciplina}
                      className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-900/15 border border-amber-200/70 dark:border-amber-800/40"
                    >
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        {g.disciplina}
                      </span>
                      <span className="text-xs font-black text-amber-700 dark:text-amber-400">
                        {g.pendentes}{" "}
                        {g.pendentes === 1 ? "pendente" : "pendentes"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-6 pt-4 border-t border-[#C49A65]/25 dark:border-[#C49A65]/20 text-[11px] text-[#546862] dark:text-[#B6C2BC] flex items-center gap-2">
              <Users size={14} className="shrink-0" />
              <span>
                Dica: convide docentes das disciplinas acima no Fórum ou via Diário de Operações para agilizar a fila.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function KpiCard({ icon, color, label, value, sub }) {
  const IconComp = icon
  const palette = {
    blue: "bg-blue-50 dark:bg-blue-900/30 text-[#762F3D] dark:text-[#D4AD7A] border-blue-200/70 dark:border-blue-800/50",
    emerald: "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 border-emerald-200/70 dark:border-emerald-800/50",
    indigo: "bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 border-indigo-200/70 dark:border-indigo-800/50",
    amber: "bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 border-amber-200/70 dark:border-amber-800/50",
  }[color]

  return (
    <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-5 shadow-sm flex items-start gap-4">
      <div className={`w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 ${palette}`}>
        <IconComp size={24} />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#546862] dark:text-[#B6C2BC] m-0">
          {label}
        </p>
        <p className="text-2xl md:text-3xl font-black text-[#263C36] dark:text-[#F3EFE5] my-1 leading-none">
          {value}
        </p>
        <p className="text-xs font-medium text-[#546862] dark:text-[#B6C2BC] m-0 truncate">
          {sub}
        </p>
      </div>
    </div>
  )
}

function MiniStat({ icon, label, value, accent }) {
  const IconComp = icon
  return (
    <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 px-4 py-3.5 shadow-xs flex items-center justify-between gap-2">
      <div className="flex items-center gap-2.5 min-w-0">
        <IconComp size={18} className={`${accent} shrink-0`} />
        <span className="text-xs font-bold text-[#485E57] dark:text-[#C9C4B6] truncate">
          {label}
        </span>
      </div>
      <span className="text-base font-black text-[#263C36] dark:text-[#F3EFE5]">
        {value}
      </span>
    </div>
  )
}

function EmptyHint({ text }) {
  return (
    <p className="text-xs text-[#546862] dark:text-[#B6C2BC] bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-4 text-center m-0">
      {text}
    </p>
  )
}
