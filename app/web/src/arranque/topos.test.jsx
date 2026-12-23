// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import CapaTipografica from '@/components/biblioteca/CapaTipografica';
import CartaoDoLivro from '@/components/biblioteca/CartaoDoLivro';
import AbasDaComunidade from '@/components/biblioteca/AbasDaComunidade';
import * as desenhos from '@/icones';
import { enderecoDaCasa, esc, ICONES, topoDaBiblioteca, topoDaFicha, topoDaLoja, topoDoInicio, topoDoInicioServe, topoDoLivro } from './topos';

vi.mock('@/hooks/useModoColportor', () => ({ useModoColportor: () => false }));

const SRC = path.resolve(import.meta.dirname, '..');
const ler = (f) => readFileSync(path.join(SRC, f), 'utf8');
const icones = Object.fromEntries(ICONES.map((n) => [n, `M0 0 ${n}`]));
const comoDom = (html) => new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;

// --- As classes do HTML são as dos componentes ---------------------------------------------------------------------

/** O que só conta quando a pessoa mexe (ou anima) não faz falta num desenho parado. */
const DE_ESTADO = /^(hover|focus|focus-visible|group|group-hover|active|disabled|motion-reduce|data-\[|\[&|transition|duration|ease|outline|control-press|tracking-normal|cursor|select|placeholder|ring|will)/;
const palavras = (t) => t.split(/\s+/).filter(Boolean);
/** Cada texto entre aspas do código, com as classes que leva sempre e as que só leva às vezes (`${…}`). */
function textosDoCodigo(codigo) {
  const r = [];
  for (const [, a, b] of codigo.matchAll(/"([^"\n]*)"|'([^'\n]*)'/g)) r.push({ sempre: palavras(a ?? b), asVezes: [] });
  for (const [, t] of codigo.matchAll(/`([^`]*)`/g)) {
    const asVezes = [...t.matchAll(/\$\{([^}]*)\}/g)].flatMap(([, x]) => [...x.matchAll(/'([^']*)'/g)].flatMap(([, y]) => palavras(y)));
    r.push({ sempre: palavras(t.replace(/\$\{[^}]*\}/g, ' ')), asVezes });
  }
  return r;
}
const DO_BOTAO = new Set(textosDoCodigo(ler('components/ui/button.jsx')).flatMap((t) => [...t.sempre, ...t.asVezes]));

/** As classes de um topo que já não batem com nenhum texto destes ficheiros. `props`: as que chegam ao componente de fora. */
function classesPerdidas(html, ficheiros, { menos = '', props = [] } = {}) {
  const textos = ficheiros.flatMap((f) => textosDoCodigo(ler(f)));
  const dom = comoDom(html);
  for (const e of dom.querySelectorAll(['svg', menos].filter(Boolean).join(','))) e.remove();
  const perdidas = [];
  for (const e of dom.querySelectorAll('[class]')) {
    const classes = palavras(e.getAttribute('class'));
    const botao = classes.includes('items-center') && classes.includes('justify-center');
    const serve = textos.some(({ sempre, asVezes }) => {
      const tudo = new Set([...sempre, ...asVezes]);
      return sempre.every((c) => classes.includes(c) || DE_ESTADO.test(c)) && classes.every((c) => tudo.has(c) || props.includes(c) || (botao && DO_BOTAO.has(c)));
    });
    if (!serve) perdidas.push(`<${e.tagName.toLowerCase()}> ${classes.join(' ')}`);
  }
  return perdidas;
}

const LIVRO = { id: 'l1', slug: 'caminho-a-cristo', title: 'Caminho a Cristo', author: 'Ellen G. White', area: 'ellen-white', kind: 'livro', cover: 'https://livrariaadventista.ao/images/capas/x.webp', rating: 4.5, rating_count: 2, likes_count: 3 };
const SLIDE = { title: 'Colportagem', subtitle: 'Títulos para evangelização', image: '/images/site/slide-colportagem.webp', cta_text: 'Ver', cta_link: '/shop?category=Colportagem', promo_badge: 'Novo' };
const CABECALHO = '.fixed, header';
const CAPA = 'span.aspect-2\\/3'; // comparada por inteiro mais abaixo, como as abas

describe('o topo em HTML é o que o React desenha', () => {
  it('Início', () => {
    expect(classesPerdidas(topoDoInicio({ slide: SLIDE, icones }), ['components/HeroSlider.jsx'], { menos: CABECALHO })).toEqual([]);
  });
  it('Loja', () => {
    const html = topoDaLoja({ titulo: 'Todos os Livros', frase: 'O catálogo', etiqueta: 'Loja', imagem: '/images/site/loja-banner.webp', veu: 'linear-gradient(red, blue)', icones });
    expect(classesPerdidas(html, ['pages/ShopPage.jsx', 'components/PageBannerSlider.jsx', 'components/ShopHeroBackground.jsx'], { menos: CABECALHO, props: ['text-left'] })).toEqual([]);
  });
  it('Biblioteca', () => {
    const html = topoDaBiblioteca({ frase: '6 659 livros', fila: [LIVRO], icones });
    expect(classesPerdidas(html, [
      'pages/BibliotecaPage.jsx', 'components/biblioteca/PaginaDaBiblioteca.jsx', 'components/biblioteca/AbasDaComunidade.jsx',
      'components/biblioteca/CartaoDoLivro.jsx', 'components/biblioteca/Estrelas.jsx',
    ], { menos: `${CABECALHO}, .animate-pulse, nav, ${CAPA}` })).toEqual([]);
    expect(ler('components/biblioteca/LicaoDaSemana.jsx')).toContain('<Skeleton className="h-86 w-full rounded-2xl sm:h-66" />');
    expect(comoDom(html).querySelector('.animate-pulse').className).toBe('animate-pulse bg-muted h-86 w-full rounded-2xl sm:h-66');
  });
  it('Um livro da Biblioteca', () => {
    expect(classesPerdidas(topoDoLivro({ livro: LIVRO, icones }), [
      'pages/LivroPage.jsx', 'components/biblioteca/PaginaDaBiblioteca.jsx',
    ], { menos: `${CABECALHO}, nav, ${CAPA}` })).toEqual([]);
  });
  it('A ficha de um livro à venda', () => {
    const html = topoDaFicha({ titulo: 'O Grande Conflito', autor: 'Ellen G. White', genero: 'Profecia', capa: '/images/capas/x.webp', proporcao: 0.65, icones });
    expect(classesPerdidas(html, ['pages/ProductDetailPage.jsx'], { menos: CABECALHO })).toEqual([]);
  });
  it('O cabeçalho', () => {
    // As classes do Header vêm repartidas por condições: aqui basta que todas ainda lá estejam. Os ícones são só desenho até o React chegar.
    const codigo = new Set(['components/Header.jsx', 'components/BrandLogo.jsx'].flatMap((f) => textosDoCodigo(ler(f))).flatMap((t) => [...t.sempre, ...t.asVezes]));
    for (const html of [topoDoInicio({ slide: SLIDE, icones }), topoDaFicha({ titulo: 'x', capa: '/x.webp', icones })]) {
      const dom = comoDom(html);
      for (const e of dom.querySelectorAll('main, [aria-hidden="true"]')) e.remove();
      const classes = [...dom.querySelectorAll('[class]')].flatMap((e) => palavras(e.getAttribute('class')));
      expect(classes.length).toBeGreaterThan(20);
      expect(classes.filter((c) => !codigo.has(c))).toEqual([]);
    }
  });

  /** Um desenho sem o que só interessa a quem mexe: a etiqueta, as classes e o texto de cada elemento, por ordem. */
  const essencial = (html) => [...comoDom(html).querySelectorAll('*')].filter((e) => !e.closest('svg') && !e.classList.contains('sr-only'))
    .map((e) => [e.tagName, palavras(e.getAttribute('class') || '').filter((c) => !DE_ESTADO.test(c)).sort().join(' '), e.textContent.trim(), e.getAttribute('style')?.replace(/\s/g, ''), e.getAttribute('src')]);
  const reactComo = (x) => renderToStaticMarkup(<MemoryRouter initialEntries={['/biblioteca']}>{x}</MemoryRouter>);

  it('a capa e as abas saem iguais às do React', () => {
    const topo = comoDom(topoDoLivro({ livro: LIVRO, icones }));
    expect(essencial(topo.querySelector('article > span').outerHTML)).toEqual(essencial(reactComo(<CapaTipografica livro={LIVRO} className="mx-auto w-44 sm:w-full" />)));
    expect(essencial(topo.querySelector('nav').outerHTML).map((l) => l.slice(0, 3))).toEqual(essencial(reactComo(<AbasDaComunidade />)).map((l) => l.slice(0, 3)));
  });
  it('o cartão da primeira fila tem as mesmas linhas de texto', () => {
    const [li] = comoDom(topoDaBiblioteca({ frase: '', fila: [{ ...LIVRO, rating_count: 0 }], icones })).querySelectorAll('li');
    const react = comoDom(reactComo(<CartaoDoLivro livro={{ ...LIVRO, rating_count: 0 }} />)).querySelector('li');
    expect(li.querySelector('a').getAttribute('href')).toBe(react.querySelector('a').getAttribute('href'));
    expect([...li.querySelectorAll('a > span')].map((s) => [...s.childNodes].map((n) => n.textContent).join('|'))).toHaveLength(react.querySelectorAll('a > span').length);
    for (const e of react.querySelectorAll('.sr-only')) e.remove();
    expect(li.textContent).toBe(react.textContent);
  });
});

// --- O que vem da base de dados nunca vira HTML ----------------------------------------------------------------------

describe('segurança dos topos', () => {
  const MAU = '"><script>alert(1)</script><img src=x onerror=alert(1)>';
  const limpo = (html) => {
    const dom = comoDom(html);
    expect(dom.querySelector('script')).toBeNull();
    for (const e of dom.querySelectorAll('*')) for (const a of e.attributes) expect(a.name).not.toMatch(/^on/);
    return dom;
  };
  it('títulos, autores e géneros são sempre texto', () => {
    expect(limpo(topoDaFicha({ titulo: MAU, autor: MAU, genero: MAU, capa: '/a.webp', icones })).querySelector('h1').textContent).toBe(MAU);
    expect(limpo(topoDoLivro({ livro: { ...LIVRO, title: MAU, author: MAU, cover: MAU }, icones })).querySelector('h1').textContent).toBe(MAU);
    limpo(topoDaBiblioteca({ frase: MAU, fila: [{ ...LIVRO, title: MAU, author: MAU, slug: MAU, year: MAU, rating: MAU, likes_count: MAU }], icones }));
    limpo(topoDaLoja({ titulo: MAU, frase: MAU, etiqueta: MAU, imagem: MAU, veu: MAU, icones }));
    limpo(topoDoInicio({ slide: { ...SLIDE, title: MAU, subtitle: MAU, cta_text: MAU, promo_badge: MAU }, srcSet: MAU, icones }));
    expect(esc(null)).toBe('');
  });
  it('um botão só leva a endereços da loja, e uma capa só a um endereço seguro', () => {
    for (const mau of ['javascript:alert(1)', '//mau.com', '/\\mau.com', 'https://mau.com', '/a b', '', null]) expect(enderecoDaCasa(mau)).toBe('');
    expect(enderecoDaCasa('/shop?category=x')).toBe('/shop?category=x');
    expect(comoDom(topoDoInicio({ slide: { ...SLIDE, cta_link: 'https://mau.com' }, icones })).querySelector('main a')).toBeNull();
    expect(comoDom(topoDoLivro({ livro: { ...LIVRO, cover: 'javascript:alert(1)' }, icones })).querySelector('article img[src^="javascript"]')).toBeNull();
  });
  it('só vai para o HTML um diapositivo simples, sem fim marcado', () => {
    expect(topoDoInicioServe(SLIDE)).toBe(true);
    for (const x of [null, { ...SLIDE, title: '' }, { ...SLIDE, image: 'https://drive.google.com/x' }, { ...SLIDE, ends_at: '2027-01-01' }, { ...SLIDE, body_html: '<p>x</p>' }, { ...SLIDE, media_type: 'video' }, { ...SLIDE, template: 'split' }, { ...SLIDE, promo_price: 100 }]) {
      expect(topoDoInicioServe(x)).toBe(false);
    }
  });
  it('os ícones dos topos existem', () => {
    for (const n of ICONES) expect(desenhos[n], n).toBeTruthy();
  });
});
