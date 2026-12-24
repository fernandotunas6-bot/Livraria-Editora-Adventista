// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link } from 'react-router-dom';
import qrcode from 'qrcode-generator';
import { CheckCircle2, Download, Loader2, LogIn, MessagesSquare, RefreshCw, ShieldCheck, Timer, Truck, UserPlus } from '@/icones';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import PageBannerSlider from '@/components/PageBannerSlider';
import { BotaoInstalarApp } from '@/components/InstalarApp';
import { AndroidIcon, AppleIcon, GooglePlayIcon } from '@/components/StoreIcons';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useInstalarApp } from '@/hooks/useInstalarApp';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { pedirAppAndroid } from '@/lib/appAndroid';
import { aparelhoDe, appsParaDescarregar } from '@/lib/appDownload';
import { pageTitle } from '@/lib/brand';
import { CANONICAL_ORIGIN } from '@/lib/canonicalHost';
import { eAppNativa } from '@/lib/nativeApp';
import { cn } from '@/lib/utils';

/** O endereço desta página, para o código QR e para partilhar. */
export const ENDERECO_DA_PAGINA = `${CANONICAL_ORIGIN}/app`;

function Passo({ n, children }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary" aria-hidden="true">{n}</span>
      <span className="min-w-0 pt-0.5 text-sm leading-relaxed">{children}</span>
    </li>
  );
}

/** O código QR de um endereço, desenhado em SVG (um só caminho, sem HTML de fora). */
export function CodigoQr({ texto, className }) {
  const { lado, caminho } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(String(texto || ''));
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let l = 0; l < n; l++) {
      for (let c = 0; c < n; c++) if (qr.isDark(l, c)) d += `M${c} ${l}h1v1h-1z`;
    }
    return { lado: n, caminho: d };
  }, [texto]);
  return (
    <svg
      viewBox={`-2 -2 ${lado + 4} ${lado + 4}`} role="img" aria-label="Código QR desta página"
      className={cn('rounded-lg bg-white', className)} shapeRendering="crispEdges"
    >
      <path d={caminho} fill="#0f172a" />
    </svg>
  );
}

/**
 * O ícone de cada botão é o do sítio para onde ele leva: a App Store e o TestFlight são da Apple,
 * a Google Play tem o triângulo dela, e o APK descarregado do site leva o boneco do Android — o
 * logótipo da Google Play num ficheiro que não vem da loja dizia o que não é verdade.
 */
const ICONE_DA_LIGACAO = { appstore: AppleIcon, testflight: AppleIcon, play: GooglePlayIcon, apk: AndroidIcon };

/** O botão de descarregar, com o aspecto dos das lojas: o ícone e o texto em duas linhas, a preto. */
function BotaoDaLoja({ app, plataforma }) {
  const Icone = ICONE_DA_LIGACAO[app.tipo] || Download;
  const [cima, baixo] = app.linhas;
  // Uma ligação com as classes dela, e não o `Button` do site: esse fixa a altura (h-9) e o
  // tamanho dos ícones (16 px), e aqui o ícone é grande e o texto tem duas linhas.
  return (
    <a
      href={app.url} rel="noopener" data-descarregar={plataforma} data-loja={app.tipo}
      className="control-press flex min-h-14 w-full items-center justify-center gap-3 rounded-xl bg-black px-5 py-2.5 text-white shadow-sm transition-colors hover:bg-black/85 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 dark:bg-white dark:text-black dark:hover:bg-white/85"
    >
      <Icone className="h-8 w-8 shrink-0" />
      <span className="flex flex-col items-start text-left leading-tight">
        <span className="text-[11px] opacity-80">{cima}</span>
        <span className="text-lg font-semibold">{baixo}</span>
      </span>
    </a>
  );
}

/**
 * O cartão de um telemóvel. Com ligação (das Configurações do painel), o botão leva à loja de apps
 * ou descarrega o APK; sem ela, diz que a app está a chegar e oferece a app web (PWA), que já se
 * instalava. `appWeb`: 'aqui' (este telemóvel instala-a agora: mostra o botão), 'la' (instala-se
 * no outro telemóvel) ou '' (a loja não a tem ligada, ou já está instalada: não se promete nada).
 */
function CartaoDoTelemovel({ plataforma, app, oMeu, appWeb = '' }) {
  const android = plataforma === 'android';
  const Icone = android ? AndroidIcon : AppleIcon;
  const nome = android ? 'Android' : 'iPhone e iPad';
  return (
    <section
      className={cn('flex flex-col gap-4 rounded-2xl border bg-card p-5 sm:p-6', oMeu && 'border-primary ring-1 ring-primary/40')}
      data-app={plataforma} data-o-meu={oMeu ? '' : undefined} aria-labelledby={`app-${plataforma}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icone className="h-6 w-6" /></span>
          <div>
            <h2 id={`app-${plataforma}`} className="text-lg font-semibold leading-tight">{nome}</h2>
            <p className="text-xs text-muted-foreground">{android ? 'Telemóveis Samsung, Xiaomi, Tecno, Infinix, Huawei…' : 'Da Apple'}</p>
          </div>
        </div>
        {oMeu && <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">O seu telemóvel</span>}
      </div>

      {app ? (
        <>
          <BotaoDaLoja app={app} plataforma={plataforma} />
          {app.tipo === 'apk' && (
            <div>
              <p className="mb-2 text-sm font-medium">Como instalar</p>
              <ol className="space-y-2.5">
                <Passo n={1}>Toque em <b>«{app.botao}»</b> e espere o ficheiro chegar.</Passo>
                <Passo n={2}>Abra o ficheiro. O Android pede para <b>autorizar a instalação</b> a partir do navegador: aceite e volte atrás.</Passo>
                <Passo n={3}>Toque em <b>«Instalar»</b>. A app fica no ecrã do telemóvel.</Passo>
              </ol>
              <p className="mt-3 text-xs text-muted-foreground">
                Para actualizar, volte a esta página e descarregue outra vez: a versão nova instala-se por cima, sem perder nada.
              </p>
            </div>
          )}
          {app.tipo === 'testflight' && (
            <p className="text-xs text-muted-foreground">
              A app está em testes: abre no <b>TestFlight</b>, a app gratuita da Apple para experimentar apps antes de chegarem à App Store.
            </p>
          )}
        </>
      ) : (
        <div className="space-y-3" data-a-chegar={plataforma}>
          <p className="text-sm text-muted-foreground">
            {android ? 'A app para Android está a chegar.' : 'A app para iPhone e iPad está a chegar à App Store.'}
            {appWeb && ' Entretanto, a loja instala-se no telemóvel a partir do navegador e fica no ecrã como uma app.'}
          </p>
          {appWeb === 'aqui' && <BotaoInstalarApp semApp className="btn-primary w-full py-6 text-base" />}
          {appWeb === 'la' && (android ? (
            <p className="text-xs text-muted-foreground">Abra esta página no telemóvel Android para instalar.</p>
          ) : (
            <ol className="space-y-2.5">
              <Passo n={1}>Abra esta página no <b>Safari</b> do iPhone ou iPad.</Passo>
              <Passo n={2}>Toque em <b>Partilhar</b> e em <b>«Adicionar ao ecrã principal»</b>.</Passo>
              <Passo n={3}>Toque em <b>«Adicionar»</b>. A loja fica no ecrã, como uma app.</Passo>
            </ol>
          ))}
        </div>
      )}
    </section>
  );
}

const botaoPreto = 'control-press flex min-h-14 w-full items-center justify-center gap-3 rounded-xl bg-black px-5 py-2.5 text-white shadow-sm transition-colors hover:bg-black/85 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-70 dark:bg-white dark:text-black dark:hover:bg-white/85';

/** A app web para quem não é colportor: no telemóvel de quem visita, o botão; noutro, onde se instala. */
function AppWebParaClientes({ appWeb }) {
  if (!appWeb) return null;
  return (
    <div className="space-y-2 rounded-xl bg-muted/60 p-3.5" data-app-web-clientes>
      <p className="text-sm"><b>É cliente?</b> A loja instala-se no telemóvel a partir do navegador e fica no ecrã como uma app.</p>
      {appWeb === 'aqui' && <BotaoInstalarApp semApp className="btn-primary w-full" />}
      {appWeb === 'la' && <p className="text-xs text-muted-foreground">Abra esta página no telemóvel Android para a instalar.</p>}
    </div>
  );
}

/**
 * O cartão do Android: a app é só para os colportores e para a equipa (lib/appAndroid.js). Com a sessão, pergunta-se à
 * Edge Function se esta conta a pode descarregar; o botão pede outra ligação assinada na hora (vale 15 minutos).
 */
function CartaoAndroid({ oMeu, appWeb = '' }) {
  const { user, ready } = useAuth() || {};
  const id = user?.id || null;
  const [tentativa, setTentativa] = useState(0);
  const [pedido, setPedido] = useState({ estado: 'a-ver' });
  const [aDescarregar, setADescarregar] = useState(false);
  useEffect(() => {
    if (!ready) return undefined;
    if (!id) {
      setPedido({ estado: 'sem-sessao' });
      return undefined;
    }
    let vivo = true;
    setPedido({ estado: 'a-ver' });
    pedirAppAndroid().then((r) => { if (vivo) setPedido(r); });
    return () => { vivo = false; };
  }, [ready, id, tentativa]);
  const descarregar = async () => {
    setADescarregar(true);
    const r = await pedirAppAndroid();
    setADescarregar(false);
    if (r.estado === 'pronta') window.location.assign(r.url);
    else setPedido(r);
  };
  const { estado } = pedido;
  return (
    <section
      className={cn('flex flex-col gap-4 rounded-2xl border bg-card p-5 sm:p-6', oMeu && 'border-primary ring-1 ring-primary/40')}
      data-app="android" data-o-meu={oMeu ? '' : undefined} data-estado={estado} aria-labelledby="app-android"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><AndroidIcon className="h-6 w-6" /></span>
          <div>
            <h2 id="app-android" className="text-lg font-semibold leading-tight">Android</h2>
            <p className="text-xs text-muted-foreground">A app dos colportores e da equipa</p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />{oMeu ? 'O seu telemóvel' : 'Com a conta'}
        </span>
      </div>

      {estado === 'a-ver' && (
        <p className="flex items-center gap-2 py-3 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />A confirmar a sua conta…</p>
      )}

      {estado === 'sem-sessao' && (
        <>
          <p className="text-sm text-muted-foreground">
            A app Android é só para os <b className="text-foreground">colportores</b> e para a <b className="text-foreground">equipa</b> da livraria. Entre com a sua conta para a descarregar.
          </p>
          <Link to="/login?redirect=%2Fapp" className={botaoPreto} data-entrar-para-descarregar>
            <LogIn className="h-6 w-6 shrink-0" aria-hidden="true" />
            <span className="text-lg font-semibold">Entrar para descarregar</span>
          </Link>
          <Link to="/colportor/candidatura" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
            <UserPlus className="h-4 w-4" aria-hidden="true" />Quer ser colportor? Candidate-se
          </Link>
          <AppWebParaClientes appWeb={appWeb} />
        </>
      )}

      {estado === 'pronta' && (
        <>
          <button type="button" onClick={descarregar} disabled={aDescarregar} className={botaoPreto} data-descarregar="android" data-loja="apk">
            {aDescarregar ? <Loader2 className="h-8 w-8 shrink-0 animate-spin" aria-hidden="true" /> : <AndroidIcon className="h-8 w-8 shrink-0" />}
            <span className="flex flex-col items-start text-left leading-tight">
              <span className="text-[11px] opacity-80">Descarregar para</span>
              <span className="text-lg font-semibold">Android</span>
            </span>
          </button>
          <p className="text-xs text-muted-foreground" data-versao>
            Versão {pedido.version || '—'} (build {pedido.build}). Só para a sua conta: a ligação deixa de servir 15 minutos depois de a pedir.
          </p>
          <div>
            <p className="mb-2 text-sm font-medium">Como instalar</p>
            <ol className="space-y-2.5">
              <Passo n={1}>Toque em <b>«Descarregar para Android»</b> e espere o ficheiro chegar.</Passo>
              <Passo n={2}>Abra o ficheiro. O Android pede para <b>autorizar a instalação</b> a partir do navegador: aceite e volte atrás.</Passo>
              <Passo n={3}>Toque em <b>«Instalar»</b> e entre com a mesma conta. A app fica no ecrã do telemóvel.</Passo>
            </ol>
            <p className="mt-3 text-xs text-muted-foreground">As versões novas chegam dentro da própria app («Actualizar») e instalam-se por cima, sem perder nada.</p>
          </div>
        </>
      )}

      {estado === 'recusada' && (
        <>
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-sm" data-recusada={pedido.codigo}>{pedido.mensagem}</p>
          {pedido.codigo === 'nao_e_colportor' && (
            <Link to="/colportor/candidatura" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
              <UserPlus className="h-4 w-4" aria-hidden="true" />Quer ser colportor? Candidate-se
            </Link>
          )}
          <AppWebParaClientes appWeb={appWeb} />
        </>
      )}

      {(estado === 'sem-versao' || estado === 'erro') && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{pedido.mensagem}</p>
          {estado === 'erro' && (
            <Button type="button" variant="outline" onClick={() => setTentativa((n) => n + 1)}><RefreshCw className="h-4 w-4" aria-hidden="true" />Tentar outra vez</Button>
          )}
        </div>
      )}
    </section>
  );
}

const VANTAGENS = [
  [Timer, 'O trabalho do dia, sem Internet', 'Começar, contar o tempo e as vendas, e o relatório da semana feito sozinho.'],
  [Truck, 'Entregas com aviso', 'As encomendas do site perto de si chegam ao telemóvel, mesmo com a app fechada.'],
  [MessagesSquare, 'O grupo sempre perto', 'As conversas com os colegas, o líder da missão e a equipa da livraria.'],
];

/**
 * O painel de download: um cartão por telemóvel, o de quem visita primeiro e em destaque. No
 * computador, um código QR para abrir a página no telemóvel. Dentro dos apps (`noApp`) não há
 * nada para descarregar, e não se fala das outras lojas de apps (regra 2.3.10 da Apple).
 */
export function PainelDeDownload({ settings, aparelho = 'outro', noApp = false }) {
  const apps = appsParaDescarregar(settings);
  // A app web: com a instalação ligada na loja, instala-se no telemóvel de quem visita se o
  // navegador deixar (e ainda não estiver instalada); nos outros cartões diz-se onde.
  const { visivel: instalavelAqui } = useInstalarApp();
  const appWebLigada = settings?.pwa_enabled !== false;
  const appWebDe = (p) => {
    if (!appWebLigada) return '';
    if (aparelho !== p) return 'la';
    return instalavelAqui ? 'aqui' : '';
  };
  if (noApp) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border bg-card p-6 text-center" data-ja-na-app>
        <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-600" aria-hidden="true" />
        <h2 className="text-lg font-semibold">Já está a usar a app</h2>
        <p className="mt-1 text-sm text-muted-foreground">Não precisa de descarregar mais nada: a app actualiza-se sozinha.</p>
        <Button asChild className="btn-primary mt-5"><Link to="/shop">Ir para a loja</Link></Button>
      </div>
    );
  }
  const ordem = aparelho === 'ios' ? ['ios', 'android'] : ['android', 'ios'];
  return (
    <div className="space-y-10">
      <div className="grid gap-5 md:grid-cols-2">
        {ordem.map((p) => (p === 'android'
          ? <CartaoAndroid key={p} oMeu={aparelho === p} appWeb={appWebDe(p)} />
          : <CartaoDoTelemovel key={p} plataforma={p} app={apps[p]} oMeu={aparelho === p} appWeb={appWebDe(p)} />))}
      </div>

      {aparelho === 'outro' && (
        <section className="flex flex-col items-center gap-4 rounded-2xl border bg-card p-5 text-center sm:flex-row sm:p-6 sm:text-left" data-qr aria-labelledby="app-qr">
          <CodigoQr texto={ENDERECO_DA_PAGINA} className="h-36 w-36 shrink-0 border" />
          <div>
            <h2 id="app-qr" className="text-lg font-semibold">Está no computador?</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Aponte a câmara do telemóvel a este código para abrir a página lá, ou escreva no navegador do telemóvel:
            </p>
            <p className="mt-2 font-mono text-sm font-semibold">{ENDERECO_DA_PAGINA.replace('https://', '')}</p>
          </div>
        </section>
      )}

      <section aria-labelledby="app-vantagens">
        <h2 id="app-vantagens" className="mb-4 text-xl font-semibold">O que a app traz aos colportores</h2>
        <ul className="grid gap-4 sm:grid-cols-3">
          {VANTAGENS.map(([Icone, titulo, texto]) => (
            <li key={titulo} className="rounded-xl border bg-card p-4">
              <Icone className="mb-2 h-5 w-5 text-primary" aria-hidden="true" />
              <p className="text-sm font-semibold">{titulo}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{texto}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/**
 * /app: a app dos colportores e da equipa. O Android descarrega-se com a conta (lib/appAndroid.js); o iPhone vai para a
 * ligação das Configurações do painel. Quem não é colportor instala a app web (a loja no ecrã do telemóvel).
 */
export default function AppDownloadPage() {
  const [isCartOpen, setIsCartOpen] = useState(false);
  const { settings } = useSiteSettings();
  const [noApp] = useState(() => eAppNativa());
  const [aparelho] = useState(() => (
    typeof navigator === 'undefined' ? 'outro' : aparelhoDe(navigator.userAgent || '', navigator.maxTouchPoints || 0)
  ));

  return (
    <>
      <Helmet>
        <title>{pageTitle('Descarregar a app')}</title>
        <meta name="description" content="A app dos colportores e da equipa da Livraria Adventista: o trabalho do dia, as entregas e o grupo no telemóvel. Para comprar, a loja instala-se a partir do navegador." />
      </Helmet>

      <Header onCartOpen={() => setIsCartOpen(true)} />
      <ShoppingCart isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} />

      <PageBannerSlider>
        <h1 className="mb-2 text-3xl font-bold leading-tight md:text-4xl/tight">Descarregar a app</h1>
        <p className="max-w-xl text-base text-white/85">Para os colportores e para a equipa da livraria: o trabalho do dia, as entregas e o grupo no telemóvel</p>
      </PageBannerSlider>

      <main className="section-spacing bg-background">
        <div className="container-custom max-w-4xl">
          <PainelDeDownload settings={settings} aparelho={aparelho} noApp={noApp} />
        </div>
      </main>

      <Footer />
    </>
  );
}
