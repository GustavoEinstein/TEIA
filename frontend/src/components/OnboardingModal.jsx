import React, { useState } from "react"
import { useNavigate } from "react-router-dom"
import api from "../services/api"
import { useAuth } from "../context/AuthContext"
import {
  Sparkles,
  Scale,
  Trophy,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  X,
  BookOpen,
} from "lucide-react"

const STEPS = [
  {
    icon: Sparkles,
    badge: "Passo 1 de 3 • Criação",
    color: "bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300",
    title: "Crie ou catalogue práticas com IA e BNCC",
    description:
      "Use o Modo Assistido por IA para gerar planos alinhados às habilidades oficiais da BNCC ou catalogue uma prática que você já aplicou em sala. Seus rascunhos são salvos automaticamente para você nunca perder nada.",
    highlights: [
      "Geração assistida com consulta automática à BNCC",
      "Auto-save contra quedas de internet na escola",
      "Opção de manter sua autoria anônima ou assinada",
    ],
    ctaLabel: "Ir para Catalogar",
    ctaPath: "/dashboard/catalogar",
  },
  {
    icon: Scale,
    badge: "Passo 2 de 3 • Comunidade",
    color: "bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300",
    title: "Validação Duplo-Cego e Reutilização",
    description:
      "Cada prática passa por revisão entre pares da sua disciplina de forma anônima e construtiva. No Feed da Comunidade, você pode filtrar por BNCC, curtir, salvar para sua aula e adaptar práticas de colegas para sua turma.",
    highlights: [
      "Revisão duplo-cego com notas e sugestões de melhoria",
      "Salve práticas favoritas e adapte com 1 clique",
      "Tire dúvidas e troque experiências no Fórum",
    ],
    ctaLabel: "Explorar Revisão",
    ctaPath: "/dashboard/revisao",
  },
  {
    icon: Trophy,
    badge: "Passo 3 de 3 • Reconhecimento",
    color: "bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300",
    title: "Ganhe XP, Conquistas e Certificado UnB",
    description:
      "Ao compartilhar práticas aprovadas, revisar materiais de colegas e ajudar no fórum, você acumula XP, sobe de nível docente e desbloqueia medalhas de reconhecimento da rede T.E.I.A.",
    highlights: [
      "XP por revisões, práticas aprovadas e participação no Fórum",
      "Acompanhe seu progresso no Perfil e no Ranking (com opção de privacidade LGPD)",
      "Reabra este guia quando quiser em Perfil → Notificações & Preferências",
    ],
    ctaLabel: "Começar agora!",
    ctaPath: null,
  },
]

const OnboardingModal = ({ isOpen, onClose }) => {
  const navigate = useNavigate()
  const { updateUser } = useAuth()
  const [stepIndex, setStepIndex] = useState(0)
  const [saving, setSaving] = useState(false)

  if (!isOpen) return null

  const step = STEPS[stepIndex]
  const Icon = step.icon
  const isLast = stepIndex === STEPS.length - 1

  const finishOnboarding = async (targetPath = null) => {
    setSaving(true)
    try {
      await api.post("api/user/onboarding-complete/", { reset: false })
      updateUser({ onboarding_concluido: true })
    } catch {
      /* não bloqueia o docente se falhar */
    } finally {
      setSaving(false)
      onClose()
      if (targetPath) navigate(targetPath)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4 animate-fade-in"
    >
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Topo */}
        <div className="bg-gradient-to-r from-[#1565C0] to-indigo-700 px-6 py-5 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BookOpen size={20} />
            <span className="font-extrabold text-sm tracking-wide uppercase">
              Bem-vindo(a) ao T.E.I.A
            </span>
          </div>
          <button
            type="button"
            aria-label="Fechar guia inicial"
            onClick={() => finishOnboarding()}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white border-none cursor-pointer transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Conteúdo do passo */}
        <div className="p-6 md:p-7">
          <div className="flex items-center justify-between mb-4">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold ${step.color}`}
            >
              <Icon size={14} /> {step.badge}
            </span>
            <div className="flex items-center gap-1.5">
              {STEPS.map((_, idx) => (
                <span
                  key={idx}
                  className={`h-2 rounded-full transition-all ${
                    idx === stepIndex
                      ? "w-6 bg-[#1565C0] dark:bg-blue-400"
                      : idx < stepIndex
                        ? "w-2 bg-emerald-500"
                        : "w-2 bg-slate-200 dark:bg-slate-700"
                  }`}
                />
              ))}
            </div>
          </div>

          <h2
            id="onboarding-title"
            className="text-xl md:text-2xl font-black text-slate-900 dark:text-white mb-3 leading-snug"
          >
            {step.title}
          </h2>

          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-5">
            {step.description}
          </p>

          <ul className="space-y-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl p-4 mb-6 list-none m-0">
            {step.highlights.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2.5 text-xs md:text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                <CheckCircle2
                  size={16}
                  className="text-emerald-500 shrink-0 mt-0.5"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {/* Rodapé */}
          <div className="flex items-center justify-between gap-3">
            <div>
              {stepIndex > 0 ? (
                <button
                  type="button"
                  onClick={() => setStepIndex((i) => i - 1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 cursor-pointer"
                >
                  <ArrowLeft size={14} /> Voltar
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => finishOnboarding()}
                  className="px-3 py-2 text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-700 bg-transparent border-none cursor-pointer"
                >
                  Pular guia
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {!isLast ? (
                <button
                  type="button"
                  onClick={() => setStepIndex((i) => i + 1)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-[#1565C0] hover:bg-blue-700 text-white border-none cursor-pointer shadow-md shadow-blue-500/20"
                >
                  Próximo <ArrowRight size={16} />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => finishOnboarding()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-emerald-600 hover:bg-emerald-700 text-white border-none cursor-pointer shadow-md shadow-emerald-500/20 disabled:opacity-60"
                >
                  <CheckCircle2 size={16} />{" "}
                  {saving ? "Salvando..." : "Começar a usar o T.E.I.A!"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default OnboardingModal
