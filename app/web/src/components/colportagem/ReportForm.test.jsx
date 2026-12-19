// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import ReportForm, { EMPTY_REPORT } from './ReportForm';

// O relatório semanal: os livros próprios que comprou entram com − e +, e passar do que tem só avisa.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let host;
let ultimo;
function Com({ ownBooks, inicial = EMPTY_REPORT }) {
  const [v, setV] = useState({ ...inicial, week_start: '2026-12-07' });
  ultimo = v;
  return <ReportForm value={v} onChange={setV} ownBooks={ownBooks} books={[{ id: 'b9', title: 'Outro livro', book_code: 'LIV-9', price: 1000 }]} weeks={['2026-12-07']} />;
}
async function render(el) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(el); });
  return host;
}
const clicar = async (el) => { await act(async () => { el.click(); }); };
afterEach(() => { act(() => root?.unmount()); host?.remove(); });

const PROPRIOS = [{ book_id: 'b2', title: 'Vida de Jesus', book_code: 'LIV-2', unit_price: 3000, disponivel: 2 }];

describe('ReportForm: livros próprios', () => {
  it('mostra os que comprou com quantos tem, e − e + mudam a venda', async () => {
    const el = await render(<Com ownBooks={PROPRIOS} />);
    const linha = el.querySelector('[data-proprio="b2"]');
    expect(linha.textContent).toContain('Vida de Jesus');
    expect(linha.textContent).toContain('tem 2');
    const mais = linha.querySelector('[aria-label="Mais Vida de Jesus (próprio)"]');
    await clicar(mais);
    await clicar(mais);
    expect(ultimo.sales).toEqual([{ book_id: 'b2', qty: 2, source: 'proprio' }]);
    expect(el.querySelector('[data-testid="qty-proprio-b2"]').textContent).toBe('2');
    expect(el.querySelector('[data-valor-proprios]').textContent).toContain('6');
    expect(el.querySelector('[data-passa-do-que-tem]')).toBeNull();
    await clicar(linha.querySelector('[aria-label="Menos Vida de Jesus (próprio)"]'));
    expect(ultimo.sales).toEqual([{ book_id: 'b2', qty: 1, source: 'proprio' }]);
  });

  it('passar do que comprou avisa, mas deixa (pode ter comprado noutro sítio)', async () => {
    const el = await render(<Com ownBooks={PROPRIOS} />);
    const mais = el.querySelector('[aria-label="Mais Vida de Jesus (próprio)"]');
    for (let i = 0; i < 3; i += 1) await clicar(mais);
    expect(ultimo.sales[0].qty).toBe(3);
    expect(el.querySelector('[data-passa-do-que-tem]').textContent).toContain('só 2');
  });

  it('um livro de fora entra pela pesquisa e fica na lista de baixo', async () => {
    const el = await render(<Com ownBooks={PROPRIOS} inicial={{ ...EMPTY_REPORT, sales: [{ book_id: 'b9', qty: 1, source: 'proprio' }] }} />);
    expect(el.querySelector('[data-proprio="b9"]')).toBeNull();
    expect(el.textContent).toContain('Outro livro');
    expect(el.querySelector('[aria-label="Procurar livro por título ou código"]').placeholder).toMatch(/^Outro livro\?/);
  });

  it('sem livros comprados, fica só a pesquisa', async () => {
    const el = await render(<Com ownBooks={[]} />);
    expect(el.querySelector('[data-proprios-no-relatorio]')).toBeNull();
    expect(el.querySelector('[aria-label="Procurar livro por título ou código"]').placeholder).toBe('Procurar livro por título ou código…');
  });
});
