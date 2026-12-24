// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Facebook, Instagram, Youtube, MapPin, ExternalLink, CheckCircle2, PackageSearch, Truck, CreditCard, Store, MessageCircle } from '@/icones';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import TurnstileWidget, { mensagemSemToken, useTurnstileToken } from '@/components/TurnstileWidget';
import { formatCurrency, subscribeNewsletter } from '@/api/EcommerceApi';
import { shippingRules } from '@/lib/shipping';
import { getPhysicalStores, getPaymentMethods } from '@/api/PlatformApi';
import BrandLogo from '@/components/BrandLogo';
import { BRAND } from '@/lib/brand';
import { safeLinkUrl } from '@/lib/safeLink';
import { ligacaoKanguele } from '@/lib/kanguele';
import { horarioEmLinha, mapsUrl } from '@/lib/stores';
import SafeLink from '@/components/SafeLink.jsx';
import { useIsMobile } from '@/hooks/use-mobile';
import { useAfterLoad } from '@/hooks/useAfterLoad';
import FooterCompact from '@/components/FooterCompact.jsx';
import { eAppNativa } from '@/lib/nativeApp';
import { contactoDaCompra } from '@/lib/orderContact';

// Dentro dos apps não há nada para descarregar: a ligação para a página /app não aparece.
const NO_APP = eAppNativa();

// Só caminhos que existem no App.jsx. O separador do perfil vai no URL (/profile?tab=…),
// como no painel, para estes atalhos abrirem já na secção certa.
const DEFAULT_FOOTER_COLUMNS = [
  {
    title: 'Apoio ao Cliente',
    links: [
      { label: 'Rastrear encomenda', url: '/track', internal: true },
      { label: 'Cliente da casa', url: '/cliente-da-casa', internal: true },
      { label: 'Políticas de venda', url: '/shipping-returns', internal: true },
      { label: 'Perguntas frequentes', url: '/faq', internal: true },
      { label: 'Falar connosco', url: '/contact', internal: true },
      { label: 'Lojas físicas e horários', url: '/lojas', internal: true },
      { label: 'Descarregar a app', url: '/app', internal: true },
    ],
  },
  {
    title: 'Comprar',
    links: [
      { label: 'Todos os livros', url: '/shop', internal: true },
      { label: 'Coleções', url: '/colecoes', internal: true },
      { label: 'Levantamento na loja', url: '/lojas', internal: true },
      { label: 'Formas de pagamento', url: '/shipping-returns#pagamento', internal: true },
      { label: 'Sobre nós', url: '/about', internal: true },
      { label: 'Ser colportor', url: '/colportor/candidatura', internal: true },
    ],
  },
  {
    title: 'A minha conta',
    links: [
      { label: 'Entrar ou criar conta', url: '/login', internal: true },
      { label: 'As minhas encomendas', url: '/profile?tab=orders', internal: true },
      { label: 'Lista de desejos', url: '/profile?tab=wishlist', internal: true },
      { label: 'Dados e notificações', url: '/profile?tab=settings', internal: true },
      { label: 'Palavra-passe e segurança', url: '/profile?tab=security', internal: true },
    ],
  },
];

const ESTILO_LEGAL = 'py-1 underline-offset-2 transition-colors hover:text-[#22d3ee] hover:underline';
const ESTILO_LINK = 'block py-1.5 text-sm text-background/70 hover:text-[#22d3ee] transition-colors';

/**
 * Uma ligação de uma coluna do rodapé. O endereço vem de `site_settings.footer_columns`,
 * JSON escrito no painel: ver `components/SafeLink.jsx` para o que isso implica.
 *
 * A etiqueta `internal` do JSON é ignorada de propósito — quem decide é o próprio endereço.
 * Um `https://…` marcado como interno ia para o `<Link>` do Router como se fosse um caminho
 * desta aplicação.
 */
function FooterLink({ link }) {
  return (
    <SafeLink
      to={link?.url}
      className={ESTILO_LINK}
      fallbackClassName="block py-1.5 text-sm text-background/40"
    >
      {String(link?.label ?? '')}
    </SafeLink>
  );
}

/**
 * Mapa de uma loja no rodapé, só depois de alguém o pedir.
 *
 * O rodapé está em quase todas as páginas, e isto era um `iframe` do Google Maps por loja,
 * montado sempre: três lojas com coordenadas eram três molduras do Google em cada página
 * vista, cada uma com os seus pedidos e os seus cookies, para um mapa que fica no fim da
 * página e quase ninguém desce até ele. Além do peso, punha a Google a saber de cada visita a
 * cada página da loja, sem a pessoa pedir mapa nenhum.
 *
 * Agora há um botão. Quem quiser o mapa carrega, e o endereço da loja e o link para o Google
 * Maps continuam ali, em texto, para quem só quer saber onde é.
 */
function StoreMap({ store, embedKey, open, onOpen }) {
  if (!open) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-background/20 bg-background/10 px-2.5 py-1.5 text-xs text-background/80 transition-colors hover:bg-background/20"
      >
        <MapPin className="h-3 w-3" aria-hidden="true" /> Mostrar o mapa
      </button>
    );
  }
  return (
    <div className="mt-2 aspect-video overflow-hidden rounded-lg border border-background/10">
      <iframe
        title={`Mapa ${store.name}`}
        src={`https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(embedKey)}&q=${encodeURIComponent(`${store.latitude},${store.longitude}`)}&zoom=15`}
        className="h-full w-full border-0"
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
      />
    </div>
  );
}

const Footer = () => {
  const navigate = useNavigate();
  const { isAuthed } = useAuth() || {};
  const [email, setEmail] = useState('');
  const [stores, setStores] = useState([]);
  const [payments, setPayments] = useState([]);
  const [trackNumber, setTrackNumber] = useState('');
  const [trackContact, setTrackContact] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  // A verificação do Cloudflare só se carrega quando alguém vai mesmo escrever o email: estava em todas as páginas,
  // com um script de fora e um espaço vazio no meio do formulário.
  const [querSubscrever, setQuerSubscrever] = useState(false);
  // Qual dos mapas das lojas está aberto. Um de cada vez (ver StoreMap).
  const [mapaAberto, setMapaAberto] = useState(null);
  const { toast } = useToast();
  const { settings } = useSiteSettings();
  const human = useTurnstileToken();

  // Sem a pontuação final: a frase leva "." a seguir, e uma frase escrita no painel já com ponto
  // final saía "transforma.. Literatura cristã".
  const tagline = String(settings.footer_tagline || settings.tagline || BRAND.tagline).trim().replace(/[.!?…]+$/, '');
  const copyright = settings.footer_copyright || `© ${new Date().getFullYear()} ${settings.site_name || BRAND.name}. Todos os direitos reservados.`;
  const columns = Array.isArray(settings.footer_columns) && settings.footer_columns.length > 0
    ? settings.footer_columns
    : DEFAULT_FOOTER_COLUMNS;
  // Na página das lojas não se repete a lista que está logo acima.
  const { pathname } = useLocation();
  const showStores = settings.show_stores_in_footer !== false && pathname !== '/lojas';

  useEffect(() => {
    if (showStores) {
      getPhysicalStores().then(setStores).catch(() => {});
    }
  }, [showStores]);

  // Os métodos de pagamento que o admin tem activos — os mesmos que o checkout aceita. Pedidos
  // ao primeiro gesto ou uns segundos depois do load: o rodapé está no fim, e este pedido
  // competia com a página.
  const afterLoad = useAfterLoad();
  useEffect(() => {
    if (!afterLoad) return;
    getPaymentMethods().then((d) => setPayments(d?.methods || [])).catch(() => {});
  }, [afterLoad]);

  // Rastreio rápido: a página /track recebe o número e o contacto já preenchidos.
  const handleTrackSubmit = (e) => {
    e.preventDefault();
    const num = trackNumber.trim();
    if (!num) return;
    navigate('/track', { state: { orderNumber: num, ...contactoDaCompra(trackContact) } });
  };

  const freeFrom = shippingRules(settings).freeThresholdCents;
  const hasPickup = stores.some((s) => s.pickup_enabled !== false);
  const whatsappDigits = (settings.whatsapp || settings.contact_phone || '').replace(/\D/g, '');

  const handleNewsletterSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    // sem o token ainda: espera-se por ele (botão trancado) e a subscrição segue sozinha
    const tokenHumano = settings.turnstile_site_key ? (human.token || await human.aguardar()) : '';
    if (settings.turnstile_site_key && !tokenHumano) {
      setSubmitting(false);
      toast({ variant: 'destructive', title: 'Não foi possível subscrever', description: mensagemSemToken(human.ultimoErro()) });
      return;
    }
    try {
      // Dupla confirmação: a subscrição só vale depois de carregar no link do email.
      await subscribeNewsletter(email.trim(), { turnstileToken: tokenHumano });
      setSubscribed(true);
      setEmail('');
    } catch (err) {
      toast({ variant: 'destructive', title: 'Erro', description: err.message || 'Não foi possível subscrever.' });
    } finally {
      setSubmitting(false);
      human.reset();
    }
  };

  return (
    // Fundo sólido sempre: por baixo do rodapé não há nada para desfocar, e o "vidro" sobre o
    // fundo claro deixava-o cinzento, com o texto abaixo do contraste mínimo (3,4:1).
    // Com o aviso «Instalar App» à vista, o fim do rodapé ganha a altura dele (PwaInstallBanner,
    // canto direito): no fim da página tapava a «Política de privacidade» e os «Termos e condições».
    <footer
      className="bg-foreground text-background"
      style={{ paddingBottom: 'calc(var(--aviso-instalar, 0px) + var(--aviso-instalar-direita, 0px))' }}
    >
      <div className="container-custom pb-10 pt-14">
        {/* Uma linha só no computador: a marca, as colunas que o painel tiver e as novidades por email. Antes a caixa
            da newsletter não cabia e caía para uma segunda linha, com três quartos dela vazios. */}
        <div
          className="mb-10 grid grid-cols-2 gap-x-8 gap-y-10 lg:grid-cols-(--colunas-do-rodape)"
          style={{ '--colunas-do-rodape': `minmax(0,1.5fr) repeat(${columns.length}, minmax(0,1fr)) minmax(0,1.6fr)` }}
        >
          <div className="col-span-2 lg:col-span-1">
            <BrandLogo linkTo="/" variant="light" />
            <p className="mb-5 mt-4 text-sm text-background/70">
              {tagline}. Literatura cristã, educação e inspiração para toda a família.
            </p>
            <div className="flex gap-4 empty:hidden">
              {safeLinkUrl(settings.facebook) && (
                <a href={safeLinkUrl(settings.facebook)} target="_blank" rel="noopener noreferrer" aria-label="Página de Facebook da livraria" className="text-background/60 hover:text-[#22d3ee] transition-colors">
                  <Facebook className="h-5 w-5" />
                </a>
              )}
              {safeLinkUrl(settings.instagram) && (
                <a href={safeLinkUrl(settings.instagram)} target="_blank" rel="noopener noreferrer" aria-label="Instagram da livraria" className="text-background/60 hover:text-[#22d3ee] transition-colors">
                  <Instagram className="h-5 w-5" />
                </a>
              )}
              {safeLinkUrl(settings.youtube) && (
                <a href={safeLinkUrl(settings.youtube)} target="_blank" rel="noopener noreferrer" aria-label="Canal do YouTube da livraria" className="text-background/60 hover:text-[#22d3ee] transition-colors">
                  <Youtube className="h-5 w-5" />
                </a>
              )}
            </div>
            {(settings.contact_email || settings.contact_phone || settings.whatsapp) && (
              <div className="text-sm text-background/60 mt-4 space-y-1">
                {settings.contact_email && <p>{settings.contact_email}</p>}
                {settings.contact_phone && <p>{settings.contact_phone}</p>}
                {settings.whatsapp && settings.whatsapp !== settings.contact_phone && <p>{settings.whatsapp}</p>}
              </div>
            )}
          </div>

          {columns.map((col) => (
            <div key={col.title}>
              <h2 className="mb-3 text-base font-semibold text-background">{col.title}</h2>
              <ul className="space-y-0.5">
                {(col.links || []).filter((link) => !(NO_APP && link?.url === '/app')).map((link) => (
                  <li key={link.label}><FooterLink link={isAuthed && link.url === '/login' ? { ...link, label: 'Abrir a conta', url: '/profile' } : link} /></li>
                ))}
              </ul>
            </div>
          ))}

          <div className="col-span-2 lg:col-span-1">
            <h2 className="mb-3 text-base font-semibold text-background">Novidades por email</h2>
            {subscribed ? (
              <div role="status" className="space-y-3 text-sm text-background/75">
                <p className="flex items-center gap-2 font-medium text-background">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" /> Confirme no seu email
                </p>
                <p>
                  Enviámos uma mensagem com um link para confirmar. Sem a confirmação não lhe enviamos nada; depois,
                  pode deixar de receber as novidades quando quiser.
                </p>
                <button type="button" onClick={() => setSubscribed(false)} className="py-1.5 text-[#22d3ee] underline-offset-2 hover:underline">
                  Inscrever outro email
                </button>
              </div>
            ) : (
              <form onSubmit={handleNewsletterSubmit} onFocus={() => setQuerSubscrever(true)} className="space-y-3">
                <p className="text-sm text-background/70">Os lançamentos e as novidades da livraria. Cancela com um clique.</p>
                <div className="flex gap-2">
                  <Input
                    type="email"
                    aria-label="Email para receber novidades"
                    autoComplete="email"
                    placeholder="O seu email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="min-w-0 border-background/20 bg-background/10 text-background placeholder:text-background/70"
                  />
                  <Button type="submit" className="btn-primary shrink-0" disabled={submitting}>
                    {submitting ? 'A enviar…' : 'Subscrever'}
                  </Button>
                </div>
                {querSubscrever && (
                  <TurnstileWidget siteKey={settings.turnstile_site_key} onToken={human.setToken} onErro={human.setErro} resetKey={human.resetKey} action="newsletter" />
                )}
              </form>
            )}
          </div>
        </div>

        {/* Serviços: o que a loja faz mesmo, com os valores reais das Configurações, das
            lojas e dos métodos de pagamento activos. */}
        <div className="mb-10 grid gap-8 border-t border-background/15 pt-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-background">
              <PackageSearch className="h-4 w-4 text-[#22d3ee]" aria-hidden="true" />
              Rastrear a sua encomenda
            </h2>
            <p className="text-sm text-background/60 mb-4">
              Indique o número da encomenda e o email ou o telefone da compra.
            </p>
            <form onSubmit={handleTrackSubmit} className="flex flex-col sm:flex-row gap-2">
              <Input
                value={trackNumber}
                onChange={(e) => setTrackNumber(e.target.value)}
                placeholder="Nº da encomenda"
                aria-label="Número da encomenda"
                className="bg-background/10 border-background/20 text-background placeholder:text-background/70"
              />
              <Input
                value={trackContact}
                onChange={(e) => setTrackContact(e.target.value)}
                placeholder="Email ou telefone"
                aria-label="Email ou telefone da compra"
                autoCapitalize="none"
                spellCheck={false}
                className="bg-background/10 border-background/20 text-background placeholder:text-background/70"
              />
              <Button type="submit" className="btn-primary shrink-0" disabled={!trackNumber.trim()}>
                Seguir
              </Button>
            </form>
          </div>

          <div className="lg:col-span-4">
            <h2 className="mb-3 text-base font-semibold text-background">Como compra e recebe</h2>
            <ul className="space-y-3 text-sm text-background/70">
              <li className="flex gap-3">
                <Truck className="h-4 w-4 mt-0.5 text-[#22d3ee] shrink-0" aria-hidden="true" />
                <span>
                  Entrega em todo o país
                  {freeFrom > 0 && <> · portes grátis a partir de <span className="whitespace-nowrap">{formatCurrency(freeFrom)}</span></>}
                </span>
              </li>
              {hasPickup && (
                <li className="flex gap-3">
                  <Store className="h-4 w-4 mt-0.5 text-[#22d3ee] shrink-0" aria-hidden="true" />
                  <span>Levantamento nas lojas, sem portes</span>
                </li>
              )}
              <li className="flex gap-3">
                <CheckCircle2 className="h-4 w-4 mt-0.5 text-[#22d3ee] shrink-0" aria-hidden="true" />
                <span>Confirmação de recepção com assinatura digital</span>
              </li>
              {whatsappDigits && (
                <li className="flex gap-3">
                  <MessageCircle className="h-4 w-4 mt-0.5 text-[#22d3ee] shrink-0" aria-hidden="true" />
                  <a
                    href={`https://wa.me/${whatsappDigits}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="-my-1.5 inline-block py-1.5 hover:text-[#22d3ee] transition-colors"
                  >
                    Falar por WhatsApp
                  </a>
                </li>
              )}
            </ul>
          </div>

          {payments.length > 0 && (
            <div className="lg:col-span-3">
              <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-background">
                <CreditCard className="h-4 w-4 text-[#22d3ee]" aria-hidden="true" />
                Pagamentos aceites
              </h2>
              <ul className="flex flex-wrap gap-2">
                {payments.map((m) => (
                  <li
                    key={m.id || m.code}
                    className="rounded-md border border-background/20 bg-background/10 px-2.5 py-1 text-xs text-background/80"
                  >
                    {m.name}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* As lojas em texto: a morada, o horário e o mapa. As fotografias estão na página delas. */}
        {showStores && stores.length > 0 && (
          <div className="mb-8 border-t border-background/15 pt-8">
            <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-background">
              <MapPin className="h-4 w-4 text-[#22d3ee]" aria-hidden="true" />
              As nossas lojas
              <Link to="/lojas" className="-my-1.5 ml-auto inline-block py-1.5 font-sans text-sm font-normal text-[#22d3ee] hover:underline">Ver todas</Link>
            </h2>
            <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
              {stores.map((store) => (
                <li key={store.id} className="text-sm text-background/70">
                  <p className="font-medium text-background">{store.name}</p>
                  <p className="mt-1">{[store.address, store.province].filter(Boolean).join(' · ')}</p>
                  {store.hours && <p className="mt-0.5 text-xs/5">{horarioEmLinha(store.hours)}</p>}
                  {/* Todas as lojas têm «Ver no mapa»: sem `maps_url`, vai pelas coordenadas ou pela morada (mapsUrl). */}
                  {mapsUrl(store) && (
                    <a
                      href={mapsUrl(store)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 py-1.5 text-xs text-[#22d3ee] hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" aria-hidden="true" /> Ver no mapa
                    </a>
                  )}
                  {settings.google_maps_embed_key && store.latitude && store.longitude && (
                    <StoreMap
                      store={store}
                      embedKey={settings.google_maps_embed_key}
                      open={mapaAberto === store.id}
                      onOpen={() => setMapaAberto(store.id)}
                    />
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-col gap-x-6 gap-y-3 border-t border-background/15 pt-6 text-sm text-background/70 lg:flex-row lg:items-center lg:justify-between">
          {/* Crédito de quem desenvolveu: o texto é fixo, fora das definições do painel; o endereço do site da Kanguele
              vem das Configurações (Rodapé), e um inválido volta ao de omissão (lib/kanguele.js). */}
          <p>
            {copyright}{' '}
            <span className="whitespace-nowrap">
              Desenvolvido pela{' '}
              <a href={ligacaoKanguele(settings.kangest_url)} target="_blank" rel="noopener" className="underline underline-offset-2 hover:text-[#22d3ee]">Kanguele</a>
            </span>
          </p>
          {/* Fora das colunas, que o painel pode mudar: as páginas legais ficam sempre ligadas. */}
          <nav aria-label="Informação legal" className="flex flex-wrap gap-x-5 gap-y-1">
            <Link to="/shipping-returns" className={ESTILO_LEGAL}>Políticas de venda</Link>
            <Link to="/termos" className={ESTILO_LEGAL}>Termos e condições</Link>
            <Link to="/privacidade" className={ESTILO_LEGAL}>Política de privacidade</Link>
            <Link to="/kangest" className={ESTILO_LEGAL}>KanGest</Link>
          </nav>
        </div>
      </div>
    </footer>
  );
};

/**
 * Rodapé de todas as páginas: no telemóvel a versão curta (o essencial que a barra de baixo
 * não tem: rastrear, lojas, contactos, devoluções, privacidade), no computador o completo.
 *
 * Antes só a página inicial, a loja, as categorias e as colecções trocavam de rodapé; nas
 * outras dezasseis o telemóvel recebia o completo — newsletter, três colunas, lojas com mapas
 * — dois a três ecrãs de rolagem no fim de cada página. Um só, no telemóvel, e o completo nem
 * chega a montar (não pede as lojas nem os métodos de pagamento).
 */
function SiteFooter() {
  return useIsMobile() ? <FooterCompact /> : <Footer />;
}

export default SiteFooter;
