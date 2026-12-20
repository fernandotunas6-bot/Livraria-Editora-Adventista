// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Os fechos de caixa dos postos no painel e o resumo do período (o dono, 1/12), com a base simulada.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const fecho = (id, store, dia, quem, vendido, esperado, contado, obs = null) => ({
  id, store_id: store, numero_z: id, posto: 'Balcão 1', aberta_em: `${dia}T08:00:00`, fechada_em: `${dia}T18:00:00`,
  operador: quem, fechado_por: quem, total_vendido: vendido, numerario_esperado: esperado, valor_contado: contado,
  online_total: 0, online_incluidas: true, reconstruido: false, selo: 'abc',
  resumo: { sessao: { valor_inicial: 50000, observacoes: obs }, por_modo: [{ codigo: 'NU', descricao: 'Numerário', total: vendido }], documentos: 2, entradas: 0, saidas: 0 },
});
const LINHAS = [fecho(1, 'h', '2026-12-01', 'Ana', 200000, 250000, 250000), fecho(2, 'h', '2026-12-02', 'Rui', 100000, 150000, 149000, 'Troco a mais')];
const consultas = [];

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    from: () => {
      const q = {
        select: (c) => { q.colunas = c; consultas.push(c); return q; },
        order: () => q, limit: () => q, eq: () => q, gte: () => q, lte: () => q,
        // o resumo pede só as partes do resumo, com os nomes curtos (lib/kangestFechos, COLUNAS_DO_RESUMO)
        then: (res, rej) => Promise.resolve({
          data: q.colunas.includes('por_modo:resumo->por_modo')
            ? LINHAS.map(({ resumo, ...f }) => ({ ...f, por_modo: resumo.por_modo, sessao: resumo.sessao, entradas: 0, saidas: 0, documentos: 2, vendas: null, online_quantidade: 0 }))
            : LINHAS,
          error: null,
        }).then(res, rej),
      };
      return q;
    },
  },
}));
vi.mock('@/lib/imprimirElemento', () => ({ PAGINAS: { a4: 'a4' }, imprimirElemento: vi.fn() }));

const { default: KanGestFechos } = await import('./KanGestFechos');

let host;
let root;
beforeEach(() => {
  consultas.length = 0;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = '';
});
const espera = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(texto));

describe('KanGestFechos', () => {
  it('o resumo do período soma os fechos da lista, com as faltas e a explicação', async () => {
    await act(async () => root.render(<KanGestFechos lojas={[{ id: 'h', name: 'Huambo' }]} />));
    await espera();
    expect(host.textContent).toContain('Z n.º 2');
    await act(async () => botao('Resumo do período').click());
    await espera();
    expect(consultas.at(-1)).toContain('por_modo:resumo->por_modo');
    expect(consultas.at(-1)).not.toContain('artigos');
    const texto = document.body.textContent.replace(/ /g, ' ');
    expect(texto).toContain('RESUMO DOS FECHOS DE CAIXA');
    expect(texto).toContain('Troco a mais');
    expect(texto).toMatch(/Faltas\s*−10,00 Kz/);
    expect(texto).toContain('Preparado por');
  });

  it('o CSV descarrega-se com o nome do período', async () => {
    const criar = vi.fn(() => 'blob:x');
    globalThis.URL.createObjectURL = criar;
    globalThis.URL.revokeObjectURL = vi.fn();
    const clicar = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await act(async () => root.render(<KanGestFechos lojas={[{ id: 'h', name: 'Huambo' }]} />));
    await espera();
    await act(async () => botao('Resumo do período').click());
    await espera();
    await act(async () => botao('Descarregar CSV').click());
    expect(criar).toHaveBeenCalledOnce();
    expect(clicar).toHaveBeenCalledOnce();
    clicar.mockRestore();
  });
});
