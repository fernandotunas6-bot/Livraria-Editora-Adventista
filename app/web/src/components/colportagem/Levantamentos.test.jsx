// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// O relatório de levantamentos na área do colportor e no painel.

const chamadas = vi.hoisted(() => ({ load: [], sinais: [], proprios: [] }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'conta-1' } }) }));
vi.mock('@/lib/realtimeSignals', () => ({
  accountTopic: (id) => `conta:${id}`,
  subscribeSignal: (topic, ev, fn) => { chamadas.sinais.push({ topic, ev, fn }); return () => {}; },
}));
vi.mock('@/lib/colporteurLevantamentos', async (orig) => {
  const real = await orig();
  return {
    ...real,
    loadLevantamentos: vi.fn(async (args) => {
      chamadas.load.push(args);
      return {
        colportor: { code: 'CPT-0001', name: 'Ana Colportora', store: 'Huambo' },
        periodo: { desde: args.desde, ate: args.ate },
        totais: { levantados: 15, vendidos: 3, devolvidos: 2, em_mao: 10, valor_em_mao: 44000, encomendas: 1 },
        livros: [{ book_id: 'b1', book_code: 'LIV-1', title: 'O Grande Conflito', levantados: 10, vendidos: 3, devolvidos: 0, comprados: 0, em_mao: 7, valor_em_mao: 35000 }],
        guias: [{ id: 'g1', number: 'GUI-000001', kind: 'entrega', created: '2026-12-02T10:00:00Z', store: 'Huambo', qtd: 15, amount: 65000 }],
        dinheiro: { entregue: 10500, comissoes: 4500, saldo_inicio: 0, saldo_fim: 44000, levantado_valor: 65000, devolvido_valor: 6000, movimentos: [] },
        encomendas: [{ delivery_id: 'd1', order_number: 'LEA-77', picked_up_at: '2026-12-06T09:00:00Z', store: 'Huambo', status: 'delivered', fee: 1500 }],
      };
    }),
  };
});

vi.mock('@/lib/livrosProprios', () => ({
  carregarLivrosProprios: vi.fn(async (id) => {
    chamadas.proprios.push(id);
    if (id === 'sem-migracao') throw new Error('migração por aplicar');
    return {
      livros: [{ book_id: 'b2', title: 'Vida de Jesus', book_code: 'LIV-2', comprados: 10, vendidos: 4, por_validar: 1, em_mao: 5, a_mais: 0, unit_price: 3000, custo_medio: 2100 }],
      totais: { titulos: 1, comprados: 10, vendidos: 4, por_validar: 1, em_mao: 5, valor_em_mao: 15000, vendido_valor: 12000, ganho: 3600, gasto: 21000, compras: 1 },
      compras: [{ id: 'g9', number: 'GUI-000009', created: '2026-12-01T10:00:00Z', qtd: 10, amount: 21000, discount_value: 9000, store: 'Huambo' }],
    };
  }),
}));

const { default: Levantamentos } = await import('./Levantamentos');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let host;
async function render(el) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(el); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return host;
}
beforeEach(() => { chamadas.load = []; chamadas.sinais = []; chamadas.proprios = []; });
afterEach(() => { act(() => root?.unmount()); host?.remove(); });

describe('Levantamentos', () => {
  it('mostra os números, os livros, as guias e as encomendas levantadas', async () => {
    const el = await render(<Levantamentos titulo="Os meus levantamentos" />);
    expect(el.querySelector('[data-kpi="levantados"]').textContent).toContain('15 livros');
    expect(el.querySelector('[data-kpi="em-mao"]').textContent).toContain('10 livros');
    expect(el.querySelector('[data-kpi="saldo"]').textContent).toContain('Deve à Livraria');
    expect(el.textContent).toContain('O Grande Conflito');
    expect(el.textContent).toContain('GUI-000001');
    expect(el.textContent).toContain('LEA-77');
    expect(el.textContent).toContain('Sem movimentos na conta neste período.');
  });

  it('o colportor da conta: escuta os avisos e recarrega quando chega uma guia', async () => {
    await render(<Levantamentos />);
    expect(chamadas.load[0].colporteurId).toBeNull();
    expect(chamadas.sinais.map((s) => [s.topic, s.ev])).toEqual([['conta:conta-1', 'avisos']]);
    await act(async () => { chamadas.sinais[0].fn(); await new Promise((r) => setTimeout(r, 0)); });
    expect(chamadas.load).toHaveLength(2);
  });

  it('no painel, o colportor escolhido, e mudar de período pede outra vez', async () => {
    const el = await render(<Levantamentos colporteurId="c-9" />);
    expect(chamadas.load[0].colporteurId).toBe('c-9');
    expect(chamadas.sinais).toHaveLength(0);
    const ano = [...el.querySelectorAll('[role="radio"]')].find((b) => b.textContent === 'Este ano');
    await act(async () => { ano.click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(chamadas.load.at(-1).desde).toMatch(/-01-01$/);
  });

  it('mostra os livros próprios à parte, com o que tem em mão, o vendido e as compras', async () => {
    const el = await render(<Levantamentos colporteurId="c-9" />);
    expect(chamadas.proprios).toEqual(['c-9']);
    const sec = el.querySelector('[data-levantamentos-proprios]');
    expect(sec.textContent).toContain('Livros próprios');
    expect(sec.querySelector('[data-proprios="em-mao"]').textContent).toContain('5 livros');
    expect(sec.querySelector('[data-proprios="vendidos"]').textContent).toContain('1 por validar');
    expect(sec.querySelector('[data-livro-proprio="b2"]').textContent).toContain('Vida de Jesus');
    expect(sec.textContent).toContain('GUI-000009');
  });

  it('sem a migração dos livros próprios, o resto aparece na mesma', async () => {
    const el = await render(<Levantamentos colporteurId="sem-migracao" />);
    expect(el.querySelector('[data-levantamentos-proprios]')).toBeNull();
    expect(el.textContent).toContain('O Grande Conflito');
  });
});
