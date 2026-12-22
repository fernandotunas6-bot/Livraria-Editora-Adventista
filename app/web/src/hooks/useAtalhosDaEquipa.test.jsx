// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const conta = vi.hoisted(() => ({ actual: {}, pedidos: 0 }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => conta.actual }));
vi.mock('@/lib/atalhosDaEquipa', async (original) => { conta.pedidos += 1; return original(); });
const { useAtalhosDaEquipa } = await import('./useAtalhosDaEquipa');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let caixa; let raiz;
beforeEach(() => { caixa = document.createElement('div'); raiz = createRoot(caixa); });
afterEach(() => { act(() => raiz.unmount()); });
const Lista = ({ limite }) => <>{useAtalhosDaEquipa(limite).map((a) => a.id).join(',')}</>;
const ver = async (x) => { await act(async () => { raiz.render(x); }); await act(async () => { await vi.dynamicImportSettled(); }); return caixa.textContent; };

it('um cliente não carrega a lista do painel', async () => {
  conta.actual = { canAccessAdmin: false, isAdmin: false, hasPermission: () => false };
  expect(await ver(<Lista />)).toBe('');
  expect(conta.pedidos).toBe(0);
});

it('a equipa vê os atalhos que pode abrir, pela ordem de uso', async () => {
  conta.actual = { canAccessAdmin: true, isAdmin: true, hasPermission: () => true };
  expect(await ver(<Lista limite={3} />)).toBe('orders,books,support');
  expect(conta.pedidos).toBe(1);
});
