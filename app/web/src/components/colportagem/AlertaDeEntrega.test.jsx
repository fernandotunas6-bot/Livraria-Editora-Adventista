import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// a janela vem do Radix: com a suíte toda em paralelo, a primeira montagem passa dos 5 s
vi.setConfig({ testTimeout: 30000 });

let avisos = [];
const markOne = vi.fn();
const loadMyDeliveries = vi.fn();
const respondDelivery = vi.fn();
const pauseDeliveries = vi.fn();
const toast = vi.fn();
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isAuthed: true, user: { id: 'u1' } }) }));
vi.mock('@/hooks/useNotifications', () => ({ useNotifications: () => ({ items: avisos, markOne }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/lib/colporteurApi', () => ({
  loadMyDeliveries: (...a) => loadMyDeliveries(...a), respondDelivery: (...a) => respondDelivery(...a),
  pauseDeliveries: (...a) => pauseDeliveries(...a),
}));

const { default: AlertaDeEntrega, avisoDeOferta, encomendaDoAviso, tempoParaAceitar } = await import('./AlertaDeEntrega');

const AGORA = Date.parse('2026-12-01T12:00:00Z');
const daqui = (min) => new Date(Date.now() + min * 60000).toISOString();

let root;
let host;
let onde = '';
function Onde() {
  const l = useLocation();
  onde = l.pathname + l.search;
  return null;
}
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
async function mount(caminho = '/') {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(
    <MemoryRouter initialEntries={[caminho]}>
      <Routes><Route path="*" element={<><Onde /><AlertaDeEntrega /></>} /></Routes>
    </MemoryRouter>,
  ));
  await flush();
  await flush();
}
const botao = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === t);

const oferta = (extra = {}) => ({
  id: 'd1', order_id: 'ORD123', order_number: 'LV-0123', status: 'offered', place: 'Cidade Baixa, Huambo', distance_km: 2.4,
  fee: 1500, has_stock: false, pickup_store: { name: 'Loja do Huambo' }, expires_at: daqui(90), items: [{ qty: 2, title: 'Livro A' }], ...extra,
});

beforeEach(() => {
  localStorage.clear();
  [markOne, loadMyDeliveries, respondDelivery, pauseDeliveries, toast].forEach((f) => f.mockReset());
  avisos = [];
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  document.body.innerHTML = '';
});

describe('as regras da janela', () => {
  it('os avisos que pedem resposta: a oferta e o lembrete', () => {
    expect(avisoDeOferta({ kind: 'colportagem', title: 'Entrega para si — LV-0123' })).toBe(true);
    expect(avisoDeOferta({ kind: 'colportagem', title: 'Faltam 25 min para aceitar — LV-0123' })).toBe(true);
    expect(avisoDeOferta({ kind: 'colportagem', title: 'Entrega cancelada — LV-0123' })).toBe(false);
    expect(avisoDeOferta({ kind: 'community', title: 'Entrega para si' })).toBe(false);
  });

  it('a encomenda da ligação do aviso', () => {
    expect(encomendaDoAviso('/colportor?tab=entregas&encomenda=ORD123')).toBe('ORD123');
    expect(encomendaDoAviso('/colportor?tab=entregas')).toBe('');
    expect(encomendaDoAviso(null)).toBe('');
  });

  it('o tempo para responder', () => {
    expect(tempoParaAceitar('2026-12-01T12:45:00Z', AGORA)).toBe('faltam 45 min');
    expect(tempoParaAceitar('2026-12-01T13:10:00Z', AGORA)).toBe('faltam 1 h 10 min');
    expect(tempoParaAceitar('2026-12-01T11:00:00Z', AGORA)).toBe('prazo esgotado');
  });
});

describe('a janela de uma entrega nova', () => {
  const avisoNovo = { id: 'n1', kind: 'colportagem', title: 'Entrega para si — LV-0123', href: '/colportor?tab=entregas&encomenda=ORD123', created_at: new Date().toISOString(), read_at: null };

  it('abre com a oferta do aviso, e «Aceitar» aceita e leva à entrega', async () => {
    avisos = [avisoNovo];
    loadMyDeliveries.mockResolvedValue({ deliveries: [oferta({ id: 'd0', order_id: 'OUTRA' }), oferta()] });
    respondDelivery.mockResolvedValue({ status: 'accepted' });
    await mount('/');
    expect(document.body.textContent).toContain('Nova entrega para si');
    expect(document.body.textContent).toContain('LV-0123 · Cidade Baixa, Huambo');
    expect(document.body.textContent).toContain('Os livros levantam-se em Loja do Huambo · 2 livro(s)');
    expect(document.body.textContent).toMatch(/Ganha/);
    await act(async () => botao('Aceitar').click());
    await flush();
    expect(respondDelivery).toHaveBeenCalledWith('d1', true);
    expect(markOne).toHaveBeenCalledWith('n1');
    expect(onde).toBe('/colportor?tab=entregas&encomenda=ORD123');
    expect(document.body.textContent).not.toContain('Nova entrega para si');
  });

  it('cada aviso abre a janela uma vez só', async () => {
    avisos = [{ ...avisoNovo, id: 'n4' }];
    loadMyDeliveries.mockResolvedValue({ deliveries: [oferta()] });
    await mount('/');
    await act(async () => botao('Depois').click());
    act(() => root.unmount());
    await mount('/livros');
    expect(document.body.textContent).not.toContain('Nova entrega para si');
    expect(loadMyDeliveries).toHaveBeenCalledTimes(1);
  });

  it('no separador Entregas não abre (a oferta já está à vista)', async () => {
    avisos = [{ ...avisoNovo, id: 'n5' }];
    await mount('/colportor?tab=entregas');
    expect(loadMyDeliveries).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain('Nova entrega');
  });

  it('uma oferta que já acabou, ou um aviso lido, não abre', async () => {
    avisos = [{ ...avisoNovo, read_at: new Date().toISOString() }];
    await mount('/');
    expect(loadMyDeliveries).not.toHaveBeenCalled();
    act(() => root.unmount());
    avisos = [{ ...avisoNovo, id: 'n2' }];
    loadMyDeliveries.mockResolvedValue({ deliveries: [oferta({ expires_at: daqui(-5) })] });
    await mount('/');
    expect(document.body.textContent).not.toContain('Nova entrega');
  });

  it('o lembrete: «Recusar» passa a outro colportor', async () => {
    avisos = [{ ...avisoNovo, id: 'n3', title: 'Faltam 20 min para aceitar — LV-0123' }];
    loadMyDeliveries.mockResolvedValue({ deliveries: [oferta({ expires_at: daqui(20), has_stock: true })] });
    respondDelivery.mockResolvedValue({ status: 'declined' });
    await mount('/');
    expect(document.body.textContent).toContain('A entrega ainda espera por si');
    expect(document.body.textContent).toContain('Tem os livros consigo');
    await act(async () => botao('Recusar').click());
    await flush();
    expect(respondDelivery).toHaveBeenCalledWith('d1', false);
    expect(toast).toHaveBeenCalledWith({ title: 'Recusada: passa a outro colportor' });
  });

  it('«Não posso nas próximas 2 horas»: pausa de 2 horas, a oferta passa ao seguinte', async () => {
    avisos = [{ ...avisoNovo, id: 'n6' }];
    loadMyDeliveries.mockResolvedValue({ deliveries: [oferta()] });
    pauseDeliveries.mockResolvedValue({ paused_until: daqui(120), passed: 1 });
    await mount('/');
    const antes = Date.now();
    await act(async () => botao('Não posso nas próximas 2 horas').click());
    await flush();
    expect(pauseDeliveries).toHaveBeenCalledTimes(1);
    const ate = Date.parse(pauseDeliveries.mock.calls[0][0]);
    expect(ate - antes).toBeGreaterThan(119 * 60000);
    expect(ate - antes).toBeLessThan(121 * 60000);
    expect(respondDelivery).not.toHaveBeenCalled();
    expect(markOne).toHaveBeenCalledWith('n6');
    expect(toast.mock.calls[0][0].title).toMatch(/^Em pausa até .*A oferta que tinha à espera passou ao colportor seguinte\.$/);
    expect(document.body.textContent).not.toContain('Nova entrega para si');
  });
});
