// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const api = vi.hoisted(() => ({ recordPayment: vi.fn(async () => {}), ledgerAdjust: vi.fn(async () => {}), assignOrderToColporteur: vi.fn(async () => {}) }));
vi.mock('@/lib/colporteurApi', async (importOriginal) => ({ ...(await importOriginal()), ...api }));

const { AccountsPanel } = await import('./AccountsPanel');

let root;
let host;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const campo = (dica) => document.querySelector(`input[placeholder="${dica}"]`);
const escrever = async (el, valor) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => { setter.call(el, valor); el.dispatchEvent(new Event('input', { bubbles: true })); });
};

it('o valor escrito para um colportor não fica na conta de outro', async () => {
  const data = { colporteurs: [
    { id: 'a', code: 'CPT-0001', full_name: 'Ana Paula', status: 'activo' },
    { id: 'b', code: 'CPT-0002', full_name: 'Bento Sapalo', status: 'activo' },
  ] };
  const ops = { overview: [], ledger: [] };
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<AccountsPanel data={data} ops={ops} run={(fn) => fn()} />));
  const abrir = async (nome) => { await act(async () => [...host.querySelectorAll('tr')].find((t) => t.textContent.includes(nome)).click()); };
  await abrir('Ana Paula');
  await escrever(campo('Valor (Kz)'), '25000');
  await escrever(campo('Referência'), 'Talão 81');
  await escrever(campo('± Kz'), '-500');
  await escrever(campo('N.º da encomenda'), 'LA-0031');
  await act(async () => (botao('Close') || botao('Fechar') || document.querySelector('[role="dialog"] button:last-of-type')).click());
  await abrir('Bento Sapalo');
  expect(document.body.textContent).toContain('Conta de Bento Sapalo');
  expect(['Valor (Kz)', 'Referência', '± Kz', 'N.º da encomenda'].map((d) => campo(d).value)).toEqual(['', '', '', '']);
  expect(botao('Registar').disabled).toBe(true);
});
