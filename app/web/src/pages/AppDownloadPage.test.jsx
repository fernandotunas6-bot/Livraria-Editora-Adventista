// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

// A página /app: o painel de download dos apps. O Android é só para os colportores e para a equipa, com a conta;
// o iPhone vai para a ligação das Configurações do painel.

vi.mock('@/components/Header.jsx', () => ({ default: () => null }));
vi.mock('@/components/Footer.jsx', () => ({ default: () => null }));
vi.mock('@/components/ShoppingCart.jsx', () => ({ default: () => null }));
vi.mock('@/components/PageBannerSlider', () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock('react-helmet', () => ({ Helmet: () => null }));
vi.mock('@/components/InstalarApp', () => ({ BotaoInstalarApp: ({ semApp }) => <button type="button" data-instalar-web={semApp ? 'sem-app' : ''}>Instalar a app</button> }));
let settings = {};
vi.mock('@/hooks/useSiteSettings', () => ({ useSiteSettings: () => ({ settings }) }));
// Este telemóvel instala a app web agora? (Não, se já está instalada ou o navegador não deixa.)
let instalavel = true;
vi.mock('@/hooks/useInstalarApp', () => ({ useInstalarApp: () => ({ visivel: instalavel }) }));
// A app Android é só para os colportores e para a equipa: a conta e a resposta da Edge Function (lib/appAndroid.js).
let auth = { ready: true, user: null };
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));
const ASSINADA = 'https://x.supabase.co/storage/v1/object/sign/apps/android/livraria-adventista.apk?token=t';
let resposta = { estado: 'pronta', version: '1.0.0', build: 57, url: ASSINADA };
let pedidos = 0;
vi.mock('@/lib/appAndroid', () => ({ pedirAppAndroid: async () => { pedidos += 1; return resposta; } }));
const COLPORTOR = { ready: true, user: { id: 'u1', role: 'customer' } };

const { default: AppDownloadPage, CodigoQr, ENDERECO_DA_PAGINA, PainelDeDownload } = await import('@/pages/AppDownloadPage');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const APK = 'https://github.com/fernandotunas6-bot/Livraria-Editora-Adventista/releases/latest/download/livraria-adventista.apk';
const APP_STORE = 'https://apps.apple.com/ao/app/livraria-adventista/id1234567890';

let root;
let host;
async function render(el) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(<MemoryRouter>{el}</MemoryRouter>); });
  return host;
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  settings = {};
  instalavel = true;
  auth = { ready: true, user: null };
  resposta = { estado: 'pronta', version: '1.0.0', build: 57, url: ASSINADA };
  pedidos = 0;
  delete window.Capacitor;
});

describe('PainelDeDownload', () => {
  it('o colportor (ou a equipa) descarrega o Android com a conta; o iPhone vai para onde o painel disse', async () => {
    auth = COLPORTOR;
    const el = await render(<PainelDeDownload settings={{ app_android_url: APK, app_ios_url: APP_STORE }} aparelho="android" />);
    const android = el.querySelector('[data-descarregar="android"]');
    // Um botão, e não uma ligação: a ligação assinada pede-se na hora do toque (vale 15 minutos).
    expect(android.tagName).toBe('BUTTON');
    expect(android.textContent).toBe('Descarregar paraAndroid');
    expect(el.querySelector('[data-versao]').textContent).toContain('build 57');
    expect(el.querySelector('[data-app="android"]').textContent).toContain('autorizar a instalação');
    const ios = el.querySelector('a[data-descarregar="ios"]');
    expect(ios.getAttribute('href')).toBe(APP_STORE);
    expect(ios.textContent).toBe('Descarregar naApp Store');
    expect(el.querySelector('[data-app="ios"]').textContent).not.toContain('Como instalar');
    expect(pedidos).toBe(1);
    await act(async () => { android.click(); });
    expect(pedidos).toBe(2);
  });

  it('sem sessão, o Android pede a entrada; nada se descarrega', async () => {
    const el = await render(<PainelDeDownload settings={{ app_android_url: APK }} aparelho="android" />);
    expect(el.querySelector('[data-app="android"]').dataset.estado).toBe('sem-sessao');
    expect(el.querySelector('[data-entrar-para-descarregar]').getAttribute('href')).toBe('/login?redirect=%2Fapp');
    expect(el.querySelector('[data-descarregar="android"]')).toBeNull();
    expect(el.querySelector('[data-app="android"]').textContent).toContain('só para os colportores');
    expect(pedidos).toBe(0);
  });

  it('o cliente vê porquê, a candidatura e a app web no telemóvel dele', async () => {
    auth = COLPORTOR;
    resposta = { estado: 'recusada', codigo: 'nao_e_colportor', mensagem: 'A app Android é só para os colportores e para a equipa da livraria.' };
    const el = await render(<PainelDeDownload settings={{}} aparelho="android" />);
    const cartao = el.querySelector('[data-app="android"]');
    expect(cartao.querySelector('[data-recusada="nao_e_colportor"]').textContent).toContain('só para os colportores');
    expect(cartao.querySelector('a[href="/colportor/candidatura"]')).not.toBeNull();
    expect(cartao.querySelector('[data-app-web-clientes] [data-instalar-web="sem-app"]')).not.toBeNull();
    expect(el.querySelector('[data-descarregar="android"]')).toBeNull();
  });

  it('sem APK publicado, diz que está a ser preparada; um erro deixa tentar outra vez', async () => {
    auth = COLPORTOR;
    resposta = { estado: 'sem-versao', mensagem: 'A app Android ainda está a ser preparada.' };
    let el = await render(<PainelDeDownload settings={{}} aparelho="android" />);
    expect(el.querySelector('[data-app="android"]').textContent).toContain('a ser preparada');
    expect(el.querySelector('[data-app="android"] button')).toBeNull();
    act(() => root.unmount());
    host.remove();
    resposta = { estado: 'erro', mensagem: 'Sem ligação à Internet. Tente outra vez.' };
    pedidos = 0;
    el = await render(<PainelDeDownload settings={{}} aparelho="android" />);
    const tentar = [...el.querySelectorAll('[data-app="android"] button')].find((b) => b.textContent.includes('Tentar outra vez'));
    expect(tentar).toBeTruthy();
    await act(async () => { tentar.click(); });
    expect(pedidos).toBe(2);
  });

  it('cada botão do iPhone leva o ícone do sítio para onde vai', async () => {
    const icones = async (ios) => {
      const el = await render(<PainelDeDownload settings={{ app_ios_url: ios }} aparelho="outro" />);
      const a = el.querySelector('a[data-descarregar="ios"]');
      const r = { loja: a.dataset.loja, texto: a.textContent };
      act(() => root.unmount());
      host.remove();
      return r;
    };
    expect(await icones(APP_STORE)).toEqual({ loja: 'appstore', texto: 'Descarregar naApp Store' });
    expect(await icones('https://testflight.apple.com/join/AbCd1234')).toEqual({ loja: 'testflight', texto: 'Experimentar noTestFlight' });
  });

  it('o telemóvel de quem visita vem primeiro e em destaque', async () => {
    let el = await render(<PainelDeDownload settings={{ app_android_url: APK, app_ios_url: APP_STORE }} aparelho="ios" />);
    expect([...el.querySelectorAll('[data-app]')].map((c) => c.dataset.app)).toEqual(['ios', 'android']);
    expect(el.querySelector('[data-o-meu]').dataset.app).toBe('ios');
    expect(el.querySelector('[data-qr]')).toBeNull();
    act(() => root.unmount());
    host.remove();
    el = await render(<PainelDeDownload settings={{ app_android_url: APK }} aparelho="android" />);
    expect([...el.querySelectorAll('[data-app]')].map((c) => c.dataset.app)).toEqual(['android', 'ios']);
    expect(el.querySelector('[data-o-meu]').dataset.app).toBe('android');
  });

  it('sem ligação, o iPhone está a chegar e oferece-se a app web só no telemóvel onde serve', async () => {
    const el = await render(<PainelDeDownload settings={{}} aparelho="ios" />);
    expect(el.querySelector('a[data-descarregar]')).toBeNull();
    expect(el.querySelector('[data-a-chegar="ios"]').textContent).toContain('está a chegar');
    // No iPhone de quem visita: o botão da app web, o de sempre (e não outra vez esta página).
    expect(el.querySelector('[data-a-chegar="ios"] [data-instalar-web="sem-app"]')).not.toBeNull();
    // O cartão do Android (sem sessão) diz ao cliente onde se instala a app web.
    expect(el.querySelector('[data-app="android"] [data-instalar-web]')).toBeNull();
    expect(el.querySelector('[data-app="android"] [data-app-web-clientes]').textContent).toContain('Abra esta página no telemóvel Android');
  });

  it('não promete a app web onde ela não se instala', async () => {
    // A loja tem a instalação desligada no painel: nenhuma promessa da app web.
    let el = await render(<PainelDeDownload settings={{ pwa_enabled: false }} aparelho="android" />);
    expect(el.querySelector('[data-instalar-web]')).toBeNull();
    expect(el.querySelector('[data-app-web-clientes]')).toBeNull();
    expect(el.textContent).not.toContain('instala-se no telemóvel');
    act(() => root.unmount());
    host.remove();
    // Já instalada neste telemóvel (ou o navegador não deixa): sem botão nem promessa no cartão dele.
    instalavel = false;
    el = await render(<PainelDeDownload settings={{}} aparelho="android" />);
    expect(el.querySelector('[data-instalar-web]')).toBeNull();
    expect(el.querySelector('[data-app="android"] [data-app-web-clientes]')).toBeNull();
    expect(el.querySelector('[data-a-chegar="ios"]').textContent).toContain('Abra esta página no Safari do iPhone ou iPad');
  });

  it('uma ligação que não é https não chega a botão', async () => {
    const el = await render(<PainelDeDownload settings={{ app_android_url: 'javascript:alert(1)', app_ios_url: 'http://exemplo.ao' }} aparelho="android" />);
    expect(el.querySelector('a[data-descarregar]')).toBeNull();
  });

  it('no computador, o código QR leva a página para o telemóvel', async () => {
    const el = await render(<PainelDeDownload settings={{ app_android_url: APK }} aparelho="outro" />);
    expect(el.querySelector('[data-o-meu]')).toBeNull();
    expect(el.querySelector('[data-qr] svg path').getAttribute('d').length).toBeGreaterThan(200);
    expect(el.querySelector('[data-qr]').textContent).toContain('livrariaadventista.ao/app');
    expect(ENDERECO_DA_PAGINA).toBe('https://livrariaadventista.ao/app');
  });

  it('dentro dos apps não há nada para descarregar, nem se fala das outras lojas', async () => {
    const el = await render(<PainelDeDownload settings={{ app_android_url: APK, app_ios_url: APP_STORE }} aparelho="ios" noApp />);
    expect(el.querySelector('[data-ja-na-app]').textContent).toContain('Já está a usar a app');
    expect(el.querySelector('[data-app]')).toBeNull();
    expect(el.querySelector('a[data-descarregar]')).toBeNull();
    expect(el.textContent).not.toMatch(/Android|Google Play|App Store|iPhone/);
  });
});

describe('CodigoQr', () => {
  it('desenha o mesmo código para o mesmo endereço, e outro para outro', async () => {
    const el = await render(<><CodigoQr texto="https://livrariaadventista.ao/app" /><CodigoQr texto="https://livrariaadventista.ao/app" /><CodigoQr texto="https://livrariaadventista.ao/shop" /></>);
    const [a, b, c] = [...el.querySelectorAll('svg path')].map((p) => p.getAttribute('d'));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});

describe('AppDownloadPage', () => {
  it('mostra o painel: o Android com a conta, mesmo com a ligação antiga nas Configurações', async () => {
    settings = { app_android_url: APK };
    const el = await render(<AppDownloadPage />);
    expect(el.querySelector('h1').textContent).toBe('Descarregar a app');
    expect(el.querySelector(`a[href="${APK}"]`)).toBeNull();
    expect(el.querySelector('[data-entrar-para-descarregar]')).not.toBeNull();
  });

  it('dentro do app iOS, só «Já está a usar a app»', async () => {
    settings = { app_android_url: APK, app_ios_url: APP_STORE };
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' };
    const el = await render(<AppDownloadPage />);
    expect(el.querySelector('[data-ja-na-app]')).not.toBeNull();
    expect(el.querySelector('a[data-descarregar]')).toBeNull();
  });
});
