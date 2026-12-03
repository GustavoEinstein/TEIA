import React, { useState } from "react"
import { Link } from "react-router-dom"
import {
  ArrowRight,
  BookOpen,
  Lock,
  ChevronDown,
  Mail,
  MessageCircle,
  X,
  Menu,
  ShieldCheck,
  FileText,
  Scale,
  Bot,
  Heart,
  Bookmark,
  Copy,
  CheckCircle2,
  Tag,
  GraduationCap,
  Sparkles,
  Users,
  Award,
  Download,
} from "lucide-react"
import ThemeToggle from "../components/ThemeToggle"

const SpiderWebIcon = ({ size = 24, color = "currentColor", className = "" }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M12 2v20" />
    <path d="M2 12h20" />
    <path d="M4.93 4.93l14.14 14.14" />
    <path d="M19.07 4.93L4.93 19.07" />
    <path d="M12 7 L15.53 8.47 L17 12 L15.53 15.53 L12 17 L8.47 15.53 L7 12 L8.47 8.47 Z" />
    <path d="M12 3 L18.36 5.64 L21 12 L18.36 18.36 L12 21 L5.64 18.36 L3 12 L5.64 5.64 Z" />
  </svg>
)

const PILLARS = [
  {
    icon: BookOpen,
    title: "BNCC & BNCC Computação",
    desc: "Atividades organizadas por etapa, disciplina e códigos curriculares.",
  },
  {
    icon: Lock,
    title: "Revisão Duplo-Cego",
    desc: "Avaliação anônima por docentes da mesma área antes da publicação.",
  },
  {
    icon: GraduationCap,
    title: "Iniciativa Acadêmica UnB",
    desc: "Plataforma pública, gratuita e voltada à prática docente real.",
  },
  {
    icon: ShieldCheck,
    title: "Conformidade LGPD",
    desc: "Controle total de privacidade, portabilidade e sigilo de dados.",
  },
]

const FLOW_STEPS = [
  {
    num: "1",
    title: "Documente sua prática",
    desc: "Estruture o plano no formulário manual ou com apoio do planejador, registrando metodologia, prompts e relato de sala.",
  },
  {
    num: "2",
    title: "Alinhe à BNCC",
    desc: "Vincule habilidades da BNCC e da BNCC Computação para que outros professores encontrem sua aula com facilidade.",
  },
  {
    num: "3",
    title: "Valide no duplo-cego",
    desc: "Colegas da mesma disciplina analisam de forma anônima, destacam pontos fortes e sugerem melhorias construtivas.",
  },
  {
    num: "4",
    title: "Compartilhe e adapte",
    desc: "Publicada no acervo, a prática pode ser curtida, salva para aula e adaptada mantendo sempre os créditos originais.",
  },
]

const KNOWLEDGE_AREAS = [
  "Linguagens",
  "Matemática",
  "Ciências da Natureza",
  "Ciências Humanas",
  "Computação",
  "Projetos Interdisciplinares",
]

const AI_TOOLS = [
  "ChatGPT",
  "Gemini",
  "Claude",
  "Copilot",
  "Perplexity",
  "Modelos locais / abertos",
  "Geradores de imagem e áudio",
]

const FAQS = [
  {
    q: "O que é o T.E.I.A e quem pode participar?",
    a: "O T.E.I.A (Tecendo a Educação com Inteligência Artificial) é uma comunidade acadêmica vinculada à Universidade de Brasília (UnB) para professores da Educação Básica compartilharem, validarem e adaptarem práticas pedagógicas com uso consciente de IA.",
  },
  {
    q: "Preciso dominar inteligência artificial para usar a plataforma?",
    a: "Não. O ambiente foi pensado tanto para quem está começando quanto para quem já utiliza IA em sala de aula. Você pode começar explorando o acervo, salvando ideias e adaptando atividades já validadas.",
  },
  {
    q: "Como funciona a revisão por pares duplo-cego?",
    a: "Quando você submete uma produção, ela é encaminhada a professores da mesma área sem revelar sua autoria. O parecer também retorna sem identificar quem revisou, garantindo imparcialidade e troca construtiva.",
  },
  {
    q: "Meus rascunhos ficam públicos?",
    a: "Não. Seus rascunhos permanecem privados na sua conta e só seguem para revisão e publicação quando você decide enviá-los à comunidade.",
  },
  {
    q: "Como meus dados são protegidos pela LGPD?",
    a: "Você mantém controle sobre seus consentimentos, pode ocultar seu nome no ranking, baixar uma cópia completa dos seus dados a qualquer momento ou solicitar exclusão de conta com período de arrependimento de 30 dias.",
  },
]

const LandingPage = () => {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [showContactModal, setShowContactModal] = useState(false)
  const [openFaq, setOpenFaq] = useState(null)

  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans selection:bg-blue-200 dark:selection:bg-blue-900">
      {/* NAVBAR LEVE E LIMPA (DNA T.E.I.A) */}
      <nav className="fixed top-0 w-full bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 z-50 transition-colors">
        <div className="max-w-[1200px] mx-auto px-6 h-20 flex items-center justify-between">
          <a href="#inicio" className="flex items-center gap-3 no-underline">
            <div className="bg-blue-50 dark:bg-blue-900/30 p-2 rounded-full">
              <SpiderWebIcon
                size={26}
                className="text-[#1565C0] dark:text-blue-400"
              />
            </div>
            <div className="flex flex-col leading-none">
              <span className="font-black text-xl tracking-tight text-slate-900 dark:text-white">
                T.E.I.A
              </span>
              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 tracking-wide mt-0.5 hidden sm:block">
                Universidade de Brasília
              </span>
            </div>
          </a>

          <div className="hidden md:flex items-center gap-8">
            <div className="flex gap-6 text-sm font-semibold text-slate-600 dark:text-slate-300">
              <a
                href="#como-funciona"
                className="hover:text-[#1565C0] dark:hover:text-blue-400 transition-colors no-underline text-inherit"
              >
                Como funciona
              </a>
              <a
                href="#para-professores"
                className="hover:text-[#1565C0] dark:hover:text-blue-400 transition-colors no-underline text-inherit"
              >
                Para professores
              </a>
              <a
                href="#privacidade"
                className="hover:text-[#1565C0] dark:hover:text-blue-400 transition-colors no-underline text-inherit"
              >
                Privacidade
              </a>
              <a
                href="#duvidas"
                className="hover:text-[#1565C0] dark:hover:text-blue-400 transition-colors no-underline text-inherit"
              >
                Dúvidas
              </a>
            </div>
            <div className="flex items-center gap-4 border-l border-slate-200 dark:border-slate-800 pl-6">
              <ThemeToggle />
              <Link
                to="/login"
                className="text-sm font-bold text-slate-700 dark:text-slate-200 hover:text-[#1565C0] dark:hover:text-blue-400 transition-colors no-underline"
              >
                Entrar
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center bg-[#1565C0] hover:bg-blue-700 text-white text-sm font-bold px-5 py-2.5 rounded-xl transition-all shadow-sm no-underline"
              >
                Criar conta
              </Link>
            </div>
          </div>

          <div className="md:hidden flex items-center gap-3">
            <ThemeToggle />
            <button
              type="button"
              aria-label={mobileOpen ? "Fechar menu" : "Abrir menu"}
              onClick={() => setMobileOpen(!mobileOpen)}
              className="text-slate-600 dark:text-slate-300 bg-transparent border-none p-1 cursor-pointer"
            >
              {mobileOpen ? <X size={26} /> : <Menu size={26} />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden absolute top-20 left-0 w-full bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-col px-6 py-4 shadow-lg">
            <a
              href="#como-funciona"
              onClick={() => setMobileOpen(false)}
              className="py-3 font-semibold text-slate-700 dark:text-slate-200 border-b border-slate-100 dark:border-slate-800 no-underline"
            >
              Como funciona
            </a>
            <a
              href="#para-professores"
              onClick={() => setMobileOpen(false)}
              className="py-3 font-semibold text-slate-700 dark:text-slate-200 border-b border-slate-100 dark:border-slate-800 no-underline"
            >
              Para professores
            </a>
            <a
              href="#privacidade"
              onClick={() => setMobileOpen(false)}
              className="py-3 font-semibold text-slate-700 dark:text-slate-200 border-b border-slate-100 dark:border-slate-800 no-underline"
            >
              Privacidade
            </a>
            <a
              href="#duvidas"
              onClick={() => setMobileOpen(false)}
              className="py-3 font-semibold text-slate-700 dark:text-slate-200 mb-4 no-underline"
            >
              Dúvidas
            </a>
            <Link
              to="/login"
              onClick={() => setMobileOpen(false)}
              className="w-full bg-slate-100 dark:bg-slate-800 py-3 rounded-xl font-bold mb-3 text-center no-underline text-slate-800 dark:text-white"
            >
              Entrar
            </Link>
            <Link
              to="/register"
              onClick={() => setMobileOpen(false)}
              className="w-full bg-[#1565C0] text-white py-3 rounded-xl font-bold text-center no-underline"
            >
              Criar conta gratuita
            </Link>
          </div>
        )}
      </nav>

      {/* HERO LEVE, ACOLHEDOR E COM PREVIEW REAL DO FEED T.E.I.A */}
      <section
        id="inicio"
        className="pt-32 pb-16 md:pt-40 md:pb-24 bg-gradient-to-b from-[#F4F7FE] via-blue-50/30 to-white dark:from-slate-900/70 dark:via-slate-950 dark:to-slate-950"
      >
        <div className="max-w-[1200px] mx-auto px-6 grid lg:grid-cols-12 gap-12 lg:gap-14 items-center">
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-xs mb-6">
              <img
                src="/unb.png"
                alt="Universidade de Brasília"
                className="h-4 w-auto object-contain"
              />
              <span className="h-3.5 w-px bg-slate-200 dark:bg-slate-700" />
              <span className="text-xs font-bold text-[#1565C0] dark:text-blue-400">
                Projeto de Pesquisa • UnB
              </span>
            </div>

            <h1 className="text-4xl md:text-5xl font-extrabold leading-[1.13] tracking-tight text-slate-900 dark:text-white mb-5">
              A educação fica mais forte quando professores{" "}
              <span className="text-[#1565C0] dark:text-blue-400">
                tecem juntos.
              </span>
            </h1>

            <p className="text-base md:text-lg text-slate-600 dark:text-slate-400 leading-relaxed mb-8 max-w-xl">
              O <strong>T.E.I.A</strong> aproxima docentes, ideias e práticas
              validadas por pares para que a inteligência artificial faça
              sentido dentro — e não no lugar — da sala de aula.
            </p>

            <div className="flex flex-col sm:flex-row gap-3.5">
              <Link
                to="/register"
                className="inline-flex items-center justify-center gap-2 bg-[#1565C0] hover:bg-blue-700 text-white px-7 py-3.5 rounded-xl font-bold text-sm md:text-base transition-all shadow-sm no-underline"
              >
                Quero fazer parte <ArrowRight size={17} />
              </Link>
              <a
                href="#como-funciona"
                className="inline-flex items-center justify-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#1565C0]/40 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 px-7 py-3.5 rounded-xl font-bold text-sm md:text-base transition-all no-underline"
              >
                Conhecer como funciona
              </a>
            </div>
          </div>

          {/* Preview fiel ao card real do Acervo da Comunidade (MainContent.jsx) */}
          <div className="lg:col-span-6">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-[0_12px_36px_rgba(21,101,192,0.08)] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 pb-4 mb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <BookOpen size={17} className="text-[#1565C0] dark:text-blue-400" />
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                    Exemplo no Acervo da Comunidade
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 px-2.5 py-0.5 rounded-full border border-emerald-200/70 dark:border-emerald-800/60">
                  <CheckCircle2 size={12} /> Validada por pares
                </span>
              </div>

              {/* Card no estilo real do MainContent */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#FAFBFD] dark:bg-slate-950/60 p-5">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider">
                    História
                  </span>
                  <span className="inline-flex items-center gap-1 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 px-2.5 py-1 rounded-md text-[10px] font-semibold border border-slate-200 dark:border-slate-700">
                    <Bot size={13} className="text-[#1565C0] dark:text-blue-400" /> ChatGPT / Gemini
                  </span>
                </div>

                <h3 className="text-slate-900 dark:text-white font-extrabold text-lg leading-snug mb-2">
                  Simulação de fontes históricas e debate crítico sobre a Revolução Industrial
                </h3>

                <div className="flex flex-wrap items-center gap-1.5 mb-3">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-900/30 text-[#1565C0] dark:text-blue-400">
                    Ensino Médio
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    BNCC • EM13CHS102
                  </span>
                </div>

                <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed mb-4">
                  Roteiro com prompts documentados, mediação em sala e verificação crítica das respostas da IA junto aos estudantes, com anexo e relato real dos resultados.
                </p>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200/80 dark:border-slate-800">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <Tag size={13} className="text-slate-400" />
                    <span>Sequência Didática</span>
                  </div>

                  <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-900/20 text-rose-600 dark:text-rose-400">
                      <Heart size={12} className="fill-rose-500 text-rose-500" /> Curtir
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300">
                      <Bookmark size={12} className="fill-amber-500 text-amber-500" /> Salvar
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-[#1565C0] dark:text-blue-400">
                      <Copy size={12} /> Adaptar
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Lock size={13} className="text-[#1565C0] dark:text-blue-400" />
                  Revisão duplo-cego anônima entre pares
                </span>
                <span>Crédito preservado em cada adaptação</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAIXA 1: PILARES DO T.E.I.A (LEVE, EM FUNDO CLARO) */}
      <section className="border-y border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950">
        <div className="max-w-[1200px] mx-auto px-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/70 dark:divide-slate-800">
            {PILLARS.map((pillar) => {
              const Icon = pillar.icon
              return (
                <div
                  key={pillar.title}
                  className="py-7 sm:px-6 first:sm:pl-0 last:sm:pr-0 flex items-start gap-3.5"
                >
                  <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-[#1565C0] dark:text-blue-400 shrink-0">
                    <Icon size={19} />
                  </div>
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900 dark:text-white m-0 mb-1">
                      {pillar.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed m-0">
                      {pillar.desc}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* COMO FUNCIONA NA PRÁTICA */}
      <section
        id="como-funciona"
        className="py-20 md:py-24 bg-[#F4F7FE]/70 dark:bg-slate-900/30"
      >
        <div className="max-w-[1200px] mx-auto px-6">
          <div className="max-w-2xl mb-14">
            <p className="text-[#1565C0] dark:text-blue-400 font-bold text-xs uppercase tracking-widest mb-2.5">
              Como o T.E.I.A funciona
            </p>
            <h2 className="text-3xl md:text-4xl font-extrabold text-slate-900 dark:text-white leading-tight mb-3">
              Do planejamento real em sala até o acervo da comunidade.
            </h2>
            <p className="text-sm md:text-base text-slate-600 dark:text-slate-400 leading-relaxed m-0">
              Um fluxo simples e transparente para registrar o que deu certo na sua turma e aprender com as experiências de outros docentes.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {FLOW_STEPS.map((step) => (
              <article
                key={step.num}
                className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-xs"
              >
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-[#1565C0] dark:text-blue-400 font-black text-sm mb-4">
                  {step.num}
                </span>
                <h3 className="font-extrabold text-base text-slate-900 dark:text-white mb-2">
                  {step.title}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed m-0">
                  {step.desc}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* PARA PROFESSORES + FAIXA 3 (TODAS AS ÁREAS E QUALQUER IA) */}
      <section id="para-professores" className="py-20 md:py-24 bg-white dark:bg-slate-950">
        <div className="max-w-[1200px] mx-auto px-6">
          <div className="grid lg:grid-cols-12 gap-12 items-start mb-16">
            <div className="lg:col-span-5">
              <p className="text-[#1565C0] dark:text-blue-400 font-bold text-xs uppercase tracking-widest mb-2.5">
                Para todas as áreas
              </p>
              <h2 className="text-3xl md:text-4xl font-extrabold text-slate-900 dark:text-white leading-tight mb-4">
                Feito para qualquer disciplina e qualquer ferramenta de IA.
              </h2>
              <p className="text-sm md:text-base text-slate-600 dark:text-slate-400 leading-relaxed mb-7">
                O T.E.I.A não exige que você seja de Computação nem que use uma única ferramenta. O que importa é a intencionalidade pedagógica da aula e o compartilhamento honesto do caminho.
              </p>
              <Link
                to="/register"
                className="inline-flex items-center gap-2 bg-[#1565C0] hover:bg-blue-700 text-white px-6 py-3 rounded-xl font-bold text-sm transition-colors shadow-xs no-underline"
              >
                Entrar na comunidade <ArrowRight size={16} />
              </Link>
            </div>

            <div className="lg:col-span-7 grid sm:grid-cols-2 gap-5">
              <div className="bg-[#F4F7FE]/80 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6">
                <h3 className="text-xs font-black uppercase tracking-wider text-[#1565C0] dark:text-blue-400 mb-4">
                  Áreas da Educação Básica
                </h3>
                <div className="flex flex-wrap gap-2">
                  {KNOWLEDGE_AREAS.map((area) => (
                    <span
                      key={area}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-slate-950 border border-slate-200/90 dark:border-slate-800 text-slate-700 dark:text-slate-200"
                    >
                      {area}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-4 mb-0">
                  Ensino Fundamental, Ensino Médio, EJA e Educação Profissional.
                </p>
              </div>

              <div className="bg-[#F4F7FE]/80 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6">
                <h3 className="text-xs font-black uppercase tracking-wider text-[#1565C0] dark:text-blue-400 mb-4">
                  Ferramentas de IA aceitas
                </h3>
                <div className="flex flex-wrap gap-2">
                  {AI_TOOLS.map((tool) => (
                    <span
                      key={tool}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-slate-950 border border-slate-200/90 dark:border-slate-800 text-slate-700 dark:text-slate-200"
                    >
                      {tool}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-4 mb-0">
                  Filtre práticas no acervo pelo modelo ou ferramenta usada na aula.
                </p>
              </div>
            </div>
          </div>

          {/* Recursos reais da plataforma em 4 cards leves */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-10 border-t border-slate-200/80 dark:border-slate-800">
            {[
              {
                icon: Sparkles,
                title: "Planejador & Catalogação",
                desc: "Crie manualmente ou com apoio assistido de IA alinhado à BNCC e exporte a ficha em PDF.",
              },
              {
                icon: Copy,
                title: "Adaptação de Práticas",
                desc: "Salve materiais para sua aula e duplique como rascunho para sua turma preservando a autoria original.",
              },
              {
                icon: Users,
                title: "Fórum de Rascunhos",
                desc: "Troque ideias, tire dúvidas sobre prompts e construa atividades junto com colegas da rede.",
              },
              {
                icon: Award,
                title: "Jornada & Certificados",
                desc: "Acompanhe suas contribuições com XP, conquistas e certificados de participação.",
              },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.title}
                  className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5"
                >
                  <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-[#1565C0] dark:text-blue-400 flex items-center justify-center mb-4">
                    <Icon size={19} />
                  </div>
                  <h4 className="font-extrabold text-slate-900 dark:text-white text-sm mb-1.5">
                    {item.title}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed m-0">
                    {item.desc}
                  </p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* PRIVACIDADE & LGPD (LEVE, CLARA E CONCRETA) */}
      <section
        id="privacidade"
        className="py-20 md:py-24 bg-[#F4F7FE]/70 dark:bg-slate-900/30 border-y border-slate-200/80 dark:border-slate-800"
      >
        <div className="max-w-[1200px] mx-auto px-6">
          <div className="max-w-3xl mb-10">
            <p className="text-[#1565C0] dark:text-blue-400 font-bold text-xs uppercase tracking-widest mb-2.5">
              Privacidade e Conformidade
            </p>
            <h2 className="text-3xl md:text-4xl font-extrabold text-slate-900 dark:text-white leading-tight mb-4">
              Seus dados, sob o seu controle.
            </h2>
            <p className="text-sm md:text-base text-slate-600 dark:text-slate-400 leading-relaxed m-0">
              Nascido na Universidade de Brasília (UnB), o T.E.I.A segue integralmente a <strong>LGPD (Lei 13.709/2018)</strong> e o <strong>Marco Civil da Internet</strong> — com transparência sobre o que é armazenado e respeito total à autonomia docente.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-5 mb-8">
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6">
              <Lock size={19} className="text-[#1565C0] dark:text-blue-400 mb-3" />
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white mb-1.5">
                Rascunhos e autoria sob sua escolha
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed m-0">
                Você decide o que publicar, se deseja exibir seu nome na autoria e se quer participar do ranking público.
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6">
              <Download size={19} className="text-[#1565C0] dark:text-blue-400 mb-3" />
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white mb-1.5">
                Portabilidade e exclusão transparente
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed m-0">
                Baixe todos os seus dados em JSON ou solicite exclusão de conta (com período de arrependimento de 30 dias).
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6">
              <ShieldCheck size={19} className="text-emerald-600 dark:text-emerald-400 mb-3" />
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white mb-1.5">
                Segurança e backups protegidos
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed m-0">
                Autenticação com cookies HttpOnly, revisão duplo-cego anônima e backups periódicos criptografados.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/privacidade"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-[#1565C0] dark:text-blue-400 hover:border-[#1565C0]/40 transition-colors no-underline"
            >
              <ShieldCheck size={14} /> Política de Privacidade
            </Link>
            <Link
              to="/retencao"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#1565C0]/40 transition-colors no-underline"
            >
              <Scale size={14} /> Política de Retenção
            </Link>
            <Link
              to="/termos"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#1565C0]/40 transition-colors no-underline"
            >
              <FileText size={14} /> Termos de Uso
            </Link>
          </div>
        </div>
      </section>

      {/* DÚVIDAS FREQUENTES */}
      <section id="duvidas" className="py-20 md:py-24 bg-white dark:bg-slate-950">
        <div className="max-w-[820px] mx-auto px-6">
          <div className="text-center mb-12">
            <p className="text-[#1565C0] dark:text-blue-400 font-bold text-xs uppercase tracking-widest mb-2.5">
              Dúvidas Frequentes
            </p>
            <h2 className="text-3xl md:text-4xl font-extrabold text-slate-900 dark:text-white leading-tight m-0">
              Perguntas comuns antes de entrar
            </h2>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800">
            {FAQS.map((item, index) => (
              <div
                key={item.q}
                className="border-b border-slate-200 dark:border-slate-800"
              >
                <button
                  type="button"
                  aria-expanded={openFaq === index}
                  onClick={() => setOpenFaq(openFaq === index ? null : index)}
                  className="w-full py-5 flex items-center justify-between gap-4 text-left bg-transparent border-none cursor-pointer group"
                >
                  <span className="font-bold text-slate-800 dark:text-white text-base group-hover:text-[#1565C0] dark:group-hover:text-blue-400 transition-colors">
                    {item.q}
                  </span>
                  <ChevronDown
                    size={19}
                    className={`shrink-0 text-slate-400 transition-transform duration-200 ${
                      openFaq === index ? "rotate-180 text-[#1565C0] dark:text-blue-400" : ""
                    }`}
                  />
                </button>
                {openFaq === index && (
                  <p className="pb-5 text-slate-600 dark:text-slate-400 text-sm md:text-[15px] leading-relaxed pr-8 m-0">
                    {item.a}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FOOTER NO ESTILO ORIGINAL T.E.I.A (LIMPO E SEM DUPLICAÇÃO) */}
      <footer className="bg-slate-900 text-slate-300 py-14 border-t-4 border-[#1565C0]">
        <div className="max-w-[1200px] mx-auto px-6">
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-10 pb-10 border-b border-slate-800">
            <div className="lg:col-span-2">
              <div className="flex items-center gap-2.5 mb-4 text-white">
                <SpiderWebIcon size={24} className="text-blue-400" />
                <span className="font-black text-xl tracking-tight">T.E.I.A</span>
              </div>
              <p className="text-sm text-slate-400 leading-relaxed max-w-sm mb-5">
                Tecendo a Educação com Inteligência Artificial. Projeto acadêmico voltado à colaboração docente e qualidade pedagógica.
              </p>
              <div className="inline-flex items-center gap-2.5 text-xs font-semibold text-slate-300">
                <img
                  src="/unb.png"
                  alt="Universidade de Brasília"
                  className="h-5 w-auto object-contain bg-white rounded px-1 py-0.5"
                />
                <span>Universidade de Brasília (UnB)</span>
              </div>
            </div>

            <div>
              <h4 className="text-white font-bold mb-4 uppercase tracking-wider text-xs">
                Navegação
              </h4>
              <div className="flex flex-col gap-3 text-sm font-medium">
                <a
                  href="#como-funciona"
                  className="text-slate-400 hover:text-white transition-colors no-underline"
                >
                  Como funciona
                </a>
                <a
                  href="#para-professores"
                  className="text-slate-400 hover:text-white transition-colors no-underline"
                >
                  Para professores
                </a>
                <Link
                  to="/login"
                  className="text-slate-400 hover:text-white transition-colors no-underline"
                >
                  Entrar na conta
                </Link>
                <Link
                  to="/register"
                  className="text-slate-400 hover:text-white transition-colors no-underline"
                >
                  Cadastre-se
                </Link>
              </div>
            </div>

            <div>
              <h4 className="text-white font-bold mb-4 uppercase tracking-wider text-xs">
                Suporte e Legal
              </h4>
              <div className="flex flex-col gap-3 text-sm font-medium">
                <button
                  type="button"
                  onClick={() => setShowContactModal(true)}
                  className="text-left text-slate-400 hover:text-white transition-colors flex items-center gap-2 bg-transparent border-none p-0 cursor-pointer font-medium text-sm"
                >
                  <Mail size={14} /> Fale com a equipe / DPO
                </button>
                <Link
                  to="/termos"
                  className="text-slate-400 hover:text-white transition-colors no-underline"
                >
                  Termos de Uso
                </Link>
                <Link
                  to="/privacidade"
                  className="text-slate-400 hover:text-white transition-colors no-underline"
                >
                  Política de Privacidade
                </Link>
                <Link
                  to="/retencao"
                  className="text-slate-400 hover:text-white transition-colors no-underline"
                >
                  Política de Retenção
                </Link>
              </div>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
            <p className="m-0">
              © {new Date().getFullYear()} T.E.I.A — Universidade de Brasília (UnB).
            </p>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/60 border border-emerald-800/60 text-emerald-300 font-bold">
              <ShieldCheck size={13} /> Conforme LGPD (Lei 13.709/2018)
            </div>
          </div>
        </div>
      </footer>

      {/* MODAL DE CONTATO */}
      {showContactModal && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4"
          onClick={() => setShowContactModal(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-7 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Fechar janela de contato"
              onClick={() => setShowContactModal(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors bg-transparent border-none cursor-pointer"
            >
              <X size={20} />
            </button>
            <h2 className="text-2xl font-black text-slate-900 dark:text-white mb-2">
              Como podemos ajudar?
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
              Escolha o canal mais adequado para a sua necessidade.
            </p>

            <div className="flex flex-col gap-3.5">
              <button
                type="button"
                onClick={() =>
                  window.open(
                    "https://chat.whatsapp.com/EEcyH5dEb4l0WKziyBVSqU",
                    "_blank",
                    "noopener,noreferrer",
                  )
                }
                className="flex items-center gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 text-left transition-all group bg-transparent cursor-pointer"
              >
                <div className="bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 p-3 rounded-full group-hover:scale-105 transition-transform">
                  <MessageCircle size={22} />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-white m-0">
                    Suporte Rápido
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-0">
                    Dúvidas pontuais via WhatsApp.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  (window.location.href =
                    "mailto:suporte.ianaeducacaobasica.unb@gmail.com")
                }
                className="flex items-center gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-[#1565C0] hover:bg-blue-50 dark:hover:bg-blue-900/20 text-left transition-all group bg-transparent cursor-pointer"
              >
                <div className="bg-blue-100 dark:bg-blue-900/40 text-[#1565C0] dark:text-blue-400 p-3 rounded-full group-hover:scale-105 transition-transform">
                  <Mail size={22} />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-white m-0">
                    Canal Oficial & DPO
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-0">
                    suporte.ianaeducacaobasica.unb@gmail.com
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default LandingPage
