// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Colportagem › Pontuação no painel: a tabela, o Excel e as regras.

const h = vi.hoisted(() => ({ pedidos: 0, gravadas: [], csv: null, toast: null }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/lib/churchRegistryApi', () => ({ downloadCsv: (nome, cab, linhas) => { h.csv = { nome, cab, linhas }; } }));
vi.mock('@/lib/pontuacao', async (orig) => {
  const real = await orig();
  return {
    ...real,
    gravarRegras: vi.fn(async (r) => { h.gravadas.push(real.limparRegras(r)); }),
    carregarClassificacao: vi.fn(async () => {
      h.pedidos += 1;
      return {
        periodo: 'mes', inicio: '2026-12-01', fim: '2026-12-31', meses: 1, limiares: [100, 300, 600, 900, 1300],
        metas: { horas: [100, 500, 1000, 2000], vendas: [1e6, 5e6, 1e7] },
        regras: { ...real.REGRAS_DE_OMISSAO, hora: 5 },
        lista: [
          {
            id: 'c2', code: 'CPT-0002', nome: 'Bento Silva', loja: 'Huambo', pontos: 900, estrelas: 4, posicao: 1, insignias: { vendas: 1 },
            detalhe: {
              vendas: { valor: 500000, pontos: 500 }, horas: { valor: 80, pontos: 400 }, trabalho: { pontos: 0 }, disciplina: { pontos: 0 }, avaliacoes: { pontos: 0 },
            },
            vida: { horas: 80, vendas: 1200000 },
          },
          { id: 'c1', code: 'CPT-0001', nome: 'Ana Colportora', pontos: 0, estrelas: 0, posicao: 2, insignias: {}, detalhe: null },
        ],
        eu: null,
      };
    }),
  };
});

const { default: PontuacaoPanel } = await import('./PontuacaoPanel');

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
const escrever = (input, valor) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  set.call(input, valor);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
beforeEach(() => { h.pedidos = 0; h.gravadas = []; h.csv = null; h.toast = vi.fn(); });
afterEach(() => { act(() => root?.unmount()); host?.remove(); });

describe('PontuacaoPanel', () => {
  it('a tabela com os pontos de cada categoria, os números e o Excel', async () => {
    const el = await render(<PontuacaoPanel />);
    const linhas = [...el.querySelectorAll('[data-tabela-pontuacao] [data-linha]')];
    expect(linhas.map((l) => l.dataset.linha)).toEqual(['c2', 'c1']);
    expect(linhas[0].textContent).toContain('500');
    expect(linhas[0].textContent).toContain('Huambo');
    expect(el.textContent).toContain('Bento Silva');
    await act(async () => { [...el.querySelectorAll('button')].find((b) => b.textContent === 'Excel').click(); });
    expect(h.csv.nome).toBe('pontuacao-2026-12');
    expect(h.csv.cab).toContain('Pontos');
    expect(h.csv.linhas[0]).toEqual([1, 'CPT-0002', 'Bento Silva', 'Huambo', '', 4, 500, 400, 0, 0, 0, 900, 'Vendas (Bronze)']);
  });

  it('grava as regras mudadas e recarrega; limiares fora de ordem não passam', async () => {
    const el = await render(<PontuacaoPanel />);
    const hora = el.querySelector('[data-regra="hora"]');
    expect(hora.value).toBe('5');
    await act(async () => { escrever(hora, '6'); });
    const gravar = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Gravar as regras');
    await act(async () => { gravar.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(h.gravadas).toHaveLength(1);
    expect(h.gravadas[0].hora).toBe(6);
    expect(h.gravadas[0].estrelas).toEqual([100, 300, 600, 900, 1300]);
    expect(h.pedidos).toBe(2);
    await act(async () => { escrever(el.querySelector('[data-limiar="2"]'), '50'); });
    await act(async () => { gravar.click(); });
    expect(el.querySelector('[data-editor-das-regras] [role="alert"]').textContent).toContain('mais pontos do que a anterior');
    expect(h.gravadas).toHaveLength(1);
  });

  it('a equipa de uma missão só vê (sem mudar as regras)', async () => {
    const el = await render(<PontuacaoPanel soMissao />);
    expect(el.querySelector('[data-editor-das-regras]')).toBeNull();
    expect(el.querySelector('[data-regras]')).not.toBeNull();
  });
});
