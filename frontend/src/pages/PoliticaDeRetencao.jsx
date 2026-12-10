import React, { useState, useEffect, useRef } from "react"
import { useNavigate, Link } from "react-router-dom"
import api from "../services/api"
import {
  ArrowLeft,
  Clock,
  ShieldCheck,
  Trash2,
  Database,
  Scale,
  FileText,
  Lock,
  Mail,
  AlertTriangle,
  CheckCircle,
  RefreshCw,
} from "lucide-react"

const DEFAULT_POLICY = {
  dias_limbo_exclusao: 30,
  dias_retencao_logs_acesso: 180,
  dias_retencao_notificacoes_lidas: 90,
  dias_retencao_notificacoes_nao_lidas: 365,
  dias_retencao_rascunhos_inativos: 90,
  anos_retencao_consentimentos: 5,
  anos_retencao_auditoria_admin: 2,
  anos_retencao_crm_diario: 5,
  tabela_regras: [
    {
      categoria: "Conta em Exclusão (Período de Arrependimento / Limbo)",
      dados: "auth_user, profile, avatar, gamificação",
      prazo: "30 dias em quarentena",
      base_legal: "Art. 7º, V e Art. 18 LGPD",
      acao: "Eliminação definitiva após prazo (ou restauração se o titular retornar)",
    },
    {
      categoria: "Produções Didáticas Aprovadas",
      dados: "producao (status Aprovado / Concluído)",
      prazo: "Permanente no acervo comunitário",
      base_legal: "Art. 7º, V + Art. 12 LGPD (Anonimização)",
      acao: "Anonimização irreversível (user=NULL, exibir_autor=False, escola generalizada)",
    },
    {
      categoria: "Produções Não Aprovadas (Rascunhos / Em Revisão)",
      dados: "producao não publicada + arquivos anexos",
      prazo: "Conta ativa / 90 dias inatividade",
      base_legal: "Art. 15 e Art. 16 LGPD (Minimização)",
      acao: "Eliminação definitiva junto com anexos do disco ao concluir exclusão",
    },
    {
      categoria: "Logs de Acesso e Segurança",
      dados: "IP, timestamp, endpoint, django_admin_log",
      prazo: "180 dias (mín. 6 meses)",
      base_legal: "Art. 15 Marco Civil da Internet + Art. 7º, II LGPD",
      acao: "Eliminação automática após prazo legal",
    },
    {
      categoria: "Notificações da Plataforma",
      dados: "notificacao (lidas e não lidas)",
      prazo: "90d lidas / 365d não lidas",
      base_legal: "Art. 7º, IX LGPD (Legítimo interesse)",
      acao: "Eliminação automática periódica",
    },
    {
      categoria: "Registros de Consentimento",
      dados: "Versão termos/privacidade, timestamps, cookies",
      prazo: "5 anos",
      base_legal: "Art. 8º LGPD (Comprovação de consentimento)",
      acao: "Arquivamento auditável -> Eliminação",
    },
    {
      categoria: "Auditoria LGPD & Administrativa",
      dados: "LogAuditoriaLGPD, protocolos sem PII",
      prazo: "2 anos",
      base_legal: "Art. 37 LGPD (Prestação de contas)",
      acao: "Retenção sem dados pessoais diretos",
    },
    {
      categoria: "Diário de Operações (CRM UnB)",
      dados: "diariooperacao, notadiario (PII mascarado p/ não-master)",
      prazo: "5 anos",
      base_legal: "Art. 7º, II LGPD (Obrigação institucional UnB)",
      acao: "Arquivamento frio -> Eliminação",
    },
  ],
}

export default function PoliticaDeRetencao() {
  const navigate = useNavigate()
  const [activeSection, setActiveSection] = useState("objetivo")
  const [policy, setPolicy] = useState(DEFAULT_POLICY)
  const sectionRefs = useRef({})

  useEffect(() => {
    window.scrollTo(0, 0)
    api
      .get("api/public/retention-policy/")
      .then((res) => {
        if (res.data && res.data.tabela_regras) {
          setPolicy(res.data)
        }
      })
      .catch(() => {
        // Mantém fallback estático sincronizado se offline
      })
  }, [])

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id)
          }
        })
      },
      { rootMargin: "-20% 0px -70% 0px", threshold: 0 },
    )

    Object.values(sectionRefs.current).forEach((ref) => {
      if (ref) observer.observe(ref)
    })

    return () => observer.disconnect()
  }, [])

  const sections = [
    { id: "objetivo", title: "1. Objetivo e Princípios", icon: <FileText size={16} /> },
    { id: "tabela", title: "2. Prazos por Categoria", icon: <Database size={16} /> },
    { id: "limbo", title: "3. Quarentena (30 dias)", icon: <Clock size={16} /> },
    { id: "anonimizacao", title: "4. Anonimização (Art. 12)", icon: <ShieldCheck size={16} /> },
    { id: "eliminacao", title: "5. Eliminação Segura", icon: <Trash2 size={16} /> },
    { id: "excecoes", title: "6. Exceções Legais", icon: <Scale size={16} /> },
    { id: "contato", title: "7. DPO e Revisão", icon: <Mail size={16} /> },
  ]

  const scrollTo = (id) => {
    setActiveSection(id)
    const el = document.getElementById(id)
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  const registerRef = (id) => (el) => {
    sectionRefs.current[id] = el
  }

  return (
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] transition-colors duration-200 font-sans">
      {/* Header fixo */}
      <header className="sticky top-0 w-full bg-[#F3EFE5]/92 dark:bg-[#141F1C]/92 backdrop-blur-md border-b border-[#C49A65]/35 dark:border-[#C49A65]/25 z-50">
        <div className="max-w-[1300px] mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate(-1)}
              className="text-slate-500 hover:text-[#762F3D] dark:text-slate-400 dark:hover:text-blue-400 transition-colors flex items-center gap-2 font-bold text-sm bg-transparent border-none cursor-pointer"
            >
              <ArrowLeft size={18} /> Voltar
            </button>
            <div className="hidden sm:block w-px h-6 bg-slate-200 dark:bg-slate-700" />
            <span className="hidden sm:block font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight">
              T.E.I.A. • Política de Retenção e Eliminação de Dados
            </span>
          </div>
          <div className="text-xs font-bold text-slate-500 bg-[#EAE4D6] dark:bg-[#223530] px-4 py-2 rounded-full border border-[#C49A65]/40 dark:border-[#C49A65]/25">
            Versão 1.1 — LGPD & MCI
          </div>
        </div>
      </header>

      <div className="max-w-[1300px] mx-auto px-6 py-10 md:py-12 flex flex-col md:flex-row gap-10 items-start">
        {/* Sidebar de Navegação */}
        <aside className="hidden md:block w-[290px] shrink-0 sticky top-24">
          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4 shadow-sm">
            <h3 className="text-xs font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-4 border-b border-[#C49A65]/25 dark:border-[#C49A65]/20 pb-3">
              Sumário
            </h3>
            <nav className="flex flex-col gap-1">
              {sections.map((sec) => (
                <button
                  key={sec.id}
                  onClick={() => scrollTo(sec.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold transition-all text-left border-none cursor-pointer ${
                    activeSection === sec.id
                      ? "bg-[#F3EFE5] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A]"
                      : "bg-transparent text-[#4C625B] dark:text-[#B6C2BC] hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {sec.icon}
                  <span className="truncate">{sec.title}</span>
                </button>
              ))}
            </nav>
          </div>

          <div className="mt-4 bg-[#F3EFE5] dark:bg-[#223530] border border-[#C49A65]/45 dark:border-[#C49A65]/30 rounded-2xl p-4 text-xs space-y-2">
            <p className="font-black text-[#263C36] dark:text-[#F3EFE5] uppercase tracking-wider">
              Documentos Relacionados
            </p>
            <Link
              to="/privacidade"
              className="block text-[#762F3D] dark:text-[#D4AD7A] font-bold hover:underline"
            >
              → Política de Privacidade
            </Link>
            <Link
              to="/termos"
              className="block text-[#762F3D] dark:text-[#D4AD7A] font-bold hover:underline"
            >
              → Termos de Uso
            </Link>
          </div>
        </aside>

        {/* Conteúdo Principal */}
        <main className="flex-1 min-w-0 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-6 md:p-10 shadow-sm space-y-10">
          {/* Título */}
          <div className="border-b border-[#C49A65]/35 dark:border-[#C49A65]/25 pb-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F3EFE5] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A] text-xs font-black uppercase tracking-wider mb-3 border border-[#C49A65]/35 dark:border-[#C49A65]/25">
              <Clock size={14} /> Governança de Dados • UnB
            </div>
            <h1 className="font-editorial text-3xl md:text-4xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight mb-3">
              Política de Retenção e Eliminação de Dados
            </h1>
            <p className="text-sm md:text-base text-[#4C625B] dark:text-[#B6C2BC] leading-relaxed">
              Esta política estabelece regras claras, objetivas e auditáveis sobre{" "}
              <strong>por quanto tempo</strong> a plataforma T.E.I.A (Universidade de Brasília) armazena cada categoria de dado e{" "}
              <strong>como ocorre sua eliminação ou anonimização</strong>, em conformidade com a{" "}
              <strong>LGPD (Lei nº 13.709/2018)</strong> e o{" "}
              <strong>Marco Civil da Internet (Lei nº 12.965/2014)</strong>.
            </p>
          </div>

          {/* 1. Objetivo e Princípios */}
          <section id="objetivo" ref={registerRef("objetivo")} className="scroll-mt-24 space-y-4">
            <h2 className="font-editorial text-xl font-black text-[#263C36] dark:text-[#F3EFE5] flex items-center gap-2">
              <FileText size={20} className="text-[#762F3D] dark:text-[#D4AD7A]" />
              1. Objetivo e Princípios Norteadores
            </h2>
            <p className="text-sm text-[#465C55] dark:text-[#C9C4B6] leading-relaxed">
              Os dados pessoais tratados no T.E.I.A são mantidos somente pelo período estritamente necessário ao cumprimento das finalidades informadas ao titular, seguindo os princípios dos arts. 6º, 15 e 16 da LGPD:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[
                {
                  title: "Necessidade e Minimização",
                  desc: "Reter apenas o indispensável e eliminar ou anonimizar assim que a finalidade encerrar.",
                },
                {
                  title: "Transparência",
                  desc: "Prazos públicos, claros e sincronizados diretamente com os parâmetros ativos da plataforma.",
                },
                {
                  title: "Auditabilidade (Art. 37)",
                  desc: "Eventos de eliminação e anonimização são registrados via protocolo sem reter PII do titular excluído.",
                },
              ].map((p) => (
                <div
                  key={p.title}
                  className="p-4 rounded-xl bg-[#F3EFE5]/85 dark:bg-[#141F1C]/70 border border-[#C49A65]/40 dark:border-[#C49A65]/25"
                >
                  <p className="font-bold text-sm text-[#263C36] dark:text-[#F3EFE5] mb-1 flex items-center gap-1.5">
                    <CheckCircle size={15} className="text-emerald-500 shrink-0" />
                    {p.title}
                  </p>
                  <p className="text-xs text-[#4C625B] dark:text-[#B6C2BC] leading-relaxed">
                    {p.desc}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* 2. Tabela Mestra */}
          <section id="tabela" ref={registerRef("tabela")} className="scroll-mt-24 space-y-4">
            <h2 className="font-editorial text-xl font-black text-[#263C36] dark:text-[#F3EFE5] flex items-center gap-2">
              <Database size={20} className="text-[#762F3D] dark:text-[#D4AD7A]" />
              2. Tabela Mestra de Prazos de Retenção
            </h2>
            <p className="text-sm text-[#465C55] dark:text-[#C9C4B6]">
              Os prazos abaixo refletem a configuração vigente no sistema:
            </p>
            <div className="overflow-x-auto rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F3EFE5] dark:bg-[#141F1C]/70 text-[11px] uppercase tracking-wider font-black text-[#465C55] dark:text-[#C9C4B6]">
                  <tr>
                    <th className="px-4 py-3">Categoria</th>
                    <th className="px-4 py-3">Dados Abrangidos</th>
                    <th className="px-4 py-3">Prazo de Retenção</th>
                    <th className="px-4 py-3">Base Legal</th>
                    <th className="px-4 py-3">Ação ao Fim do Prazo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {policy.tabela_regras.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3 font-bold text-xs text-[#263C36] dark:text-[#F3EFE5]">
                        {row.categoria}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-[#546862] dark:text-[#B6C2BC]">
                        {row.dados}
                      </td>
                      <td className="px-4 py-3 text-xs font-bold text-[#762F3D] dark:text-[#D4AD7A] whitespace-nowrap">
                        {row.prazo}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#465C55] dark:text-[#C9C4B6]">
                        {row.base_legal}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#4C625B] dark:text-[#B6C2BC]">
                        {row.acao}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 3. Quarentena / Limbo de 30 dias */}
          <section id="limbo" ref={registerRef("limbo")} className="scroll-mt-24 space-y-4">
            <h2 className="font-editorial text-xl font-black text-[#263C36] dark:text-[#F3EFE5] flex items-center gap-2">
              <Clock size={20} className="text-amber-500" />
              3. Exclusão de Conta e Período de Arrependimento ({policy.dias_limbo_exclusao} dias)
            </h2>
            <div className="bg-amber-50 dark:bg-amber-900/15 border border-amber-200 dark:border-amber-800/50 rounded-2xl p-5 space-y-3 text-sm text-amber-900 dark:text-amber-200">
              <p className="leading-relaxed">
                Quando um docente solicita o encerramento da conta pelo seu Perfil (Art. 18 da LGPD), a conta entra imediatamente em <strong>quarentena (&ldquo;Limbo&rdquo;) por {policy.dias_limbo_exclusao} dias</strong> antes da eliminação irreversível:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-xs md:text-sm">
                <li>A sessão ativa é encerrada e o nome do autor é ocultado preventivamente do acervo e do ranking.</li>
                <li>
                  <strong>Arrependimento simplificado:</strong> caso o docente tente fazer login dentro dos {policy.dias_limbo_exclusao} dias, a tela de login exibe um aviso permitindo cancelar o pedido na hora e recuperar todos os acessos, produções e conquistas.
                </li>
                <li>
                  Se não houver cancelamento, ao término dos {policy.dias_limbo_exclusao} dias os dados pessoais são eliminados definitivamente e um protocolo anônimo de conclusão é registrado na trilha de auditoria.
                </li>
              </ul>
            </div>
          </section>

          {/* 4. Anonimização Irreversível */}
          <section id="anonimizacao" ref={registerRef("anonimizacao")} className="scroll-mt-24 space-y-4">
            <h2 className="font-editorial text-xl font-black text-[#263C36] dark:text-[#F3EFE5] flex items-center gap-2">
              <ShieldCheck size={20} className="text-emerald-600 dark:text-emerald-400" />
              4. Anonimização Irreversível do Acervo Público (Art. 12 LGPD)
            </h2>
            <p className="text-sm text-[#465C55] dark:text-[#C9C4B6] leading-relaxed">
              Para preservar o acervo colaborativo de práticas pedagógicas já validadas pela comunidade educacional sem violar o direito à eliminação do titular:
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-900/15 border border-emerald-200 dark:border-emerald-800/50">
                <h3 className="font-bold text-sm text-emerald-900 dark:text-emerald-200 mb-2">
                  Produções Aprovadas na Comunidade
                </h3>
                <p className="text-xs text-emerald-800/90 dark:text-emerald-300/90 leading-relaxed">
                  Permanecem disponíveis para outros educadores, porém passam por <strong>anonimização definitiva</strong>: o vínculo com o usuário é removido (<code className="font-mono">user=NULL</code>), a exibição de autoria é desativada (<code className="font-mono">exibir_autor=False</code>) e a instituição é generalizada para <em>&ldquo;Escola não informada&rdquo;</em>.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-900/15 border border-rose-200 dark:border-rose-800/50">
                <h3 className="font-bold text-sm text-rose-900 dark:text-rose-200 mb-2">
                  Dados Pessoais e Rascunhos Não Publicados
                </h3>
                <p className="text-xs text-rose-800/90 dark:text-rose-300/90 leading-relaxed">
                  Nome, e-mail, senha, foto de perfil, histórico de XP, conquistas, notificações e produções não aprovadas (rascunhos ou em revisão, com seus anexos) são <strong>eliminados definitivamente</strong>. Avaliações e interações no fórum têm a autoria dissociada.
                </p>
              </div>
            </div>
          </section>

          {/* 5. Eliminação Segura */}
          <section id="eliminacao" ref={registerRef("eliminacao")} className="scroll-mt-24 space-y-4">
            <h2 className="font-editorial text-xl font-black text-[#263C36] dark:text-[#F3EFE5] flex items-center gap-2">
              <Trash2 size={20} className="text-red-500" />
              5. Rotinas de Limpeza, Backups e Eliminação Segura
            </h2>
            <ul className="space-y-2.5 text-sm text-[#465C55] dark:text-[#C9C4B6] list-disc pl-5">
              <li>
                <strong>Logs de acesso e segurança:</strong> mantidos pelo prazo mínimo de <strong>{policy.dias_retencao_logs_acesso} dias</strong> (Art. 15 do Marco Civil da Internet) e eliminados automaticamente após o vencimento.
              </li>
              <li>
                <strong>Notificações:</strong> eliminadas após {policy.dias_retencao_notificacoes_lidas} dias (lidas) ou {policy.dias_retencao_notificacoes_nao_lidas} dias (não lidas).
              </li>
              <li>
                <strong>Backups:</strong> seguem rotação estruturada <strong>7/4/12/5</strong> (7 diários, 4 semanais, 12 mensais, 5 anuais) com verificação de integridade SHA-256.
              </li>
              <li>
                <strong>Trilha de Auditoria:</strong> cada execução de rotina de retenção ou eliminação definitiva gera registro auditável sem armazenar nome, e-mail ou IP do titular eliminado.
              </li>
            </ul>
          </section>

          {/* 6. Exceções Legais */}
          <section id="excecoes" ref={registerRef("excecoes")} className="scroll-mt-24 space-y-4">
            <h2 className="font-editorial text-xl font-black text-[#263C36] dark:text-[#F3EFE5] flex items-center gap-2">
              <Scale size={20} className="text-indigo-500" />
              6. Exceções e Retenção Estendida (Art. 16 LGPD)
            </h2>
            <div className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/70 border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-xl p-5 flex items-start gap-3">
              <AlertTriangle size={18} className="text-amber-500 shrink-0 mt-0.5" />
              <p className="text-xs md:text-sm text-[#465C55] dark:text-[#C9C4B6] leading-relaxed">
                Conforme o Art. 16 da LGPD, determinados dados podem ser conservados além dos prazos regulares exclusivamente para: (i) cumprimento de obrigação legal ou regulatória (como registros de consentimento por {policy.anos_retencao_consentimentos} anos e logs de acesso por 6 meses); (ii) estudo por órgão de pesquisa (UnB), garantida a anonimização sempre que possível; ou (iii) exercício regular de direitos em processo judicial, administrativo ou investigação de incidente de segurança, mediante autorização documentada do DPO.
              </p>
            </div>
          </section>

          {/* 7. Contato DPO */}
          <section id="contato" ref={registerRef("contato")} className="scroll-mt-24 space-y-4">
            <h2 className="font-editorial text-xl font-black text-[#263C36] dark:text-[#F3EFE5] flex items-center gap-2">
              <Mail size={20} className="text-[#762F3D] dark:text-[#D4AD7A]" />
              7. Encarregado pelo Tratamento de Dados (DPO) e Revisão
            </h2>
            <div className="bg-[#F3EFE5] dark:bg-[#223530] border border-[#C49A65]/45 dark:border-[#C49A65]/30 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="font-black text-[#263C36] dark:text-[#F3EFE5] text-sm">
                  Prof. Edison Ishikawa — Encarregado de Proteção de Dados (DPO)
                </p>
                <p className="text-xs text-blue-800/80 dark:text-blue-300/80">
                  Universidade de Brasília (UnB) • Projeto T.E.I.A — Revisão anual obrigatória ou diante de novas normas da ANPD.
                </p>
              </div>
              <a
                href="mailto:ishikawa@unb.br"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#762F3D] hover:bg-[#5E232F] text-white text-xs font-bold no-underline transition-colors shrink-0"
              >
                <Mail size={14} /> ishikawa@unb.br
              </a>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400 pt-2">
              <RefreshCw size={12} />
              <span>
                Esta política está alinhada à Política de Privacidade (v1.1) e aos Termos de Uso (v4.1) do T.E.I.A.
              </span>
              <Lock size={12} className="ml-auto" />
            </div>
          </section>
        </main>
      </div>
    </div>
  )
}
