import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { Alert } from '../utils/alerts';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Shield, Cookie, Database, Megaphone,
  FileText, Check, ShieldCheck, UserCheck, Lock,
  Eye, Share2, Trash2, AlertTriangle, Baby, RefreshCw,
  Scale, Mail, Clock, History, ChevronRight
} from 'lucide-react';

const PrivacyPreferences = () => {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState('cookies');

  // Estados para consentimento granular
  const [consentData, setConsentData] = useState({
    terms_version: null,
    terms_accepted_at: null,
    privacy_version: null,
    privacy_accepted_at: null,
    cookies_accepted_at: null,
    cookies_consent: false,
    analytics_consent: false,
    marketing_consent: false,
    current_terms_version: '4.1',
    current_privacy_version: '1.1',
  });
  const [consentLoading, setConsentLoading] = useState(false);
  const [consentSaving, setConsentSaving] = useState({ analytics: false, marketing: false });

  // Seções da navegação lateral
  const sections = [
    { id: 'cookies', title: 'Cookies e Rastreamento', icon: <Cookie size={18} /> },
    { id: 'consent-history', title: 'Histórico de Consentimento', icon: <History size={18} /> },
    { id: 'data-rights', title: 'Seus Direitos (LGPD)', icon: <ShieldCheck size={18} /> },
    { id: 'data-retention', title: 'Retenção de Dados', icon: <Clock size={18} /> },
    { id: 'security', title: 'Segurança', icon: <Lock size={18} /> },
  ];

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/');
      return;
    }
    fetchConsent();
  }, [isAuthenticated, navigate]);

  const fetchConsent = async () => {
    setConsentLoading(true);
    try {
      const response = await api.get('api/user/consent/');
      setConsentData(response.data);
    } catch (err) {
      console.error('Erro ao buscar consentimentos:', err);
    } finally {
      setConsentLoading(false);
      setLoading(false);
    }
  };

  const updateConsent = async (field, value) => {
    setConsentSaving(prev => ({ ...prev, [field]: true }));
    try {
      await api.patch('api/user/consent/', { [field]: value });
      setConsentData(prev => ({ ...prev, [field]: value }));
    } catch (err) {
      console.error(`Erro ao atualizar ${field}:`, err);
      Alert.erro('Erro ao salvar', 'Não foi possível salvar sua preferência. Tente novamente.');
      setConsentData(prev => ({ ...prev, [field]: !value }));
    } finally {
      setConsentSaving(prev => ({ ...prev, [field]: false }));
    }
  };

  const renderSection = () => {
    if (consentLoading) {
      return (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin h-8 w-8 border-3 border-[#762F3D] border-t-transparent rounded-full" />
        </div>
      );
    }

    switch (activeSection) {
      case 'cookies':
        return renderCookiesSection();
      case 'consent-history':
        return renderConsentHistorySection();
      case 'data-rights':
        return renderDataRightsSection();
      case 'data-retention':
        return renderDataRetentionSection();
      case 'security':
        return renderSecuritySection();
      default:
        return renderCookiesSection();
    }
  };

  const renderCookiesSection = () => (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-2">Cookies e Tecnologias de Rastreamento</h2>
        <p className="text-sm text-[#4C625B] dark:text-[#B6C2BC]">
          Gerencie como usamos cookies e tecnologias similares. Conforme a LGPD, seu consentimento para cookies não essenciais deve ser
          <strong>livre, informado, específico e inequívoco</strong>. Você pode alterar a qualquer momento.
        </p>
      </div>

      {/* Essenciais - Sempre ativos */}
      <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800/50 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="bg-green-100 dark:bg-green-900/40 p-2 rounded-lg">
              <Shield size={20} className="text-green-600 dark:text-green-400" />
            </div>
            <div>
              <h3 className="font-bold text-green-800 dark:text-green-300 text-lg">Cookies Essenciais</h3>
              <p className="text-sm text-green-700 dark:text-green-400">Necessários para o funcionamento do site</p>
            </div>
          </div>
          <span className="text-[10px] font-bold text-green-600 dark:text-green-400 bg-green-100 dark:bg-green-900/30 px-2 py-0.5 rounded">Sempre ativo</span>
        </div>
        <p className="text-sm text-green-700 dark:text-green-400 mb-3">
          Estes cookies são estritamente necessários para fornecer os serviços disponíveis em nosso site e usar alguns de seus recursos,
          como acesso a áreas seguras. Como esses cookies são estritamente necessários, você não pode recusá-los sem afetar o funcionamento do site.
        </p>
        <ul className="space-y-2 text-sm text-green-700 dark:text-green-400 pl-4 list-disc">
          <li>Sessão de autenticação e segurança (CSRF)</li>
          <li>Preferências de idioma e tema</li>
          <li>Token de refresh (HttpOnly, Secure, SameSite=Strict)</li>
        </ul>
      </div>

      {/* Analytics */}
      <div className="bg-[#F3EFE5] dark:bg-[#223530] border border-[#C49A65]/45 dark:border-[#C49A65]/30 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="bg-[#F3EFE5] dark:bg-[#263C36] p-2 rounded-lg">
              <Database size={20} className="text-[#762F3D] dark:text-[#D4AD7A]" />
            </div>
            <div>
              <h3 className="font-bold text-blue-800 dark:text-blue-300 text-lg">Análise e Desempenho</h3>
              <p className="text-sm text-blue-700 dark:text-blue-400">Nos ajudam a melhorar a plataforma (dados anonimizados)</p>
            </div>
          </div>
          <button
            onClick={() => updateConsent('analytics_consent', !consentData.analytics_consent)}
            disabled={consentSaving.analytics}
            className={`relative w-12 h-7 rounded-full transition-colors flex items-center p-1 ${consentData.analytics_consent ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-600'}`}
            role="switch"
            aria-checked={consentData.analytics_consent}
            aria-label={`Analytics ${consentData.analytics_consent ? 'ativado' : 'desativado'}`}
          >
            <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${consentData.analytics_consent ? 'translate-x-6' : 'translate-x-0.5'}`} />
          </button>
        </div>
        <p className="text-sm text-blue-700 dark:text-blue-400 mb-3">
          Permitem entender como os visitantes interagem com a plataforma, coletando informações de forma anônima.
          Usamos esses dados para melhorar a experiência do usuário e corrigir problemas.
        </p>
        <div className="bg-white dark:bg-slate-800/50 p-3 rounded-lg text-xs text-[#4C625B] dark:text-[#B6C2BC]">
          <p className="font-medium mb-1">Cookies/Tecnologias previstos:</p>
          <code className="bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded">_ga, _gid (Google Analytics - futuro)</code>
          <code className="bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded ml-1">teia_analytics (próprio - futuro)</code>
        </div>
      </div>

      {/* Marketing/Comunicação */}
      <div className="bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800/50 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="bg-purple-100 dark:bg-purple-900/40 p-2 rounded-lg">
              <Megaphone size={20} className="text-purple-600 dark:text-purple-400" />
            </div>
            <div>
              <h3 className="font-bold text-purple-800 dark:text-purple-300 text-lg">Comunicação e Novidades</h3>
              <p className="text-sm text-purple-700 dark:text-purple-400">Avisos sobre novidades da comunidade T.E.I.A</p>
            </div>
          </div>
          <button
            onClick={() => updateConsent('marketing_consent', !consentData.marketing_consent)}
            disabled={consentSaving.marketing}
            className={`relative w-12 h-7 rounded-full transition-colors flex items-center p-1 ${consentData.marketing_consent ? 'bg-purple-600' : 'bg-slate-300 dark:bg-slate-600'}`}
            role="switch"
            aria-checked={consentData.marketing_consent}
            aria-label={`Marketing ${consentData.marketing_consent ? 'ativado' : 'desativado'}`}
          >
            <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${consentData.marketing_consent ? 'translate-x-6' : 'translate-x-0.5'}`} />
          </button>
        </div>
        <p className="text-sm text-purple-700 dark:text-purple-400 mb-3">
          Permitem que enviemos comunicações sobre novas funcionalidades, eventos da comunidade, atualizações da plataforma
          e conteúdos educacionais relevantes. Não compartilhamos seus dados com terceiros para publicidade.
        </p>
        <div className="bg-white dark:bg-slate-800/50 p-3 rounded-lg text-xs text-[#4C625B] dark:text-[#B6C2BC]">
          <p className="font-medium mb-1">Cookies/Tecnologias previstos:</p>
          <code className="bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded">teia_prefs (preferências de UI)</code>
          <code className="bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded ml-1">teia_notifs (notificações push - futuro)</code>
        </div>
      </div>

      {/* Informação importante */}
      <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50 rounded-2xl p-5">
        <div className="flex items-start gap-3">
          <AlertTriangle size={20} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-700 dark:text-amber-400">
            <p className="font-black uppercase text-xs tracking-wider mb-1">Importante:</p>
            <p>Não utilizamos cookies de rastreamento comportamental entre sites (third-party tracking), fingerprinting,
            ou tecnologias para publicidade direcionada. Os logs de acesso (IP, timestamp) são registrados estritamente
            para segurança, auditoria e cumprimento do Art. 15 do Marco Civil da Internet, com retenção de 6 meses.</p>
            <p className="mt-2">Você pode gerenciar suas preferências também no banner de cookies (canto inferior da tela).</p>
          </div>
        </div>
      </div>
    </div>
  );

  const renderConsentHistorySection = () => (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-2">Histórico de Consentimento</h2>
        <p className="text-sm text-[#4C625B] dark:text-[#B6C2BC]">
          Registro completo dos seus consentimentos conforme Art. 8º da LGPD. Estes dados são mantidos para auditoria e comprovação de conformidade.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <ConsentHistoryCard
          title="Termos de Uso"
          icon={<FileText size={20} />}
          version={consentData.terms_version}
          date={consentData.terms_accepted_at}
          currentVersion={consentData.current_terms_version}
          color="blue"
        />
        <ConsentHistoryCard
          title="Política de Privacidade"
          icon={<Shield size={20} />}
          version={consentData.privacy_version}
          date={consentData.privacy_accepted_at}
          currentVersion={consentData.current_privacy_version}
          color="emerald"
        />
        <ConsentHistoryCard
          title="Cookies Essenciais"
          icon={<Cookie size={20} />}
          version={null}
          date={consentData.cookies_accepted_at}
          currentVersion={null}
          color="green"
          isBoolean={consentData.cookies_consent}
        />
        <ConsentHistoryCard
          title="Analytics"
          icon={<Database size={20} />}
          version={null}
          date={consentData.cookies_accepted_at}
          currentVersion={null}
          color="blue"
          isBoolean={consentData.analytics_consent}
        />
        <ConsentHistoryCard
          title="Comunicação/Marketing"
          icon={<Megaphone size={20} />}
          version={null}
          date={consentData.cookies_accepted_at}
          currentVersion={null}
          color="purple"
          isBoolean={consentData.marketing_consent}
        />
      </div>

      {/* Metadados de auditoria */}
      <div className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-2xl p-5">
        <h3 className="font-bold text-[#263C36] dark:text-[#F3EFE5] mb-3 flex items-center gap-2">
          <History size={18} /> Metadados de Auditoria (LGPD Art. 8º §1º)
        </h3>
        <p className="text-xs text-[#4C625B] dark:text-[#B6C2BC] mb-3">
          Informações técnicas registradas no momento do consentimento para fins de auditoria e comprovação.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
          <div className="bg-white dark:bg-slate-800 p-3 rounded-lg">
            <p className="font-medium text-[#263C36] dark:text-[#F3EFE5]">Endereço IP</p>
            <p className="text-[#546862] dark:text-[#B6C2BC] font-mono">{consentData.consent_ip || 'Não registrado'}</p>
          </div>
          <div className="bg-white dark:bg-slate-800 p-3 rounded-lg">
            <p className="font-medium text-[#263C36] dark:text-[#F3EFE5]">User-Agent</p>
            <p className="text-[#546862] dark:text-[#B6C2BC] font-mono text-[11px] truncate">{consentData.consent_user_agent || 'Não registrado'}</p>
          </div>
        </div>
      </div>
    </div>
  );

  const renderDataRightsSection = () => (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-2">Seus Direitos como Titular (LGPD - Art. 18)</h2>
        <p className="text-sm text-[#4C625B] dark:text-[#B6C2BC]">
          A LGPD garante a você os seguintes direitos. Você pode exercê-los a qualquer momento, gratuitamente.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[
          { icon: UserCheck, title: 'Confirmação e Acesso', desc: 'Saber se tratamos seus dados e acessá-los' },
          { icon: RefreshCw, title: 'Correção', desc: 'Corrigir dados incompletos, inexatos ou desatualizados' },
          { icon: Trash2, title: 'Anonimização/Bloqueio/Eliminação', desc: 'Dados desnecessários, excessivos ou em desconformidade' },
          { icon: Share2, title: 'Portabilidade', desc: 'Receber seus dados em formato estruturado e interoperável' },
          { icon: ShieldCheck, title: 'Eliminação com Consentimento', desc: 'Excluir dados tratados com base no seu consentimento' },
          { icon: Eye, title: 'Informação sobre Compartilhamento', desc: 'Saber com quem seus dados foram compartilhados' },
          { icon: Lock, title: 'Revogação do Consentimento', desc: 'Retirar consentimento a qualquer momento (não afeta tratamento anterior)' },
          { icon: AlertTriangle, title: 'Oposição', desc: 'Opor-se ao tratamento baseado em legítimo interesse' },
        ].map((right, i) => (
          <div key={i} className="flex items-start gap-3 p-4 rounded-xl bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border border-[#C49A65]/40 dark:border-[#C49A65]/25">
            <div className="bg-[#F3EFE5] dark:bg-[#263C36] p-2 rounded-lg shrink-0">
              <right.icon size={18} className="text-[#762F3D] dark:text-[#D4AD7A]" />
            </div>
            <div>
              <h4 className="font-bold text-[#263C36] dark:text-[#F3EFE5]">{right.title}</h4>
              <p className="text-sm text-[#4C625B] dark:text-[#B6C2BC]">{right.desc}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-[#F3EFE5] dark:bg-[#223530] border border-[#C49A65]/45 dark:border-[#C49A65]/30 rounded-2xl p-5">
        <h3 className="font-bold text-blue-800 dark:text-blue-300 mb-2 flex items-center gap-2">
          <Mail size={18} /> Como exercer seus direitos
        </h3>
        <p className="text-sm text-blue-700/90 dark:text-blue-400/90 mb-3">
          Envie e-mail para o Encarregado de Proteção de Dados (DPO) descrevendo o direito que deseja exercer.
          O prazo de resposta é de até <strong>15 dias</strong> (Art. 18 §1º LGPD).
        </p>
        <a
          href="mailto:ishikawa@unb.br"
          className="inline-flex items-center gap-2 text-sm font-bold text-blue-800 dark:text-blue-300 hover:underline"
        >
          <Mail size={16} /> ishikawa@unb.br
        </a>
        <p className="text-xs text-blue-600 dark:text-blue-500 mt-2">
          Encarregado: Prof. Edison Ishikawa — Universidade de Brasília (UnB)
        </p>
      </div>
    </div>
  );

  const renderDataRetentionSection = () => (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-2">Retenção e Eliminação de Dados</h2>
        <p className="text-sm text-[#4C625B] dark:text-[#B6C2BC]">
          Seus dados são mantidos apenas pelo tempo necessário ao cumprimento das finalidades, observando a LGPD,
          Marco Civil da Internet e legislação aplicável.
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#C49A65]/35 dark:border-[#C49A65]/25">
        <table className="w-full text-sm">
          <thead className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75">
            <tr>
              <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">Categoria de Dados</th>
              <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">Período de Retenção</th>
              <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">Fundamento Legal</th>
              <th className="text-left px-4 py-3 font-black text-[#263C36] dark:text-[#F3EFE5] text-xs uppercase tracking-wider">Ação Após Período</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            <RetentionRow category="Dados de conta (nome, e-mail, disciplina, escola)" period="Conta ativa + 30 dias em quarentena (limbo de arrependimento)" legal="Art. 15 e Art. 18 LGPD; Execução de contrato" action="Eliminação definitiva / Anonimização" />
            <RetentionRow category="Senha (hash PBKDF2-SHA256)" period="Enquanto a conta estiver ativa" legal="Art. 15 e Art. 46 LGPD; Segurança" action="Eliminação definitiva após quarentena" />
            <RetentionRow category="Logs de acesso (IP, timestamp, user-agent)" period="6 (seis) meses (mínimo 180 dias)" legal="Art. 15 Marco Civil da Internet" action="Eliminação automática" />
            <RetentionRow category="Registros de consentimento (LGPD Art. 8º)" period="5 (cinco) anos após última interação" legal="Art. 8º LGPD; Obrigação legal" action="Arquivamento seguro" />
            <RetentionRow category="Produções didáticas aprovadas" period="Indeterminado (acervo comunitário)" legal="Art. 12 LGPD; Interesse pedagógico" action="Anonimização irreversível (escola e autor dissociados)" />
            <RetentionRow category="Produções não aprovadas / rascunhos" period="Conta ativa (90 dias se inativos)" legal="Art. 15 e Art. 16 LGPD (Minimização)" action="Eliminação definitiva com anexos" />
            <RetentionRow category="Avaliações e pareceres (duplo-cego)" period="Permanente vinculado à produção" legal="Execução de contrato; Pesquisa" action="Anonimização do revisor" />
            <RetentionRow category="Fórum (tópicos, comentários)" period="Conta ativa + anonimização" legal="Legítimo interesse" action="Anonimização do autor" />
            <RetentionRow category="Dados de gamificação (XP, conquistas)" period="Enquanto a conta ativa" legal="Execução de contrato" action="Eliminação definitiva" />
            <RetentionRow category="Backups" period="Política 7/4/12/5 (diário/semanal/mensal/anual)" legal="Segurança da informação" action="Rotação automática" />
          </tbody>
        </table>
      </div>

      <div className="bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border border-[#C49A65]/40 dark:border-[#C49A65]/25 rounded-2xl p-5">
        <h3 className="font-bold text-[#263C36] dark:text-[#F3EFE5] mb-2">Período de Arrependimento (30 dias) e Anonimização (Art. 12 LGPD)</h3>
        <p className="text-sm text-[#3B514A] dark:text-[#D7D2C6] mb-3">
          Ao solicitar a exclusão da conta, ela entra em quarentena (limbo) por <strong>30 dias</strong> — se você mudar de ideia, basta tentar entrar novamente no T.E.I.A para cancelar o pedido e reaver o acesso imediatamente.
          Após o prazo de 30 dias, seus dados pessoais diretos (nome, e-mail, escola e avatar) são <strong>eliminados definitivamente</strong>.
          As <strong>produções aprovadas na comunidade</strong> permanecem no acervo passando por <strong>anonimização irreversível</strong> (Art. 12 LGPD), dissociando definitivamente sua identidade e instituição do conteúdo, enquanto rascunhos não aprovados são excluídos.
        </p>
      </div>
    </div>
  );

  const renderSecuritySection = () => (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-black text-[#263C36] dark:text-[#F3EFE5] mb-2">Medidas de Segurança Implementadas</h2>
        <p className="text-sm text-[#4C625B] dark:text-[#B6C2BC]">
          Adotamos medidas técnicas e administrativas para proteger seus dados (Art. 46 LGPD).
        </p>
      </div>

      <div className="space-y-3">
        {[
          'Armazenamento seguro de senhas com hash PBKDF2-SHA256 (padrão Django) e dados em trânsito via TLS 1.2+',
          'JWT com rotação e blacklist de refresh token (45 min access em memória / 7 dias refresh em cookie HttpOnly, Secure, SameSite=Strict)',
          'Proteção CSRF e validação estrita de CORS com lista explícita de origens permitidas',
          'Rate limiting e throttling por endpoint (login, registro, IA, reset de senha)',
          'Proteção SSRF no WeasyPrint (base_url=None) e validação de uploads via magic bytes e MIME real',
          'Mascaramento de PII em logs/CRM e trilha de auditoria LGPD sem retenção de PII pós-exclusão',
          'Controle de acesso baseado em funções (RBAC) com áreas exclusivas para Administrador Master',
          'Rotina de backup com política de retenção 7/4/12/5 e validação de restauração',
          'Logging estruturado em JSON com rastreabilidade via X-Request-ID',
          'Headers de segurança: CSP, HSTS, X-Frame-Options, X-Content-Type-Options e Referrer-Policy',
        ].map((item, i) => (
          <div key={i} className="flex items-start gap-3 p-3 rounded-lg bg-[#F3EFE5]/85 dark:bg-[#141F1C]/75 border border-[#C49A65]/40 dark:border-[#C49A65]/25">
            <Lock size={16} className="shrink-0 text-[#762F3D] dark:text-[#D4AD7A] mt-1" />
            <span className="text-sm text-[#3B514A] dark:text-[#D7D2C6]">{item}</span>
          </div>
        ))}
      </div>

      <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800/50 rounded-2xl p-5">
        <h3 className="font-bold text-amber-800 dark:text-amber-300 mb-2 flex items-center gap-2">
          <AlertTriangle size={18} /> Comunicação de Incidentes (Art. 46 e 48 LGPD)
        </h3>
        <p className="text-sm text-amber-700/90 dark:text-amber-400/90">
          Em caso de incidente de segurança relevante, comunicaremos os titulares afetados e a ANPD no prazo legal,
          com descrição da natureza dos dados afetados, medidas adotadas e orientações aos titulares.
        </p>
      </div>

      <div className="bg-[#F3EFE5] dark:bg-[#223530] border border-[#C49A65]/45 dark:border-[#C49A65]/30 rounded-2xl p-5">
        <h3 className="font-bold text-blue-800 dark:text-blue-300 mb-2 flex items-center gap-2">
          <Scale size={18} /> Avaliação de Legítimo Interesse (LIA - Art. 10 LGPD)
        </h3>
        <p className="text-sm text-blue-700/90 dark:text-blue-400/90">
          O tratamento baseado em legítimo interesse (segurança, prevenção a fraudes, melhoria dos serviços)
          foi submetido a teste de balanceamento (LIA), considerando: (i) finalidade legítima e específica;
          (ii) necessidade do tratamento; (iii) balanceamento com direitos do titular;
          (iv) medidas de mitigação (anonimização, pseudonimização, minimização).
        </p>
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] flex items-center justify-center">
        <div className="animate-spin h-8 w-8 border-3 border-[#762F3D] border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] transition-colors duration-200">
      {/* Header Fixo */}
      <header className="sticky top-0 w-full bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-[#C49A65]/35 dark:border-[#C49A65]/25 z-50">
        <div className="max-w-[1300px] mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate('/perfil')}
              className="text-slate-500 hover:text-[#762F3D] dark:text-slate-400 dark:hover:text-blue-400 transition-colors flex items-center gap-2 font-bold text-sm bg-transparent border-none"
              aria-label="Voltar para o perfil"
            >
              <ArrowLeft size={18} /> Perfil
            </button>
            <div className="hidden sm:block w-px h-6 bg-slate-200 dark:bg-slate-700"></div>
            <span className="hidden sm:block font-black text-[#263C36] dark:text-[#F3EFE5] tracking-tight">
              T.E.I.A. • Preferências de Privacidade
            </span>
          </div>
        </div>
      </header>

      <div className="max-w-[1300px] mx-auto px-6 py-8 flex flex-col md:flex-row gap-8 items-start">
        {/* Sidebar de Navegação */}
        <aside className="hidden md:block w-[300px] shrink-0 sticky top-24">
          <div className="bg-[#FAF7F0] dark:bg-[#1B2A26] border border-[#C49A65]/35 dark:border-[#C49A65]/25 rounded-2xl p-4 shadow-sm max-h-[calc(100vh-120px)] overflow-y-auto">
            <h3 className="text-xs font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-4 border-b border-[#C49A65]/25 dark:border-[#C49A65]/20 pb-3">
              Configurações de Privacidade
            </h3>
            <nav className="flex flex-col gap-1">
              {sections.map((sec) => (
                <button
                  key={sec.id}
                  onClick={() => setActiveSection(sec.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold transition-all text-left border-none ${
                    activeSection === sec.id
                      ? "bg-[#F3EFE5] dark:bg-[#223530] text-[#762F3D] dark:text-[#D4AD7A]"
                      : "bg-transparent text-[#4C625B] dark:text-[#B6C2BC] hover:bg-[#EAE4D6] dark:hover:bg-[#223530]"
                  }`}
                  aria-current={activeSection === sec.id ? "location" : undefined}
                >
                  <span className="w-8 h-8 flex items-center justify-center">{sec.icon}</span>
                  <span className="line-clamp-1">{sec.title}</span>
                  <ChevronRight size={14} className="ml-auto text-slate-400" />
                </button>
              ))}
            </nav>
          </div>

          {/* Card de Contato DPO */}
          <div className="mt-4 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/50 rounded-2xl p-4">
            <div className="flex items-center gap-2 mb-2">
              <Mail size={16} className="text-emerald-600 dark:text-emerald-400" />
              <h4 className="text-xs font-black text-emerald-800 dark:text-emerald-300 uppercase tracking-widest">
                Encarregado (DPO)
              </h4>
            </div>
            <p className="text-xs text-emerald-700 dark:text-emerald-400 mb-2">
              Para exercer seus direitos ou tirar dúvidas:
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

        {/* Conteúdo Principal */}
        <main className="flex-1 min-w-0 bg-[#FAF7F0] dark:bg-[#1B2A26] rounded-2xl border border-[#C49A65]/35 dark:border-[#C49A65]/25 p-6 md:p-8 shadow-sm">
          <div className="prose prose-slate dark:prose-invert max-w-none">
            {renderSection()}
          </div>
        </main>
      </div>
    </div>
  );
};

// Componentes auxiliares
const ConsentHistoryCard = ({ title, icon, version, date, currentVersion, color, isBoolean }) => {
  const colorMap = {
    blue: 'bg-[#F3EFE5] dark:bg-[#223530] border-[#C49A65]/45 dark:border-[#C49A65]/30 text-blue-800 dark:text-blue-300',
    emerald: 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800/50 text-emerald-800 dark:text-emerald-300',
    green: 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800/50 text-green-800 dark:text-green-300',
    purple: 'bg-purple-50 dark:bg-purple-900/20 border-purple-200 dark:border-purple-800/50 text-purple-800 dark:text-purple-300',
  };

  const bgColor = colorMap[color] || colorMap.blue;

  return (
    <div className={`${bgColor} border rounded-xl p-4`}>
      <div className="flex items-center gap-2 mb-2">
        <span className="text-lg">{icon}</span>
        <h4 className="font-bold text-sm">{title}</h4>
      </div>
      {isBoolean !== undefined ? (
        <div className="flex items-center justify-between">
          <span className="text-sm">Status: </span>
          <span className={`text-sm font-bold ${isBoolean ? 'text-green-600 dark:text-green-400' : 'text-[#546862] dark:text-[#B6C2BC]'}`}>
            {isBoolean ? 'Consentido' : 'Não consentido'}
          </span>
        </div>
      ) : (
        <>
          <div className="text-sm mb-1">
            <span className="font-medium">Status: </span>
            <span className="font-bold text-emerald-600 dark:text-emerald-400">
              {version ? `Aceito (v${version})` : 'Aceito'}
            </span>
          </div>
          <div className="text-sm mb-1">
            <span className="font-medium">Data: </span>
            <span>{date ? new Date(date).toLocaleDateString('pt-BR') : 'Aceito no cadastro'}</span>
          </div>
          {currentVersion && (
            <div className="text-xs text-[#546862] dark:text-[#B6C2BC]">
              Versão atual: v{currentVersion}
            </div>
          )}
        </>
      )}
    </div>
  );
};

const RetentionRow = ({ category, period, legal, action }) => (
  <tr>
    <td className="px-4 py-3 font-bold text-[#263C36] dark:text-[#F3EFE5]">{category}</td>
    <td className="px-4 py-3 text-[#4C625B] dark:text-[#B6C2BC]">{period}</td>
    <td className="px-4 py-3 text-slate-500 text-xs">{legal}</td>
    <td className="px-4 py-3 text-slate-500 text-xs">{action}</td>
  </tr>
);

export default PrivacyPreferences;