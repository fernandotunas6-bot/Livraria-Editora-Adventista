// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dadosDoHtml, definicoesDoHtml, guardarMedidas, iniciarArranque, proporcaoJaVista, terminarArranque, veioDoHtml } from './arranque';
import { paginaPreguicosa } from './paginaPreguicosa';
import { paginaDoEndereco, temPublicidadeNoTopo } from './paginasRapidas';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const doc = (corpo) => new DOMParser().parseFromString(`<body>${corpo}</body>`, 'text/html');
const COM_TOPO = (pagina, dados = '{"livro":{"id":"l1"}}') => `<div id="root" data-topo="${pagina}"><h1>Topo</h1><p data-so-sem-filtros>Fila</p></div><script type="application/json" id="arranque-dados">${dados}</script>`;

describe('arranque com o topo que veio no HTML', () => {
  beforeEach(terminarArranque);

  it('fica com os dados e deixa o topo à vista até o React o substituir', () => {
    const d = doc(COM_TOPO('LivroPage'));
    expect(iniciarArranque({ doc: d, caminho: '/biblioteca/caminho-a-cristo', busca: '' })).toBe('LivroPage');
    expect(veioDoHtml()).toBe(true);
    expect(dadosDoHtml('livro')).toEqual({ id: 'l1' });
    expect(dadosDoHtml('livro')).toEqual({ id: 'l1' }); // o React pode montar a página duas vezes
    expect(dadosDoHtml('outra')).toBeNull();
    expect(d.querySelector('h1').textContent).toBe('Topo');
    expect(d.getElementById('arranque-dados')).toBeNull();
    terminarArranque();
    expect(veioDoHtml()).toBe(false);
    expect(dadosDoHtml('livro')).toBeNull();
  });
  it('um topo de outra página sai logo (sem rede, o service worker serve o Início em qualquer endereço)', () => {
    const d = doc(COM_TOPO('HomePage'));
    expect(iniciarArranque({ doc: d, caminho: '/shop', busca: '' })).toBe('ShopPage');
    expect(d.getElementById('root').textContent).toBe('');
    expect(veioDoHtml()).toBe(false);
    expect(dadosDoHtml('livro')).toBeNull();
  });
  it('no domínio da gestão monta-se já, sem topo', () => {
    const d = doc(COM_TOPO('HomePage'));
    expect(iniciarArranque({ doc: d, caminho: '/', busca: '', emGestao: true })).toBeNull();
    expect(d.getElementById('root').textContent).toBe('');
  });
  it('com filtros no endereço, sai a parte que só serve a página inteira', () => {
    const d = doc(COM_TOPO('BibliotecaPage'));
    iniciarArranque({ doc: d, caminho: '/biblioteca', busca: '?area=biblia' });
    expect(d.getElementById('root').textContent).toBe('Topo');
  });
  it('dados estragados não impedem a página de abrir', () => {
    const d = doc(COM_TOPO('ShopPage', '{mal'));
    expect(iniciarArranque({ doc: d, caminho: '/shop', busca: '' })).toBe('ShopPage');
    expect(dadosDoHtml('livro')).toBeNull();
  });
  it('guarda a forma das fotografias que já se viram', () => {
    const d = doc('<div id="root" data-topo="ProductDetailPage"><img fetchpriority="high" src="/capa.webp"></div>');
    const foto = d.querySelector('img');
    Object.defineProperties(foto, { naturalWidth: { value: 200 }, naturalHeight: { value: 300 } });
    guardarMedidas(d);
    expect(proporcaoJaVista('/capa.webp')).toBeNull(); // o topo ainda não era desta página
    iniciarArranque({ doc: d, caminho: '/product/x', busca: '' });
    guardarMedidas(d);
    expect(proporcaoJaVista('/capa.webp')).toBeCloseTo(2 / 3);
  });
  it('lê as configurações da loja que vieram no HTML', () => {
    expect(definicoesDoHtml(doc('<script type="application/json" id="definicoes-do-site">{"site_name":"Loja"}</script>'))).toEqual({ site_name: 'Loja' });
    expect(definicoesDoHtml(doc(''))).toBeNull();
    expect(definicoesDoHtml(doc('<script type="application/json" id="definicoes-do-site">{mal</script>'))).toBeNull();
    expect(definicoesDoHtml(null)).toBeNull();
  });
});

describe('páginas rápidas', () => {
  const APP = readFileSync(path.resolve(import.meta.dirname, '../App.jsx'), 'utf8');

  it('cada endereço leva à página que o App abre', () => {
    const rotas = [...APP.matchAll(/<Route\s+path="([^"]+)"\s+element=\{<(\w+)\s*\/>\}/g)].map(([, p, c]) => [p, c]);
    const vistas = new Set();
    for (const [rota, componente] of rotas) {
      const pagina = paginaDoEndereco(rota.replace(/:\w+/g, 'x'));
      if (!pagina) continue;
      expect(pagina, rota).toBe(componente);
      vistas.add(pagina);
    }
    expect(vistas.size).toBeGreaterThanOrEqual(15);
  });
  it('as rotas do painel, da conta e as desconhecidas não são destas', () => {
    for (const c of ['/admin', '/profile', '/checkout', '/shop/a/b', '/nada', '/ler/x']) expect(paginaDoEndereco(c)).toBeNull();
    expect(paginaDoEndereco('/shop/')).toBe('ShopPage');
    expect(paginaDoEndereco('')).toBe('HomePage');
  });
  it('as páginas com publicidade no cimo são as que têm o espaço dela e o trazem antes de montar', () => {
    const pagina = (n) => readFileSync(path.resolve(import.meta.dirname, `../pages/${n}.jsx`), 'utf8');
    for (const n of ['HomePage', 'ShopPage', 'CategoryPage']) {
      expect(temPublicidadeNoTopo(n)).toBe(true);
      expect(pagina(n)).toMatch(/<EspacoAnuncio posicao="(inicio|loja)-topo"/);
      expect(pagina(n)).toContain('export const antesDeMontar = trazerEspacoAnuncio;');
    }
    expect(temPublicidadeNoTopo('ProductDetailPage')).toBe(false);
  });
});

describe('paginaPreguicosa', () => {
  let raiz; let caixa;
  beforeEach(() => { caixa = document.createElement('div'); raiz = createRoot(caixa); });
  afterEach(() => { act(() => raiz.unmount()); });
  const Pagina = ({ nome }) => <p>Olá, {nome}</p>;

  it('já trazida, desenha-se à primeira, sem passar pelo «A carregar»', async () => {
    const importar = vi.fn(async () => ({ default: Pagina, antesDeMontar: 'extra' }));
    const P = paginaPreguicosa(importar);
    expect((await P.trazer()).antesDeMontar).toBe('extra');
    act(() => raiz.render(<React.Suspense fallback="A carregar"><P nome="Ana" /></React.Suspense>));
    expect(caixa.textContent).toBe('Olá, Ana');
  });
  it('por trazer, passa pelo «A carregar» e abre', async () => {
    const P = paginaPreguicosa(async () => ({ default: Pagina }));
    act(() => raiz.render(<React.Suspense fallback="A carregar"><P nome="Ana" /></React.Suspense>));
    expect(caixa.textContent).toBe('A carregar');
    await act(async () => {});
    expect(caixa.textContent).toBe('Olá, Ana');
  });
});
