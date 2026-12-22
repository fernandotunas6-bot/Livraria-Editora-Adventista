// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { blocoDeDados, comArranque, comDefinicoes, comInicio, desenhoDoIcone, letraDosTitulos, pedidosDaPagina } from './arranque.mjs';
import { medidasDaImagem } from './medidas-da-imagem.mjs';
import { ICONES } from '../app/web/src/arranque/topos.js';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = (f) => path.join(RAIZ, 'app/web', f);
// O index.html como o Vite o deixa: o código passa para o <head>, com o código comum já pedido.
const INDEX = readFileSync(web('index.html'), 'utf8')
  .replace(/<script type="module"[^>]*><\/script>/, '')
  .replace('</head>', '<script type="module" crossorigin src="/assets/index-a.js"></script><link rel="modulepreload" crossorigin href="/assets/react-b.js"></head>');

const MANIFESTO = {
  'index.html': { file: 'assets/index-a.js', isEntry: true, imports: ['_react.js'] },
  '_react.js': { file: 'assets/react-b.js' },
  '_loja.js': { file: 'assets/loja-c.js', imports: ['_react.js', '_volta.js'], css: ['assets/loja-c.css'] },
  '_volta.js': { file: 'assets/volta-d.js', imports: ['_loja.js'] },
  'src/pages/ShopPage.jsx': { file: 'assets/ShopPage-e.js', isDynamicEntry: true, imports: ['index.html', '_loja.js'], dynamicImports: ['src/lento.jsx'] },
  'src/lento.jsx': { file: 'assets/lento-f.js', imports: ['_react.js'] },
  '../../node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2': { file: 'assets/serif-g.woff2' },
};

describe('os pedidos de cada página', () => {
  it('traz o ficheiro da página e tudo o que ele importa, menos o que o arranque já pede', () => {
    expect(pedidosDaPagina(MANIFESTO, 'ShopPage')).toEqual({ js: ['/assets/ShopPage-e.js', '/assets/loja-c.js', '/assets/volta-d.js'], css: ['/assets/loja-c.css'] });
  });
  it('junta o que a página mostra logo, mesmo carregado a pedido, e não rebenta com uma página que não conhece', () => {
    expect(pedidosDaPagina(MANIFESTO, 'ShopPage', ['src/lento.jsx']).js).toContain('/assets/lento-f.js');
    expect(pedidosDaPagina(MANIFESTO, 'NaoExiste')).toEqual({ js: [], css: [] });
    expect(pedidosDaPagina({}, 'ShopPage')).toEqual({ js: [], css: [] });
  });
  it('sabe o ficheiro da letra dos títulos', () => {
    expect(letraDosTitulos(MANIFESTO)).toEqual(['/assets/serif-g.woff2']);
    expect(letraDosTitulos({})).toEqual([]);
  });
});

describe('comArranque', () => {
  const pedidos = { js: ['/assets/ShopPage-e.js'], css: ['/assets/loja-c.css'], letras: ['/assets/serif-g.woff2'] };
  const html = comArranque(INDEX, { pagina: 'ShopPage', pedidos, topo: '<h1>$& Loja</h1>', imagem: { src: '/a.webp', srcSet: '/a.webp 1x' }, dados: { x: '</script><script>alert(1)</script>' } });

  it('põe o topo no #root, com o nome da página e os dados', () => {
    expect(html).toContain('<div id="root" data-topo="ShopPage"><h1>$& Loja</h1></div><script type="application/json" id="arranque-dados">');
    expect(html.match(/id="root"/g)).toHaveLength(1);
    expect(html).not.toContain('<script>alert(1)');
  });
  it('a imagem e a letra vão à frente do código, e o código fica com pouca pressa', () => {
    const ordem = ['as="image" href="/a.webp" imagesrcset="/a.webp 1x"', 'as="font" type="font/woff2" crossorigin href="/assets/serif-g.woff2"', '<script type="module"', '/assets/loja-c.css', '/assets/ShopPage-e.js'].map((t) => html.indexOf(t));
    expect(ordem.every((n) => n > 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    expect(html).toContain('<link rel="modulepreload" crossorigin fetchpriority="low" href="/assets/react-b.js">');
    expect(html).toContain('<link rel="modulepreload" crossorigin fetchpriority="low" href="/assets/ShopPage-e.js">');
  });
  it('sem topo, só pede o código da página e deixa o «A carregar…»', () => {
    const so = comArranque(INDEX, { pagina: 'FAQPage', pedidos });
    expect(so).toContain('/assets/ShopPage-e.js');
    expect(so).not.toContain('data-topo');
    expect(so).not.toContain('as="font"');
    expect(so).toContain('<link rel="modulepreload" crossorigin href="/assets/react-b.js">');
  });
  it('um index.html que mudou de forma pára a publicação, em vez de sair mal feito', () => {
    expect(() => comArranque('<html></html>', { pagina: 'ShopPage', pedidos, topo: '<h1>x</h1>' })).toThrow(/encontrado 0 vezes/);
  });
});

describe('as configurações no HTML', () => {
  it('as cores vão no <html> e o resto num bloco que não fecha a etiqueta', () => {
    const html = comDefinicoes(INDEX, { site_name: '</script><b>' }, { '--brand-ink': '#0b7a94', '--mau': 'red"><script>;x:{}' });
    expect(html).toContain('<html lang="pt" style="--brand-ink:#0b7a94;--mau:redscriptx:">');
    expect(html).toContain('id="definicoes-do-site">{"site_name":"\\u003c/script>\\u003cb>"}</script>');
  });
  it('blocoDeDados: um `<` nunca sai como `<`', () => {
    expect(blocoDeDados({ a: '<!--' })).toBe('<script type="application/json" id="arranque-dados">{"a":"\\u003c!--"}</script>');
  });
});

describe('o que o arranque lê do repositório', () => {
  it('todos os ícones dos topos têm desenho', () => {
    for (const n of ICONES) expect(desenhoDoIcone(readFileSync(web(`src/icones/desenhos/${n}.js`), 'utf8'), n)).toMatch(/^M[\d.,\s-]/);
    expect(() => desenhoDoIcone('', 'Nada')).toThrow(/sem desenho/);
  });
  it('o `/` serve o ficheiro do Início, antes da regra de todas as páginas', () => {
    const regras = comInicio(readFileSync(web('public/_redirects'), 'utf8')).split('\n').filter((l) => l && !l.startsWith('#'));
    const inicio = regras.findIndex((l) => /^\/\s+\/inicio\s+200$/.test(l));
    expect(inicio).toBeGreaterThanOrEqual(0);
    expect(regras.findIndex((l) => /^\/\*\s/.test(l))).toBeGreaterThan(inicio);
    expect(() => comInicio('')).toThrow(/_redirects/);
  });
  it('lê a largura e a altura das capas do site', () => {
    const pasta = web('public/images/capas/kigest');
    const capas = existsSync(pasta) ? readdirSync(pasta).filter((f) => f.endsWith('.webp')).slice(0, 40) : [];
    expect(capas.length).toBeGreaterThan(10);
    for (const c of capas) {
      const m = medidasDaImagem(readFileSync(path.join(pasta, c)));
      expect(m.largura, c).toBeGreaterThan(50);
      expect(m.altura / m.largura, c).toBeGreaterThan(0.5);
    }
    expect(medidasDaImagem(readFileSync(web('public/icons/icon-192.png')))).toEqual({ largura: 192, altura: 192 });
  });
  it('lê um JPEG e devolve null ao que não é imagem', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 1, 0x2c, 0, 200, 3, ...new Array(20).fill(0)]);
    expect(medidasDaImagem(jpeg)).toEqual({ largura: 200, altura: 300 });
    expect(medidasDaImagem(Buffer.from('nada de imagem, só texto corrido e mais nada'))).toBeNull();
    expect(medidasDaImagem(Buffer.alloc(3))).toBeNull();
    expect(medidasDaImagem(null)).toBeNull();
  });
});
