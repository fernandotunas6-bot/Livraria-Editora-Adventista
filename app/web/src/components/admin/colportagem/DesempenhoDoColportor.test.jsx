// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Na ficha do colportor (painel): os pontos do mês e os livros próprios.

const h = vi.hoisted(() => ({ pontos: null, proprios: null }));
vi.mock('@/lib/pontuacao', async (orig) => ({ ...(await orig()), carregarClassificacao: vi.fn(async () => { if (h.pontos instanceof Error) throw h.pontos; return h.pontos; }) }));
vi.mock('@/lib/livrosProprios', async (orig) => ({ ...(await orig()), carregarLivrosProprios: vi.fn(async () => { if (h.proprios instanceof Error) throw h.proprios; return h.proprios; }) }));

const { default: DesempenhoDoColportor } = await import('./DesempenhoDoColportor');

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
const CLASSIFICACAO = {
  periodo: 'mes', inicio: '2026-12-01', limiares: [100, 300, 600, 900, 1300], metas: { horas: [100, 500, 1000, 2000] },
  lista: [
    { id: 'c2', nome: 'Bento', pontos: 900, estrelas: 4, posicao: 1, insignias: {} },
    {
      id: 'c1', nome: 'Ana', pontos: 340, estrelas: 2, posicao: 2, insignias: { horas: 1 },
      detalhe: { vendas: { pontos: 120 }, horas: { pontos: 160 }, trabalho: { pontos: 50 }, disciplina: { pontos: 10 }, avaliacoes: { pontos: 0 } },
      vida: { horas: 150 },
    },
  ],
};
const PROPRIOS = { livros: [{ book_id: 'b2', title: 'Vida de Jesus', comprados: 6, vendidos: 2, por_validar: 0, em_mao: 4 }], totais: { em_mao: 4, comprados: 6, vendidos: 2 }, compras: [] };
beforeEach(() => { h.pontos = CLASSIFICACAO; h.proprios = PROPRIOS; });
afterEach(() => { act(() => root?.unmount()); host?.remove(); });

describe('DesempenhoDoColportor', () => {
  it('os pontos, as estrelas, o lugar, de onde vêm, as insígnias e os livros próprios', async () => {
    const el = await render(<DesempenhoDoColportor colporteurId="c1" />);
    const p = el.querySelector('[data-pontos-do-mes]');
    expect(p.textContent).toContain('340');
    expect(p.textContent).toContain('2.º');
    expect(p.textContent).toContain('de 2 colportores');
    expect(p.textContent).toContain('faltam 260 para a 3.ª estrela');
    expect(p.querySelector('[data-categoria="horas"]').textContent).toContain('160 pontos');
    expect(p.querySelector('[data-insignia="horas"]').dataset.nivel).toBe('1');
    expect(el.querySelector('[data-livro-proprio="b2"]').textContent).toContain('Vida de Jesus');
  });

  it('um colportor fora da classificação (inactivo) mostra só os livros próprios', async () => {
    const el = await render(<DesempenhoDoColportor colporteurId="c9" />);
    expect(el.querySelector('[data-pontos-do-mes]')).toBeNull();
    expect(el.querySelector('[data-proprios="em-mao"]').textContent).toContain('4 livros');
  });

  it('sem as migrações, a secção não aparece', async () => {
    h.pontos = new Error('x');
    h.proprios = new Error('y');
    const el = await render(<DesempenhoDoColportor colporteurId="c1" />);
    expect(el.querySelector('[data-desempenho-do-colportor]')).toBeNull();
  });
});
