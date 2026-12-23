// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { LazyMotion, domAnimation } from 'framer-motion';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const addToCart = vi.fn(async () => {});
let livros = [];
vi.mock('@/api/EcommerceApi', async (original) => ({ ...(await original()), getFeaturedProducts: async () => ({ products: livros }) }));
vi.mock('@/hooks/useCart', () => ({ useCart: () => ({ addToCart }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/QuickViewModal', () => ({ default: () => null }));

const { default: DestaquesSemana } = await import('./DestaquesSemana');

const livro = (n, extra = {}) => ({
  id: `l${n}`, title: `Livro ${n}`, subtitle: `Autor ${n}`, book_code: `LIV-00${n}`, image: '/c.jpg', purchasable: true, featured: true,
  description: '<p>Um   resumo.</p>', type: { value: 'Fé & Doutrina' },
  variants: [{ id: `l${n}-default`, inventory_quantity: 5, price_in_cents: 150000, price_formatted: 'Kz 1 500', sale_price_in_cents: null, sale_price_formatted: null }],
  ...extra,
});

const matchMediaDeAntes = window.matchMedia;
let host;
let root;
const ecra = (largo) => {
  window.matchMedia = (q) => ({ matches: largo && /min-width: 1024px/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
};
const abrir = async () => {
  await act(async () => root.render(
    <MemoryRouter><LazyMotion features={domAnimation}><DestaquesSemana /></LazyMotion></MemoryRouter>,
  ));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
beforeEach(() => {
  livros = [livro(1), livro(2), livro(3)];
  addToCart.mockClear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); window.matchMedia = matchMediaDeAntes; });

const titulos = () => [...host.querySelectorAll('article h3')].map((h) => h.textContent);
const botao = (nome) => [...host.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === nome || b.textContent.trim() === nome);

describe('Destaques da semana', () => {
  it('dois livros por vista no computador, um no telemóvel', async () => {
    ecra(true);
    await abrir();
    expect(titulos()).toHaveLength(2);
    expect(host.textContent).toContain('1 / 2');
    act(() => root.unmount());
    root = createRoot(host);
    ecra(false);
    await abrir();
    expect(titulos()).toHaveLength(1);
    expect(host.textContent).toContain('1 / 3');
  });

  it('as setas mudam de vista, e a nova aparece logo', async () => {
    ecra(false);
    await abrir();
    const [antes] = titulos();
    await act(async () => botao('Destaque seguinte').click());
    expect(titulos().some((t) => t !== antes)).toBe(true);
    expect(host.textContent).toContain('2 / 3');
  });

  it('com uma vista só, não há setas nem contagem', async () => {
    livros = [livro(1)];
    ecra(true);
    await abrir();
    expect(botao('Destaque seguinte')).toBeUndefined();
    expect(host.textContent).not.toMatch(/1 \/ 1/);
  });

  it('cada livro tem o preço, comprar e a ligação para a página dele', async () => {
    livros = [livro(1)];
    ecra(false);
    await abrir();
    expect(host.textContent).toContain('Kz 1 500');
    expect(host.textContent).toContain('Um resumo.');
    expect(host.querySelector('article a[href="/product/l1"]').textContent).toBe('Ver o livro');
    await act(async () => botao('Comprar').click());
    expect(addToCart).toHaveBeenCalledTimes(1);
  });

  it('sem destaques, não ocupa lugar', async () => {
    livros = [];
    await abrir();
    expect(host.innerHTML).toBe('');
  });
});
