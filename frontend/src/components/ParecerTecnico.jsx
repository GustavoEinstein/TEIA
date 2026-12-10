import React from "react"
import {
  BarChart3,
  CheckCircle2,
  AlertTriangle,
  User,
  ThumbsUp,
  Star,
} from "lucide-react"

/**
 * Componente compartilhado para exibir pareceres e notas da revisão duplo-cego.
 * Utilizado em DetalharProducao.jsx e FormRevisao.jsx.
 */
const ParecerTecnico = ({ producao }) => {
  if (
    !producao ||
    !producao.avaliacoes_detalhadas ||
    producao.avaliacoes_detalhadas.length === 0
  ) {
    return null
  }

  const avaliacoes = producao.avaliacoes_detalhadas

  return (
    <div className="mt-10 border-t border-[#C49A65]/35 dark:border-[#C49A65]/25 pt-8">
      <div className="flex items-center gap-3 mb-6">
        <BarChart3 size={24} className="text-[#762F3D] dark:text-[#D4AD7A]" />
        <div>
          <h3 className="text-xl font-extrabold text-[#263C36] dark:text-[#F3EFE5] m-0">
            Histórico de Revisão
          </h3>
          <p className="text-sm text-[#546862] dark:text-[#B6C2BC] m-0">
            Detalhamento dos avaliadores sobre esta prática.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-6">
        {avaliacoes.map((aval) => (
          <ReviewCard key={aval.ordem} avaliacao={aval} />
        ))}
      </div>
    </div>
  )
}

const ReviewCard = ({ avaliacao }) => {
  const isAprovado = avaliacao.aprovado
  const { notas = {}, pontos_fortes, pontos_melhoria, ordem } = avaliacao

  return (
    <div
      className={`rounded-xl border overflow-hidden bg-[#FAF7F0] dark:bg-[#1B2A26] ${
        isAprovado
          ? "border-emerald-200 dark:border-emerald-800/50"
          : "border-red-200 dark:border-red-800/50"
      }`}
    >
      <div
        className={`px-6 py-4 flex justify-between items-center ${
          isAprovado
            ? "bg-emerald-50 dark:bg-emerald-900/20 border-b border-emerald-200 dark:border-emerald-800/50"
            : "bg-red-50 dark:bg-red-900/20 border-b border-red-200 dark:border-red-800/50"
        }`}
      >
        <div
          className={`flex items-center gap-2 font-black text-sm ${
            isAprovado
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-red-700 dark:text-red-400"
          }`}
        >
          {isAprovado ? (
            <CheckCircle2 size={20} />
          ) : (
            <AlertTriangle size={20} />
          )}
          <span>PARECER DO {ordem}º AVALIADOR</span>
        </div>
        <div
          className={`px-3 py-1 rounded-full text-[10px] font-black tracking-widest border ${
            isAprovado
              ? "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-700"
              : "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-400 border-red-300 dark:border-red-700"
          }`}
        >
          {isAprovado ? "APROVADO" : "AJUSTES"}
        </div>
      </div>

      <div className="p-6">
        <h4 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-4 flex items-center gap-2">
          <BarChart3 size={16} /> Notas Atribuídas
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <ScoreItem label="Coerência Pedagógica" valor={notas.coerencia || 0} />
          <ScoreItem label="Qualidade do Prompt" valor={notas.qualidade || 0} />
          <ScoreItem label="Metodologia Ativa" valor={notas.metodologia || 0} />
          <ScoreItem label="Critérios de Avaliação" valor={notas.avaliacao || 0} />
          <ScoreItem label="Inclusão" valor={notas.inclusao || 0} />
          <ScoreItem label="Inovação" valor={notas.inovacao || 0} />
        </div>

        <hr className="border-slate-100 dark:border-slate-800 mb-6" />
        <h4 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-4 flex items-center gap-2">
          <User size={16} /> Comentários do Revisor
        </h4>

        <div className="flex flex-col gap-4">
          {pontos_fortes && (
            <div className="bg-emerald-50 dark:bg-emerald-900/10 border-l-4 border-emerald-500 p-4 rounded-r-lg">
              <div className="flex items-center gap-2 text-xs font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-widest mb-2">
                <ThumbsUp size={16} /> Pontos Fortes
              </div>
              <p className="text-sm text-emerald-800 dark:text-emerald-300 m-0 whitespace-pre-line">
                {pontos_fortes}
              </p>
            </div>
          )}
          {pontos_melhoria && (
            <div className="bg-red-50 dark:bg-red-900/10 border-l-4 border-red-500 p-4 rounded-r-lg">
              <div className="flex items-center gap-2 text-xs font-black text-red-700 dark:text-red-400 uppercase tracking-widest mb-2">
                <AlertTriangle size={16} /> Melhorias
              </div>
              <p className="text-sm text-red-800 dark:text-red-300 m-0 whitespace-pre-line">
                {pontos_melhoria}
              </p>
            </div>
          )}
          {!pontos_fortes && !pontos_melhoria && avaliacao.feedback_texto && (
            <div className="bg-slate-50 dark:bg-slate-800/50 border-l-4 border-slate-400 p-4 rounded-r-lg">
              <p className="text-sm text-[#485E57] dark:text-[#C9C4B6] m-0 whitespace-pre-line">
                {avaliacao.feedback_texto}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

const ScoreItem = ({ label, valor }) => (
  <div className="flex justify-between items-center bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-lg border border-[#C49A65]/40 dark:border-[#C49A65]/25">
    <span className="text-xs font-bold text-[#485E57] dark:text-[#C9C4B6]">
      {label}
    </span>
    <div className="flex items-center gap-2">
      <div className="flex" aria-label={`Nota ${valor} de 5`}>
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            size={14}
            className={
              star <= valor
                ? valor <= 2
                  ? "fill-red-500 text-red-500"
                  : "fill-amber-400 text-amber-400"
                : "fill-slate-200 text-slate-200 dark:fill-slate-700 dark:text-slate-700"
            }
          />
        ))}
      </div>
      <span
        className={`text-xs font-black ${
          valor <= 2 ? "text-red-600" : "text-emerald-600"
        }`}
      >
        {valor}/5
      </span>
    </div>
  </div>
)

export default ParecerTecnico
