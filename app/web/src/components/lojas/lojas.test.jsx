// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// O que as páginas das lojas e do contacto dizem de cada loja: aberta ou fechada, os livros que lá estão e os contactos.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let marcas = [];
let quantidades = [];
const LIVROS = [
  { id: 'a', title: 'Caminho a Cristo', author: 'Ellen G. White', image: '/images/capas/a.webp', variants: [{ price_in_cents: 300000, price_formatted: 'Kz 3 000' }] },
  { id: 'b', title: 'O Grande Conflito', author: 'Ellen G. White', image: '/images/capas/b.webp', variants: [{ price_in_cents: 500000, price_formatted: 'Kz 5 000' }] },
  { id: 'c', title: 'Saúde e Lar', author: 'Outro Autor', image: '/images/capas/c.webp', variants: [{ price_in_cents: 700000, price_formatted: 'Kz 7 000' }] },
];
vi.mock('@/api/EcommerceApi', () => ({ getProducts: async () => ({ products: LIVROS }) }));
vi.mock('@/lib/storeStock', async (original) => ({ ...(await original()), livrosDaLoja: async () => marcas, quantidadesDosProdutos: async () => quantidades }));
let lojas = [];
vi.mock('@/api/PlatformApi', () => ({ getPhysicalStores: async () => { if (lojas instanceof Error) throw lojas; return lojas; } }));

const { default: EstadoDaLoja } = await import('./EstadoDaLoja');
const { default: LivrosDaLoja } = await import('./LivrosDaLoja');
const { default: LojasParaContacto } = await import('./LojasParaContacto');

const HUAMBO = { id: 'hua', name: 'Livraria Adventista — Huambo', province: 'Huambo', address: 'Rua Teixeira da Silva', phone: '923428459', whatsapp: '923428459', hours: 'Seg–Qui 8h–17h30 · Sex, Dom e feriados 8h–13h', latitude: -12.77, longitude: 15.76 };

let host;
let root;
beforeEach(() => {
  marcas = [];
  quantidades = [];
  lojas = [];
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});
const espera = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const render = async (ui) => {
  await act(async () => root.render(<MemoryRouter>{ui}</MemoryRouter>));
  await espera();
  await espera();
};
async function escrever(el, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => { setter.call(el, valor); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await espera();
}

describe('o estado da loja', () => {
  it('diz se está aberta à hora de Angola; sem um horário que se perceba, nada', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-22T10:00:00+01:00'));
    await render(<EstadoDaLoja horario={HUAMBO.hours} />);
    expect(host.textContent).toBe('Aberta agora· fecha às 17h30');
    await render(<EstadoDaLoja horario="Por marcação" />);
    expect(host.textContent).toBe('');
  });
});

describe('os livros desta loja', () => {
  it('sem marcas, não diz nada: «por marcar» não é «não temos»', async () => {
    await render(<LivrosDaLoja loja={HUAMBO} />);
    expect(host.innerHTML).toBe('');
  });

  it('só os que a loja confirmou, com a quantidade quando se sabe; um com zero sai', async () => {
    marcas = ['a', 'b'];
    quantidades = [{ store_id: 'hua', book_id: 'a', quantidade: 3 }, { store_id: 'hua', book_id: 'b', quantidade: 0 }];
    await render(<LivrosDaLoja loja={HUAMBO} />);
    await espera();
    expect(host.querySelector('a[href="/product/a"]').textContent).toContain('na loja');
    expect(host.querySelector('a[href="/product/b"]')).toBeNull();
    expect(host.querySelector('a[href="/product/c"]')).toBeNull();
  });

  it('procura-se pelo título ou pelo autor; o que não está leva ao catálogo', async () => {
    marcas = ['a', 'b', 'c'];
    await render(<LivrosDaLoja loja={HUAMBO} />);
    await escrever(host.querySelector('input'), 'grande conflito');
    expect([...host.querySelectorAll('a[href^="/product/"]')].map((x) => x.getAttribute('href'))).toEqual(['/product/b']);
    await escrever(host.querySelector('input'), 'apocalipse');
    expect(host.querySelector('a[href^="/product/"]')).toBeNull();
    expect(host.querySelector('a[href="/shop?search=apocalipse"]')).not.toBeNull();
  });
});

describe('as lojas na página do contacto', () => {
  it('cada loja com o horário e os contactos que tem; sem telefone, não se inventa', async () => {
    lojas = [HUAMBO, { id: 'cat', name: 'Livraria Adventista — Catumbela', province: 'Benguela', address: 'Teixeira da Silva', phone: '', whatsapp: '', hours: 'Seg–Sex 9h–18h' }];
    await render(<LojasParaContacto />);
    const [hua, cat] = host.querySelectorAll('li');
    expect(hua.querySelector('a[href="tel:+244923428459"]')).not.toBeNull();
    expect(hua.querySelector('a[href^="https://wa.me/244923428459"]')).not.toBeNull();
    expect(cat.querySelector('a[href^="tel:"]')).toBeNull();
    expect(cat.querySelector('a[href*="wa.me"]')).toBeNull();
    expect(cat.textContent).toContain('9h');
  });

  it('sem rede, a página fica sem a secção', async () => {
    lojas = new Error('sem rede');
    await render(<LojasParaContacto />);
    expect(host.innerHTML).toBe('');
  });
});
