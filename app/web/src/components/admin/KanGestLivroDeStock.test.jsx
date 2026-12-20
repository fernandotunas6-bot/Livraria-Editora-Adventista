// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const rpc = vi.fn();
vi.mock('@/lib/supabaseClient', () => ({ supabase: { rpc: (...a) => rpc(...a) } }));

const { default: KanGestLivroDeStock, conclusaoDaConferencia } = await import('./KanGestLivroDeStock');

const HUAMBO = { store_id: 'h', loja: 'Livraria Adventista — Huambo', referencias: 409, iguais: 409, diferentes: 0, so_no_livro: 0, so_nas_fotografias: 0, soma_livro: 364801, soma_fotografias: 364801, reservas_do_site: 0 };

let host;
let root;
beforeEach(() => {
  rpc.mockReset();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});
const montar = async () => {
  await act(async () => root.render(<KanGestLivroDeStock />));
  await act(async () => {});
};

describe('a conclusão da conferência', () => {
  it('bate certo quando nenhuma referência difere nem está só num lado', () => {
    expect(conclusaoDaConferencia([HUAMBO])).toEqual({ ok: true, texto: 'O livro bate certo com o posto na única loja com o KanGest (Livraria Adventista — Huambo).' });
    expect(conclusaoDaConferencia([HUAMBO, { ...HUAMBO, store_id: 'l', loja: 'Lubango' }]).texto).toBe('O livro bate certo com os postos nas 2 lojas com o KanGest.');
  });

  it('diz quantas referências faltam e onde', () => {
    const c = conclusaoDaConferencia([HUAMBO, { ...HUAMBO, loja: 'Lubango', diferentes: 2, so_no_livro: 1 }]);
    expect(c.ok).toBe(false);
    expect(c.texto).toBe('Ainda não bate certo: 3 referências por acertar em Lubango.');
  });

  it('sem lojas, ainda não há o que conferir', () => {
    expect(conclusaoDaConferencia([]).ok).toBe(false);
  });
});

describe('o cartão do livro de stock', () => {
  it('mostra a fonte, a conclusão e a tabela', async () => {
    rpc.mockImplementation(async (fn) => (fn === 'stock_livro_fonte_actual' ? { data: 'fotografias', error: null } : { data: [HUAMBO], error: null }));
    await montar();
    expect(host.textContent).toContain('O stock à venda sai hoje das fotografias');
    expect(host.textContent).toContain('O livro bate certo com o posto na única loja');
    expect(host.querySelector('tbody th').textContent).toBe('Livraria Adventista — Huambo');
    expect(host.querySelector('tbody').textContent).toContain('364');
  });

  it('com o livro ligado, diz que é ele a fonte', async () => {
    rpc.mockImplementation(async (fn) => (fn === 'stock_livro_fonte_actual' ? { data: 'livro', error: null } : { data: [HUAMBO], error: null }));
    await montar();
    expect(host.textContent).toContain('saem do livro único de stock');
  });

  it('sem a migração (ou sem permissão), não aparece', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    await montar();
    expect(host.textContent).toBe('');
  });
});
