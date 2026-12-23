// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contextoDaLoja } from '@/lib/informacaoDaLoja';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const settings = { shipping_standard_cost: 1500, free_shipping_threshold: 20000 };
const ctx = contextoDaLoja(settings, [{ name: 'Livraria Adventista — Huambo' }], [{ code: 'cod', name: 'Pagamento na Entrega', instructions: 'Pague em dinheiro.' }]);
vi.mock('@/components/Header.jsx', () => ({ default: () => null }));
vi.mock('@/components/Footer.jsx', () => ({ default: () => null }));
vi.mock('@/components/ShoppingCart.jsx', () => ({ default: () => null }));
vi.mock('@/components/PageBannerSlider', () => ({ default: ({ children, title }) => <div>{title}{children}</div> }));
vi.mock('@/hooks/useSiteSettings', () => ({ useSiteSettings: () => ({ settings }) }));
vi.mock('@/hooks/useContextoDaLoja', () => ({ useContextoDaLoja: () => ctx }));

const { default: ShippingReturnsPage } = await import('./ShippingReturnsPage');

let host;
let root;
beforeEach(async () => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<MemoryRouter initialEntries={['/shipping-returns']}><ShippingReturnsPage /></MemoryRouter>));
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe('página Políticas de venda', () => {
  it('abre com o essencial em quatro respostas', () => {
    const itens = [...host.querySelectorAll('dl > div')];
    expect(itens.map((d) => d.querySelector('dt').textContent.trim())).toEqual(['Portes', 'Chega em', 'Paga', 'Devolve em']);
    expect(itens[3].textContent).toContain('30 dias');
  });

  it('a entrega é uma tabela com cabeçalhos, e a devolução são passos numerados', () => {
    const tabela = host.querySelector('#entrega table');
    expect([...tabela.querySelectorAll('thead th')].map((t) => t.textContent)).toEqual(['Como recebe', 'Custo', 'Prazo']);
    expect(tabela.querySelectorAll('tbody th[scope="row"]')).toHaveLength(4);
    expect(host.querySelectorAll('#devolver ol > li')).toHaveLength(3);
  });

  it('os sítios para onde o resto do site aponta existem', () => {
    for (const id of ['entrega', 'pagamento', 'devolver']) expect(host.querySelector(`#${id}`), id).not.toBeNull();
    expect(host.querySelector('a[href="/termos"]')).not.toBeNull();
  });
});
