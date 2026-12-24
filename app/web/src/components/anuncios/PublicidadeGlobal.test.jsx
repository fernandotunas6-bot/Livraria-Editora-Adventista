// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// As laterais e o cartão flutuante da publicidade, com os anúncios da base simulados.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let lista = [];
vi.mock('@/lib/anunciosPublicos', () => ({ anunciosPublicos: async () => lista, anunciosJaLidos: () => null }));
vi.mock('@/lib/anunciosApi', () => ({ registarClique: vi.fn() }));

let settings = {};
vi.mock('@/hooks/useSiteSettings', () => ({ useSiteSettings: () => ({ settings }) }));

const { default: PublicidadeGlobal, publicidadeEscondida } = await import('./PublicidadeGlobal');
const { default: EspacoAnuncio } = await import('./EspacoAnuncio');

const ad = (id, posicoes) => ({ id, modelo: 'campanha', estilo: 'noite', posicoes, prioridade: 0, conteudo: { titulo: `Campanha ${id}`, link: '/shop' } });

let host;
let root;
beforeEach(() => {
  settings = {};
  sessionStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const espera = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const render = async (pathname) => {
  // 150 ms: o bastante para a primeira verificação chegar antes do cartão, mesmo com a máquina carregada
  await act(async () => root.render(<MemoryRouter><PublicidadeGlobal pathname={pathname} esperaMs={150} /></MemoryRouter>));
  await espera(0);
};
const $ = (s) => host.querySelector(s);

describe('PublicidadeGlobal', () => {
  it('não aparece no painel, na entrada, no checkout, no sucesso nem no leitor', () => {
    for (const p of ['/admin', '/painel', '/gestao', '/login', '/checkout', '/success', '/kangest/abrir', '/colportor/verificar/CPT-1', '/recibo/ab', '/ler/caminho-a-cristo']) {
      expect(publicidadeEscondida(p), p).toBe(true);
    }
    for (const p of ['/', '/shop', '/product/x', '/lojas', '/biblioteca']) expect(publicidadeEscondida(p), p).toBe(false);
  });

  it('as laterais levam anúncios diferentes de cada lado', async () => {
    lista = [ad('a', ['lateral']), ad('b', ['lateral'])];
    await render('/');
    const esq = $('[data-publicidade-lateral="esquerda"]');
    const dir = $('[data-publicidade-lateral="direita"]');
    expect(esq).not.toBeNull();
    expect(dir).not.toBeNull();
    expect(esq.textContent).not.toBe(dir.textContent);
  });

  it('com um só anúncio, só a lateral esquerda', async () => {
    lista = [ad('a', ['lateral'])];
    await render('/shop');
    expect($('[data-publicidade-lateral="esquerda"]')).not.toBeNull();
    expect($('[data-publicidade-lateral="direita"]')).toBeNull();
  });

  it('o cartão flutuante aparece ao fim da espera e, fechado, não volta nesta visita', async () => {
    lista = [ad('f', ['flutuante'])];
    await render('/');
    expect($('[data-publicidade-flutuante]')).toBeNull();
    await espera(300);
    expect($('[data-publicidade-flutuante]')).not.toBeNull();
    await act(async () => $('[data-anuncio-fechar]').click());
    expect($('[data-publicidade-flutuante]')).toBeNull();
    // outra página da mesma visita
    act(() => root.unmount());
    root = createRoot(host);
    await render('/shop');
    await espera(300);
    expect($('[data-publicidade-flutuante]')).toBeNull();
  });

  it('o cartão flutuante não repete o anúncio que já está na página', async () => {
    lista = [ad('f', ['flutuante', 'inicio-topo'])];
    await act(async () => root.render(
      <MemoryRouter><EspacoAnuncio posicao="inicio-topo" /><PublicidadeGlobal pathname="/" esperaMs={150} /></MemoryRouter>,
    ));
    await espera(300);
    expect($('[data-espaco-anuncio="inicio-topo"]')).not.toBeNull();
    expect($('[data-publicidade-flutuante]')).toBeNull();
    // numa página sem esse espaço, volta a poder aparecer
    await render('/lojas');
    await espera(300);
    expect($('[data-publicidade-flutuante]')).not.toBeNull();
  });

  it('a página de um livro não o anuncia a ele próprio', async () => {
    lista = [{ ...ad('l', ['flutuante', 'lateral']), modelo: 'livro', conteudo: { titulo: 'O Desejado', livro: { id: 'b7', title: 'O Desejado', price: 5000 } } }];
    await render('/product/b7');
    await espera(300);
    expect($('[data-publicidade-flutuante]')).toBeNull();
    expect($('[data-publicidade-lateral="esquerda"]')).toBeNull();
    await render('/product/b8');
    await espera(300);
    expect($('[data-publicidade-lateral="esquerda"]')).not.toBeNull();
  });

  it('as laterais não repetem o anúncio que já está na página', async () => {
    lista = [ad('a', ['lateral', 'coluna']), ad('b', ['lateral'])];
    await act(async () => root.render(
      <MemoryRouter initialEntries={['/faq']}><EspacoAnuncio posicao="coluna" /><PublicidadeGlobal pathname="/faq" esperaMs={150} /></MemoryRouter>,
    ));
    await espera(0);
    expect($('[data-espaco-anuncio="coluna"]').textContent).toContain('Campanha a');
    expect($('[data-publicidade-lateral="esquerda"]').textContent).toContain('Campanha b');
    expect($('[data-publicidade-lateral="direita"]')).toBeNull();
  });

  it('um espaço sem anúncio da equipa: uma sugestão da livraria, se estiverem ligadas e o espaço as aceitar', async () => {
    lista = [];
    const espacos = <><EspacoAnuncio posicao="coluna" /><EspacoAnuncio posicao="loja-topo" /></>;
    await act(async () => root.render(<MemoryRouter initialEntries={['/lojas']}>{espacos}</MemoryRouter>));
    expect($('[data-espaco-anuncio="coluna"]').hasAttribute('data-automatico')).toBe(true);
    // a página das lojas não se sugere a si própria, e os espaços antigos ficam vazios
    expect($('a[href="/lojas"]')).toBeNull();
    expect($('[data-espaco-anuncio="loja-topo"]')).toBeNull();
    act(() => root.unmount());
    root = createRoot(host);
    settings = { ads_suggestions: false };
    await act(async () => root.render(<MemoryRouter initialEntries={['/lojas']}>{espacos}</MemoryRouter>));
    expect($('[data-espaco-anuncio]')).toBeNull();
  });

  it('nas páginas sem publicidade, nada', async () => {
    lista = [ad('a', ['lateral', 'flutuante'])];
    await render('/checkout');
    await espera(300);
    expect(host.innerHTML).toBe('');
  });
});
