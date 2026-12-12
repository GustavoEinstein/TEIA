import React, { Suspense, lazy } from "react"
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom"
import { Loader2 } from "lucide-react"

// --- PÁGINAS DE ENTRADA (carregamento imediato) ---
import LandingPage from "./pages/LandingPage"
import Login from "./Login"
import Register from "./Register"
import Dashboard from "./Dashboard"
import MainContent from "./components/MainContent"

// --- COMPONENTES GLOBAIS E PROTEÇÃO ---
import PrivateRoute, { AdminRoute, SuperuserRoute } from "./components/PrivateRoute"
import CookieConsentBanner from "./components/CookieConsentBanner"
import ConsentReacceptModal from "./components/ConsentReacceptModal"
import SessionInactivityGuard from "./components/SessionInactivityGuard"

// --- LAZY LOADING (Code Splitting para reduzir bundle inicial) ---
const TermosDeUso = lazy(() => import("./pages/TermosDeUso"))
const PoliticaDePrivacidade = lazy(() => import("./pages/PaginaDePrivacidade"))
const PrivacidadeDetalhada = lazy(() => import("./pages/PrivacidadeDetalhada"))
const PoliticaDeRetencao = lazy(() => import("./pages/PoliticaDeRetencao"))
const PrivacyPreferences = lazy(() => import("./pages/PrivacyPreferences"))

const EsqueceuSenha = lazy(() => import("./pages/EsqueceuSenha"))
const NovaSenha = lazy(() => import("./pages/NovaSenha"))

const DetalharProducao = lazy(() => import("./pages/DetalharProducao"))
const VisualizarMinhaProducao = lazy(() => import("./pages/VisualizarMinhaProducao"))
const FormularioManual = lazy(() => import("./pages/formularios/FormularioManual"))
const CatalogarAssistido = lazy(() => import("./pages/formularios/FormularioAssistido"))
const CatalogacaoVoz = lazy(() => import("./pages/formularios/CatalogacaoVoz"))
const SelecionarMetodo = lazy(() => import("./pages/SelecionarMetodo"))
const BuscarBase = lazy(() => import("./pages/BuscarBase"))
const MinhasProducoes = lazy(() => import("./pages/MinhasProducoes"))
const RevisaoDuploCego = lazy(() => import("./pages/RevisaoDuploCego"))
const Revisao = lazy(() => import("./pages/FormRevisao"))
const Ajuda = lazy(() => import("./pages/Ajuda"))
const Profile = lazy(() => import("./pages/Profile"))
const Ranking = lazy(() => import("./pages/Ranking"))
const EditarProducao = lazy(() => import("./EditarProducao"))

const Forum = lazy(() => import("./pages/Forum/Forum"))
const TopicoDetalhe = lazy(() => import("./pages/Forum/TopicoDetalhe"))

const AprovacaoContas = lazy(() => import("./pages/AprovacaoContas"))
const Admin = lazy(() => import("./pages/Admin"))
const CentralAdmin = lazy(() => import("./pages/CentralAdmin"))
const GamificacaoAdmin = lazy(() => import("./pages/GamificacaoAdmin"))
const DiarioOperacoes = lazy(() => import("./pages/DiarioOperacoes"))
const DiarioDetalhes = lazy(() => import("./pages/DiarioDetalhes"))
const ConfiguracoesGerais = lazy(() => import("./pages/ConfiguracoesGerais"))
const GestaoLGPDAdmin = lazy(() => import("./pages/GestaoLGPDAdmin"))
const DashboardImpactoAdmin = lazy(() => import("./pages/DashboardImpactoAdmin"))
const MonitorMAS = lazy(() => import("./pages/MonitorMAS"))

function PageLoader() {
  return (
    <div className="min-h-screen bg-[#F3EFE5] dark:bg-[#141F1C] flex flex-col items-center justify-center gap-3">
      <Loader2 size={30} className="text-[#762F3D] dark:text-[#D4AD7A] animate-spin" />
      <p className="text-xs font-medium tracking-wide text-[#546862] dark:text-[#B6C2BC]">Carregando...</p>
    </div>
  )
}

function App() {
  return (
    <Router>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* === ROTAS PÚBLICAS === */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          {/* === ROTAS LEGAIS === */}
          <Route path="/termos" element={<TermosDeUso />} />
          <Route path="/privacidade" element={<PoliticaDePrivacidade />} />
          <Route path="/privacidade-detalhada" element={<PrivacidadeDetalhada />} />
          <Route path="/retencao" element={<PoliticaDeRetencao />} />

          <Route path="/esqueceu-senha" element={<EsqueceuSenha />} />
          <Route path="/reset-password/:uid/:token" element={<NovaSenha />} />

          {/* === ROTAS PRIVADAS (Só acessa com login) === */}
          <Route element={<PrivateRoute />}>
            <Route path="/dashboard" element={<Dashboard />}>
              <Route index element={<MainContent />} />
              <Route path="producao/:id" element={<DetalharProducao />} />
              <Route
                path="minha-producao/:id"
                element={<VisualizarMinhaProducao />}
              />
              <Route path="catalogar" element={<SelecionarMetodo />} />
              <Route path="catalogar/base" element={<BuscarBase />} />
              <Route path="catalogar/manual" element={<FormularioManual />} />
              <Route
                path="catalogar/assistido"
                element={<CatalogarAssistido />}
              />
              <Route path="minhas-producoes" element={<MinhasProducoes />} />
              <Route path="revisao" element={<RevisaoDuploCego />} />
              <Route path="revisao/:id" element={<Revisao />} />
              <Route path="ajuda" element={<Ajuda />} />
              <Route path="ranking" element={<Ranking />} />
              <Route path="forum" element={<Forum />} />
              <Route path="forum/:id" element={<TopicoDetalhe />} />
              <Route path="editar-producao/:id" element={<EditarProducao />} />

              <Route element={<AdminRoute />}>
                <Route path="central-admin" element={<CentralAdmin />} />
                <Route path="aprovacoes" element={<AprovacaoContas />} />
                <Route path="admin" element={<Admin />} />
                <Route path="admin/gamificacao" element={<GamificacaoAdmin />} />
                <Route path="admin/diario" element={<DiarioOperacoes />} />
                <Route path="admin/diario/:id" element={<DiarioDetalhes />} />
                <Route
                  path="admin/configuracoes"
                  element={<ConfiguracoesGerais />}
                />
              </Route>

              <Route element={<SuperuserRoute />}>
                <Route path="catalogar/voz" element={<CatalogacaoVoz />} />
                <Route path="admin/lgpd" element={<GestaoLGPDAdmin />} />
                <Route path="admin/impacto" element={<DashboardImpactoAdmin />} />
                <Route path="admin/arquitetura-mas" element={<MonitorMAS />} />
              </Route>
            </Route>

            <Route path="/perfil" element={<Profile />} />
            <Route path="/privacidade/preferencias" element={<PrivacyPreferences />} />
          </Route>

          {/* Rota de fallback (Erro 404) */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <SessionInactivityGuard />
      <ConsentReacceptModal />
      <CookieConsentBanner />
    </Router>
  )
}

export default App
