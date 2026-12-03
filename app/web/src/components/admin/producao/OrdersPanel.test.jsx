// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 30000 });
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const api = vi.hoisted(() => ({ completeOrder: vi.fn(async () => ({ code: 'PRD-001', received: 300, stock: null, kangest: true, loja: 'Livraria Adventista — Huambo' })) }));
vi.mock('@/lib/productionApi', async (importOriginal) => ({ ...(await importOriginal()), ...api }));

const { default: OrdersPanel } = await import('./OrdersPanel');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let host;
async function mount(node) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(node));
  return host;
}
afterEach(() => { act(() => root?.unmount()); host?.remove(); document.body.innerHTML = ''; vi.clearAllMocks(); });

const ORDEM = { id: 'o1', code: 'PRD-001', title: 'Lição 1.º trimestre', kind: 'reimpressao', quantity: 300, status: 'em_curso', book_id: 'b1', supplier_id: null, notes: '' };
const dados = (book) => ({
  orders: [ORDEM],
  stages: [{ id: 's1', order_id: 'o1', name: 'Impressão', position: 1, status: 'concluida' }],
  costs: [], suppliers: [], payments: [], staff: [],
  books: [book],
  stores: [{ id: 'hua', name: 'Livraria Adventista — Huambo', active: true }, { id: 'bie', name: 'Livraria Adventista — Bié', active: false }],
});
// run como o do separador: corre e devolve a mensagem
const run = (fn) => fn();
const clicar = (texto) => act(async () => [...document.body.querySelectorAll('button')].find((b) => b.textContent.includes(texto)).click());

describe('OrdersPanel: concluir uma ordem', () => {
  it('um produto do KanGest pede a loja que recebe (só as activas) e conclui com ela', async () => {
    await mount(<OrdersPanel data={dados({ id: 'b1', title: 'Lição da Escola Sabatina', stock: 40, kigest_ref: 'LES-2027-1' })} canEdit run={run} today="2026-12-03" />);
    await clicar('Lição 1.º trimestre');
    await clicar('Concluir e pôr no stock');
    expect(document.body.textContent).toContain('é o do KanGest das lojas (referência LES-2027-1)');
    const botao = [...document.body.querySelectorAll('button')].find((b) => b.textContent.includes('Concluir e avisar a loja'));
    expect(botao.disabled).toBe(true);
    const loja = document.body.querySelector('select[aria-label="Loja que recebe a tiragem"]');
    expect([...loja.options].map((o) => o.textContent)).toEqual(['— escolher a loja —', 'Livraria Adventista — Huambo']);
    await act(async () => { loja.value = 'hua'; loja.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(botao.disabled).toBe(false);
    await act(async () => botao.click());
    expect(api.completeOrder).toHaveBeenCalledWith('o1', '300', 'hua');
  });

  it('um produto sem KanGest conclui como antes, sem pedir loja', async () => {
    api.completeOrder.mockResolvedValueOnce({ code: 'PRD-001', received: 300, stock: 310, kangest: false });
    await mount(<OrdersPanel data={dados({ id: 'b1', title: 'Hinário', stock: 10, kigest_ref: '' })} canEdit run={run} today="2026-12-03" />);
    await clicar('Lição 1.º trimestre');
    await clicar('Concluir e pôr no stock');
    expect(document.body.querySelector('select[aria-label="Loja que recebe a tiragem"]')).toBeNull();
    expect(document.body.textContent).toContain('Entram no stock de Hinário');
    const botao = [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Concluir');
    await act(async () => botao.click());
    expect(api.completeOrder).toHaveBeenCalledWith('o1', '300', null);
  });
});
