// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let resolver;
let fichas = () => Promise.resolve(null);
vi.mock('@/api/EcommerceApi', () => ({
  getProducts: () => new Promise((r) => { resolver = r; }),
  getProduct: (id) => fichas(id),
}));
vi.mock('@/components/home/ProductRail', () => ({ default: ({ title, onQuickView }) => <section data-prateleira={title}><button type="button" onClick={() => onQuickView?.({ id: title, title })}>ver</button></section> }));
vi.mock('@/components/QuickViewModal', () => ({ default: ({ product, open }) => (open ? <div data-vista>{product?.title}</div> : null) }));
vi.mock('@/lib/catalogCategories', () => ({
  buildShowcaseCategories: () => [
    { id: 'biblias', title: 'Bíblias', books: [{ id: 'b' }] },
    { id: 'saude', title: 'Saúde', books: [{ id: 's' }] },
    { id: 'infantil', title: 'Infantil', books: [{ id: 'i' }] },
  ],
  categoryShopLink: () => '/shop',
}));

const { default: CatalogShowcase, PRATELEIRAS_GUARDADAS, prateleirasEsperadas } = await import('./CatalogShowcase');

let host;
let root;
beforeEach(() => {
  localStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const filasFalsas = () => host.querySelectorAll('[aria-busy="true"] .divide-y > div').length;

describe('a montra da página inicial não salta quando os livros chegam', () => {
  it('na primeira visita, o esqueleto tem 6 filas, com o título e os temas', async () => {
    await act(async () => root.render(<CatalogShowcase />));
    expect(filasFalsas()).toBe(6);
    expect(host.querySelector('[aria-busy="true"] .container-custom .rounded-full')).toBeTruthy();
  });

  it('guarda quantas prateleiras houve, e a visita seguinte espera por essas', async () => {
    await act(async () => root.render(<CatalogShowcase />));
    await act(async () => resolver({ products: [{ id: 'x', title: 'X', created: '2026-11-01' }] }));
    await act(async () => {});
    // as novidades e os três temas
    expect(host.querySelectorAll('[data-prateleira]').length).toBe(4);
    expect(localStorage.getItem(PRATELEIRAS_GUARDADAS)).toBe('4');
    await act(async () => root.unmount());
    root = createRoot(host);
    await act(async () => root.render(<CatalogShowcase />));
    expect(filasFalsas()).toBe(4);
  });

  it('um valor estranho guardado volta ao de omissão', () => {
    const guardado = (v) => ({ getItem: () => v });
    expect(prateleirasEsperadas(guardado('9'))).toBe(9);
    expect(prateleirasEsperadas(guardado('0'))).toBe(6);
    expect(prateleirasEsperadas(guardado('40'))).toBe(6);
    expect(prateleirasEsperadas(guardado('abc'))).toBe(6);
    expect(prateleirasEsperadas({ getItem: () => { throw new Error('bloqueado'); } })).toBe(6);
  });
});

describe('a vista rápida', () => {
  it('com a rede lenta, abrir outro livro nunca mostra (nem põe no carrinho) o anterior', async () => {
    const largar = {};
    fichas = (id) => new Promise((r) => { largar[id] = () => r({ id, title: `Ficha de ${id}` }); });
    await act(async () => root.render(<CatalogShowcase />));
    await act(async () => resolver({ products: [{ id: 'x', title: 'X', created: '2026-11-01' }] }));
    await act(async () => {});
    const ver = async (t) => { await act(async () => host.querySelector(`[data-prateleira="${t}"] button`).click()); };
    await ver('Bíblias');
    await ver('Saúde');
    await act(async () => largar['Saúde']());
    await act(async () => largar['Bíblias']());
    expect(document.querySelector('[data-vista]').textContent).toBe('Ficha de Saúde');
    fichas = () => Promise.resolve(null);
  });
});
