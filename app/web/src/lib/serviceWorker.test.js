// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// @vitest-environment node
/**
 * O service worker (public/sw.js) corre num ambiente próprio; aqui carrega-se num `self`
 * simulado para ver que pedidos apanha. A regressão que isto guarda: o SW refazia com
 * fetch() os pedidos para outros domínios, o CSP (`connect-src`) recusava-os, e as fontes
 * deixavam de carregar a partir da segunda página.
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const SITE = 'https://livrariaadventista.com';
const STORAGE = 'https://bggqkjjqbjhbjsckzopj.supabase.co';
let onFetch;
let onInstall;
const guardados = [];
const postos = [];
let responder;
const PAGINA = '<link rel="stylesheet" href="/assets/index-AbCd1234.css"><script type="module" src="/assets/index-AbCd1234.js"></script><link rel="modulepreload" href="/assets/HomePage-AbCd1234.js"><link rel="preload" href="/images/a.webp"><a href="/shop">';

beforeAll(() => {
  const code = readFileSync(fileURLToPath(new URL('../../public/sw.js', import.meta.url)), 'utf8');
  const listeners = {};
  const self = {
    location: new URL(SITE),
    addEventListener: (type, fn) => { listeners[type] = fn; },
    registration: {},
    clients: {},
    skipWaiting: () => {},
  };
  const cache = {
    match: async () => new Response(PAGINA), put: async (f) => { postos.push(f.url || f); }, addAll: async (l) => { guardados.push(...l); },
  };
  const caches = { open: async () => cache, match: async () => undefined, keys: async () => [], delete: async () => true };
  vm.runInNewContext(code, { self, URL, caches, fetch: (p) => responder(p), Request, Response, console });
  responder = async () => js();
  onFetch = listeners.fetch;
  onInstall = listeners.install;
});

const js = () => new Response('export {}', { headers: { 'content-type': 'application/javascript' } });
const html = () => new Response('<html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });

/** Devolve true se o SW tomou conta do pedido (chamou respondWith). */
function intercepts(url, { destination = '', mode = 'no-cors', accept = '' } = {}) {
  let took = false;
  onFetch({
    request: { url, method: 'GET', destination, mode, headers: new Headers(accept ? { accept } : {}) },
    respondWith: () => { took = true; },
  });
  return took;
}

describe('service worker: que pedidos apanha', () => {
  it('deixa os tipos de letra da Google para o browser', () => {
    expect(intercepts('https://fonts.gstatic.com/s/inter/v20/abc.woff2', { destination: 'font' })).toBe(false);
    expect(intercepts('https://fonts.googleapis.com/css2?family=Inter', { destination: 'style' })).toBe(false);
  });

  it('deixa o Cloudflare Insights e as imagens de outros domínios para o browser', () => {
    expect(intercepts('https://static.cloudflareinsights.com/beacon.min.js/v1', { destination: 'script' })).toBe(false);
    expect(intercepts('https://images.unsplash.com/photo-1?w=800', { destination: 'image' })).toBe(false);
  });

  it('continua a guardar as capas do Storage do Supabase', () => {
    expect(intercepts(`${STORAGE}/storage/v1/object/public/books/capa.webp`, { destination: 'image' })).toBe(true);
  });

  it('nunca apanha a API do Supabase (login, dados, funções)', () => {
    expect(intercepts(`${STORAGE}/auth/v1/user`, { mode: 'cors' })).toBe(false);
    expect(intercepts(`${STORAGE}/rest/v1/stock_books`, { mode: 'cors' })).toBe(false);
    expect(intercepts(`${STORAGE}/functions/v1/app/settings`, { mode: 'cors' })).toBe(false);
  });

  it('continua a tratar as páginas e os ficheiros do próprio site', () => {
    expect(intercepts(`${SITE}/shop`, { destination: 'document', mode: 'navigate', accept: 'text/html' })).toBe(true);
    expect(intercepts(`${SITE}/assets/index-AbCd1234.js`, { destination: 'script', mode: 'cors' })).toBe(true);
    expect(intercepts(`${SITE}/images/site/opcoes/slide.webp`, { destination: 'image' })).toBe(true);
  });

  it('não apanha pedidos que não são GET', () => {
    let took = false;
    onFetch({ request: { url: `${SITE}/shop`, method: 'POST', headers: new Headers() }, respondWith: () => { took = true; } });
    expect(took).toBe(false);
  });
});

describe('service worker: abrir sem rede depois de uma só visita', () => {
  it('guarda o Início, a Loja e o código que eles pedem; um ficheiro que falhe não impede os outros', async () => {
    responder = async (p) => { if (p.url.endsWith('.css')) throw new Error('falhou'); return js(); };
    postos.length = 0;
    let espera;
    onInstall({ waitUntil: (p) => { espera = p; } });
    await espera;
    expect(guardados).toEqual(expect.arrayContaining(['/', '/shop']));
    expect(postos).toEqual(expect.arrayContaining(['/assets/index-AbCd1234.js', '/assets/HomePage-AbCd1234.js']));
    expect(postos.some((f) => f.endsWith('.css') || f.endsWith('.webp'))).toBe(false);
    expect(postos.filter((f) => f === '/assets/index-AbCd1234.js')).toHaveLength(1);
  });

  it('nunca guarda a página inicial no lugar do código (o Pages respondia assim durante uma publicação)', async () => {
    responder = async () => html();
    postos.length = 0;
    let espera;
    onInstall({ waitUntil: (p) => { espera = p; } });
    await espera;
    expect(postos).toEqual([]);
  });
});

describe('service worker: um ficheiro de código que veio como página', () => {
  const pedir = async () => {
    let resposta;
    onFetch({ request: new Request(`${SITE}/assets/index-AbCd1234.js`), respondWith: (p) => { resposta = p; } });
    return resposta;
  };

  it('pede-o outra vez sem a cache do navegador, e guarda o que vier certo', async () => {
    const caches = [];
    responder = async (p) => { caches.push(p.cache); return p.cache === 'reload' ? js() : html(); };
    postos.length = 0;
    expect(await (await pedir()).text()).toBe('export {}');
    expect(caches).toEqual(['default', 'reload']);
    await vi.waitFor(() => expect(postos).toEqual([`${SITE}/assets/index-AbCd1234.js`]));
  });

  it('se a rede da Cloudflare guardou a página, pede-o com outro endereço e guarda-o com o nome certo', async () => {
    const enderecos = [];
    responder = async (p) => { const u = String(p.url || p); enderecos.push(u); return u.includes('?r=') ? js() : html(); };
    postos.length = 0;
    expect(await (await pedir()).text()).toBe('export {}');
    expect(enderecos).toHaveLength(3);
    expect(enderecos[2]).toMatch(/^https:\/\/.+\/assets\/index-AbCd1234\.js\?r=\w+$/);
    await vi.waitFor(() => expect(postos).toEqual([`${SITE}/assets/index-AbCd1234.js`]));
  });

  it('se continua a vir como página, não a guarda', async () => {
    responder = async () => html();
    postos.length = 0;
    await pedir();
    await Promise.resolve();
    expect(postos).toEqual([]);
  });
});
