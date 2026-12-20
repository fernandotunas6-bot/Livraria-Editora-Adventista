// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// O separador «Pontos» do colportor e o cartão do Início.

const h = vi.hoisted(() => ({ pedidos: [], toast: null, resposta: null }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/lib/pontuacao', async (orig) => {
  const real = await orig();
  return {
    ...real,
    carregarClassificacao: vi.fn(async (periodo, ref) => {
      h.pedidos.push([periodo, ref]);
      if (h.resposta instanceof Error) throw h.resposta;
      return { ...h.resposta, periodo, inicio: periodo === 'ano' ? '2026-01-01' : (ref || '2026-12-01') };
    }),
  };
});

const { default: PontuacaoDoColportor, CartaoDosPontos } = await import('./Pontuacao');

const METAS = { horas: [100, 500, 1000, 2000], vendas: [1e6, 5e6, 1e7], estudos: [10, 50, 100], baptismos: [1, 10, 25], pontual: [4, 12, 52], entregas: [10, 50, 100], anos: [1, 5, 10], avaliacao: [1, 2] };
const EU = {
  id: 'c1', code: 'CPT-0001', nome: 'Ana Colportora', pontos: 340, estrelas: 2, posicao: 2, eu: true, insignias: { horas: 1, pontual: 1 },
  detalhe: {
    vendas: { valor: 120000, pontos: 120 }, horas: { valor: 40, pontos: 160 },
    trabalho: { visitas: 30, estudos: 1, interessados: 2, baptismos: 0, pontos: 50 },
    disciplina: { a_tempo: 0, pagamentos: 20000, entregas: 0, pontos: 10 }, avaliacoes: { quatro: 0, cinco: 0, pontos: 0 },
  },
  vida: { horas: 150, vendas: 500000, estudos: 3, baptismos: 0, pontual: 5, entregas: 2, avaliacoes: 1, media: 5, anos: 0 },
};
const OUTRO = { id: 'c2', code: 'CPT-0002', nome: 'Bento Silva', pontos: 900, estrelas: 4, posicao: 1, eu: false, insignias: { vendas: 2 } };
const RESPOSTA = {
  fim: '2026-12-31', meses: 1, metas: METAS, limiares: [100, 300, 600, 900, 1300],
  regras: { vendas_1000: 1, hora: 4, visita: 1, estudo: 10, interessado: 5, baptismo: 50, relatorio_a_tempo: 20, pagamento_2000: 1, entrega: 15, avaliacao_4: 10, avaliacao_5: 15 },
  lista: [OUTRO, EU], eu: EU,
};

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
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
beforeEach(() => { h.pedidos = []; h.toast = vi.fn(); h.resposta = RESPOSTA; localStorage.clear(); });
afterEach(() => { act(() => root?.unmount()); host?.remove(); });

describe('PontuacaoDoColportor', () => {
  it('mostra os meus pontos, as estrelas, o lugar e quanto falta', async () => {
    const el = await render(<PontuacaoDoColportor />);
    const meus = el.querySelector('[data-meus-pontos]');
    expect(meus.textContent).toContain('340');
    expect(meus.textContent).toContain('Dezembro de 2026');
    expect(meus.querySelector('[data-estrelas]').dataset.estrelas).toBe('2');
    expect(el.querySelector('[data-meu-lugar]').textContent).toContain('2.º');
    expect(el.querySelector('[data-meu-lugar]').textContent).toContain('de 2');
    expect(el.querySelector('[data-proxima-estrela]').textContent).toBe('Faltam 260 pontos para a 3.ª estrela.');
  });

  it('diz de onde vêm os pontos e o caminho das insígnias', async () => {
    const el = await render(<PontuacaoDoColportor />);
    expect([...el.querySelectorAll('[data-categoria]')].map((c) => c.dataset.categoria)).toEqual(['vendas', 'horas', 'trabalho', 'disciplina', 'avaliacoes']);
    expect(el.querySelector('[data-categoria="horas"]').textContent).toContain('160 pontos');
    const horas = el.querySelector('[data-insignia="horas"]');
    expect(horas.dataset.nivel).toBe('1');
    expect(horas.textContent).toContain('Bronze');
    expect(horas.textContent).toContain('150 de 500 horas');
    expect(el.querySelector('[data-insignia="baptismos"]').textContent).toContain('Por ganhar');
  });

  it('a classificação de todos, com o próprio marcado; tocar abre a ficha sem os números dos outros', async () => {
    const el = await render(<PontuacaoDoColportor />);
    const linhas = [...el.querySelectorAll('[data-classificacao] [data-linha]')];
    expect(linhas.map((l) => l.dataset.linha)).toEqual(['c2', 'c1']);
    expect(linhas[1].hasAttribute('data-eu')).toBe(true);
    expect(linhas[1].textContent).toContain('Você');
    await act(async () => { linhas[0].click(); });
    const ficha = document.body.querySelector('[data-ficha-da-pontuacao="c2"]');
    expect(ficha.textContent).toContain('Bento Silva');
    expect(ficha.textContent).toContain('ficam para ele e para a equipa');
    expect(ficha.querySelector('[data-insignia="vendas"]').textContent).toContain('Prata');
  });

  it('o pódio com os três primeiros (o 1.º ao meio); só aparece com três com pontos', async () => {
    const TERCEIRO = { id: 'c3', code: 'CPT-0003', nome: 'Carla Neto', pontos: 120, estrelas: 1, posicao: 3, eu: false, insignias: {} };
    h.resposta = { ...RESPOSTA, lista: [OUTRO, EU, TERCEIRO] };
    const el = await render(<PontuacaoDoColportor />);
    const podio = el.querySelector('[data-podio]');
    expect([...podio.querySelectorAll('[data-podio-lugar]')].map((b) => b.dataset.podioLugar)).toEqual(['2', '1', '3']);
    expect(podio.textContent).toContain('Ana (você)');
    act(() => root.unmount());
    h.resposta = { ...RESPOSTA, lista: [OUTRO, EU, { ...TERCEIRO, pontos: 0 }] };
    const sem = await render(<PontuacaoDoColportor />);
    expect(sem.querySelector('[data-podio]')).toBeNull();
  });

  it('muda para o ano e volta ao mês anterior', async () => {
    const el = await render(<PontuacaoDoColportor />);
    expect(h.pedidos).toEqual([['mes', null]]);
    await act(async () => { el.querySelector('[aria-label="Mês anterior"]').click(); });
    await esperar();
    expect(h.pedidos.at(-1)).toEqual(['mes', '2026-11-01']);
    const ano = [...el.querySelectorAll('[role="radio"]')].find((b) => b.textContent === 'Ano');
    await act(async () => { ano.click(); });
    await esperar();
    expect(h.pedidos.at(-1)).toEqual(['ano', null]);
    expect(el.querySelector('[data-nome-do-periodo]').textContent).toBe('2026');
  });

  it('festeja uma insígnia nova uma vez (a primeira visita só guarda)', async () => {
    await render(<PontuacaoDoColportor />);
    expect(h.toast).not.toHaveBeenCalled();
    act(() => root.unmount());
    h.resposta = { ...RESPOSTA, eu: { ...EU, insignias: { horas: 2, pontual: 1 } } };
    await render(<PontuacaoDoColportor />);
    expect(h.toast).toHaveBeenCalledTimes(1);
    expect(h.toast.mock.calls[0][0].title).toBe('Nova insígnia: Horas de trabalho (Prata)');
  });

  it('sem a migração, explica', async () => {
    h.resposta = new Error('A pontuação ainda não está na base de dados (migração 20261219140000 por aplicar).');
    const el = await render(<PontuacaoDoColportor />);
    expect(el.querySelector('[role="alert"]').textContent).toContain('migração');
  });
});

describe('CartaoDosPontos', () => {
  it('no Início: pontos do mês, lugar e o que falta; toca para abrir', async () => {
    const onAbrir = vi.fn();
    const el = await render(<CartaoDosPontos onAbrir={onAbrir} />);
    const c = el.querySelector('[data-cartao-dos-pontos]');
    expect(c.textContent).toContain('340 pontos este mês');
    expect(c.textContent).toContain('2.º de 2');
    expect(c.textContent).toContain('faltam 260 para a 3.ª estrela');
    expect(c.textContent).toContain('2 insígnias');
    await act(async () => { c.click(); });
    expect(onAbrir).toHaveBeenCalled();
  });

  it('quem não é colportor (ou sem a migração) não vê nada', async () => {
    h.resposta = new Error('x');
    const el = await render(<CartaoDosPontos onAbrir={() => {}} />);
    expect(el.querySelector('[data-cartao-dos-pontos]')).toBeNull();
  });
});
