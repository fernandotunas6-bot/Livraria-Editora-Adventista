// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// O «Início» do colportor e o gráfico das semanas.

let foto = '';
vi.mock('@/lib/colporteurApi', () => ({ myPhoto: async () => foto }));

const { default: InicioDoColportor } = await import('./InicioDoColportor');
const { default: GraficoDasSemanas, maximoRedondo } = await import('./GraficoDasSemanas');
const { lerSessao } = await import('@/lib/trabalhoColportor');
const { recentWeeks } = await import('@/lib/colporteurReports');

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

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  // Sexta-feira, 4 de Dezembro de 2026, 10 h em Luanda.
  vi.setSystemTime(new Date('2026-12-04T09:00:00Z'));
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  vi.useRealTimers();
  foto = '';
});

const me = { id: 'c1', full_name: 'Maria da Graça Kalandula', code: 'CPT-0007' };
const ov = { balance: 12000, in_hand: [{ book_id: 'b1', qty: 5 }], in_hand_value: 12500, year_commission: 48000, year_hours: 120 };
const books = [{ id: 'b1', price: 2500 }];

describe('InicioDoColportor', () => {
  it('a saudação, o código e a semana em números, contra a anterior', async () => {
    const reports = [{ week_start: '2026-11-23', status: 'enviado', hours: 10, sales: [{ book_id: 'b1', qty: 4 }] }];
    const rascunho = { week_start: '2026-11-30', hours: '12', sales: [{ book_id: 'b1', qty: 6 }] };
    const el = await render(<InicioDoColportor me={me} ov={ov} reports={reports} books={books} rascunho={rascunho} onIr={() => {}} />);
    expect(el.textContent).toContain('Bom dia,');
    expect(el.querySelector('h2').textContent).toBe('Maria');
    expect(el.textContent).toContain('CPT-0007');
    const vendas = el.querySelector('[data-indicador="vendas"]');
    expect(vendas.textContent).toContain('15 mil Kz'.replace('15', (15).toLocaleString('pt-AO')));
    // 15 000 contra 10 000: já passou a semana passada; 12 h contra 10 h, também.
    expect(vendas.querySelector('[data-da-semana-passada]').dataset.daSemanaPassada).toBe('150');
    expect(vendas.textContent).toContain('Já passou a semana passada (150%)');
    expect(el.querySelector('[data-indicador="horas"]').textContent).toContain('(120%)');
    expect(el.querySelector('[data-indicador="saldo"]').textContent).toContain('Deve à Livraria');
  });

  it('o que falta fazer leva ao sítio certo, com a semana', async () => {
    const onIr = vi.fn();
    const reports = [{ week_start: '2026-11-16', status: 'devolvido', return_reason: 'Faltam as vendas.' }];
    const el = await render(<InicioDoColportor me={me} ov={ov} reports={reports} books={books} naoLidas={2} onIr={onIr} />);
    const ids = [...el.querySelectorAll('[data-pendencia]')].map((b) => b.dataset.pendencia);
    // Sem fotografia, pede-se também.
    expect(ids).toEqual(['devolvido-2026-11-16', 'por-enviar-2026-11-23', 'conversas', 'fotografia']);
    act(() => { el.querySelector('[data-pendencia="devolvido-2026-11-16"]').click(); });
    expect(onIr).toHaveBeenLastCalledWith('relatorio', '2026-11-16');
    act(() => { el.querySelector('[data-pendencia="conversas"]').click(); });
    expect(onIr.mock.lastCall[0]).toBe('conversas');
    expect(el.querySelector('[data-pendencia="conversas"]').textContent).toContain('2 mensagens por ler');
  });

  it('o balcão no Início: vender, quanto vendeu hoje, e as encomendas prontas ou atrasadas', async () => {
    const onIr = vi.fn();
    const balcao = {
      livros: [{ book_id: 'b1', source: 'consignacao', disponivel: 2 }], fila: [{ tipo: 'venda', corpo: { id: 'x' }, erro: 'Só tem 1.' }], resumo: { hoje: 5000 },
      encomendas: [
        { id: 'e1', estado: 'aberta', para: '2026-12-01', linhas: [{ book_id: 'b2', qty: 1 }] },
        { id: 'e2', estado: 'aberta', para: null, linhas: [{ book_id: 'b1', qty: 2 }] },
      ],
      vendas: [{ estado: 'feita', semana: '2026-11-30', linhas: [{ book_id: 'b1', qty: 2, unit_price: 2500 }] }],
    };
    const el = await render(<InicioDoColportor me={me} ov={ov} books={books} balcao={balcao} onIr={onIr} />);
    act(() => { el.querySelector('[data-nova-venda]').click(); });
    expect(onIr).toHaveBeenLastCalledWith('vender');
    // a venda conta logo na semana, sem relatório
    expect(el.querySelector('[data-indicador="vendas"]').textContent).toContain('5');
    expect(el.querySelector('[data-pendencia="encomendas"]').textContent).toContain('1 encomenda atrasada');
    expect(el.querySelector('[data-pendencia="vendas-por-corrigir"]')).not.toBeNull();
  });

  it('com fotografia, não a pede, e mostra-a', async () => {
    foto = 'https://exemplo.ao/foto.jpg';
    const el = await render(<InicioDoColportor me={me} ov={ov} reports={[{ week_start: '2026-11-23', status: 'enviado' }]} onIr={() => {}} />);
    expect(el.querySelector('[data-pendencia]')).toBeNull();
    expect(el.querySelector('img').getAttribute('src')).toBe(foto);
  });

  it('«Começar» começa o trabalho já, neste telemóvel, e abre o Trabalho', async () => {
    const onIr = vi.fn();
    const el = await render(<InicioDoColportor me={me} ov={ov} onIr={onIr} />);
    expect(el.querySelector('[data-cartao-trabalho]').dataset.cartaoTrabalho).toBe('parado');
    act(() => { el.querySelector('[data-comecar]').click(); });
    expect(lerSessao('c1')).toMatchObject({ pausas: [] });
    expect(onIr).toHaveBeenCalledWith('trabalho');
    expect(el.querySelector('[data-cartao-trabalho]').dataset.cartaoTrabalho).toBe('a-correr');
  });

  it('o link de vendas: copiar e as últimas encomendas do site', async () => {
    const onCopiar = vi.fn();
    const onIr = vi.fn();
    const siteSales = [{ order_id: 'o1', order_number: 'LA-1001', created: '2026-12-01T10:00:00Z', products_value: 7000, commission: 700 }];
    const el = await render(<InicioDoColportor me={me} ov={ov} siteSales={siteSales} link="https://livrariaadventista.ao/?c=CPT-0007" shareText="x" onIr={onIr} onCopiar={onCopiar} />);
    const bloco = el.querySelector('[data-link-de-vendas]');
    act(() => { [...bloco.querySelectorAll('button')].find((b) => b.textContent.includes('Copiar o link')).click(); });
    expect(onCopiar).toHaveBeenCalledWith('https://livrariaadventista.ao/?c=CPT-0007', 'Link');
    expect(bloco.textContent).toContain('LA-1001');
    act(() => { [...bloco.querySelectorAll('button')].find((b) => b.textContent === 'Ver todas').click(); });
    expect(onIr).toHaveBeenCalledWith('site');
  });
});

describe('GraficoDasSemanas', () => {
  const semanas = recentWeeks(8, '2026-12-04').reverse().map((semana, i) => ({
    semana, rotulo: `${semana.slice(8, 10)}/${semana.slice(5, 7)}`, horas: i, vendas: i * 1000, site: i === 7 ? 500 : 0, livros: 0, encomendas: 0, estado: '',
  }));

  it('um eixo redondo', () => {
    expect(maximoRedondo(0)).toBe(0);
    expect(maximoRedondo(7)).toBe(10);
    expect(maximoRedondo(18)).toBe(20);
    expect(maximoRedondo(32000)).toBe(50000);
    expect(maximoRedondo(1000)).toBe(1000);
  });

  it('as vendas empilhadas, a semana tocada lida por cima, e as horas', async () => {
    const el = await render(<GraficoDasSemanas semanas={semanas} />);
    expect(el.querySelectorAll('[data-coluna]')).toHaveLength(8);
    // Começa na semana de agora: 7 000 na rua e 500 no site.
    expect(el.querySelector('[data-leitura]').textContent).toContain('30/11 a 06/12');
    expect(el.querySelector('[data-coluna="2026-11-30"]').querySelectorAll('span > span')).toHaveLength(2);
    // Duas séries: a legenda está lá.
    expect(el.querySelector('[aria-label="Legenda"]').textContent).toContain('No site');
    act(() => { el.querySelector('[data-coluna="2026-10-19"]').click(); });
    expect(el.querySelector('[data-leitura]').textContent).toContain('19/10 a 25/10');
    const horas = [...el.querySelectorAll('[role="group"] button')].find((b) => b.textContent === 'Horas');
    act(() => { horas.click(); });
    expect(el.querySelector('[data-grafico-semanas]').dataset.graficoSemanas).toBe('horas');
    // 0 + 1 + … + 7 = 28 horas; uma série só, sem legenda.
    expect(el.querySelector('[data-total]').textContent).toBe('28 h');
    expect(el.querySelector('[aria-label="Legenda"]')).toBeNull();
    expect(el.querySelectorAll('[data-tabela-semanas] tbody tr')).toHaveLength(8);
  });
});
