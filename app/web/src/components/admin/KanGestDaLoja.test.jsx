// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const criar = vi.fn();
vi.mock('@/api/PlatformApi', () => ({
  kangestPostoCriar: (...a) => criar(...a),
  kangestPostoCodigo: vi.fn(), kangestPostoConfigurar: vi.fn(), kangestPostoRevogar: vi.fn(), kangestPostos: vi.fn(),
  kangestSessaoTerminar: vi.fn(), kangestPostoLivro: vi.fn(), kangestPostoConfiguracoes: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const { default: KanGestDaLoja, nomeDoPostoNovo } = await import('./KanGestDaLoja');

let root;
let host;
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  criar.mockReset();
});

const LOJA = { id: 'hua', name: 'Livraria Adventista — Huambo' };

describe('o KanGest de cada loja, no cartão dela', () => {
  it('o nome do posto novo: o da loja, e o número a seguir', () => {
    expect(nomeDoPostoNovo(LOJA, [])).toBe('Livraria Adventista — Huambo');
    expect(nomeDoPostoNovo(LOJA, [{ id: 1 }])).toBe('Livraria Adventista — Huambo 2');
  });

  it('mostra os postos da loja e cria outro, com o código para ligar', async () => {
    criar.mockResolvedValue({ id: 'n', codigo: 'ABCD-EFGH', endereco: 'https://x/functions/v1/app', expira_em: new Date(Date.now() + 600000).toISOString() });
    const mudou = vi.fn();
    const postos = [
      { id: 'p1', nome: 'Huambo 1', store_id: 'hua', estado: 'activo', serie_prefixo: 'HUA', ultima_sinc: null },
      { id: 'p2', nome: 'Velho', store_id: 'hua', estado: 'revogado', serie_prefixo: 'HUA2' },
      { id: 'p3', nome: 'Lubango', store_id: 'hui', estado: 'activo', serie_prefixo: 'HUI' },
    ];
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root.render(<KanGestDaLoja loja={LOJA} postos={postos} onMudou={mudou} />));
    expect(host.textContent).toContain('Huambo 1');
    expect(host.textContent).toContain('séries HUA');
    expect(host.textContent).not.toContain('Lubango');
    expect(host.textContent).not.toContain('Velho');
    await act(async () => host.querySelector('button').click());
    await flush();
    expect(criar).toHaveBeenCalledWith({ nome: 'Livraria Adventista — Huambo 2', store_id: 'hua' });
    expect(host.textContent).toContain('ABCD-EFGH');
    expect(mudou).toHaveBeenCalled();
  });
});
