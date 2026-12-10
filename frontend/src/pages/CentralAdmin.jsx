import React, { useState, useEffect } from "react"
import { useNavigate } from "react-router-dom"
import {
  ShieldAlert, UserCheck, Settings, ChevronRight, Database,
  Trophy, ExternalLink, Book, FileText, Award, Scale, BarChart3, Network
} from "lucide-react"
import CertificateGenerator from "../components/CertificateGenerator"
import { useAuth } from "../context/AuthContext"
import api from "../services/api"

export default function CentralAdmin() {
  const navigate = useNavigate()
  const { user } = useAuth()

  const [showCertificateModal, setShowCertificateModal] = useState(false)
  const [pendingCount, setPendingCount] = useState(0)

  useEffect(() => {
    let active = true
    const loadPending = async () => {
      try {
        const res = await api.get("api/admin/pending-users/")
        if (active && Array.isArray(res.data)) setPendingCount(res.data.length)
      } catch {
        // silencioso
      }
    }
    loadPending()
    window.addEventListener("aprovacoesAtualizadas", loadPending)
    return () => {
      active = false
      window.removeEventListener("aprovacoesAtualizadas", loadPending)
    }
  }, [])

  const handleCertificateSuccess = (professorName) => {
    console.log(`Certificado gerado para: ${professorName}`)
    // O modal fecha automaticamente via onSuccess no CertificateGenerator
  }

  return (
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] p-4 md:p-8 transition-colors duration-200 pb-20">
      <div className="max-w-[1000px] mx-auto">
        
        {/* Cabeçalho */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 mb-10 pb-6 border-b border-[#C49A65]/35 dark:border-[#C49A65]/25">
          <div className="w-14 h-14 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-xl flex items-center justify-center shrink-0 border border-indigo-200 dark:border-indigo-800/50">
            <Settings size={28} />
          </div>
          <div>
            <h1 className="font-editorial text-2xl md:text-3xl font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight mb-1">
              Central de Administração
            </h1>
            <p className="text-sm text-[#546862] dark:text-[#B6C2BC]">
              Gerencie usuários, configurações e recursos globais da plataforma.
            </p>
          </div>
        </div>

        {/* Grid de Ferramentas */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          
          <div onClick={() => navigate("/dashboard/aprovacoes")} className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5 flex items-center gap-5 cursor-pointer hover:shadow-lg hover:-translate-y-1 hover:border-emerald-300 dark:hover:border-emerald-700 transition-all group">
            <div className="w-16 h-16 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-100 dark:border-emerald-800/50 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <UserCheck size={32} className="text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <h3 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">Aprovação de Contas</h3>
                {pendingCount > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-700/60">
                    {pendingCount} pendente{pendingCount > 1 ? "s" : ""}
                  </span>
                )}
              </div>
              <p className="text-sm text-[#546862] dark:text-[#B6C2BC] leading-snug">Analise e aprove novos professores individualmente ou em lote.</p>
            </div>
            <ChevronRight size={20} className="text-slate-300 dark:text-slate-600 group-hover:text-emerald-500 transition-colors" />
          </div>

          <div onClick={() => navigate("/dashboard/admin/gamificacao")} className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5 flex items-center gap-5 cursor-pointer hover:shadow-lg hover:-translate-y-1 hover:border-amber-300 dark:hover:border-amber-700 transition-all group">
            <div className="w-16 h-16 rounded-xl bg-amber-50 dark:bg-amber-900/30 border border-amber-100 dark:border-amber-800/50 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Trophy size={32} className="text-amber-500 dark:text-amber-400" />
            </div>
            <div className="flex-1">
              <h3 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-1 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">Gamificação e Hall</h3>
              <p className="text-sm text-[#546862] dark:text-[#B6C2BC] leading-snug">Gerencie conquistas, atribua XP manual e crie badges.</p>
            </div>
            <ChevronRight size={20} className="text-slate-300 dark:text-slate-600 group-hover:text-amber-500 transition-colors" />
          </div>

          <div onClick={() => navigate("/dashboard/admin")} className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5 flex items-center gap-5 cursor-pointer hover:shadow-lg hover:-translate-y-1 hover:border-red-300 dark:hover:border-red-700 transition-all group">
            <div className="w-16 h-16 rounded-xl bg-red-50 dark:bg-red-900/30 border border-red-100 dark:border-red-800/50 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <ShieldAlert size={32} className="text-red-500 dark:text-red-400" />
            </div>
            <div className="flex-1">
              <h3 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-1 group-hover:text-red-600 dark:group-hover:text-red-400 transition-colors">Auditoria de Dados</h3>
              <p className="text-sm text-[#546862] dark:text-[#B6C2BC] leading-snug">Exclua usuários, exporte relatórios e gerencie o fórum.</p>
            </div>
            <ChevronRight size={20} className="text-slate-300 dark:text-slate-600 group-hover:text-red-500 transition-colors" />
          </div>

          <div onClick={() => navigate("/dashboard/admin/diario")} className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5 flex items-center gap-5 cursor-pointer hover:shadow-lg hover:-translate-y-1 hover:border-orange-300 dark:hover:border-orange-700 transition-all group">
            <div className="w-16 h-16 rounded-xl bg-orange-50 dark:bg-orange-900/30 border border-orange-100 dark:border-orange-800/50 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <FileText size={32} className="text-orange-500 dark:text-orange-400" />
            </div>
            <div className="flex-1">
              <h3 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-1 group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">Diário de Operações</h3>
              <p className="text-sm text-[#546862] dark:text-[#B6C2BC] leading-snug">Registre reuniões, visitas às escolas e treinamentos.</p>
            </div>
            <ChevronRight size={20} className="text-slate-300 dark:text-slate-600 group-hover:text-orange-500 transition-colors" />
          </div>

          <div onClick={() => window.open("https://github.com/GustavoEinstein/TEIA", "_blank", "noopener,noreferrer")} className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5 flex items-center gap-5 cursor-pointer hover:shadow-lg hover:-translate-y-1 hover:border-blue-300 dark:hover:border-blue-700 transition-all group">
            <div className="w-16 h-16 rounded-xl bg-blue-50 dark:bg-blue-900/30 border border-blue-100 dark:border-blue-800/50 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Book size={32} className="text-[#762F3D] dark:text-[#D4AD7A]" />
            </div>
            <div className="flex-1">
              <h3 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-1 group-hover:text-[#762F3D] dark:group-hover:text-[#D4AD7A] transition-colors">Documentação Técnica</h3>
              <p className="text-sm text-[#546862] dark:text-[#B6C2BC] leading-snug">Requisitos funcionais, regras de negócio e arquitetura.</p>
            </div>
            <ExternalLink size={20} className="text-slate-300 dark:text-slate-600 group-hover:text-[#762F3D] transition-colors" />
          </div>

          <div onClick={() => navigate("/dashboard/admin/configuracoes")} className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5 flex items-center gap-5 cursor-pointer hover:shadow-lg hover:-translate-y-1 hover:border-purple-300 dark:hover:border-purple-700 transition-all group">
            <div className="w-16 h-16 rounded-xl bg-purple-50 dark:bg-purple-900/30 border border-purple-100 dark:border-purple-800/50 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Database size={32} className="text-purple-600 dark:text-purple-400" />
            </div>
            <div className="flex-1">
              <h3 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-1 group-hover:text-purple-600 dark:group-hover:text-purple-400 transition-colors">Configurações Gerais</h3>
              <p className="text-sm text-[#546862] dark:text-[#B6C2BC] leading-snug">Ajuste parâmetros globais e pesos da IA do sistema.</p>
            </div>
            <ChevronRight size={20} className="text-slate-300 dark:text-slate-600 group-hover:text-purple-500 transition-colors" />
          </div>

          {/* Gerar Certificados */}
          <div onClick={() => setShowCertificateModal(true)} className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-5 flex items-center gap-5 cursor-pointer hover:shadow-lg hover:-translate-y-1 hover:border-violet-300 dark:hover:border-violet-700 transition-all group">
            <div className="w-16 h-16 rounded-xl bg-violet-50 dark:bg-violet-900/30 border border-violet-100 dark:border-violet-800/50 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Award size={32} className="text-violet-500 dark:text-violet-400" />
            </div>
            <div className="flex-1">
              <h3 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] mb-1 group-hover:text-violet-600 dark:group-hover:text-violet-400 transition-colors">Gerar Certificados</h3>
              <p className="text-sm text-[#546862] dark:text-[#B6C2BC] leading-snug">Emita certificados de conclusão da formação T.E.I.A para professores.</p>
            </div>
            <ChevronRight size={20} className="text-slate-300 dark:text-slate-600 group-hover:text-violet-500 transition-colors" />
          </div>

          {/* LGPD, Exclusões, Limbo 30 Dias e Política de Retenção (Exclusivo Master) */}
          {user?.is_superuser && (
            <div onClick={() => navigate("/dashboard/admin/lgpd")} className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-indigo-200 dark:border-indigo-800/60 rounded-2xl p-5 flex items-center gap-5 cursor-pointer hover:shadow-lg hover:-translate-y-1 hover:border-indigo-400 dark:hover:border-indigo-600 transition-all group">
              <div className="w-16 h-16 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-100 dark:border-indigo-800/50 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <Scale size={32} className="text-indigo-600 dark:text-indigo-400" />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">LGPD, Exclusões & Retenção</h3>
                  <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300">Master</span>
                </div>
                <p className="text-sm text-[#546862] dark:text-[#B6C2BC] leading-snug">Pedidos de exclusão, quarentena de 30 dias (limbo), anonimização e política de retenção.</p>
              </div>
              <ChevronRight size={20} className="text-slate-300 dark:text-slate-600 group-hover:text-indigo-500 transition-colors" />
            </div>
          )}

          {/* Dashboard de Impacto Pedagógico (Exclusivo Master / Coordenação UnB) */}
          {user?.is_superuser && (
            <div onClick={() => navigate("/dashboard/admin/impacto")} className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-sky-200 dark:border-sky-800/60 rounded-2xl p-5 flex items-center gap-5 cursor-pointer hover:shadow-lg hover:-translate-y-1 hover:border-sky-400 dark:hover:border-sky-600 transition-all group">
              <div className="w-16 h-16 rounded-xl bg-sky-50 dark:bg-sky-900/30 border border-sky-100 dark:border-sky-800/50 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <BarChart3 size={32} className="text-[#762F3D] dark:text-[#D4AD7A]" />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] group-hover:text-[#762F3D] dark:group-hover:text-[#D4AD7A] transition-colors">Impacto Pedagógico</h3>
                  <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-900/40 text-[#762F3D] dark:text-[#D4AD7A]">Master</span>
                </div>
                <p className="text-sm text-[#546862] dark:text-[#B6C2BC] leading-snug">Indicadores UnB, cobertura BNCC, uso de IA, escolas atendidas e relatórios PDF/CSV.</p>
              </div>
              <ChevronRight size={20} className="text-slate-300 dark:text-slate-600 group-hover:text-[#762F3D] transition-colors" />
            </div>
          )}

          {/* Centro de Observabilidade MAS & AUML (Exclusivo Master) */}
          {user?.is_superuser && (
            <div onClick={() => navigate("/dashboard/admin/arquitetura-mas")} className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-teal-200 dark:border-teal-800/60 rounded-2xl p-5 flex items-center gap-5 cursor-pointer hover:shadow-lg hover:-translate-y-1 hover:border-teal-400 dark:hover:border-teal-600 transition-all group">
              <div className="w-16 h-16 rounded-xl bg-teal-50 dark:bg-teal-900/30 border border-teal-100 dark:border-teal-800/50 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <Network size={32} className="text-teal-600 dark:text-teal-400" />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="text-lg font-extrabold text-[#263C36] dark:text-[#F3EFE5] group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors">Observabilidade MAS &amp; AUML</h3>
                  <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300">Master</span>
                </div>
                <p className="text-sm text-[#546862] dark:text-[#B6C2BC] leading-snug">Telemetria ao vivo dos 5 agentes, Scorecard de Softgoals, bancada Rust e auditoria BDI.</p>
              </div>
              <ChevronRight size={20} className="text-slate-300 dark:text-slate-600 group-hover:text-teal-600 transition-colors" />
            </div>
          )}

        </div>

        {/* Modal de Certificados */}
        <CertificateGenerator
          isOpen={showCertificateModal}
          onClose={() => setShowCertificateModal(false)}
          onSuccess={handleCertificateSuccess}
        />
      </div>
    </div>
  )
}