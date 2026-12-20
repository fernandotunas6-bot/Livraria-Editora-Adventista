// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

// O primeiro render (Radix no jsdom) pode passar dos 5 s numa máquina carregada.
vi.setConfig({ testTimeout: 30000 });

const api = vi.hoisted(() => ({ loadDeliveriesBoard: vi.fn(), handoverDelivery: vi.fn(), passDelivery: vi.fn() }));
vi.mock('@/lib/colporteurApi', async (importOriginal) => ({ ...(await importOriginal()), ...api }));
const signal = vi.hoisted(() => ({ topic: null, events: null, fire: null }));
vi.mock('@/hooks/useSignal', () => ({
  useSignal: (topic, events, cb) => { Object.assign(signal, { topic, events, fire: cb }); return false; },
}));

const { default: DeliveriesPanel, countToPrepare, deliveryStage, since } = await import('./DeliveriesPanel');
const { kz } = await import('@/lib/colporteurCommission');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let host;
async function mount(props = {}) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<MemoryRouter><DeliveriesPanel {...props} /></MemoryRouter>));
  await act(async () => {});
  return host;
}
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });
const button = (scope, text) => [...scope.querySelectorAll('button')].find((b) => b.textContent.trim() === text);

const bento = { id: 'k1', name: 'Bento', code: 'CPT-0002', phone: '923111222' };
const BOARD = {
  days: 30,
  active: [
    { id: 'p1', status: 'accepted', source: 'loja', picked_up_at: null, fee: 1500, order_number: 'ENC-2', order_id: 'o2', place: 'Zango, Viana', items: 3, colporteur: bento },
    { id: 'w1', status: 'offered', source: '', fee: 1500, order_number: 'ENC-1', order_id: 'o1', place: 'Viana', items: 1,
      expires_at: new Date(Date.now() + 3600000).toISOString(), colporteur: bento },
    { id: 's1', status: 'accepted', source: 'stock', fee: 0, order_number: 'ENC-3', order_id: 'o3', place: 'Cacuaco', items: 2, colporteur: bento },
  ],
  to_team: [{ order_id: 'o9', order_number: 'ENC-9', place: 'Huambo', reason: 'Ninguém aceitou a entrega.' }],
  by_colporteur: [{ id: 'k1', name: 'Bento', code: 'CPT-0002', offered: 6, delivered: 4, declined: 1, expired: 1, released: 0, active: 3, fees: 6000 }],
  totals: { offered: 6, delivered: 4, declined: 1, expired: 1, released: 0, fees: 6000, orders_offered: 5, orders_by_colporteur: 4 },
};

describe('em que ponto está cada entrega', () => {
  it('à espera, preparar na loja, com o colportor', () => {
    expect(deliveryStage({ status: 'offered' }).key).toBe('waiting');
    expect(deliveryStage({ status: 'accepted', source: 'loja', picked_up_at: null }).key).toBe('prepare');
    expect(deliveryStage({ status: 'accepted', source: 'loja', picked_up_at: '2026-11-08T10:00:00Z' }).key).toBe('out');
    expect(deliveryStage({ status: 'accepted', source: 'stock' }).detail).toBe('com livros à consignação');
  });

  it('a caminho do cliente, e há quanto tempo foi aceite', () => {
    expect(deliveryStage({ status: 'accepted', source: 'stock', delivery_status: 'out_for_delivery' }).label).toBe('A caminho do cliente');
    expect(deliveryStage({ status: 'accepted', source: 'stock', delivery_status: 'confirmed' }).label).toBe('Com o colportor');
    const horas = new Date(Date.now() - 3 * 3600000 - 60000).toISOString();
    expect(deliveryStage({ status: 'accepted', source: 'loja', responded_at: horas }).detail).toBe('levanta os livros na loja · aceite há 3 h');
    const agora = Date.parse('2026-11-08T12:00:00Z');
    expect(since('2026-11-08T11:30:00Z', agora)).toBe('há menos de 1 h');
    expect(since('2026-11-07T12:00:00Z', agora)).toBe('há 24 h');
    expect(since('2026-11-05T12:00:00Z', agora)).toBe('há 3 dias');
    expect(since(null)).toBe('');
  });

  it('diz em que loja se levantam os livros', () => {
    expect(deliveryStage({ status: 'accepted', source: 'loja', pickup_store: 'Loja Lubango' }).detail).toBe('levanta os livros em Loja Lubango');
  });
});

describe('painel → Colportagem → Entregas', () => {
  it('números do quadro, ligações às encomendas e o que fica com a equipa', async () => {
    api.loadDeliveriesBoard.mockResolvedValue(BOARD);
    const el = await mount();
    expect(api.loadDeliveriesBoard).toHaveBeenCalledWith(30);
    const cards = [...el.querySelectorAll('.grid > div')].map((c) => c.textContent);
    expect(cards).toContain('Preparar na loja1');
    expect(cards).toContain('À espera de resposta1');
    expect(cards).toContain('Com os colportores1');
    expect(cards).toContain('Com a equipa1');
    expect(cards).toContain('Recusadas ou sem resposta2');
    expect(cards).toContain(`Ganhos dos colportores${kz(6000)}`);
    expect(cards).toContain('Encomendas entregues por colportor4 de 5');
    expect(el.querySelector('a[href="/admin?tab=orders&encomenda=ENC-2"]')).toBeTruthy();
    expect(el.querySelector('a[href="/admin?tab=orders&encomenda=ENC-9"]')).toBeTruthy();
    expect(el.textContent).toContain('Ninguém aceitou a entrega.');
    expect(el.querySelector('a[href="tel:923111222"]')).toBeTruthy();
  });

  it('só a que se levanta na loja tem «Entregue ao colportor», e recarrega depois', async () => {
    api.loadDeliveriesBoard.mockResolvedValue(BOARD);
    api.handoverDelivery.mockResolvedValue({});
    const el = await mount();
    const botoes = [...el.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Entregue ao colportor');
    expect(botoes).toHaveLength(1);
    await act(async () => botoes[0].click());
    expect(api.handoverDelivery).toHaveBeenCalledWith('p1');
    expect(api.loadDeliveriesBoard).toHaveBeenCalledTimes(2);
  });

  it('«Oferecer aos colportores» numa encomenda que ficou com a equipa, e recarrega depois', async () => {
    api.loadDeliveriesBoard.mockResolvedValue(BOARD);
    api.passDelivery.mockResolvedValue({ order_id: 'o9', result: 'offered', colporteur: 'Bento' });
    const el = await mount();
    const botao = button(el, 'Oferecer aos colportores');
    expect(botao).toBeTruthy();
    await act(async () => botao.click());
    expect(api.passDelivery).toHaveBeenCalledWith('o9');
    expect(api.loadDeliveriesBoard).toHaveBeenCalledTimes(2);
  });

  it('mudar o período volta a pedir o quadro', async () => {
    api.loadDeliveriesBoard.mockResolvedValue(BOARD);
    const el = await mount();
    const select = el.querySelector('select[aria-label="Período"]');
    await act(async () => {
      select.value = '90';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(api.loadDeliveriesBoard).toHaveBeenLastCalledWith(90);
  });

  it('um sinal de entregas actualiza o quadro, e diz quantas há por preparar', async () => {
    api.loadDeliveriesBoard.mockResolvedValue(BOARD);
    const onCount = vi.fn();
    await mount({ onCount });
    expect(signal.topic).toBe('painel');
    expect(signal.events).toEqual(['entregas']);
    expect(onCount).toHaveBeenLastCalledWith(1);
    await act(async () => signal.fire());
    expect(api.loadDeliveriesBoard).toHaveBeenCalledTimes(2);
    expect(countToPrepare(BOARD.active)).toBe(1);
    expect(countToPrepare()).toBe(0);
  });

  it('uma falha a actualizar mantém o quadro e avisa', async () => {
    api.loadDeliveriesBoard.mockResolvedValueOnce(BOARD).mockRejectedValueOnce(new Error('Sem rede'));
    const el = await mount();
    await act(async () => signal.fire());
    expect(el.textContent).toContain('ENC-2');
    expect(el.querySelector('[role="alert"]').textContent).toContain('Sem rede');
  });

  it('uma resposta antiga não fica por cima da mais recente', async () => {
    let answerOld;
    api.loadDeliveriesBoard.mockResolvedValueOnce(BOARD);
    const el = await mount();
    api.loadDeliveriesBoard.mockReturnValueOnce(new Promise((resolve) => { answerOld = resolve; }));
    api.loadDeliveriesBoard.mockResolvedValueOnce({ ...BOARD, to_team: [{ order_id: 'n', order_number: 'ENC-NOVA', place: 'Lobito', reason: '' }] });
    await act(async () => { signal.fire(); });
    await act(async () => signal.fire());
    await act(async () => answerOld({ ...BOARD, to_team: [{ order_id: 'v', order_number: 'ENC-VELHA', place: 'Lobito', reason: '' }] }));
    expect(el.textContent).toContain('ENC-NOVA');
    expect(el.textContent).not.toContain('ENC-VELHA');
  });

  it('sem a migração, explica e deixa tentar de novo', async () => {
    api.loadDeliveriesBoard.mockRejectedValue(new Error('A função colporteur_deliveries_board não existe.'));
    const el = await mount();
    expect(el.textContent).toContain('Não foi possível abrir o quadro das entregas.');
    expect(button(el, 'Tentar de novo')).toBeTruthy();
  });

  it('sem entregas, diz que não há', async () => {
    api.loadDeliveriesBoard.mockResolvedValue({ days: 30, active: [], to_team: [], by_colporteur: [], totals: {} });
    const el = await mount();
    expect(el.textContent).toContain('Nenhuma entrega com colportores neste momento.');
    expect(el.textContent).toContain('Ainda nenhum colportor recebeu entregas neste período.');
    expect(button(el, 'Excel').disabled).toBe(true);
  });
});

describe('disponibilidade agora', () => {
  const h = (n) => new Date(Date.now() - n * 3600000).toISOString();
  const ficha = (extra) => ({ status: 'activo', code: 'CPT-1', profile_id: 'p', accepts_deliveries: true, latitude: -8.9, longitude: 13.3, location_updated_at: h(1), province_id: 'luanda', ...extra });
  const COLPORTORES = [
    ficha({ id: 'c1', full_name: 'Ana', code: 'CPT-0001' }),
    ficha({ id: 'c2', full_name: 'Bento', code: 'CPT-0002', deliveries_paused_until: new Date(Date.now() + 7200000).toISOString() }),
    ficha({ id: 'c3', full_name: 'Carla', code: 'CPT-0003', latitude: null }),
    ficha({ id: 'c4', full_name: 'Duarte', code: 'CPT-0004', accepts_deliveries: false }),
  ];

  it('quantos estão disponíveis, em pausa e fora, e a lista com a pausa e a localização', async () => {
    api.loadDeliveriesBoard.mockResolvedValue(BOARD);
    const el = await mount({ colporteurs: COLPORTORES, provinceName: (id) => (id === 'luanda' ? 'Luanda' : '') });
    const sec = el.querySelector('[data-disponibilidade]');
    expect(sec.textContent).toContain('2 disponíveis · 1 em pausa · 1 não fazem entregas · 1 disponíveis sem a localização em dia');
    const linhas = [...sec.querySelectorAll('tbody tr')].map((tr) => tr.textContent);
    expect(linhas[0]).toMatch(/Ana.*Luanda.*Disponível/);
    expect(linhas[1]).toMatch(/Carla.*Disponível.*Sem localização/);
    expect(linhas[2]).toMatch(/Bento.*Em pausa até/);
    expect(linhas[3]).toMatch(/Duarte.*Não faz entregas/);
  });

  it('sem a lista dos colportores, o quadro fica como antes', async () => {
    api.loadDeliveriesBoard.mockResolvedValue(BOARD);
    const el = await mount();
    expect(el.querySelector('[data-disponibilidade]')).toBeNull();
  });
});

const { mensagemDaPassagem } = await import('@/lib/colporteurApi');
describe('o que aconteceu ao passar ou oferecer', () => {
  it('cada resultado da base de dados numa frase para a equipa', () => {
    expect(mensagemDaPassagem({ result: 'offered', colporteur: 'Bento' })).toBe('Oferecida a Bento');
    expect(mensagemDaPassagem({ result: 'loja' })).toBe('Nenhum colportor disponível perto: fica com a equipa');
    expect(mensagemDaPassagem({ result: 'disabled' })).toMatch(/desligadas/);
    expect(mensagemDaPassagem({ result: 'ineligible' })).toMatch(/já não pode ir a um colportor/);
    expect(mensagemDaPassagem({ result: 'already' })).toMatch(/já está com um colportor/);
  });
});
