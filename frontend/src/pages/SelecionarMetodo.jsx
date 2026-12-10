import React, { useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  ArrowLeft, Keyboard, GitMerge, Sparkles, Mic,
  FileEdit, ShieldCheck, Users, Award, ArrowRight,
  Wand2, Radio,
} from "lucide-react"
import { useAuth } from "../context/AuthContext"

function detectSavedDraft() {
  try {
    const assistidoRaw = localStorage.getItem("teia_assistido_draft")
    if (assistidoRaw) {
      const parsed = JSON.parse(assistidoRaw)
      if (parsed && typeof parsed.rawText === "string" && parsed.rawText.trim().length > 10) {
        return {
          type: "assistido",
          label: "Catalogação com IA",
          route: "/dashboard/catalogar/assistido",
          storageKey: "teia_assistido_draft",
        }
      }
    }
  } catch {
    // ignora JSON inválido
  }

  try {
    const manualRaw = localStorage.getItem("producao_autosave_draft")
    if (manualRaw) {
      const parsed = JSON.parse(manualRaw)
      const hasContent =
        parsed &&
        ((parsed.titulo && parsed.titulo.trim().length > 0) ||
          (parsed.experiencia && parsed.experiencia.trim().length > 10))
      if (hasContent) {
        return {
          type: "manual",
          label: parsed.titulo?.trim() ? `Prática Original ("${parsed.titulo.trim()}")` : "Prática Original",
          route: "/dashboard/catalogar/manual",
          storageKey: "producao_autosave_draft",
        }
      }
    }
  } catch {
    // ignora JSON inválido
  }

  return null
}

const SelecionarMetodo = () => {
  const navigate = useNavigate()
  const { user } = useAuth()
  const isSuperuser = user?.is_superuser === true
  const [savedDraft, setSavedDraft] = useState(() => detectSavedDraft())

  const handleDiscardDraft = () => {
    if (!savedDraft) return
    localStorage.removeItem(savedDraft.storageKey)
    setSavedDraft(detectSavedDraft())
  }

  return (
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] p-4 sm:p-6 md:p-10 pb-20 transition-colors duration-200">
      <div className="w-full max-w-5xl mx-auto flex flex-col items-center">
        {/* Botão Voltar */}
        <div className="w-full mb-6">
          <button
            type="button"
            onClick={() => navigate("/dashboard")}
            className="inline-flex items-center gap-2 text-[#546862] dark:text-[#B6C2BC] hover:text-[#762F3D] dark:hover:text-[#D4AD7A] font-bold text-sm transition-colors"
          >
            <ArrowLeft size={17} /> Voltar ao Início
          </button>
        </div>

        {/* Cabeçalho */}
        <div className="text-center max-w-2xl mb-8">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-blue-100/80 dark:bg-blue-900/30 text-[#762F3D] dark:text-[#D4AD7A] border border-[#C49A65]/45 dark:border-[#C49A65]/30/60 mb-4">
            <Wand2 size={13} /> Nova Catalogação Pedagógica
          </span>
          <h2 className="text-3xl md:text-4xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight mb-3">
            Como você deseja catalogar?
          </h2>
          <p className="text-sm sm:text-base text-[#546862] dark:text-[#B6C2BC] leading-relaxed">
            Escolha a forma mais confortável para registrar sua prática com IA na comunidade T.E.I.A.
          </p>
        </div>

        {/* Banner de Rascunho Salvo */}
        {savedDraft && (
          <div className="w-full mb-7 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <FileEdit size={19} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-amber-950 dark:text-amber-200 leading-snug">
                  Você tem um rascunho salvo em andamento
                </p>
                <p className="text-xs text-amber-800/80 dark:text-amber-300/80 truncate">
                  {savedDraft.label} — retome exatamente de onde parou.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDiscardDraft}
                className="px-3 py-2 rounded-xl text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors"
              >
                Descartar
              </button>
              <button
                type="button"
                onClick={() => navigate(savedDraft.route)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black shadow-sm transition-colors"
              >
                Continuar rascunho <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Grade 2x2 de Métodos */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full">
          {/* Card 1: Catalogar com IA */}
          <button
            type="button"
            onClick={() => navigate("/dashboard/catalogar/assistido")}
            className="text-left bg-gradient-to-br from-purple-50/80 via-white to-white dark:from-purple-950/30 dark:via-slate-900 dark:to-slate-900 border-2 border-purple-200 hover:border-purple-500 dark:border-purple-900/60 dark:hover:border-purple-500 rounded-2xl p-7 flex flex-col justify-between cursor-pointer hover:shadow-xl hover:-translate-y-1 transition-all duration-300 group relative overflow-hidden"
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-5">
                <div className="w-14 h-14 rounded-2xl bg-purple-100 dark:bg-purple-900/40 border border-purple-200/80 dark:border-purple-800/60 flex items-center justify-center group-hover:bg-purple-600 transition-colors shadow-sm">
                  <Sparkles
                    size={28}
                    className="text-purple-600 dark:text-purple-300 group-hover:text-white transition-colors"
                  />
                </div>
                <span className="px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                  Recomendado
                </span>
              </div>

              <h3 className="text-xl font-black text-purple-800 dark:text-purple-300 mb-2">
                Catalogar com IA
              </h3>
              <p className="text-sm text-[#4C625B] dark:text-[#B6C2BC] leading-relaxed mb-6">
                Cole o rascunho da sua aula ou anotações livres e deixe o assistente inteligente
                extrair BNCC, metodologia, recursos e preencher os campos para você.
              </p>
            </div>

            <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-purple-700 dark:text-purple-400 group-hover:gap-2.5 transition-all">
              Usar Assistente IA <ArrowRight size={16} />
            </span>
          </button>

          {/* Card 2: Criar Releitura */}
          <button
            type="button"
            onClick={() => navigate("/dashboard/catalogar/base")}
            className="text-left bg-gradient-to-br from-blue-50/70 via-white to-white dark:from-blue-950/25 dark:via-slate-900 dark:to-slate-900 border-2 border-blue-100 hover:border-[#762F3D] dark:border-blue-900/50 dark:hover:border-blue-500 rounded-2xl p-7 flex flex-col justify-between cursor-pointer hover:shadow-xl hover:-translate-y-1 transition-all duration-300 group"
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-5">
                <div className="w-14 h-14 rounded-2xl bg-blue-100/80 dark:bg-blue-900/40 border border-blue-200/80 dark:border-blue-800/60 flex items-center justify-center group-hover:bg-[#762F3D] transition-colors shadow-sm">
                  <GitMerge
                    size={28}
                    className="text-[#762F3D] dark:text-[#D4AD7A] group-hover:text-white transition-colors"
                  />
                </div>
                <span className="px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-blue-100/80 dark:bg-blue-900/40 text-[#762F3D] dark:text-[#D4AD7A] border border-[#C49A65]/45 dark:border-[#C49A65]/30/60">
                  A partir do acervo
                </span>
              </div>

              <h3 className="text-xl font-black text-[#762F3D] dark:text-[#D4AD7A] mb-2">
                Criar Releitura
              </h3>
              <p className="text-sm text-[#4C625B] dark:text-[#B6C2BC] leading-relaxed mb-6">
                Escolha uma prática já validada pela comunidade e adapte para a realidade da sua
                turma, escola, recursos disponíveis ou ferramenta de IA preferida.
              </p>
            </div>

            <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#762F3D] dark:text-[#D4AD7A] group-hover:gap-2.5 transition-all">
              Buscar no Acervo <ArrowRight size={16} />
            </span>
          </button>

          {/* Card 3: Prática Original */}
          <button
            type="button"
            onClick={() => navigate("/dashboard/catalogar/manual")}
            className="text-left bg-[#FAF7F0] dark:bg-[#1B2A26] border-2 border-slate-200 hover:border-slate-400 dark:border-slate-800 dark:hover:border-slate-600 rounded-2xl p-7 flex flex-col justify-between cursor-pointer hover:shadow-xl hover:-translate-y-1 transition-all duration-300 group"
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-5">
                <div className="w-14 h-14 rounded-2xl bg-[#EAE4D6] dark:bg-[#223530] border border-[#C49A65]/40 dark:border-[#C49A65]/25 flex items-center justify-center group-hover:bg-slate-800 dark:group-hover:bg-slate-700 transition-colors shadow-sm">
                  <Keyboard
                    size={28}
                    className="text-[#3B514A] dark:text-[#D7D2C6] group-hover:text-white transition-colors"
                  />
                </div>
                <span className="px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-[#EAE4D6] dark:bg-[#223530] text-[#485E57] dark:text-[#C9C4B6] border border-[#C49A65]/40 dark:border-[#C49A65]/25">
                  Controle total
                </span>
              </div>

              <h3 className="text-xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-2">
                Prática Original
              </h3>
              <p className="text-sm text-[#4C625B] dark:text-[#B6C2BC] leading-relaxed mb-6">
                Crie uma produção totalmente nova do zero, preenchendo cada detalhe do formulário
                pedagógico com a sua própria experiência em sala de aula.
              </p>
            </div>

            <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#263C36] dark:text-[#F3EFE5] group-hover:text-[#762F3D] dark:group-hover:text-[#D4AD7A] group-hover:gap-2.5 transition-all">
              Começar do zero <ArrowRight size={16} />
            </span>
          </button>

          {/* Card 4: Catalogação por Voz (Liberado apenas para superusuário em fase de testes; professores veem o card original 'Em desenvolvimento') */}
          {isSuperuser ? (
            <button
              type="button"
              onClick={() => navigate("/dashboard/catalogar/voz")}
              className="group text-left bg-[#FAF7F0] dark:bg-[#1B2A26] border-2 border-[#C49A65]/45 dark:border-[#C49A65]/30/70 hover:border-[#762F3D] dark:hover:border-[#D4AD7A] rounded-2xl p-7 flex flex-col justify-between shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300 cursor-pointer relative overflow-hidden"
            >
              <div className="absolute -top-10 -right-10 w-32 h-32 rounded-full bg-blue-100/70 dark:bg-blue-900/20 blur-2xl pointer-events-none" />

              <div>
                <div className="flex items-center justify-between gap-3 mb-5">
                  <div className="relative w-14 h-14 rounded-2xl bg-[#762F3D] text-white flex items-center justify-center shadow-md shadow-blue-900/15 group-hover:scale-105 transition-transform">
                    <Mic size={26} />
                    <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500 border-2 border-white dark:border-slate-900" />
                    </span>
                  </div>

                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-[#F3EFE5] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A] border border-[#C49A65]/45 dark:border-[#C49A65]/30/70">
                    <Radio size={12} /> Beta • Superusuário
                  </span>
                </div>

                <h3 className="text-xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-2 group-hover:text-[#762F3D] dark:group-hover:text-[#D4AD7A] transition-colors">
                  Catalogação por Voz
                </h3>
                <p className="text-sm text-[#4C625B] dark:text-[#B6C2BC] leading-relaxed mb-6">
                  Conte como foi a sua aula falando pelo microfone — a IA do T.E.I.A transcreve
                  o relato e organiza automaticamente os campos pedagógicos e a BNCC para sua revisão.
                </p>
              </div>

              <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#762F3D] dark:text-[#D4AD7A] group-hover:gap-2.5 transition-all">
                Testar catalogação por voz <ArrowRight size={16} />
              </span>
            </button>
          ) : (
            <div
              aria-disabled="true"
              className="text-left bg-gradient-to-br from-rose-50/70 via-amber-50/40 to-white dark:from-rose-950/20 dark:via-slate-900 dark:to-slate-900 border-2 border-dashed border-rose-300/80 dark:border-rose-800/60 rounded-2xl p-7 flex flex-col justify-between select-none relative overflow-hidden"
            >
              <div className="absolute -top-10 -right-10 w-32 h-32 rounded-full bg-rose-200/30 dark:bg-rose-900/20 blur-2xl pointer-events-none" />

              <div>
                <div className="flex items-center justify-between gap-3 mb-5">
                  <div className="relative w-14 h-14 rounded-2xl bg-gradient-to-br from-rose-500 to-orange-500 text-white flex items-center justify-center shadow-md shadow-rose-500/20">
                    <Mic size={26} />
                    <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-rose-500 border-2 border-white dark:border-slate-900" />
                    </span>
                  </div>

                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70">
                    <Radio size={12} /> Em desenvolvimento
                  </span>
                </div>

                <h3 className="text-xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-2">
                  Catalogação por Voz
                </h3>
                <p className="text-sm text-[#4C625B] dark:text-[#B6C2BC] leading-relaxed mb-6">
                  Em breve, você poderá contar como foi sua aula falando — como em um áudio rápido —
                  e a IA do T.E.I.A vai transcrever e estruturar sua prática automaticamente.
                </p>
              </div>

              <div className="inline-flex items-center gap-2 text-xs font-extrabold text-rose-600 dark:text-rose-400">
                <span>Novidade sendo preparada para os professores</span>
              </div>
            </div>
          )}
        </div>

        {/* Mini-guia de como a prática vai ao ar */}
        <div className="w-full mt-8 bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5 sm:p-6 shadow-sm">
          <p className="text-[11px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 mb-4 text-center sm:text-left">
            Como sua prática vai ao ar na comunidade
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#F3EFE5] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A] flex items-center justify-center shrink-0">
                <ShieldCheck size={18} />
              </div>
              <div>
                <p className="text-xs font-black text-[#263C36] dark:text-[#F3EFE5]">1. Registro seguro e anônimo</p>
                <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-0.5">
                  Sua autoria permanece oculta por padrão; você decide depois se quer exibir seu nome.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <Users size={18} />
              </div>
              <div>
                <p className="text-xs font-black text-[#263C36] dark:text-[#F3EFE5]">2. Revisão por pares</p>
                <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-0.5">
                  Colegas da mesma disciplina avaliam de forma duplo-cega e enviam feedback construtivo.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Award size={18} />
              </div>
              <div>
                <p className="text-xs font-black text-[#263C36] dark:text-[#F3EFE5]">3. Publicação + XP</p>
                <p className="text-xs text-[#546862] dark:text-[#B6C2BC] mt-0.5">
                  Aprovada, a prática inspira toda a rede e você acumula pontos no Hall da Fama.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default SelecionarMetodo
