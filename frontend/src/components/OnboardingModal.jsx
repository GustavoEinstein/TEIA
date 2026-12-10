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
    color: "bg-[#F3EFE5] dark:bg-[#263C36] text-[#762F3D] dark:text-[#D4AD7A] border border-[#C49A65]/40",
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
    color: "bg-[#F3EFE5] dark:bg-[#263C36] text-[#263C36] dark:text-[#D4AD7A] border border-[#C49A65]/40",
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
    color: "bg-[#F3EFE5] dark:bg-[#263C36] text-[#9A6F3B] dark:text-[#D4AD7A] border border-[#C49A65]/50",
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
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-[#141F1C]/75 backdrop-blur-sm p-4 animate-fade-in"
    >
      <div className="w-full max-w-lg bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/50 shadow-2xl overflow-hidden text-[#263C36] dark:text-[#F3EFE5]">
        {/* Topo */}
        <div className="bg-[#263C36] px-6 py-5 text-[#F3EFE5] border-b border-[#C49A65]/35 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BookOpen size={19} className="text-[#C49A65]" />
            <span className="font-editorial text-sm font-medium tracking-wide">
              Bem-vindo(a) ao T.E.I.A.
            </span>
          </div>
          <button
            type="button"
            aria-label="Fechar guia inicial"
            onClick={() => finishOnboarding()}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[#F3EFE5] border-none cursor-pointer transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Conteúdo do passo */}
        <div className="p-6 md:p-7">
          <div className="flex items-center justify-between mb-4">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${step.color}`}
            >
              <Icon size={14} /> {step.badge}
            </span>
            <div className="flex items-center gap-1.5">
              {STEPS.map((_, idx) => (
                <span
                  key={idx}
                  className={`h-2 rounded-full transition-all ${
                    idx === stepIndex
                      ? "w-6 bg-[#762F3D] dark:bg-[#D4AD7A]"
                      : idx < stepIndex
                        ? "w-2 bg-[#C49A65]"
                        : "w-2 bg-[#D5CEBF] dark:bg-[#2E423C]"
                  }`}
                />
              ))}
            </div>
          </div>

          <h2
            id="onboarding-title"
            className="font-editorial text-xl md:text-2xl font-medium text-[#263C36] dark:text-[#F3EFE5] mb-3 leading-snug"
          >
            {step.title}
          </h2>

          <p className="text-sm text-[#485E57] dark:text-[#C9C4B6] leading-relaxed mb-5">
            {step.description}
          </p>

          <ul className="space-y-2.5 bg-[#F3EFE5]/90 dark:bg-[#141F1C]/80 border border-[#C49A65]/35 rounded-xl p-4 mb-6 list-none m-0">
            {step.highlights.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2.5 text-xs md:text-sm font-medium text-[#263C36] dark:text-[#EAE4D6]"
              >
                <CheckCircle2
                  size={16}
                  className="text-[#C49A65] shrink-0 mt-0.5"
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
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold border border-[#C49A65]/50 bg-[#F3EFE5] dark:bg-[#263C36] text-[#263C36] dark:text-[#F3EFE5] hover:bg-[#EAE4D6] cursor-pointer"
                >
                  <ArrowLeft size={14} /> Voltar
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => finishOnboarding()}
                  className="px-3 py-2 text-xs font-semibold text-[#546862] dark:text-[#B6C2BC] hover:text-[#762F3D] bg-transparent border-none cursor-pointer"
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
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-medium bg-[#762F3D] hover:bg-[#5E232F] text-[#F3EFE5] border-none cursor-pointer shadow-sm"
                >
                  Próximo <ArrowRight size={16} />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => finishOnboarding()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-medium bg-[#263C36] hover:bg-[#1D2F2A] dark:bg-[#762F3D] dark:hover:bg-[#5E232F] text-[#F3EFE5] border-none cursor-pointer shadow-sm disabled:opacity-60"
                >
                  <CheckCircle2 size={16} />{" "}
                  {saving ? "Salvando..." : "Começar a usar o T.E.I.A.!"}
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
