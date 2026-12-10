import React, { useState, useEffect, useRef } from "react"
import { useNavigate } from "react-router-dom"
import {
  ArrowLeft, ShieldCheck, UserCheck, Lock, Eye, Share2, Trash2,
  AlertTriangle, Baby, Cookie, RefreshCw, Scale, Mail, FileText,
  Database, Server, Clock, CheckCircle, BookOpen,
} from "lucide-react"

export default function PoliticaDePrivacidade() {
  const navigate = useNavigate()
  const [activeSection, setActiveSection] = useState("introducao")
  const sectionRefs = useRef({})

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  // IntersectionObserver para atualizar a seção ativa ao rolar
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id)
          }
        })
      },
      { rootMargin: "-20% 0px -70% 0px", threshold: 0 }
    )

    Object.values(sectionRefs.current).forEach((ref) => {
      if (ref) observer.observe(ref)
    })

    return () => observer.disconnect()
  }, [])

  const sections = [
    { id: "introducao", title: "Introdução", icon: <FileText size={16} /> },
    { id: "definicoes", title: "1. Definições", icon: <BookOpen size={16} /> },
    { id: "dados", title: "2. Dados Coletados", icon: <Database size={16} /> },
    { id: "finalidades", title: "3. Finalidades e Bases Legais", icon: <CheckCircle size={16} /> },
    { id: "compartilhamento", title: "4. Compartilhamento", icon: <Share2 size={16} /> },
    { id: "direitos", title: "5. Direitos do Titular", icon: <UserCheck size={16} /> },
    { id: "seguranca", title: "6. Segurança e Incidentes", icon: <ShieldCheck size={16} /> },
    { id: "retencao", title: "7. Retenção e Eliminação", icon: <Trash2 size={16} /> },
    { id: "menores", title: "8. Crianças e Adolescentes", icon: <Baby size={16} /> },
    { id: "cookies", title: "9. Cookies", icon: <Cookie size={16} /> },
    { id: "alteracoes", title: "10. Alterações", icon: <RefreshCw size={16} /> },
    { id: "foro", title: "11. Legislação e Foro", icon: <Scale size={16} /> },
  ]

  const scrollTo = (id) => {
    setActiveSection(id)
    const element = document.getElementById(id)
    if (element) {
      element.scrollIntoView({ behavior: "smooth", block: "start" })
    }
  }

  const registerRef = (id) => (el) => {
    sectionRefs.current[id] = el
  }

  return (
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] transition-colors duration-200 font-sans">
      {/* HEADER FIXO */}
      <header className="sticky top-0 w-full bg-[#F3EFE5]/92 dark:bg-[#141F1C]/92 backdrop-blur-md border-b border-[#C49A65]/35 dark:border-[#C49A65]/25 z-50">
        <div className="max-w-[1300px] mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate(-1)}
              className="text-slate-500 hover:text-[#762F3D] dark:text-slate-400 dark:hover:text-blue-400 transition-colors flex items-center gap-2 font-bold text-sm bg-transparent border-none"
              aria-label="Voltar para a página anterior"
            >
              <ArrowLeft size={18} /> Voltar
            </button>
            <div className="hidden sm:block w-px h-6 bg-slate-200 dark:bg-slate-700"></div>
            <span className="hidden sm:block font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight">
              T.E.I.A. • Política de Privacidade
            </span>
          </div>
          <div className="text-xs font-bold text-slate-500 bg-[#EAE4D6] dark:bg-[#223530] px-4 py-2 rounded-full border border-[#C49A65]/40 dark:border-[#C49A65]/25">
            Versão 1.1 — Novembro de 2026
          </div>
        </div>
      </header>

      <div className="max-w-[1300px] mx-auto px-6 py-12 flex flex-col md:flex-row gap-10 items-start">
        {/* SIDEBAR DE NAVEGAÇÃO */}
        <aside className="hidden md:block w-[320px] shrink-0 sticky top-28">
          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5 shadow-sm max-h-[80vh] overflow-y-auto scrollbar-thin">
            <h3 className="text-xs font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-4 border-b border-[#C49A65]/25 dark:border-[#C49A65]/20 pb-3">
              Sumário
            </h3>
            <nav className="flex flex-col gap-1">
              {sections.map((sec) => (
                <button
                  key={sec.id}
                  onClick={() => scrollTo(sec.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-bold transition-all text-left border-none ${
                    activeSection === sec.id
                      ? "bg-[#F3EFE5] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A]"
                      : "bg-transparent text-[#4C625B] dark:text-[#B6C2BC] hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                  aria-current={activeSection === sec.id ? "location" : undefined}
                >
                  {sec.icon} <span className="line-clamp-1">{sec.title}</span>
                </button>
              ))}
            </nav>
          </div>

          {/* CARD DE CONTATO DPO */}
          <div className="mt-4 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/50 rounded-2xl p-5">
            <div className="flex items-center gap-2 mb-2">
              <Mail size={16} className="text-emerald-600 dark:text-emerald-400" />
              <h4 className="text-xs font-black text-emerald-800 dark:text-emerald-300 uppercase tracking-widest">
                Encarregado (DPO)
              </h4>
            </div>
            <p className="text-xs text-emerald-700 dark:text-emerald-400 mb-3">
              Para exercer seus direitos ou tirar dúvidas sobre seus dados pessoais:
            </p>
            <a
              href="mailto:ishikawa@unb.br"
              className="block text-sm font-bold text-emerald-700 dark:text-emerald-300 hover:underline"
            >
              Prof. Edison Ishikawa
              <span className="block font-normal mt-0.5">ishikawa@unb.br</span>
            </a>
          </div>
        </aside>

        {/* CONTEÚDO */}
        <main className="flex-1 min-w-0 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-8 md:p-14 shadow-sm">
          <div className="mb-16 border-b border-[#C49A65]/35 dark:border-[#C49A65]/25 pb-10">
            <h1 className="font-editorial text-3xl md:text-5xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight leading-tight mb-4">
              Política de Privacidade
            </h1>
            <p className="text-sm text-[#546862] dark:text-[#B6C2BC] leading-relaxed">
              A presente Política de Privacidade descreve como a{" "}
              <strong>Universidade de Brasília (UnB)</strong>, por meio do projeto{" "}
              <strong>T.E.I.A. (Tecendo a Educação com Inteligência Artificial)</strong>, coleta,
              usa, armazena, compartilha e protege os dados pessoais dos usuários da Plataforma,
              em conformidade com a <strong>Lei Geral de Proteção de Dados Pessoais (LGPD —
              Lei nº 13.709/2018)</strong> e demais legislações aplicáveis.
            </p>
          </div>

          <div className="space-y-16 text-[15px] text-[#3B514A] dark:text-[#D7D2C6] leading-relaxed">
            {/* INTRODUÇÃO */}
            <section id="introducao" ref={registerRef("introducao")} className="scroll-mt-24">
              <h3 className="text-xs font-black text-[#762F3D] dark:text-[#D4AD7A] uppercase tracking-widest mb-2">
                Disposição Inicial
              </h3>
              <h2 className="font-editorial text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-4">
                Compromisso com a sua Privacidade
              </h2>
              <div className="bg-[#F3EFE5] dark:bg-[#223530] p-5 rounded-xl border border-[#C49A65]/45 dark:border-[#C49A65]/30 mb-6">
                <p className="font-black text-blue-800 dark:text-blue-300 mb-1 uppercase text-xs tracking-wider">
                  Identificação do Controlador
                </p>
                <div className="text-sm text-blue-700/90 dark:text-blue-400/90 space-y-1">
                  <p>
                    <strong>Controlador:</strong> Universidade de Brasília (UnB) — Projeto T.E.I.A.
                  </p>
                  <p>
                    <strong>Endereço:</strong> Campus Darcy Ribeiro, Brasília/DF
                  </p>
                  <p>
                    <strong>Encarregado (DPO):</strong>{" "}
                    Prof. Edison Ishikawa (<a href="mailto:ishikawa@unb.br" className="underline font-semibold">
                      ishikawa@unb.br
                    </a>)
                  </p>
                  <p>
                    <strong>Canal de Comunicação/Suporte:</strong>{" "}
                    <a href="mailto:suporte.ianaeducacaobasica.unb@gmail.com" className="underline font-semibold">
                      suporte.ianaeducacaobasica.unb@gmail.com
                    </a>
                  </p>
                </div>
              </div>
              <p>
                A sua privacidade é fundamental para nós. Esta Política explica, de forma clara e
                transparente, quais dados coletamos, por que coletamos, como os utilizamos e quais
                são os seus direitos como titular. Ao utilizar a Plataforma, você declara ter lido e
                compreendido esta Política.
              </p>
            </section>

            {/* CLÁUSULA 1 - DEFINIÇÕES */}
            <section id="definicoes" ref={registerRef("definicoes")} className="scroll-mt-24">
              <h2 className="font-editorial text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-4 flex items-center gap-3">
                <FileText className="text-[#762F3D] dark:text-[#D4AD7A]" /> 1. Definições
              </h2>
              <p className="mb-4">
                Para os fins desta Política, consideram-se as definições previstas no Art. 5º da LGPD:
              </p>
              <ul className="space-y-3">
                <li className="flex gap-3">
                  <span className="shrink-0 w-2 h-2 rounded-full bg-[#762F3D] mt-2"></span>
                  <span>
                    <strong>Dado Pessoal:</strong> informação relacionada a pessoa natural
                    identificada ou identificável.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="shrink-0 w-2 h-2 rounded-full bg-[#762F3D] mt-2"></span>
                  <span>
                    <strong>Dado Pessoal Sensível:</strong> dado sobre origem racial ou étnica,
                    convicção religiosa, opinião política, filiação a sindicato, saúde, vida
                    sexual, dado genético ou biométrico.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="shrink-0 w-2 h-2 rounded-full bg-[#762F3D] mt-2"></span>
                  <span>
                    <strong>Titular:</strong> pessoa natural a quem se referem os dados pessoais.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="shrink-0 w-2 h-2 rounded-full bg-[#762F3D] mt-2"></span>
                  <span>
                    <strong>Tratamento:</strong> toda operação realizada com dados pessoais
                    (coleta, armazenamento, uso, compartilhamento, exclusão, etc.).
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="shrink-0 w-2 h-2 rounded-full bg-[#762F3D] mt-2"></span>
                  <span>
                    <strong>Controlador:</strong> pessoa natural ou jurídica responsável pelas
                    decisões sobre o tratamento de dados pessoais.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="shrink-0 w-2 h-2 rounded-full bg-[#762F3D] mt-2"></span>
                  <span>
                    <strong>Operador:</strong> pessoa natural ou jurídica que realiza o tratamento
                    de dados pessoais em nome do controlador.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="shrink-0 w-2 h-2 rounded-full bg-[#762F3D] mt-2"></span>
                  <span>
                    <strong>Encarregado (DPO):</strong> pessoa indicada pelo controlador para atuar
                    como canal de comunicação entre o controlador, os titulares e a ANPD.
                  </span>
                </li>
              </ul>
            </section>

            {/* CLÁUSULA 2 - DADOS COLETADOS */}
            <section id="dados" ref={registerRef("dados")} className="scroll-mt-24">
              <h2 className="font-editorial text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-4 flex items-center gap-3">
                <Database className="text-indigo-600 dark:text-indigo-400" /> 2. Dados Pessoais Coletados
              </h2>
              <p className="mb-4">
                A Plataforma coleta as seguintes categorias de dados pessoais:
              </p>
              <div className="overflow-x-auto rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25">
                <table className="w-full text-sm">
                  <thead className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/70">
                    <tr>
                      <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">
                        Categoria
                      </th>
                      <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">
                        Dados Coletados
                      </th>
                      <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">
                        Momento
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">
                        Identificação
                      </td>
                      <td className="px-4 py-3">Nome completo</td>
                      <td className="px-4 py-3 text-slate-500">Cadastro</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">
                        Contato
                      </td>
                      <td className="px-4 py-3">E-mail institucional ou pessoal</td>
                      <td className="px-4 py-3 text-slate-500">Cadastro</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">
                        Profissional
                      </td>
                      <td className="px-4 py-3">Disciplina de atuação, instituição de ensino</td>
                      <td className="px-4 py-3 text-slate-500">Cadastro</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">
                        Autenticação
                      </td>
                      <td className="px-4 py-3">Senha criptografada</td>
                      <td className="px-4 py-3 text-slate-500">Cadastro</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">
                        Acesso
                      </td>
                      <td className="px-4 py-3">Endereço IP, data e hora, logs de navegação</td>
                      <td className="px-4 py-3 text-slate-500">Durante o uso</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">
                        Preferências
                      </td>
                      <td className="px-4 py-3">Cookies essenciais de funcionalidade</td>
                      <td className="px-4 py-3 text-slate-500">Durante o uso</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">
                        Conteúdo
                      </td>
                      <td className="px-4 py-3">
                        Produções didáticas, pareceres, posts no fórum
                      </td>
                      <td className="px-4 py-3 text-slate-500">Submissão</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="mt-4 bg-[#F3EFE5]/85 dark:bg-[#141F1C]/70 p-4 rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25">
                <p className="text-sm text-[#4C625B] dark:text-[#B6C2BC]">
                  <strong className="text-[#263C36] dark:text-[#F3EFE5]">Importante:</strong> Não
                  são coletados dados pessoais sensíveis (origem racial, convicção religiosa,
                  saúde, etc.) dos usuários professores.
                </p>
              </div>
            </section>

            {/* CLÁUSULA 3 - FINALIDADES E BASES LEGAIS */}
            <section id="finalidades" ref={registerRef("finalidades")} className="scroll-mt-24">
              <h2 className="font-editorial text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-4 flex items-center gap-3">
                <CheckCircle className="text-emerald-600 dark:text-emerald-400" /> 3. Finalidades e
                Bases Legais do Tratamento
              </h2>
              <p className="mb-4">
                O tratamento de dados pessoais fundamenta-se nas seguintes bases legais (Art. 7º da
                LGPD) e finalidades:
              </p>
              <div className="overflow-x-auto rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25">
                <table className="w-full text-sm">
                  <thead className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/70">
                    <tr>
                      <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">
                        Finalidade
                      </th>
                      <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">
                        Base Legal
                      </th>
                      <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">
                        Dados
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    <tr>
                      <td className="px-4 py-3">Criação e gestão da conta</td>
                      <td className="px-4 py-3 text-xs font-bold text-[#762F3D] dark:text-[#D4AD7A]">
                        Execução de contrato (V)
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-xs">
                        Identificação, Contato, Profissional, Autenticação
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3">Revisão duplo-cego</td>
                      <td className="px-4 py-3 text-xs font-bold text-[#762F3D] dark:text-[#D4AD7A]">
                        Execução de contrato (V)
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-xs">
                        Identificação, Contato
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3">XP e gamificação</td>
                      <td className="px-4 py-3 text-xs font-bold text-[#762F3D] dark:text-[#D4AD7A]">
                        Execução de contrato (V)
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Identificação</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3">Segurança e prevenção a fraudes</td>
                      <td className="px-4 py-3 text-xs font-bold text-amber-600 dark:text-amber-400">
                        Legítimo interesse (IX)
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-xs">
                        Acesso, Autenticação
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3">Comunicação sobre alterações</td>
                      <td className="px-4 py-3 text-xs font-bold text-[#762F3D] dark:text-[#D4AD7A]">
                        Execução de contrato (V)
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Contato</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3">Pesquisa acadêmica (anonimizada)</td>
                      <td className="px-4 py-3 text-xs font-bold text-purple-600 dark:text-purple-400">
                        Estudos por órgão de pesquisa (IV)
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Dados anonimizados</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3">Melhoria dos serviços</td>
                      <td className="px-4 py-3 text-xs font-bold text-amber-600 dark:text-amber-400">
                        Legítimo interesse (IX)
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-xs">
                        Preferências, Acesso
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3">Obrigações legais</td>
                      <td className="px-4 py-3 text-xs font-bold text-[#4C625B] dark:text-[#B6C2BC]">
                        Obrigação legal (II)
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-xs">
                        Acesso, Autenticação
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            {/* CLÁUSULA 4 - COMPARTILHAMENTO */}
            <section id="compartilhamento" ref={registerRef("compartilhamento")} className="scroll-mt-24">
              <h2 className="font-editorial text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-4 flex items-center gap-3">
                <Share2 className="text-teal-600 dark:text-teal-400" /> 4. Compartilhamento de Dados
              </h2>
              <p className="mb-4">Os dados pessoais poderão ser compartilhados com:</p>
              <ul className="space-y-3 mb-4">
                <li className="flex gap-3">
                  <Server className="shrink-0 text-teal-600 dark:text-teal-400 mt-1" size={18} />
                  <span>
                    <strong>Operadores de hospedagem em nuvem:</strong> serviços de infraestrutura
                    para armazenamento e processamento dos dados.
                  </span>
                </li>
                <li className="flex gap-3">
                  <Mail className="shrink-0 text-teal-600 dark:text-teal-400 mt-1" size={18} />
                  <span>
                    <strong>Serviços de e-mail:</strong> para comunicação com os usuários.
                  </span>
                </li>
                <li className="flex gap-3">
                  <Eye className="shrink-0 text-teal-600 dark:text-teal-400 mt-1" size={18} />
                  <span>
                    <strong>Ferramentas de análise:</strong> para monitoramento de desempenho e
                    segurança, sempre com dados agregados ou anonimizados.
                  </span>
                </li>
                <li className="flex gap-3">
                  <Scale className="shrink-0 text-teal-600 dark:text-teal-400 mt-1" size={18} />
                  <span>
                    <strong>Autoridades competentes:</strong> mediante ordem judicial ou
                    requisição legal.
                  </span>
                </li>
              </ul>
              <div className="bg-red-50 dark:bg-red-900/20 p-5 rounded-xl border border-red-200 dark:border-red-800/50">
                <p className="text-sm text-red-700 dark:text-red-400">
                  <strong className="font-black uppercase text-xs tracking-wider">
                    Compromisso:
                  </strong>{" "}
                  Não há venda, cessão ou aluguel de dados a terceiros para fins de marketing.
                </p>
              </div>
              <p className="mt-4 text-sm text-[#546862] dark:text-[#B6C2BC]">
                Em caso de transferência internacional de dados (Art. 33 da LGPD), a Plataforma
                garantirá que o país de destino ofereça nível de proteção adequado ou que sejam
                adotadas salvaguardas contratuais específicas.
              </p>
            </section>

            {/* CLÁUSULA 5 - DIREITOS DO TITULAR */}
            <section id="direitos" ref={registerRef("direitos")} className="scroll-mt-24">
              <h2 className="font-editorial text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-4 flex items-center gap-3">
                <UserCheck className="text-emerald-600 dark:text-emerald-500" /> 5. Direitos do
                Titular
              </h2>
              <p className="mb-4">
                O Titular pode exercer, a qualquer momento e gratuitamente, os seguintes direitos
                (Art. 18 da LGPD):
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-6">
                {[
                  "Confirmação da existência de tratamento",
                  "Acesso aos dados pessoais",
                  "Correção de dados incompletos ou desatualizados",
                  "Anonimização, bloqueio ou eliminação",
                  "Portabilidade dos dados",
                  "Eliminação de dados tratados com consentimento",
                  "Informação sobre compartilhamento",
                  "Revogação do consentimento",
                ].map((direito, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-3 p-3 rounded-lg bg-[#F3EFE5]/85 dark:bg-[#141F1C]/70 border border-[#C49A65]/40 dark:border-[#C49A65]/25"
                  >
                    <CheckCircle
                      size={18}
                      className="shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5"
                    />
                    <span className="text-sm text-[#3B514A] dark:text-[#D7D2C6]">{direito}</span>
                  </div>
                ))}
              </div>
              <div className="bg-[#F3EFE5] dark:bg-[#223530] p-5 rounded-xl border border-[#C49A65]/45 dark:border-[#C49A65]/30">
                <p className="font-black text-blue-800 dark:text-blue-300 mb-1 uppercase text-xs tracking-wider">
                  Como exercer seus direitos
                </p>
                <p className="text-sm text-blue-700/90 dark:text-blue-400/90 mb-2">
                  Envie e-mail para o Encarregado de Proteção de Dados com a descrição do direito
                  que deseja exercer. O prazo de resposta é de até <strong>15 dias</strong>.
                </p>
                <a
                  href="mailto:ishikawa@unb.br"
                  className="inline-flex items-center gap-2 text-sm font-bold text-blue-800 dark:text-blue-300 hover:underline"
                >
                  <Mail size={16} /> ishikawa@unb.br
                </a>
              </div>
            </section>

            {/* CLÁUSULA 6 - SEGURANÇA */}
            <section id="seguranca" ref={registerRef("seguranca")} className="scroll-mt-24">
              <h2 className="font-editorial text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-4 flex items-center gap-3">
                <ShieldCheck className="text-[#762F3D] dark:text-[#D4AD7A]" /> 6. Segurança e
                Incidentes
              </h2>
              <p className="mb-4">
                A Plataforma adota medidas técnicas e administrativas para proteger os dados pessoais
                de acessos não autorizados, destruição, perda, alteração ou qualquer forma de
                tratamento inadequado (Art. 46 da LGPD). As medidas implementadas incluem:
              </p>
              <ul className="space-y-2 mb-4">
                {[
                  "Armazenamento seguro de senhas com hash PBKDF2-SHA256 (padrão Django) e dados em trânsito via TLS 1.2+",
                  "JWT com rotação e blacklist de refresh token (45 min access em memória / 7 dias refresh em cookie HttpOnly, Secure, SameSite=Strict)",
                  "Proteção CSRF e validação estrita de CORS com lista explícita de origens permitidas",
                  "Rate limiting e throttling por endpoint (login, registro, IA, reset de senha)",
                  "Proteção SSRF no WeasyPrint (base_url=None) e validação de uploads via magic bytes e MIME real (incluindo avatar)",
                  "Mascaramento de PII em logs/CRM e trilha de auditoria LGPD sem retenção de PII pós-exclusão",
                  "Controle de acesso baseado em funções (RBAC) com áreas exclusivas para Administrador Master",
                  "Backups com política de rotação 7/4/12/5 (diário/semanal/mensal/anual) e validação de integridade SHA-256",
                  "Logging estruturado em JSON com rastreabilidade via X-Request-ID",
                  "Headers de segurança: CSP, HSTS, X-Frame-Options, X-Content-Type-Options e Referrer-Policy",
                ].map((item, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <Lock
                      size={16}
                      className="shrink-0 text-[#762F3D] dark:text-[#D4AD7A] mt-1"
                    />
                    <span className="text-sm">{item}</span>
                  </li>
                ))}
              </ul>
              <div className="bg-amber-50 dark:bg-amber-900/10 p-5 rounded-xl border border-amber-200 dark:border-amber-800/50">
                <p className="text-sm text-amber-700/90 dark:text-amber-400/90">
                  <strong className="font-black uppercase text-xs tracking-wider">
                    Comunicação de Incidentes:
                  </strong>{" "}
                  Em caso de incidente de segurança relevante, a Plataforma comunicará os titulares
                  afetados e a Autoridade Nacional de Proteção de Dados (ANPD), nos termos dos Arts.
                  46 e 48 da LGPD, no prazo legal e com descrição da natureza dos dados afetados,
                  medidas adotadas e orientações aos titulares.
                </p>
              </div>
              <div className="bg-[#F3EFE5] dark:bg-[#223530] p-5 rounded-xl border border-[#C49A65]/45 dark:border-[#C49A65]/30 mt-4">
                <p className="text-sm text-blue-700/90 dark:text-blue-400/90">
                  <strong className="font-black uppercase text-xs tracking-wider">
                    Avaliação de Legítimo Interesse (Art. 10 LGPD):
                  </strong>{" "}
                  O tratamento baseado em legítimo interesse (segurança, prevenção a fraudes, melhoria dos serviços)
                  foi submetido a teste de balanceamento (LIA - Legitimate Interest Assessment), considerando:
                  (i) finalidade legítima e específica; (ii) necessidade do tratamento; (iii) balanceamento com
                  direitos do titular; (iv) medidas de mitigação (anonimização, pseudonimização, minimização).
                </p>
              </div>
            </section>

            {/* CLÁUSULA 7 - RETENÇÃO E ELIMINAÇÃO */}
            <section id="retencao" ref={registerRef("retencao")} className="scroll-mt-24">
              <h2 className="font-editorial text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-4 flex items-center gap-3">
                <Clock className="text-rose-600 dark:text-rose-400" /> 7. Retenção e Eliminação de
                Dados
              </h2>
              <p className="mb-4">
                Os dados pessoais serão mantidos apenas pelo tempo necessário ao cumprimento das
                finalidades para as quais foram coletados, observando os prazos abaixo definidos com
                base na LGPD, Marco Civil da Internet e legislação aplicável:
              </p>
              <div className="overflow-x-auto rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 mb-6">
                <table className="w-full text-sm">
                  <thead className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/70">
                    <tr>
                      <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">
                        Categoria de Dados
                      </th>
                      <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">
                        Período de Retenção
                      </th>
                      <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">
                        Fundamento Legal
                      </th>
                      <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">
                        Ação Após Período
                    </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">Dados de conta (nome, e-mail, disciplina, escola, avatar)</td>
                      <td className="px-4 py-3">Conta ativa + <strong>30 dias em quarentena (Limbo)</strong> após pedido de exclusão</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Art. 15 e Art. 18 LGPD; Execução de contrato</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Eliminação definitiva (ou restauração se o titular retornar no login)</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">Senha (hash PBKDF2-SHA256)</td>
                      <td className="px-4 py-3">Enquanto a conta estiver ativa (+ quarentena)</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Art. 15 e Art. 46 LGPD; Segurança</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Eliminação definitiva com a conta</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">Logs de acesso (IP, timestamp, user-agent)</td>
                      <td className="px-4 py-3">6 (seis) meses (mínimo 180 dias)</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Art. 15 Marco Civil da Internet</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Eliminação automática</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">Registros de consentimento (LGPD Art. 8º)</td>
                      <td className="px-4 py-3">5 (cinco) anos após última interação</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Art. 8º LGPD; Obrigação legal</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Arquivamento auditável</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">Produções didáticas aprovadas</td>
                      <td className="px-4 py-3">Permanente no acervo comunitário</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Art. 12 LGPD; Interesse pedagógico/pesquisa</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Anonimização irreversível (autor e escola dissociados)</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">Produções não aprovadas (rascunhos / em revisão)</td>
                      <td className="px-4 py-3">Enquanto a conta estiver ativa (90 dias se inativos)</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Art. 15 e Art. 16 LGPD (Minimização)</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Eliminação definitiva com anexos do disco</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">Avaliações e pareceres (duplo-cego)</td>
                      <td className="px-4 py-3">Permanente vinculado à produção</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Execução de contrato; Pesquisa</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Anonimização definitiva do revisor</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">Fórum (tópicos e comentários)</td>
                      <td className="px-4 py-3">Conta ativa + acervo anonimizado</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Legítimo interesse</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Anonimização definitiva do autor</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">Gamificação (XP, conquistas) e Notificações</td>
                      <td className="px-4 py-3">XP: conta ativa / Notificações: 90d lidas, 365d não lidas</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Execução de contrato / Legítimo interesse</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Eliminação definitiva</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">Backups (Banco de Dados e Mídia)</td>
                      <td className="px-4 py-3">Política 7/4/12/5 (7 diários, 4 semanais, 12 mensais, 5 anuais)</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Segurança da informação e continuidade</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Rotação e eliminação automática</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/70 p-5 rounded-xl border border-[#C49A65]/40 dark:border-[#C49A65]/25 space-y-3">
                <p className="font-black text-[#263C36] dark:text-[#F3EFE5] uppercase text-xs tracking-wider">
                  Período de Arrependimento (Limbo de 30 Dias) e Anonimização Permanente
                </p>
                <p className="text-sm text-[#3B514A] dark:text-[#D7D2C6]">
                  Ao solicitar a exclusão da conta em <strong>Perfil → Encerramento de Conta</strong>, ela entra em quarentena por <strong>30 (trinta) dias</strong> antes da remoção definitiva, gerando um protocolo de acompanhamento. Se o docente mudar de ideia nesse prazo, basta tentar entrar novamente na tela de login e confirmar o cancelamento do pedido para reaver todos os acessos imediatamente.
                </p>
                <p className="text-sm text-[#3B514A] dark:text-[#D7D2C6]">
                  Encerrados os 30 dias (ou efetivada a exclusão definitiva), seus dados pessoais diretos (nome, e-mail, escola, foto de perfil, XP e conquistas) e rascunhos não aprovados são <strong>eliminados permanentemente</strong>. As <strong>produções aprovadas na comunidade</strong> permanecem disponíveis no acervo educacional passando por <strong>anonimização irreversível (Art. 12 da LGPD)</strong>, dissociando definitivamente sua conta (<code className="font-mono">user=NULL</code>), ocultando a autoria e generalizando a instituição para <em>&ldquo;Escola não informada&rdquo;</em>.
                </p>
                <button
                  type="button"
                  onClick={() => navigate("/retencao")}
                  className="inline-flex items-center gap-2 text-xs font-bold text-[#762F3D] dark:text-[#D4AD7A] hover:underline bg-transparent border-none p-0 cursor-pointer"
                >
                  Consultar a Política Completa de Retenção e Eliminação de Dados →
                </button>
              </div>
            </section>

            {/* CLÁUSULA 8 - CRIANÇAS E ADOLESCENTES */}
            <section id="menores" ref={registerRef("menores")} className="scroll-mt-24">
              <h2 className="font-editorial text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-4 flex items-center gap-3">
                <Baby className="text-pink-600 dark:text-pink-400" /> 8. Dados de Crianças e
                Adolescentes
              </h2>
              <div className="bg-pink-50 dark:bg-pink-900/20 p-5 rounded-xl border border-pink-200 dark:border-pink-800/50 mb-4">
                <p className="font-black text-pink-800 dark:text-pink-300 mb-1 uppercase text-xs tracking-wider">
                  Atenção Importante
                </p>
                <p className="text-sm text-pink-700/90 dark:text-pink-400/90">
                  A Plataforma é destinada exclusivamente a <strong>maiores de 18 anos</strong>,
                  profissionais da educação. É expressamente proibido o envio de dados de alunos
                  (nomes, fotos, trabalhos) sem anonimização prévia, especialmente de menores de
                  idade.
                </p>
              </div>
              <p className="mb-3">
                Caso o relato de experiência contenha dados de crianças ou adolescentes, o Usuário
                deve:
              </p>
              <ul className="list-disc pl-5 space-y-2 mb-4">
                <li>Anonimizar todos os dados antes do envio;</li>
                <li>
                  Obter consentimento específico e em destaque dos pais ou responsáveis legais (Art.
                  14 da LGPD), quando aplicável;
                </li>
                <li>
                  Garantir que o tratamento atenda ao <strong>melhor interesse do menor</strong>.
                </li>
              </ul>
              <p className="text-sm text-[#546862] dark:text-[#B6C2BC]">
                A Plataforma não coleta intencionalmente dados de crianças. Caso identifique
                tratamento irregular, adotará medidas imediatas para eliminação.
              </p>
            </section>

            {/* CLÁUSULA 9 - COOKIES */}
            <section id="cookies" ref={registerRef("cookies")} className="scroll-mt-24">
              <h2 className="font-editorial text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-4 flex items-center gap-3">
                <Cookie className="text-amber-600 dark:text-amber-500" /> 9. Cookies e Tecnologias Similares
              </h2>
              <p className="mb-4">
                Utilizamos cookies e tecnologias similares para garantir o funcionamento da Plataforma,
                entender como ela é usada e melhorar sua experiência. Conforme a LGPD e as diretrizes da ANPD,
                o consentimento para cookies não essenciais deve ser <strong>livre, informado, específico e
                inequívoco</strong>. Você pode gerenciar suas preferências a qualquer momento no banner de
                cookies ou em <strong>Perfil → Privacidade & Cookies</strong>.
              </p>
              <div className="overflow-x-auto rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 mb-4">
                <table className="w-full text-sm">
                  <thead className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/70">
                    <tr>
                      <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">
                        Categoria
                      </th>
                      <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">
                        Finalidade
                      </th>
                      <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">
                        Cookies / Tecnologias
                      </th>
                      <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">
                        Duração
                    </th>
                      <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">
                        Consentimento
                    </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    <tr className="bg-green-50 dark:bg-green-900/20">
                      <td className="px-4 py-3 font-bold text-green-800 dark:text-green-300">Essenciais</td>
                      <td className="px-4 py-3 text-green-700 dark:text-green-400">Autenticação, sessão, segurança (CSRF), preferências de idioma/tema</td>
                      <td className="px-4 py-3"><code className="bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 rounded text-[10px] font-mono">refresh_token, csrftoken, sessionid</code></td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Sessão / 7 dias (refresh)</td>
                      <td className="px-4 py-3 text-center"><span className="text-[10px] font-bold text-green-600 dark:text-green-400 bg-green-100 dark:bg-green-900/30 px-2 py-0.5 rounded">Não necessário (Art. 7º LGPD)</span></td>
                    </tr>
                    <tr>
                      <td className="px-4 py-3 font-bold text-blue-800 dark:text-blue-300">Análise e Desempenho</td>
                      <td className="px-4 py-3 text-blue-700 dark:text-blue-400">Métricas de uso anonimizadas (páginas, tempo, erros) para melhoria contínua</td>
                      <td className="px-4 py-3"><code className="bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 rounded text-[10px] font-mono">_ga, _gid, teia_analytics (futuro)</code></td>
                      <td className="px-4 py-3 text-slate-500 text-xs">Até 2 anos / Sessão</td>
                      <td className="px-4 py-3 text-center"><span className="text-[10px] font-bold text-[#762F3D] dark:text-[#D4AD7A] bg-blue-100 dark:bg-blue-900/30 px-2 py-0.5 rounded">Opt-in (Art. 7º LGPD)</span></td>
                    </tr>
                    <tr className="bg-purple-50 dark:bg-purple-900/20">
                      <td className="px-4 py-3 font-bold text-purple-800 dark:text-purple-300">Comunicação e Novidades</td>
                      <td className="px-4 py-3 text-purple-700 dark:text-purple-400">Preferências de UI, notificações push, avisos da comunidade</td>
                      <td className="px-4 py-3"><code className="bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 rounded text-[10px] font-mono">teia_prefs, teia_notifs (futuro)</code></td>
                      <td className="px-4 py-3 text-slate-500 text-xs">1 ano / Sessão</td>
                      <td className="px-4 py-3 text-center"><span className="text-[10px] font-bold text-purple-600 dark:text-purple-400 bg-purple-100 dark:bg-purple-900/30 px-2 py-0.5 rounded">Opt-in (Art. 7º LGPD)</span></td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="bg-amber-50 dark:bg-amber-900/20 p-4 rounded-xl border border-amber-200 dark:border-amber-800/50">
                <p className="text-sm text-amber-700/90 dark:text-amber-400/90">
                  <strong className="font-black uppercase text-xs tracking-wider">
                    Importante:
                  </strong>{" "}
                  Não utilizamos cookies de rastreamento comportamental entre sites (third-party tracking),
                  fingerprinting, ou tecnologias para publicidade direcionada. Os logs de acesso (IP, timestamp)
                  são registrados estritamente para segurança, auditoria e cumprimento do Art. 15 do Marco Civil
                  da Internet, com retenção de 6 meses.
                </p>
              </div>
            </section>

            {/* CLÁUSULA 10 - ALTERAÇÕES */}
            <section id="alteracoes" ref={registerRef("alteracoes")} className="scroll-mt-24">
              <h2 className="font-editorial text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-4 flex items-center gap-3">
                <RefreshCw className="text-[#4C625B] dark:text-[#B6C2BC]" /> 10. Alterações nesta
                Política
              </h2>
              <p>
                Esta Política poderá ser atualizada a qualquer momento. Alterações substanciais que
                afetem a forma como tratamos seus dados pessoais serão comunicadas por e-mail com 
                antecedência mínima de <strong>30 dias</strong>. O uso continuado da Plataforma após as 
                modificações implica na ciência e aceitação da nova versão.
              </p>
            </section>

            {/* CLÁUSULA 11 - LEGISLAÇÃO E FORO */}
            <section id="foro" ref={registerRef("foro")} className="scroll-mt-24">
              <h2 className="font-editorial text-2xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-4 flex items-center gap-3">
                <Scale className="text-[#3B514A] dark:text-[#D7D2C6]" /> 11. Legislação Aplicável e
                Foro
              </h2>
              <p className="mb-3">
                Esta Política rege-se pelas leis da República Federativa do Brasil, em especial pela{" "}
                <strong>Lei nº 13.709/2018 (LGPD)</strong>, pelo{" "}
                <strong>Marco Civil da Internet (Lei nº 12.965/2014)</strong> e pela{" "}
                <strong>Lei de Direitos Autorais (Lei nº 9.610/1998)</strong>.
              </p>
              <p>
                Fica eleito o Foro da Comarca de Brasília, Distrito Federal, para dirimir quaisquer
                litígios decorrentes desta Política.
              </p>
            </section>
          </div>

          {/* RODAPÉ COM CONTATOS */}
          <div className="mt-20 pt-10 border-t border-[#C49A65]/35 dark:border-[#C49A65]/25">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
              <div className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/50 rounded-xl p-5">
                <div className="flex items-center gap-2 mb-2">
                  <Mail size={16} className="text-emerald-600 dark:text-emerald-400" />
                  <h4 className="text-xs font-black text-emerald-800 dark:text-emerald-300 uppercase tracking-widest">
                    Encarregado de Proteção de Dados
                  </h4>
                </div>
                <p className="text-xs text-emerald-700 dark:text-emerald-400 mb-2">
                  Para exercer seus direitos como titular:
                </p>
                <a
                  href="mailto:ishikawa@unb.br"
                  className="block text-sm font-bold text-emerald-700 dark:text-emerald-300 hover:underline"
                >
                  Prof. Edison Ishikawa
                  <span className="block font-normal mt-0.5">ishikawa@unb.br</span>
                </a>
              </div>
              <div className="bg-[#F3EFE5] dark:bg-[#223530] border border-[#C49A65]/45 dark:border-[#C49A65]/30 rounded-xl p-5">
                <div className="flex items-center gap-2 mb-2">
                  <AlertTriangle size={16} className="text-[#762F3D] dark:text-[#D4AD7A]" />
                  <h4 className="text-xs font-black text-blue-800 dark:text-blue-300 uppercase tracking-widest">
                    Canal de Suporte e Dúvidas
                  </h4>
                </div>
                <p className="text-xs text-blue-700 dark:text-blue-400 mb-2">
                  Comunicação geral com a equipe do projeto:
                </p>
                <a
                  href="mailto:suporte.ianaeducacaobasica.unb@gmail.com"
                  className="text-sm font-bold text-[#762F3D] dark:text-[#D4AD7A] hover:underline break-all"
                >
                  suporte.ianaeducacaobasica.unb@gmail.com
                </a>
              </div>
            </div>

            <div className="text-center">
              <p className="font-bold text-[#263C36] dark:text-[#F3EFE5] mb-2">
                Precisa de mais informações?
              </p>
              <p className="text-sm text-[#546862] dark:text-[#B6C2BC] mb-6">
                Consulte também nossos Termos de Uso e Propriedade Intelectual.
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  onClick={() => navigate("/retencao")}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-3 rounded-lg transition-colors shadow-sm border-none cursor-pointer"
                >
                  Ver Política de Retenção
                </button>
                <button
                  onClick={() => navigate("/termos")}
                  className="bg-[#762F3D] hover:bg-[#5E232F] text-white font-bold px-6 py-3 rounded-lg transition-colors shadow-sm border-none cursor-pointer"
                >
                  Ver Termos de Uso
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}