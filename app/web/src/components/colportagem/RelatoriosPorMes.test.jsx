// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RelatoriosPorMes from './RelatoriosPorMes';

// Os relatórios do colportor por mês, com a consignação e os livros próprios à parte.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let host;
async function render(el) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(el); });
  return host;
}
afterEach(() => { act(() => root?.unmount()); host?.remove(); });

const REPORTS = [
  {
    id: 'r1', week_start: '2026-12-07', status: 'validado', hours: 20, visits: 30, bible_studies: 2, baptisms: 0, commission_value: 6300,
    sales: [{ book_id: 'b1', qty: 3, source: 'consignacao', unit_price: 5000 }, { book_id: 'b2', qty: 2, source: 'proprio', unit_price: 3000 }],
  },
  { id: 'r2', week_start: '2026-12-14', status: 'enviado', hours: 10, visits: 12, sales: [{ book_id: 'b2', qty: 1, source: 'proprio' }] },
  { id: 'r3', week_start: '2026-11-02', status: 'validado', hours: 8, visits: 5, commission_value: 1500, sales: [] },
];

describe('RelatoriosPorMes', () => {
  it('agrupa por mês, do mais recente, com as vendas separadas', async () => {
    const el = await render(<RelatoriosPorMes reports={REPORTS} />);
    const meses = [...el.querySelectorAll('[data-mes]')];
    expect(meses.map((m) => m.dataset.mes)).toEqual(['2026-12', '2026-11']);
    expect(meses[0].open).toBe(true);
    expect(meses[1].open).toBe(false);
    expect(meses[0].textContent).toContain('Dezembro de 2026');
    expect(meses[0].textContent).toContain('1 por validar');
    expect(meses[0].querySelector('[data-vendas-consignacao]').textContent).toContain('3 livros');
    expect(meses[0].querySelector('[data-vendas-proprios]').textContent).toContain('3 livros');
    expect(meses[0].querySelector('[data-comissao-do-mes]').textContent).toContain('6');
    expect([...meses[0].querySelectorAll('[data-semana]')].map((b) => b.dataset.semana)).toEqual(['2026-12-14', '2026-12-07']);
  });

  it('tocar numa semana abre-a', async () => {
    const onAbrir = vi.fn();
    const el = await render(<RelatoriosPorMes reports={REPORTS} onAbrir={onAbrir} />);
    await act(async () => { el.querySelector('[data-semana="2026-12-07"]').click(); });
    expect(onAbrir).toHaveBeenCalledWith('2026-12-07');
  });

  it('sem relatórios, diz que ainda não enviou', async () => {
    const el = await render(<RelatoriosPorMes reports={[]} />);
    expect(el.textContent).toContain('Ainda não enviou relatórios.');
  });

  it('«O mês em PDF» entrega o mês escolhido', async () => {
    const onAbrirPapel = vi.fn();
    const el = await render(<RelatoriosPorMes reports={REPORTS} onAbrirPapel={onAbrirPapel} />);
    await act(async () => { el.querySelector('[data-papel-do-mes="2026-11"]').click(); });
    expect(onAbrirPapel).toHaveBeenCalledTimes(1);
    expect(onAbrirPapel.mock.calls[0][0]).toMatchObject({ mes: '2026-11', nome: 'Novembro de 2026' });
  });

  it('sem onAbrirPapel não há botão', async () => {
    const el = await render(<RelatoriosPorMes reports={REPORTS} />);
    expect(el.querySelector('[data-papel-do-mes]')).toBeNull();
  });
});
