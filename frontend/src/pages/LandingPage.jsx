import React, { useState } from "react"
import { Link } from "react-router-dom"
import {
  ArrowRight,
  BookOpen,
  Scale,
  Users,
  ShieldCheck,
  ChevronDown,
  Menu,
  X,
  FileCheck2,
  Lock,
  Sparkles,
} from "lucide-react"
import { useAuth } from "../context/AuthContext"

const PILARES = [
  {
    numero: "01",
    titulo: "IA Pedagógica Alinhada à BNCC",
    descricao:
      "Apoio estruturado para redigir e catalogar planos de aula com conferência rigorosa das habilidades oficiais da BNCC, preservando integralmente a autoria e o olhar didático do docente.",
    icon: Sparkles,
  },
  {
    numero: "02",
    titulo: "Revisão por Pares Duplo-Cega",
    descricao:
      "Cada prática submetida passa por leitura anônima e construtiva entre professores, apoiada por uma rubrica pedagógica transparente que fortalece a consistência antes da publicação.",
    icon: Scale,
  },
  {
    numero: "03",
    titulo: "Acervo Público e Colaborativo",
    descricao:
      "Uma rede viva de experiências reais da educação pública, organizada por componente curricular, etapa e habilidade, pronta para ser consultada e adaptada a diferentes contextos escolares.",
    icon: Users,
  },
]

const JORNADA = [
  {
    romano: "I",
    titulo: "Planeje ou Relate",
    resumo:
      "Documente uma experiência já vivida em sala de aula ou estruture um novo plano com auxílio editorial e busca direta pelas habilidades da BNCC.",
  },
  {
    romano: "II",
    titulo: "Valide entre Pares",
    resumo:
      "Colegas da rede avaliam a prática de forma anônima e criteriosa, sugerindo aprimoramentos pedagógicos e garantindo rigor sem exposição pessoal.",
  },
  {
    romano: "III",
    titulo: "Compartilhe na Rede",
    resumo:
      "Aprovada pela comunidade docente, a produção passa a integrar o acervo aberto do T.E.I.A., fortalecendo o repertório coletivo da escola pública.",
  },
]

const FAQ_ITEMS = [
  {
    pergunta: "Quem pode criar conta e participar do T.E.I.A.?",
    resposta:
      "A plataforma é voltada a professores, coordenadores pedagógicos e pesquisadores vinculados à educação pública e à formação docente. Os cadastros passam por verificação administrativa para zelar pela integridade da comunidade.",
  },
  {
    pergunta: "O acesso à plataforma possui algum custo?",
    resposta:
      "Não. O T.E.I.A. é uma iniciativa acadêmica de interesse público vinculada à Universidade de Brasília (UnB), de acesso gratuito para docentes, sem anúncios e sem comercialização de dados.",
  },
  {
    pergunta: "Como funciona a revisão por pares duplo-cega?",
    resposta:
      "Quando um professor submete uma prática para a comunidade, sua identidade não é exibida aos revisores, e a identidade dos revisores também permanece protegida. A avaliação segue critérios pedagógicos objetivos e busca aprimorar o trabalho coletivamente.",
  },
  {
    pergunta: "A inteligência artificial substitui o planejamento do professor?",
    resposta:
      "De forma alguma. A IA atua apenas como apoio para organizar ideias, estruturar etapas didáticas e sugerir habilidades oficiais da BNCC. Toda decisão pedagógica, revisão de conteúdo e validação final pertence aos docentes.",
  },
  {
    pergunta: "Como meus dados pessoais e produções são protegidos?",
    resposta:
      "Seguimos a Lei Geral de Proteção de Dados (LGPD) desde a arquitetura: consentimento claro, controle sobre preferências de privacidade, processamento institucional sem envio de dados pessoais a fins comerciais e políticas transparentes de retenção e exclusão.",
  },
]

function WovenWebBackdrop() {
  return (
    <svg
      viewBox="0 0 560 520"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="pointer-events-none select-none w-full h-full"
    >
      {/* Fios orgânicos externos em Dourado Envelhecido */}
      <path
        d="M42 78 C 165 36, 330 48, 512 126"
        stroke="#C49A65"
        strokeWidth="1.05"
        strokeOpacity="0.58"
      />
      <path
        d="M18 194 C 150 112, 344 102, 534 218"
        stroke="#C49A65"
        strokeWidth="0.95"
        strokeOpacity="0.46"
      />
      <path
        d="M36 364 C 180 282, 355 292, 526 392"
        stroke="#C49A65"
        strokeWidth="1"
        strokeOpacity="0.52"
      />
      <path
        d="M84 468 C 224 410, 364 408, 496 462"
        stroke="#C49A65"
        strokeWidth="0.85"
        strokeOpacity="0.42"
      />

      {/* Fios transversais delicados em Vinho Profundo */}
      <path
        d="M116 24 C 164 168, 178 332, 128 494"
        stroke="#762F3D"
        strokeWidth="0.95"
        strokeOpacity="0.34"
      />
      <path
        d="M286 16 C 254 176, 266 346, 318 504"
        stroke="#762F3D"
        strokeWidth="0.9"
        strokeOpacity="0.28"
      />
      <path
        d="M454 44 C 410 182, 404 338, 466 486"
        stroke="#762F3D"
        strokeWidth="0.95"
        strokeOpacity="0.32"
      />

      {/* Curvas de tecelagem diagonal */}
      <path
        d="M66 132 Q 272 248 488 92"
        stroke="#762F3D"
        strokeWidth="0.8"
        strokeDasharray="3 5"
        strokeOpacity="0.3"
      />
      <path
        d="M52 412 Q 282 260 508 326"
        stroke="#C49A65"
        strokeWidth="0.9"
        strokeOpacity="0.48"
      />

      {/* Nós sutis da teia */}
      <circle cx="148" cy="112" r="3.2" fill="#C49A65" fillOpacity="0.72" />
      <circle cx="432" cy="114" r="3" fill="#762F3D" fillOpacity="0.58" />
      <circle cx="158" cy="316" r="2.8" fill="#762F3D" fillOpacity="0.5" />
      <circle cx="426" cy="348" r="3.4" fill="#C49A65" fillOpacity="0.75" />
      <circle cx="272" cy="436" r="2.6" fill="#C49A65" fillOpacity="0.68" />
      <circle cx="72" cy="186" r="2.2" fill="#762F3D" fillOpacity="0.45" />
      <circle cx="498" cy="212" r="2.4" fill="#C49A65" fillOpacity="0.6" />
    </svg>
  )
}

export default function LandingPage() {
  const { isAuthenticated } = useAuth()
  const [openFaq, setOpenFaq] = useState(0)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  return (
    <div className="min-h-screen bg-[#F3EFE5] text-[#263C36] font-sans-clean antialiased selection:bg-[#762F3D]/15 selection:text-[#762F3D]">
      {/* ==================== NAVEGAÇÃO EDITORIAL ==================== */}
      <header className="sticky top-0 z-40 bg-[#F3EFE5]/92 backdrop-blur-md border-b border-[#C49A65]/30">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-20 flex items-center justify-between gap-6">
          <Link to="/" className="flex items-center gap-3.5 group">
            <div className="w-10 h-10 rounded-full bg-[#FAF7F0] border border-[#C49A65]/55 flex items-center justify-center p-1.5 shadow-xs">
              <img
                src="/unb.png"
                alt="Brasão da Universidade de Brasília"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="leading-tight">
              <span className="block font-editorial text-xl font-semibold tracking-wide text-[#263C36] group-hover:text-[#762F3D] transition-colors">
                T.E.I.A.
              </span>
              <span className="block text-[10px] uppercase tracking-[0.18em] text-[#5B6E68] font-medium">
                Universidade de Brasília
              </span>
            </div>
          </Link>

          <nav aria-label="Navegação principal" className="hidden md:flex items-center gap-8 text-sm font-medium text-[#3B514A]">
            <a href="#pilares" className="hover:text-[#762F3D] transition-colors">
              Pilares
            </a>
            <a href="#jornada" className="hover:text-[#762F3D] transition-colors">
              Jornada
            </a>
            <a href="#privacidade" className="hover:text-[#762F3D] transition-colors">
              Privacidade
            </a>
            <a href="#faq" className="hover:text-[#762F3D] transition-colors">
              Perguntas
            </a>
          </nav>

          <div className="hidden md:flex items-center gap-4">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#762F3D] hover:bg-[#5E232F] text-[#F3EFE5] text-sm font-medium transition-colors shadow-xs"
              >
                Acessar painel <ArrowRight size={15} />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="text-sm font-medium text-[#263C36] hover:text-[#762F3D] px-2 py-1.5 transition-colors"
                >
                  Entrar
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#762F3D] hover:bg-[#5E232F] text-[#F3EFE5] text-sm font-medium transition-colors shadow-xs"
                >
                  Criar conta
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileNavOpen((prev) => !prev)}
            aria-label={mobileNavOpen ? "Fechar menu" : "Abrir menu"}
            className="md:hidden p-2 rounded-lg text-[#263C36] hover:bg-[#263C36]/5 transition-colors"
          >
            {mobileNavOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>

        {/* Menu Mobile */}
        {mobileNavOpen && (
          <div className="md:hidden border-t border-[#C49A65]/30 bg-[#FAF7F0] px-6 py-5 space-y-4">
            <div className="flex flex-col gap-3 text-sm font-medium text-[#263C36]">
              <a href="#pilares" onClick={() => setMobileNavOpen(false)} className="py-1 hover:text-[#762F3D]">
                Pilares
              </a>
              <a href="#jornada" onClick={() => setMobileNavOpen(false)} className="py-1 hover:text-[#762F3D]">
                Jornada docente
              </a>
              <a href="#privacidade" onClick={() => setMobileNavOpen(false)} className="py-1 hover:text-[#762F3D]">
                Privacidade e LGPD
              </a>
              <a href="#faq" onClick={() => setMobileNavOpen(false)} className="py-1 hover:text-[#762F3D]">
                Perguntas frequentes
              </a>
            </div>
            <div className="pt-3 border-t border-[#C49A65]/25 flex flex-col gap-2.5">
              {isAuthenticated ? (
                <Link
                  to="/dashboard"
                  className="w-full text-center px-5 py-2.5 rounded-full bg-[#762F3D] text-[#F3EFE5] text-sm font-medium"
                >
                  Acessar painel
                </Link>
              ) : (
                <>
                  <Link
                    to="/register"
                    className="w-full text-center px-5 py-2.5 rounded-full bg-[#762F3D] text-[#F3EFE5] text-sm font-medium"
                  >
                    Criar conta docente
                  </Link>
                  <Link
                    to="/login"
                    className="w-full text-center px-5 py-2.5 rounded-full border border-[#263C36]/30 text-[#263C36] text-sm font-medium"
                  >
                    Entrar
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main>
        {/* ==================== BLOCO 1: HERO EDITORIAL ==================== */}
        <section className="relative overflow-hidden">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 pt-14 pb-20 md:pt-20 md:pb-28">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
              {/* Coluna Editorial Esquerda */}
              <div className="lg:col-span-6 space-y-7">
                <div className="inline-flex items-center gap-3 text-xs font-medium tracking-[0.16em] uppercase text-[#762F3D]">
                  <span className="w-8 h-px bg-[#C49A65]" aria-hidden="true" />
                  <span>Educação Pública · UnB</span>
                </div>

                <h1 className="font-editorial text-4xl sm:text-5xl lg:text-[3.25rem] font-medium leading-[1.14] tracking-[-0.015em] text-[#263C36]">
                  Saberes docentes tecidos com rigor pedagógico e{" "}
                  <em className="italic font-normal text-[#762F3D]">inteligência coletiva</em>.
                </h1>

                <p className="text-base sm:text-lg leading-relaxed text-[#425851] max-w-xl font-normal">
                  O <strong className="font-semibold text-[#263C36]">T.E.I.A.</strong> (Tecnologias Educacionais com
                  Inteligência Artificial) é um espaço público para planejar aulas alinhadas à BNCC, fortalecer
                  práticas por meio de revisão por pares duplo-cega e compartilhar conhecimento entre educadores.
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  {isAuthenticated ? (
                    <Link
                      to="/dashboard"
                      className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full bg-[#762F3D] hover:bg-[#5E232F] text-[#F3EFE5] text-sm font-medium tracking-wide transition-colors shadow-sm"
                    >
                      Ir para a comunidade <ArrowRight size={16} />
                    </Link>
                  ) : (
                    <>
                      <Link
                        to="/register"
                        className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full bg-[#762F3D] hover:bg-[#5E232F] text-[#F3EFE5] text-sm font-medium tracking-wide transition-colors shadow-sm"
                      >
                        Criar conta docente <ArrowRight size={16} />
                      </Link>
                      <Link
                        to="/login"
                        className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full border border-[#263C36]/35 hover:border-[#263C36] text-[#263C36] text-sm font-medium transition-colors"
                      >
                        Já tenho acesso
                      </Link>
                    </>
                  )}
                </div>

                <div className="pt-4 border-t border-[#C49A65]/35 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#546862]">
                  <span className="inline-flex items-center gap-1.5">
                    <BookOpen size={14} className="text-[#C49A65]" /> Catálogo oficial da BNCC
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-[#C49A65]" /> Gratuito &amp; aderente à LGPD
                  </span>
                </div>
              </div>

              {/* Coluna Visual Direita: Fios de Teia Orgânicos + Cartão Editorial BNCC Demonstrativo */}
              <div className="lg:col-span-6 relative flex items-center justify-center py-4 lg:py-6">
                <div className="absolute -inset-6 sm:-inset-10 opacity-95">
                  <WovenWebBackdrop />
                </div>

                <article
                  aria-label="Exemplo demonstrativo de ficha pedagógica com habilidade oficial da BNCC"
                  className="relative z-10 w-full max-w-md bg-[#FAF7F0] border border-[#C49A65]/55 rounded-2xl p-6 sm:p-7 shadow-[0_18px_45px_-24px_rgba(38,60,54,0.28)]"
                >
                  {/* Cabeçalho claramente rotulado como demonstrativo */}
                  <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#C49A65]/30">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[#762F3D]">
                      <FileCheck2 size={13} className="text-[#C49A65]" />
                      Exemplo demonstrativo · BNCC oficial
                    </span>
                    <span className="font-mono text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#263C36] text-[#F3EFE5]">
                      EF06HI07
                    </span>
                  </div>

                  {/* Componente e Etapa */}
                  <div className="mt-5 space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#546862]">
                      <span className="font-medium text-[#263C36]">História</span>
                      <span aria-hidden="true" className="text-[#C49A65]">·</span>
                      <span>Ensino Fundamental (6º ano)</span>
                    </div>

                    <h2 className="font-editorial text-lg font-medium text-[#263C36] leading-snug">
                      Habilidade Oficial Referenciada
                    </h2>

                    {/* Texto verbatim oficial do índice BNCC do T.E.I.A. */}
                    <blockquote className="pl-4 border-l-2 border-[#C49A65] text-[13.5px] leading-relaxed text-[#394F48] font-editorial italic">
                      “Identificar aspectos e formas de registro das sociedades antigas na África, no Oriente Médio e
                      nas Américas, distinguindo alguns significados presentes na cultura material e na tradição oral
                      dessas sociedades.”
                    </blockquote>
                  </div>

                  {/* Estrutura pedagógica da ficha no T.E.I.A. */}
                  <div className="mt-6 pt-4 border-t border-[#C49A65]/25 space-y-2.5">
                    <p className="text-[11px] uppercase tracking-[0.14em] text-[#6A7B75] font-medium">
                      Estrutura preparada para o docente
                    </p>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      {[
                        { titulo: "BNCC", detalhe: "Código validado" },
                        { titulo: "Mediação", detalhe: "Uso ético de IA" },
                        { titulo: "Pares", detalhe: "Duplo-cego" },
                      ].map((item) => (
                        <div
                          key={item.titulo}
                          className="rounded-xl bg-[#F3EFE5]/85 border border-[#C49A65]/30 px-2.5 py-2.5"
                        >
                          <span className="block font-editorial text-xs font-semibold text-[#263C36]">
                            {item.titulo}
                          </span>
                          <span className="block text-[10.5px] text-[#546862] mt-0.5">{item.detalhe}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </article>
              </div>
            </div>
          </div>
        </section>

        {/* Divisória Editorial Fina */}
        <div className="max-w-6xl mx-auto px-5 sm:px-8">
          <div className="h-px bg-gradient-to-r from-transparent via-[#C49A65]/50 to-transparent" />
        </div>

        {/* ==================== BLOCO 2: OS 3 PILARES ==================== */}
        <section id="pilares" className="py-20 md:py-24">
          <div className="max-w-6xl mx-auto px-5 sm:px-8">
            <div className="max-w-2xl mb-14 space-y-3">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#762F3D]">
                Fundamentos do T.E.I.A.
              </p>
              <h2 className="font-editorial text-3xl sm:text-4xl font-medium text-[#263C36] leading-tight">
                Tecnologia a serviço da autoria docente, nunca no lugar dela.
              </h2>
              <p className="text-base text-[#465C55] leading-relaxed">
                Cada dimensão da plataforma foi concebida para respeitar o tempo escolar, o currículo nacional e a
                construção coletiva de conhecimento.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
              {PILARES.map((pilar) => {
                const Icon = pilar.icon
                return (
                  <div
                    key={pilar.numero}
                    className="bg-[#FAF7F0] border border-[#C49A65]/35 rounded-2xl p-7 flex flex-col justify-between transition-colors hover:border-[#C49A65]/80"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-6">
                        <span className="font-editorial text-sm tracking-widest text-[#C49A65] font-semibold">
                          {pilar.numero}
                        </span>
                        <div className="w-10 h-10 rounded-full bg-[#F3EFE5] border border-[#C49A65]/40 flex items-center justify-center text-[#762F3D]">
                          <Icon size={18} strokeWidth={1.7} />
                        </div>
                      </div>
                      <h3 className="font-editorial text-xl font-medium text-[#263C36] mb-3 leading-snug">
                        {pilar.titulo}
                      </h3>
                      <p className="text-sm leading-relaxed text-[#475D56]">{pilar.descricao}</p>
                    </div>

                    <div className="mt-7 pt-4 border-t border-[#C49A65]/25">
                      <span className="inline-block w-10 h-[2px] bg-[#762F3D]/55 rounded-full" />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        {/* ==================== BLOCO 3: JORNADA EM 3 PASSOS ==================== */}
        <section id="jornada" className="py-20 md:py-24 bg-[#EAE4D6]/65 border-y border-[#C49A65]/30">
          <div className="max-w-6xl mx-auto px-5 sm:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
              <div className="max-w-xl space-y-3">
                <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#762F3D]">
                  Ciclo Colaborativo
                </p>
                <h2 className="font-editorial text-3xl sm:text-4xl font-medium text-[#263C36] leading-tight">
                  Da sala de aula ao acervo público em três passos claros.
                </h2>
              </div>
              <p className="text-sm text-[#4A6059] max-w-sm leading-relaxed">
                Um fluxo sereno e transparente que acompanha a produção desde o rascunho inicial até a publicação
                validada por pares.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {JORNADA.map((passo) => (
                <div key={passo.romano} className="relative space-y-4">
                  <div className="flex items-center gap-4">
                    <div className="w-11 h-11 rounded-full bg-[#263C36] text-[#F3EFE5] font-editorial text-base font-medium flex items-center justify-center shrink-0">
                      {passo.romano}
                    </div>
                    <div className="h-px flex-1 bg-[#C49A65]/45" aria-hidden="true" />
                  </div>
                  <h3 className="font-editorial text-2xl font-medium text-[#263C36] pt-1">{passo.titulo}</h3>
                  <p className="text-sm leading-relaxed text-[#465C55]">{passo.resumo}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ==================== BLOCO 4: PRIVACIDADE, ÉTICA & UnB ==================== */}
        <section id="privacidade" className="py-20 md:py-24">
          <div className="max-w-6xl mx-auto px-5 sm:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
              <div className="lg:col-span-5 space-y-5">
                <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#762F3D]">
                  Ética &amp; Governança
                </p>
                <h2 className="font-editorial text-3xl sm:text-4xl font-medium text-[#263C36] leading-tight">
                  Compromisso público com a privacidade e o rigor acadêmico.
                </h2>
                <p className="text-sm sm:text-base leading-relaxed text-[#465C55]">
                  Desenvolvido no ambiente de pesquisa da Universidade de Brasília (UnB), o T.E.I.A. adota princípios
                  de minimização de dados, soberania institucional e transparência em conformidade com a LGPD.
                </p>
                <div className="flex flex-wrap gap-4 pt-2 text-xs font-medium">
                  <Link
                    to="/privacidade"
                    className="text-[#762F3D] underline underline-offset-4 decoration-[#C49A65] hover:text-[#5E232F]"
                  >
                    Política de Privacidade
                  </Link>
                  <Link
                    to="/termos"
                    className="text-[#762F3D] underline underline-offset-4 decoration-[#C49A65] hover:text-[#5E232F]"
                  >
                    Termos de Uso
                  </Link>
                  <Link
                    to="/retencao"
                    className="text-[#762F3D] underline underline-offset-4 decoration-[#C49A65] hover:text-[#5E232F]"
                  >
                    Política de Retenção
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-5">
                {[
                  {
                    titulo: "Zero comercialização de dados",
                    texto:
                      "As práticas pedagógicas e os dados cadastrais dos educadores não são vendidos, anunciados nem utilizados para perfilamento comercial.",
                    icon: Lock,
                  },
                  {
                    titulo: "Revisão imparcial e protegida",
                    texto:
                      "O processo duplo-cego resguarda tanto quem submete quanto quem avalia, promovendo devolutivas focadas exclusivamente na qualidade didática.",
                    icon: Scale,
                  },
                  {
                    titulo: "Consentimento e controle real",
                    texto:
                      "Preferências de comunicação, participação em destaques da comunidade e solicitações de exclusão ficam sob controle direto do docente.",
                    icon: ShieldCheck,
                  },
                  {
                    titulo: "Vínculo com a universidade pública",
                    texto:
                      "Iniciativa de pesquisa e extensão voltada a apoiar o trabalho cotidiano das escolas públicas com responsabilidade científica.",
                    icon: BookOpen,
                  },
                ].map((item) => {
                  const Icon = item.icon
                  return (
                    <div
                      key={item.titulo}
                      className="bg-[#FAF7F0] border border-[#C49A65]/35 rounded-2xl p-6 space-y-2.5"
                    >
                      <Icon size={18} strokeWidth={1.7} className="text-[#762F3D]" />
                      <h3 className="font-editorial text-lg font-medium text-[#263C36]">{item.titulo}</h3>
                      <p className="text-xs sm:text-sm leading-relaxed text-[#485E57]">{item.texto}</p>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Divisória Editorial Fina */}
        <div className="max-w-6xl mx-auto px-5 sm:px-8">
          <div className="h-px bg-gradient-to-r from-transparent via-[#C49A65]/50 to-transparent" />
        </div>

        {/* ==================== BLOCO 5: FAQ ENXUTO + CHAMADA FINAL ==================== */}
        <section id="faq" className="py-20 md:py-24">
          <div className="max-w-3xl mx-auto px-5 sm:px-8">
            <div className="text-center space-y-3 mb-12">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#762F3D]">
                Esclarecimentos
              </p>
              <h2 className="font-editorial text-3xl sm:text-4xl font-medium text-[#263C36]">
                Perguntas frequentes
              </h2>
            </div>

            <div className="divide-y divide-[#C49A65]/35 border-y border-[#C49A65]/35">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx
                return (
                  <div key={item.pergunta} className="py-5">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                      aria-expanded={isOpen}
                      className="w-full text-left flex items-center justify-between gap-4 group"
                    >
                      <span className="font-editorial text-base sm:text-lg font-medium text-[#263C36] group-hover:text-[#762F3D] transition-colors">
                        {item.pergunta}
                      </span>
                      <ChevronDown
                        size={18}
                        className={`shrink-0 text-[#C49A65] transition-transform duration-200 ${
                          isOpen ? "rotate-180 text-[#762F3D]" : ""
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-3.5 text-sm leading-relaxed text-[#485E57] pr-6">{item.resposta}</p>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        {/* Chamada Final Institucional em Verde Floresta */}
        <section className="px-5 sm:px-8 pb-20">
          <div className="max-w-5xl mx-auto rounded-3xl bg-[#263C36] text-[#F3EFE5] px-7 py-14 sm:px-14 sm:py-16 relative overflow-hidden border border-[#C49A65]/30">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-24 -top-24 w-72 h-72 rounded-full border border-[#C49A65]/20"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-12 w-52 h-52 rounded-full border border-[#C49A65]/15"
            />

            <div className="relative z-10 max-w-2xl space-y-5">
              <span className="inline-flex items-center gap-2.5 text-xs uppercase tracking-[0.18em] text-[#C49A65] font-medium">
                <span className="w-6 h-px bg-[#C49A65]" aria-hidden="true" />
                Rede Pública Docente
              </span>
              <h2 className="font-editorial text-3xl sm:text-4xl font-medium leading-tight text-[#F3EFE5]">
                Faça parte de uma comunidade que valoriza a escrita e a autoria docente.
              </h2>
              <p className="text-sm sm:text-base text-[#D7D2C6] leading-relaxed">
                Cadastre-se gratuitamente para planejar, revisar entre pares e construir o repertório aberto da
                educação pública.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <Link
                  to={isAuthenticated ? "/dashboard" : "/register"}
                  className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full bg-[#762F3D] hover:bg-[#8B394A] text-[#F3EFE5] text-sm font-medium transition-colors"
                >
                  {isAuthenticated ? "Abrir meu painel" : "Solicitar cadastro docente"}
                  <ArrowRight size={16} />
                </Link>
                {!isAuthenticated && (
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full border border-[#F3EFE5]/35 hover:border-[#C49A65] text-[#F3EFE5] text-sm font-medium transition-colors"
                  >
                    Entrar na plataforma
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* ==================== RODAPÉ INSTITUCIONAL UnB ==================== */}
      <footer className="border-t border-[#C49A65]/35 bg-[#EAE4D6]/55">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-12">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
            <div className="flex items-center gap-4">
              <div className="w-11 h-11 rounded-full bg-[#FAF7F0] border border-[#C49A65]/50 p-1.5 flex items-center justify-center shrink-0">
                <img
                  src="/unb.png"
                  alt="Universidade de Brasília"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <p className="font-editorial text-base font-semibold text-[#263C36]">
                  T.E.I.A. · Tecnologias Educacionais com Inteligência Artificial
                </p>
                <p className="text-xs text-[#546862] mt-0.5">
                  Projeto acadêmico voltado à educação pública · Universidade de Brasília (UnB)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#3E544D]">
              <Link to="/termos" className="hover:text-[#762F3D] transition-colors">
                Termos de Uso
              </Link>
              <Link to="/privacidade" className="hover:text-[#762F3D] transition-colors">
                Privacidade
              </Link>
              <Link to="/retencao" className="hover:text-[#762F3D] transition-colors">
                Retenção LGPD
              </Link>
              <Link to="/login" className="hover:text-[#762F3D] transition-colors">
                Entrar
              </Link>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-[#C49A65]/25 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11px] text-[#5C706A]">
            <span>© {new Date().getFullYear()} T.E.I.A. — Educação pública, aberta e colaborativa.</span>
            <span>Brasília, DF · Brasil</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
