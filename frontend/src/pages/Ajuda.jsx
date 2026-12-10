import React, { useState, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import OnboardingModal from "../components/OnboardingModal"
import {
  HelpCircle, PlayCircle, ChevronDown, BookOpen, ShieldCheck,
  FileText, ArrowLeft, X, MessageCircle, Mail, Users,
  Search, Sparkles, ArrowRight, CheckCircle2, Compass,
} from "lucide-react"

const GUIDES = [
  {
    id: "catalogacao",
    title: "Guia de Catalogação",
    subtitle: "Registre sua prática com IA de forma clara e completa.",
    icon: FileText,
    accentBg: "bg-[#F3EFE5] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A]",
    actionLabel: "Ir para Catalogar Prática",
    actionRoute: "/dashboard/catalogar",
    steps: [
      {
        title: "Escolha o método mais confortável",
        desc: "Você pode usar o Assistente IA (colando um rascunho livre), criar uma Releitura a partir do acervo da comunidade ou preencher o formulário original passo a passo.",
      },
      {
        title: "Detalhe BNCC, metodologia e ferramenta de IA",
        desc: "Informe códigos da BNCC (e BNCC Computação, se aplicável), o modelo de IA usado e os prompts que funcionaram bem em sala.",
      },
      {
        title: "Salve como rascunho ou envie para revisão",
        desc: "Não precisa terminar tudo de uma vez: seus formulários salvam rascunhos automaticamente no navegador e você também pode salvar rascunhos na conta.",
      },
      {
        title: "Controle sua privacidade",
        desc: "Por padrão, toda produção nasce anônima. Depois de aprovada, você escolhe em Minhas Produções se deseja revelar ou manter oculto o seu nome.",
      },
    ],
  },
  {
    id: "revisao",
    title: "Como Revisar um Par",
    subtitle: "Aplique a Rúbrica de 6 Eixos no fluxo duplo-cego.",
    icon: ShieldCheck,
    accentBg: "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400",
    actionLabel: "Abrir Fila de Revisão",
    actionRoute: "/dashboard/revisao",
    steps: [
      {
        title: "Acesse a fila da sua disciplina",
        desc: "Em Revisão (Duplo-Cego), você vê apenas práticas submetidas por colegas da sua área — sem saber quem é o autor, garantindo imparcialidade.",
      },
      {
        title: "Leia o relato e os anexos com atenção",
        desc: "Avalie se os objetivos, a metodologia, os prompts de IA e os resultados observados estão claros o suficiente para outro professor aplicar.",
      },
      {
        title: "Preencha a Rúbrica de 6 Eixos",
        desc: "Atribua notas para Coerência, Qualidade, Metodologia, Avaliação, Inclusão e Inovação, destacando sempre Pontos Fortes e Sugestões de Melhoria construtivas.",
      },
      {
        title: "Acompanhe seu histórico",
        desc: "Todas as suas avaliações ficam registradas em Minhas Produções → Histórico de Revisões para consulta futura.",
      },
    ],
  },
  {
    id: "materiais",
    title: "Materiais em Sala",
    subtitle: "Adapte práticas aprovadas para a realidade da sua turma.",
    icon: BookOpen,
    accentBg: "bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400",
    actionLabel: "Explorar Comunidade",
    actionRoute: "/dashboard",
    steps: [
      {
        title: "Filtre o acervo da Comunidade",
        desc: "Na página inicial, combine busca textual, disciplina, nível de ensino, ferramenta de IA ou código BNCC para encontrar práticas relevantes.",
      },
      {
        title: "Salve para a sua aula",
        desc: "Clique no ícone de marcador (Salvar) para guardar boas práticas na sua coleção pessoal em Minhas Produções → Salvas.",
      },
      {
        title: "Adapte ou crie uma Releitura",
        desc: "Use 'Adaptar para minha turma' ou 'Criar Releitura' para gerar um rascunho já preenchido com a prática original e personalizar para seus estudantes.",
      },
      {
        title: "Exporte em PDF pronto para uso",
        desc: "Dentro de qualquer prática aprovada, você pode baixar o plano formatado em PDF com um clique.",
      },
    ],
  },
]

const FAQS = [
  {
    categoria: "Revisão por Pares",
    pergunta: 'Como funciona o processo de "Revisão por Pares"?',
    resposta: "Após enviar sua produção, ela entra em uma fila anônima (duplo-cego). Professores da sua mesma disciplina avaliam seu material usando a Rúbrica de 6 Eixos. Atingindo o número mínimo de aprovações, a prática é publicada automaticamente na Comunidade.",
  },
  {
    categoria: "Revisão por Pares",
    pergunta: "Por que só aparecem atividades da minha disciplina para revisar?",
    resposta: "Para garantir qualidade técnica e pedagógica nos pareceres, o sistema direciona cada produção apenas para docentes da mesma área de atuação.",
  },
  {
    categoria: "Revisão por Pares",
    pergunta: "O que acontece se um revisor solicitar ajustes na minha produção?",
    resposta: 'Você recebe uma notificação no sininho e pode ler os "Pontos Fortes" e "Sugestões de Melhoria" em Minhas Produções. Basta clicar em "Editar e Reenviar" para ajustar o material e devolvê-lo à fila.',
  },
  {
    categoria: "Catalogação & IA",
    pergunta: "Qual a diferença entre Prática Original, Releitura e Catalogar com IA?",
    resposta: "Na Prática Original você preenche cada campo manualmente; na Releitura você escolhe uma prática já aprovada da comunidade como ponto de partida; e em Catalogar com IA você cola anotações livres da sua aula e o assistente organiza e preenche o formulário automaticamente.",
  },
  {
    categoria: "Catalogação & IA",
    pergunta: "Se eu fechar a página no meio do preenchimento, perco tudo?",
    resposta: "Não! Os formulários salvam automaticamente um rascunho local no seu navegador. Ao voltar em Catalogar Prática, um aviso permite retomar exatamente de onde parou — ou você pode salvar rascunhos direto na sua conta.",
  },
  {
    categoria: "Privacidade & LGPD",
    pergunta: "Meu nome aparece publicamente nas práticas aprovadas?",
    resposta: "Não por padrão. Todas as práticas começam anônimas para proteger sua privacidade. Se desejar dar crédito público à sua autoria após a aprovação, basta ativar a exibição do nome dentro da sua produção.",
  },
  {
    categoria: "Privacidade & LGPD",
    pergunta: "Posso ocultar meu nome do Hall da Fama ou gerenciar meus dados LGPD?",
    resposta: "Sim. Em Meu Perfil → Privacidade e LGPD você pode desativar sua aparição no ranking público, ajustar preferências de e-mail, exportar todos os seus dados ou gerenciar consentimentos.",
  },
  {
    categoria: "Comunidade & Ranking",
    pergunta: "Como funcionam o XP, os níveis e as medalhas?",
    resposta: "Você evolui de nível ao colaborar com a rede (ter práticas aprovadas, revisar colegas, participar do fórum e conquistar medalhas exclusivas da coordenação). Acompanhe sua posição no Hall da Fama.",
  },
  {
    categoria: "Comunidade & Ranking",
    pergunta: "Onde encontro as práticas que salvei para usar nas minhas aulas?",
    resposta: 'Todas as práticas favoritadas ficam acessíveis tanto pelo filtro "Salvas" na Comunidade quanto na aba "Salvas para minha aula" em Minhas Produções.',
  },
]

const CATEGORIES = ["Todas", "Catalogação & IA", "Revisão por Pares", "Privacidade & LGPD", "Comunidade & Ranking"]

const Ajuda = () => {
  const navigate = useNavigate()
  const [faqAtivo, setFaqAtivo] = useState(0)
  const [buscaFaq, setBuscaFaq] = useState("")
  const [categoriaFaq, setCategoriaFaq] = useState("Todas")
  const [activeGuide, setActiveGuide] = useState(null)
  const [showContactModal, setShowContactModal] = useState(false)
  const [showOnboarding, setShowOnboarding] = useState(false)

  const faqsFiltradas = useMemo(() => {
    const q = buscaFaq.trim().toLowerCase()
    return FAQS.filter((item) => {
      if (categoriaFaq !== "Todas" && item.categoria !== categoriaFaq) return false
      if (!q) return true
      return (
        item.pergunta.toLowerCase().includes(q) ||
        item.resposta.toLowerCase().includes(q)
      )
    })
  }, [buscaFaq, categoriaFaq])

  return (
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] transition-colors duration-200 p-4 md:p-8 pb-20">
      <div className="max-w-[1050px] mx-auto">
        {/* Cabeçalho */}
        <div className="mb-10">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <button
              type="button"
              onClick={() => navigate("/dashboard")}
              className="flex items-center gap-2 text-[#546862] dark:text-[#B6C2BC] hover:text-[#762F3D] dark:hover:text-[#D4AD7A] font-bold text-sm transition-colors"
            >
              <ArrowLeft size={17} /> Voltar ao Início
            </button>
            <button
              type="button"
              onClick={() => setShowOnboarding(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-xs font-extrabold text-[#762F3D] dark:text-[#D4AD7A] hover:border-blue-300 dark:hover:border-blue-700 shadow-sm transition-colors"
            >
              <Compass size={15} /> Reabrir Tour de Boas-Vindas
            </button>
          </div>

          <h1 className="font-editorial text-2xl md:text-3xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight mb-2">
            Central de Ajuda
          </h1>
          <p className="text-sm text-[#546862] dark:text-[#B6C2BC]">
            Guias passo a passo, perguntas frequentes e canais oficiais de suporte da comunidade T.E.I.A.
          </p>
        </div>

        {/* Guias Interativos */}
        <div className="mb-14">
          <h3 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-5 flex items-center gap-2">
            <PlayCircle size={22} className="text-[#762F3D] dark:text-[#D4AD7A]" /> Guias Rápidos (Passo a Passo)
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {GUIDES.map((guide) => {
              const Icon = guide.icon
              return (
                <div
                  key={guide.id}
                  className="bg-[#FAF7F0] dark:bg-[#1B2A26] p-6 rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 shadow-sm hover:shadow-md hover:border-blue-200 dark:hover:border-blue-800 transition-all flex flex-col h-full"
                >
                  <div className={`${guide.accentBg} p-3 rounded-xl w-fit mb-4`}>
                    <Icon size={24} />
                  </div>
                  <h4 className="font-extrabold text-[#263C36] dark:text-[#F3EFE5] text-lg mb-2">{guide.title}</h4>
                  <p className="text-sm text-[#546862] dark:text-[#B6C2BC] leading-relaxed mb-6 flex-1">
                    {guide.subtitle}
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveGuide(guide)}
                    className="w-full py-2.5 px-4 rounded-xl font-bold text-sm bg-[#F3EFE5] dark:bg-[#141F1C] text-[#762F3D] dark:text-[#D4AD7A] border border-[#C49A65]/40 dark:border-[#C49A65]/25 hover:bg-[#762F3D] hover:text-white hover:border-[#762F3D] transition-colors inline-flex items-center justify-center gap-1.5"
                  >
                    Ver Passo a Passo <ArrowRight size={15} />
                  </button>
                </div>
              )
            })}
          </div>
        </div>

        {/* FAQ com Busca e Categorias */}
        <div className="mb-14">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
            <h3 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] flex items-center gap-2">
              <HelpCircle size={22} className="text-[#762F3D] dark:text-[#D4AD7A]" /> Perguntas Frequentes
            </h3>
            <div className="relative w-full sm:w-72">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar dúvida..."
                value={buscaFaq}
                onChange={(e) => { setBuscaFaq(e.target.value); setFaqAtivo(null) }}
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 text-sm outline-none focus:border-[#762F3D] dark:text-white"
              />
            </div>
          </div>

          {/* Chips de categoria */}
          <div className="flex flex-wrap gap-2 mb-5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => { setCategoriaFaq(cat); setFaqAtivo(null) }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors border ${
                  categoriaFaq === cat
                    ? "bg-[#762F3D] text-white border-[#762F3D] shadow-sm"
                    : "bg-[#FAF7F0] dark:bg-[#1B2A26] text-[#485E57] dark:text-[#C9C4B6] border-[#C49A65]/35 dark:border-[#C49A65]/25 hover:border-blue-300"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl overflow-hidden shadow-sm">
            {faqsFiltradas.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#546862] dark:text-[#B6C2BC]">
                Nenhuma pergunta encontrada para "{buscaFaq}". Tente outro termo ou fale com a nossa equipe abaixo.
              </div>
            ) : (
              faqsFiltradas.map((faq, index) => (
                <div key={faq.pergunta} className="border-b border-[#C49A65]/25 dark:border-[#C49A65]/20 last:border-0">
                  <button
                    type="button"
                    onClick={() => setFaqAtivo(faqAtivo === index ? null : index)}
                    className={`w-full text-left p-5 sm:p-6 flex justify-between items-center gap-4 transition-colors hover:bg-[#F3EFE5] dark:hover:bg-[#223530] ${
                      faqAtivo === index ? "text-[#762F3D] dark:text-[#D4AD7A]" : "text-[#263C36] dark:text-[#F3EFE5]"
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="inline-block text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1">
                        {faq.categoria}
                      </span>
                      <p className="font-bold text-[15px] m-0">{faq.pergunta}</p>
                    </div>
                    <ChevronDown size={20} className={`shrink-0 transition-transform duration-300 ${faqAtivo === index ? "rotate-180" : ""}`} />
                  </button>
                  {faqAtivo === index && (
                    <div className="px-5 sm:px-6 pb-6 text-sm text-[#4C625B] dark:text-[#B6C2BC] leading-relaxed">
                      {faq.resposta}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Rodapé de Suporte */}
        <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-8 text-center shadow-sm">
          <Sparkles size={24} className="mx-auto text-[#762F3D] dark:text-[#D4AD7A] mb-3" />
          <h4 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-1">
            Ainda com dúvidas ou encontrou algum problema?
          </h4>
          <p className="text-[#546862] dark:text-[#B6C2BC] text-sm mb-5">
            Nossa equipe da UnB e a comunidade docente estão prontas para ajudar.
          </p>
          <button
            type="button"
            onClick={() => setShowContactModal(true)}
            className="bg-[#762F3D] hover:bg-[#5E232F] text-white font-bold px-6 py-3 rounded-xl shadow-md transition-colors text-sm"
          >
            Fale com a nossa equipe
          </button>
        </div>
      </div>

      {/* MODAL Guia Passo a Passo */}
      {activeGuide && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4"
          onClick={() => setActiveGuide(null)}
        >
          <div
            className="bg-[#FAF7F0] dark:bg-[#1B2A26] w-full max-w-xl rounded-2xl shadow-2xl p-6 sm:p-8 relative border border-[#C49A65]/35 dark:border-[#C49A65]/25 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setActiveGuide(null)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:bg-[#EAE4D6] dark:hover:bg-[#223530] rounded-full transition-colors"
            >
              <X size={20} />
            </button>

            <div className={`${activeGuide.accentBg} p-3 rounded-xl w-fit mb-4`}>
              <activeGuide.icon size={24} />
            </div>
            <h2 className="text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-1">{activeGuide.title}</h2>
            <p className="text-sm text-[#546862] dark:text-[#B6C2BC] mb-6">{activeGuide.subtitle}</p>

            <div className="space-y-4 mb-7">
              {activeGuide.steps.map((step, i) => (
                <div key={step.title} className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border border-[#C49A65]/35 dark:border-[#C49A65]/25">
                  <div className="w-7 h-7 rounded-full bg-[#762F3D] text-white text-xs font-black flex items-center justify-center shrink-0 mt-0.5">
                    {i + 1}
                  </div>
                  <div>
                    <h4 className="font-extrabold text-sm text-[#263C36] dark:text-[#F3EFE5] mb-1 flex items-center gap-1.5">
                      {step.title} <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
                    </h4>
                    <p className="text-xs text-[#4C625B] dark:text-[#B6C2BC] leading-relaxed m-0">{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setActiveGuide(null)}
                className="px-4 py-2.5 rounded-xl text-sm font-bold text-[#485E57] dark:text-[#C9C4B6] hover:bg-[#EAE4D6] dark:hover:bg-[#223530]"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => {
                  const route = activeGuide.actionRoute
                  setActiveGuide(null)
                  navigate(route)
                }}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#762F3D] hover:bg-[#5E232F] text-white text-sm font-bold shadow-sm transition-colors"
              >
                {activeGuide.actionLabel} <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL Contato */}
      {showContactModal && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4"
          onClick={() => setShowContactModal(false)}
        >
          <div
            className="bg-[#FAF7F0] dark:bg-[#1B2A26] w-full max-w-lg rounded-2xl shadow-2xl p-8 relative border border-[#C49A65]/35 dark:border-[#C49A65]/25"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowContactModal(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:bg-[#EAE4D6] dark:hover:bg-[#223530] rounded-full transition-colors"
            >
              <X size={20} />
            </button>
            <h2 className="text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-2">Como podemos ajudar?</h2>
            <p className="text-sm text-[#546862] dark:text-[#B6C2BC] mb-7">Escolha o canal mais adequado para a sua necessidade.</p>

            <div className="flex flex-col gap-4">
              <button
                type="button"
                onClick={() => window.open("https://chat.whatsapp.com/EEcyH5dEb4l0WKziyBVSqU", "_blank", "noopener,noreferrer")}
                className="flex items-center gap-4 p-5 rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 border-l-4 border-l-emerald-500 bg-[#FAF7F0] dark:bg-[#1B2A26] hover:bg-[#F3EFE5] dark:hover:bg-[#223530]/80 text-left transition-colors cursor-pointer group"
              >
                <div className="bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 p-3 rounded-full shrink-0 group-hover:scale-110 transition-transform">
                  <MessageCircle size={24} />
                </div>
                <div>
                  <h4 className="font-bold text-[#263C36] dark:text-[#F3EFE5] text-[15px] mb-1">Suporte Rápido</h4>
                  <p className="text-[13px] text-[#546862] dark:text-[#B6C2BC] leading-snug">
                    Dúvidas pontuais ou bugs. Atendimento via grupo oficial de WhatsApp.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => { window.location.href = "mailto:suporte.ianaeducacaobasica.unb@gmail.com?subject=Suporte T.E.I.A" }}
                className="flex items-center gap-4 p-5 rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 border-l-4 border-l-[#762F3D] bg-[#FAF7F0] dark:bg-[#1B2A26] hover:bg-[#F3EFE5] dark:hover:bg-[#223530]/80 text-left transition-colors cursor-pointer group"
              >
                <div className="bg-[#F3EFE5] dark:bg-[#263C36] text-[#762F3D] dark:text-[#D4AD7A] p-3 rounded-full shrink-0 group-hover:scale-110 transition-transform">
                  <Mail size={24} />
                </div>
                <div>
                  <h4 className="font-bold text-[#263C36] dark:text-[#F3EFE5] text-[15px] mb-1">Canal Oficial</h4>
                  <p className="text-[13px] text-[#546862] dark:text-[#B6C2BC] leading-snug">
                    Para documentações, exclusão de conta ou parcerias.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => { setShowContactModal(false); navigate("/dashboard/forum") }}
                className="flex items-center gap-4 p-5 rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 border-l-4 border-l-amber-500 bg-[#FAF7F0] dark:bg-[#1B2A26] hover:bg-[#F3EFE5] dark:hover:bg-[#223530]/80 text-left transition-colors cursor-pointer group"
              >
                <div className="bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 p-3 rounded-full shrink-0 group-hover:scale-110 transition-transform">
                  <Users size={24} />
                </div>
                <div>
                  <h4 className="font-bold text-[#263C36] dark:text-[#F3EFE5] text-[15px] mb-1">Fórum T.E.I.A</h4>
                  <p className="text-[13px] text-[#546862] dark:text-[#B6C2BC] leading-snug">
                    Abra uma discussão no fórum para debater com outros professores.
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reabrir Tour de Boas-Vindas */}
      <OnboardingModal isOpen={showOnboarding} onClose={() => setShowOnboarding(false)} />
    </div>
  )
}

export default Ajuda
