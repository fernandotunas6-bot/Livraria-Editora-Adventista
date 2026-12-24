// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { Suspense, lazy, useEffect } from 'react';
import { ThemeProvider } from '@/hooks/useTheme';
import { Navigate, Route, Routes, BrowserRouter as Router, useLocation, useNavigate, useParams } from 'react-router-dom';
import { CartProvider } from '@/hooks/useCart';
import { AuthProvider } from '@/hooks/useAuth';
import { AuthDialogProvider } from '@/hooks/useAuthDialog';
import { SiteSettingsProvider, useSiteSettings } from '@/hooks/useSiteSettings';
import { IntegrationsProvider } from '@/hooks/useIntegrations';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { LazyMotion, MotionConfig } from 'framer-motion';
import ScrollToTop from '@/components/ScrollToTop.jsx';
import { isFloatingHidden } from '@/lib/floatingButtons';
import { reportarErro } from '@/lib/telemetry';
import { BookLoader } from '@/components/ui/book-loader';
import MfaGate from '@/components/MfaGate.jsx';
import StaffMfaGate from '@/components/StaffMfaGate.jsx';
import { needsReloadForStaff } from '@/lib/storeCsp';
import MobileBottomNav from '@/components/MobileBottomNav.jsx';
import GuardaDoModoColportor from '@/components/colportagem/GuardaDoModoColportor.jsx';
import { useModoColportor } from '@/hooks/useModoColportor';
import ReaderActivity from '@/components/ReaderActivity.jsx';
import { toast } from 'sonner';
import { AUTH_REDIRECT_ERROR, withoutAuthError } from '@/lib/authRedirectError';
import { useRouteRemountKey } from '@/hooks/useRouteRemountKey';
import { useAfterLoad } from '@/hooks/useAfterLoad';
import { captureReferral } from '@/lib/colporteurReferral';
import { captarConvite } from '@/lib/convite';
import { eAppNativa } from '@/lib/nativeApp';
import { EM_GESTAO } from '@/lib/gestaoHost';
import { moduloOuNada } from '@/lib/carregarOpcional';
import { paginaPreguicosa } from '@/lib/paginaPreguicosa';

// a publicidade das laterais e do cartão flutuante (components/anuncios/PublicidadeGlobal.jsx), depois do load
const LigacoesDaCasa = lazy(() => import('@/components/casa/LigacoesDaCasa.jsx'));
const PublicidadeGlobal = lazy(() => import('@/components/anuncios/PublicidadeGlobal.jsx'));
// As páginas públicas: o main.jsx traz a que se vai abrir antes de montar (lib/paginasRapidas.js, `trazerPagina`).
const HomePage = paginaPreguicosa(() => import('@/pages/HomePage.jsx'));
const ShopPage = paginaPreguicosa(() => import('@/pages/ShopPage.jsx'));

// Lazy-loaded pages to optimize initial bundle size & load speed
const CategoryPage = paginaPreguicosa(() => import('@/pages/CategoryPage.jsx'));
const ProductDetailPage = paginaPreguicosa(() => import('@/pages/ProductDetailPage.jsx'));
const AboutPage = paginaPreguicosa(() => import('@/pages/AboutPage.jsx'));
const StoresPage = paginaPreguicosa(() => import('@/pages/StoresPage.jsx'));
const ContactPage = paginaPreguicosa(() => import('@/pages/ContactPage.jsx'));
const FAQPage = paginaPreguicosa(() => import('@/pages/FAQPage.jsx'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage.jsx'));
const CommunityPage = paginaPreguicosa(() => import('@/pages/CommunityPage.jsx'));
const PrivacyPage = paginaPreguicosa(() => import('@/pages/PrivacyPage.jsx'));
const TermsPage = paginaPreguicosa(() => import('@/pages/TermsPage.jsx'));
const CommunityPostPage = paginaPreguicosa(() => import('@/pages/CommunityPostPage.jsx'));
const ReaderProfilePage = lazy(() => import('@/pages/ReaderProfilePage.jsx'));
const ReaderMessagesPage = lazy(() => import('@/pages/ReaderMessagesPage.jsx'));
const BibliotecaPage = paginaPreguicosa(() => import('@/pages/BibliotecaPage.jsx'));
const LivroPage = paginaPreguicosa(() => import('@/pages/LivroPage.jsx'));
const LerPage = lazy(() => import('@/pages/LerPage.jsx'));
const LeituraPage = paginaPreguicosa(() => import('@/pages/LeituraPage.jsx'));
const ClienteDaCasaPage = paginaPreguicosa(() => import('@/pages/ClienteDaCasaPage.jsx'));
const ReporPage = paginaPreguicosa(() => import('@/pages/ReporPage.jsx'));
const ShippingReturnsPage = paginaPreguicosa(() => import('@/pages/ShippingReturnsPage.jsx'));
const SuccessPage = lazy(() => import('@/pages/SuccessPage.jsx'));
const LoginPage = lazy(() => import('@/pages/LoginPage.jsx'));
const ForgotPasswordPage = lazy(() => import('@/pages/ForgotPasswordPage.jsx'));
const ResetPasswordPage = lazy(() => import('@/pages/ResetPasswordPage.jsx'));
const TrackOrderPage = lazy(() => import('@/pages/TrackOrderPage.jsx'));
const AdminPage = lazy(() => import('@/pages/AdminPage.jsx'));
const PainelGestaoPage = lazy(() => import('@/pages/PainelGestaoPage.jsx'));
const ProfilePage = lazy(() => import('@/pages/ProfilePage.jsx'));
const CollectionsPage = paginaPreguicosa(() => import('@/pages/CollectionsPage.jsx'));
const UnsubscribePage = lazy(() => import('@/pages/UnsubscribePage.jsx'));
const NewsletterConfirmPage = lazy(() => import('@/pages/NewsletterConfirmPage.jsx'));
const SuggestionsPage = lazy(() => import('@/pages/SuggestionsPage.jsx'));
const OrderFeedbackPage = lazy(() => import('@/pages/OrderFeedbackPage.jsx'));
const ColporteurApplyPage = lazy(() => import('@/pages/ColporteurApplyPage.jsx'));
const ColporteurVerifyPage = lazy(() => import('@/pages/ColporteurVerifyPage.jsx'));
const ReciboPage = lazy(() => import('@/pages/ReciboPage.jsx'));
const ColporteurAreaPage = lazy(() => import('@/pages/ColporteurAreaPage.jsx'));
// O espaço de cada igreja, para quem cuida dela (e o link de acesso: /igreja?convite=…)
const ChurchSpacePage = lazy(() => import('@/pages/ChurchSpacePage.jsx'));
const NovidadesPage = lazy(() => import('@/pages/NovidadesPage.jsx'));
const AppDownloadPage = paginaPreguicosa(() => import('@/pages/AppDownloadPage.jsx'));
const KanGestPage = lazy(() => import('@/pages/KanGestPage.jsx'));
const KanGestAbrirPage = lazy(() => import('@/pages/KanGestAbrirPage.jsx'));
const KanGestEntrarComOSitePage = lazy(() => import('@/pages/KanGestEntrarComOSitePage.jsx'));

/** O código da página com este nome (lib/paginasRapidas.js), pedido já. */
const RAPIDAS = {
  HomePage, ShopPage, CategoryPage, ProductDetailPage, CollectionsPage, BibliotecaPage,
  LivroPage, CommunityPage, CommunityPostPage, StoresPage, AboutPage, ContactPage,
  FAQPage, ShippingReturnsPage, PrivacyPage, TermsPage, LeituraPage, ClienteDaCasaPage, AppDownloadPage,
};
export const trazerPagina = async (nome) => (await RAPIDAS[nome]?.trazer())?.antesDeMontar;

// Os extras: se o código de um não chegar (uma publicação nova com a página aberta), não aparece,
// em vez de deitar a página abaixo (lib/carregarOpcional.js).
const PwaInstallBanner = lazy(() => moduloOuNada(() => import('@/components/PwaInstallBanner.jsx')));
// "Nova versão disponível — Actualizar" e "App actualizada" (lib/appVersion.js).
const AppUpdateNotice = lazy(() => moduloOuNada(() => import('@/components/AppUpdateNotice.jsx')));
// A hora do aparelho comparada com a do servidor (lib/relogio.js): com ela errada, a sessão cai sem aviso.
const AvisoDoRelogio = lazy(() => moduloOuNada(() => import('@/components/AvisoDoRelogio.jsx')));
// Só dentro do app iOS (lib/nativeApp.js): ligações que abrem o app, barra de estado, login.
const NativeAppBridge = lazy(() => moduloOuNada(() => import('@/components/NativeAppBridge.jsx')));
// Só na aplicação: o colportor abre na sua área, e o aviso do APK novo (a parte nativa).
const AppDoColportor = lazy(() => moduloOuNada(() => import('@/components/colportagem/AppDoColportor.jsx')));
// Dentro da app: a app é só dos colportores e da equipa (lib/portaDaApp.js). Não entra no pacote do site.
const PortaDaApp = lazy(() => moduloOuNada(() => import('@/components/PortaDaApp.jsx')));
const LivrariaAssistant = lazy(() => moduloOuNada(() => import('@/components/LivrariaAssistant.jsx')));
// As entregas oferecidas a um colportor, em qualquer página (a janela com «Aceitar» e «Recusar»)
const AlertaDeEntrega = lazy(() => moduloOuNada(() => import('@/components/colportagem/AlertaDeEntrega.jsx')));
const LocalizacaoEmDia = lazy(() => moduloOuNada(() => import('@/components/colportagem/LocalizacaoEmDia.jsx')));

function PageLoader() {
  return (
    <div className="min-h-[50vh] flex items-center justify-center p-8">
      <BookLoader label="A carregar a página" />
    </div>
  );
}

function LegacyCategoryRedirect() {
  const { category } = useParams();
  return <Navigate to={category ? `/shop/${encodeURIComponent(category)}` : '/shop'} replace />;
}

/**
 * O alias em português do cancelamento de subscrição tem de levar a busca consigo: o token
 * vai em `?t=`, e um `<Navigate>` simples deixava-o pelo caminho, dando um link partido a
 * quem usasse este endereço.
 */
function UnsubscribeAliasRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/unsubscribe${search}`} replace />;
}

function LegacyCollectionRedirect() {
  const { slug } = useParams();
  return <Navigate to={slug ? `/colecoes/${encodeURIComponent(slug)}` : '/colecoes'} replace />;
}

class RouteErrorBoundaryView extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  // Uma página que rebentou volta a tentar em **qualquer** navegação, mesmo nas que já não
  // remontam a página (ver `useRouteRemountKey`): é o `resetKey`, que é sempre a
  // `location.key`, que o garante.
  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  componentDidCatch(error, errorInfo) {
    console.error('RouteErrorBoundary caught an error:', error, errorInfo);
    reportarErro(error, 'página');
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background px-6">
          <div className="max-w-md text-center">
            <h1 className="text-4xl font-bold text-foreground mb-4">Algo correu mal</h1>
            <p className="text-muted-foreground mb-6">A página não pôde ser carregada. Tente recarregar ou voltar à loja.</p>
            <div className="flex flex-wrap justify-center gap-3">
              <button type="button" onClick={() => window.location.reload()} className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
                Recarregar a página
              </button>
              <a href="/" className="inline-flex items-center justify-center rounded-md border border-input px-4 py-2 text-sm font-medium text-foreground hover:bg-muted">
                Voltar ao Início
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

/**
 * Fronteira de erros das rotas. A chave já não é a `location.key`: essa muda também quando a
 * própria página reescreve o endereço (filtros, ordenação, separadores), e cada escrita
 * desmontava a página inteira — na loja, no telemóvel, o painel de filtros fechava-se a cada
 * toque. Ver `hooks/useRouteRemountKey.js`.
 */
function RouteErrorBoundary({ children }) {
  const location = useLocation();
  const remountKey = useRouteRemountKey();
  return (
    <RouteErrorBoundaryView key={remountKey} resetKey={location.key}>
      {children}
    </RouteErrorBoundaryView>
  );
}

/**
 * Um link de email expirado ou uma entrada com a Google falhada voltam ao site com o erro no
 * endereço (ver lib/authRedirectError.js). Mostra-se a razão em português e tira-se o erro do
 * endereço, para não voltar a aparecer ao recarregar. O /reset-password mostra-a na própria
 * página.
 */
function AuthRedirectNotice() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!AUTH_REDIRECT_ERROR) return undefined;
    const { pathname } = window.location;
    navigate(withoutAuthError(window.location.href), { replace: true });
    if (pathname === '/reset-password') return undefined;
    // Depois de o <Toaster> estar montado (vem a seguir na árvore).
    const t = setTimeout(() => toast.error(AUTH_REDIRECT_ERROR.message, { duration: 10000 }), 300);
    return () => clearTimeout(t);
  }, [navigate]);
  return null;
}

/** Guarda o código do colportor que vem no link (?c=CPT-0007) para o checkout. */
function ColporteurReferralCapture() {
  const { search } = useLocation();
  useEffect(() => { captureReferral(search); captarConvite(search); }, [search]);
  return null;
}

const NO_APP = eAppNativa();
const loadMotionFeatures = () => import('@/lib/motionFeatures').then((mod) => mod.default);

// A política de scripts da loja (lib/storeCsp.js) não sai sem recarregar: quem entra no painel vindo
// da loja recarrega uma vez, para o painel poder usar os scripts da Google (Workspace, Drive).
function StaffScriptPolicy() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (needsReloadForStaff(pathname, { emGestao: EM_GESTAO })) window.location.reload();
  }, [pathname]);
  return null;
}

/**
 * Os extras ficam fora do limite de erro das páginas (RouteErrorBoundary): um erro num deles não
 * pode levar a página consigo. Fica sem esse extra até à próxima visita, e o erro fica na consola.
 */
class ExtrasSemDerrubarAPagina extends React.Component {
  constructor(props) {
    super(props);
    this.state = { falhou: false };
  }

  static getDerivedStateFromError() {
    return { falhou: true };
  }

  componentDidCatch(error) {
    console.error('Um extra da página falhou e ficou de fora:', error);
    reportarErro(error, 'extra da página');
  }

  render() {
    return this.state.falhou ? null : this.props.children;
  }
}

function GlobalWidgets() {
  const { pathname } = useLocation();
  // O modo colportor (hooks/useModoColportor.js): na app, o colportor activo fora da equipa só usa a sua área.
  const modoColportor = useModoColportor();
  // A porta da app cobre todas as páginas, o painel de gestão incluído.
  const porta = NO_APP ? <><Suspense fallback={null}><PortaDaApp /></Suspense><GuardaDoModoColportor activo={modoColportor} /></> : null;
  // O Painel de Gestão (e a TV da sede) ocupa o ecrã todo: sem o assistente, a barra de baixo nem os avisos da app.
  if (EM_GESTAO || pathname.startsWith('/gestao')) {
    return <>{porta}<Suspense fallback={null}><AppUpdateNotice /><AvisoDoRelogio /></Suspense></>;
  }
  return <>{porta}<GlobalWidgetsDaLoja pathname={pathname} modoColportor={modoColportor} /></>;
}

function GlobalWidgetsDaLoja({ pathname, modoColportor = false }) {
  const { settings } = useSiteSettings();
  // O assistente só entra ao primeiro gesto ou uns segundos depois do load
  // (hooks/useAfterLoad.js): o código dele, o /chat/config e o canal em tempo real competiam
  // com a página pela rede do telemóvel.
  const afterLoad = useAfterLoad();
  // Páginas sem o assistente: escolha do painel (lib/floatingButtons.js).
  // No modo colportor não há loja: sem o assistente da loja, a publicidade, a barra de baixo da loja nem a leitura.
  const showAssistant = afterLoad && !modoColportor && !isFloatingHidden('chat', pathname, settings);

  return (
    <Suspense fallback={null}>
      <AppUpdateNotice />
      <AvisoDoRelogio />
      {!modoColportor && <PwaInstallBanner />}
      {NO_APP && <NativeAppBridge />}
      {NO_APP && afterLoad && <AppDoColportor />}
      {showAssistant && <LivrariaAssistant />}
      {afterLoad && <AlertaDeEntrega />}
      {afterLoad && <LocalizacaoEmDia />}
      {afterLoad && !modoColportor && <PublicidadeGlobal pathname={pathname} />}
      {afterLoad && !modoColportor && <LigacoesDaCasa />}
      {!modoColportor && <MobileBottomNav />}
      {!modoColportor && <ReaderActivity />}
    </Suspense>
  );
}

function App() {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} storageKey="livraria-theme">
    {/* "Reduzir movimento" do sistema também nas animações do framer-motion (o CSS já o
        respeitava): sem isto, as entradas e as transições corriam na mesma. Não custa bytes — o
        vendor-motion já é pré-carregado em todas as páginas (FloatingScrollTop). */}
    <MotionConfig reducedMotion="user">
    {/* O motor das animações chega depois da primeira pintura (lib/motionFeatures.js). */}
    <LazyMotion features={loadMotionFeatures}>
    <TooltipProvider>
    <SiteSettingsProvider>
    <IntegrationsProvider>
    <AuthProvider>
    <CartProvider>
      <Router>
        <AuthDialogProvider>
        <ScrollToTop />
        <AuthRedirectNotice />
        <ColporteurReferralCapture />
        <RouteErrorBoundary>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              {/* Em gestao.livrariaadventista.ao a página inicial é o Painel de Gestão (lib/gestaoHost.js). */}
              {/* A equipa só entra com a verificação em dois passos (StaffMfaGate; a regra está no servidor).
                  No Painel de Gestão sem o aviso flutuante: pode estar numa TV. */}
              <Route path="/" element={EM_GESTAO ? <StaffMfaGate notice={false}><PainelGestaoPage /></StaffMfaGate> : <HomePage />} />
              {/* O ficheiro do Início com o topo já desenhado (scripts/seo-catalogo.mjs) serve-se em /; aberto pelo nome, vai para lá. */}
              <Route path="/inicio" element={<Navigate to="/" replace />} />
              <Route path="/gestao" element={<StaffMfaGate notice={false}><PainelGestaoPage /></StaffMfaGate>} />

              <Route path="/shop" element={<ShopPage />} />
              <Route path="/loja" element={<Navigate to="/shop" replace />} />
              <Route path="/catalog" element={<Navigate to="/shop" replace />} />
              <Route path="/catalog/:category" element={<LegacyCategoryRedirect />} />
              <Route path="/shop/:category" element={<CategoryPage />} />

              <Route path="/colecoes" element={<CollectionsPage />} />
              <Route path="/colecoes/:slug" element={<CollectionsPage />} />
              <Route path="/colecao/:slug" element={<LegacyCollectionRedirect />} />

              <Route path="/product/:id" element={<ProductDetailPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/sobre" element={<Navigate to="/about" replace />} />
              <Route path="/lojas" element={<StoresPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/contacto" element={<Navigate to="/contact" replace />} />
              <Route path="/faq" element={<FAQPage />} />
              <Route path="/shipping-returns" element={<ShippingReturnsPage />} />
              <Route path="/politicas-de-venda" element={<Navigate to="/shipping-returns" replace />} />
              <Route path="/envios-devolucoes" element={<Navigate to="/shipping-returns" replace />} />
              <Route path="/envios-e-devolucoes" element={<Navigate to="/shipping-returns" replace />} />

              <Route path="/success" element={<SuccessPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/track" element={<TrackOrderPage />} />
              <Route path="/sugestoes" element={<SuggestionsPage />} />
              <Route path="/comunidade" element={<CommunityPage />} />
              <Route path="/privacidade" element={<PrivacyPage />} />
              <Route path="/privacy" element={<Navigate to="/privacidade" replace />} />
              <Route path="/politica-de-privacidade" element={<Navigate to="/privacidade" replace />} />
              <Route path="/termos" element={<TermsPage />} />
              <Route path="/terms" element={<Navigate to="/termos" replace />} />
              <Route path="/termos-e-condicoes" element={<Navigate to="/termos" replace />} />
              <Route path="/comunidade/p/:id" element={<CommunityPostPage />} />
              <Route path="/comunidade/leitor/:key" element={<ReaderProfilePage />} />
              {/* A lista das conversas e a conversa aberta são a mesma página (hooks/useRouteRemountKey.js). */}
              <Route path="/comunidade/mensagens/:id?" element={<ReaderMessagesPage />} />
              <Route path="/biblioteca" element={<BibliotecaPage />} />
              <Route path="/biblioteca/:chave" element={<LivroPage />} />
              <Route path="/ler/:chave" element={<LerPage />} />
              <Route path="/leitura" element={<LeituraPage />} />
              <Route path="/cliente-da-casa" element={<ClienteDaCasaPage />} />
              <Route path="/repor" element={<ReporPage />} />
              <Route path="/materiais" element={<Navigate to="/biblioteca" replace />} />
              <Route path="/novidades" element={<NovidadesPage />} />
              <Route path="/versoes" element={<Navigate to="/novidades" replace />} />
              <Route path="/app" element={<AppDownloadPage />} />
              <Route path="/descarregar" element={<Navigate to="/app" replace />} />
              <Route path="/download" element={<Navigate to="/app" replace />} />
              <Route path="/aplicacao" element={<Navigate to="/app" replace />} />
              <Route path="/confirmar-encomenda" element={<OrderFeedbackPage />} />
              <Route path="/para-si" element={<Navigate to="/sugestoes" replace />} />
              <Route path="/unsubscribe" element={<UnsubscribePage />} />
              <Route path="/newsletter/confirmar" element={<NewsletterConfirmPage />} />
              <Route path="/cancelar-subscricao" element={<UnsubscribeAliasRedirect />} />
              <Route path="/rastreio" element={<Navigate to="/track" replace />} />
              <Route path="/rastrear" element={<Navigate to="/track" replace />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/perfil" element={<Navigate to="/profile" replace />} />

              {/* Colportagem: o link de candidatura é próprio, para quem se quer tornar colportor. */}
              <Route path="/colportor" element={<ColporteurAreaPage />} />
              <Route path="/colportor/candidatura" element={<ColporteurApplyPage />} />
              <Route path="/igreja" element={<ChurchSpacePage />} />
              {/* O QR do cartão de colportor abre aqui (verificação pública, sem dados de contacto). */}
              <Route path="/colportor/verificar" element={<ColporteurVerifyPage />} />
              <Route path="/colportor/verificar/:codigo" element={<ColporteurVerifyPage />} />
              {/* O recibo de uma venda em mão de um colportor (chega por WhatsApp), com a avaliação. */}
              <Route path="/recibo/:codigo" element={<ReciboPage />} />
              <Route path="/ser-colportor" element={<Navigate to="/colportor/candidatura" replace />} />
              <Route path="/colportores" element={<Navigate to="/colportor/candidatura" replace />} />

              {/* a entrada nos dois sentidos com o KanGest (pedido do dono a 27/11) */}
              <Route path="/kangest" element={<KanGestPage />} />
              <Route path="/kangest/abrir" element={<KanGestAbrirPage />} />
              <Route path="/kangest/entrar-com-o-site" element={<KanGestEntrarComOSitePage />} />

              <Route path="/admin" element={<StaffMfaGate><AdminPage /></StaffMfaGate>} />
              <Route path="/admin.html" element={<Navigate to="/admin" replace />} />
              <Route path="/painel" element={<Navigate to="/admin" replace />} />
              <Route path="/painel-admin" element={<Navigate to="/admin" replace />} />
              <Route path="/painel-vendas.html" element={<Navigate to="/admin?tab=vendas-huambo" replace />} />
              <Route path="/painel-vendas" element={<Navigate to="/admin?tab=vendas-huambo" replace />} />
              <Route path="/painel-vendas-huambo.html" element={<Navigate to="/admin?tab=vendas-huambo" replace />} />
              <Route path="/painel-vendas-huambo" element={<Navigate to="/admin?tab=vendas-huambo" replace />} />

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </RouteErrorBoundary>
        <Toaster />
        <MfaGate />
        <StaffScriptPolicy />
        <ExtrasSemDerrubarAPagina>
          <GlobalWidgets />
        </ExtrasSemDerrubarAPagina>
        </AuthDialogProvider>
      </Router>
    </CartProvider>
    </AuthProvider>
    </IntegrationsProvider>
    </SiteSettingsProvider>
    </TooltipProvider>
    </LazyMotion>
    </MotionConfig>
    </ThemeProvider>
  );
}

export default App;