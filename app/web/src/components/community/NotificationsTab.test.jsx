// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// O separador «Notificações» do perfil: os filtros, os grupos por dia, marcar como lido e as preferências.

const state = vi.hoisted(() => ({ items: [], markAll: vi.fn(), markMany: vi.fn() }));
vi.mock('@/hooks/useNotifications', () => ({
  useNotifications: () => ({
    items: state.items, loading: false, unread: state.items.filter((n) => !n.read_at).length,
    markAll: state.markAll, markMany: state.markMany, refresh: vi.fn(),
  }),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isAuthed: true, user: { id: 'u1' } }) }));
const prefs = vi.hoisted(() => ({
  loadCommunityNotify: vi.fn(async () => true), setCommunityNotify: vi.fn(async () => {}),
  loadCommunityMessages: vi.fn(async () => false), setCommunityMessages: vi.fn(async () => {}),
}));
vi.mock('@/lib/communityApi', () => prefs);

const { default: NotificationsTab } = await import('./NotificationsTab');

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
const click = async (el) => { await act(async () => { el.click(); }); };
const tabs = (el) => [...el.querySelectorAll('[role="tablist"][aria-label="Filtrar avisos"] [role="tab"]')];
const tab = (el, nome) => tabs(el).find((t) => t.textContent.startsWith(nome));

const agora = Date.now();
const ha = (h) => new Date(agora - h * 3600000).toISOString();

beforeEach(() => {
  state.markAll.mockClear();
  state.markMany.mockClear();
  state.items = [
    { id: '1', kind: 'colportagem', title: 'Nova oferta de entrega', body: 'Huambo, 3 km', href: '/colportor?tab=entregas', read_at: null, created_at: ha(0.01) },
    { id: '2', kind: 'order', title: 'Encomenda LEA-1 paga', body: 'Já está a ser preparada.', href: '/profile?tab=orders', read_at: ha(1), created_at: ha(0.02) },
    { id: '3', kind: 'support', title: 'Resposta da Livraria', body: 'Olá', href: null, read_at: null, created_at: ha(24 * 10) },
  ];
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});

const montar = () => render(<MemoryRouter><NotificationsTab userId="u1" /></MemoryRouter>);

describe('NotificationsTab', () => {
  it('mostra o número por ler, os filtros com avisos e os grupos por dia', async () => {
    const el = await montar();
    expect(el.textContent).toContain('2 por ler');
    expect(tabs(el).map((t) => t.textContent.replace(/\d+$/, ''))).toEqual(['Todos', 'Por ler', 'Encomendas', 'Colportagem', 'Atendimento']);
    expect([...el.querySelectorAll('h3')].map((h) => h.textContent)).toContain('Mais antigos');
    const oferta = [...el.querySelectorAll('a')].find((a) => a.textContent.includes('Nova oferta de entrega'));
    expect(oferta.getAttribute('href')).toBe('/colportor?tab=entregas');
  });

  it('filtra por tipo e por ler', async () => {
    const el = await montar();
    await click(tab(el, 'Colportagem'));
    expect(el.textContent).toContain('Nova oferta de entrega');
    expect(el.textContent).not.toContain('Encomenda LEA-1 paga');
    await click(tab(el, 'Por ler'));
    expect(el.textContent).not.toContain('Encomenda LEA-1 paga');
    expect(el.textContent).toContain('Resposta da Livraria');
  });

  it('marca como lido ao abrir e marca tudo', async () => {
    const el = await montar();
    const resposta = [...el.querySelectorAll('button')].find((b) => b.textContent.includes('Resposta da Livraria'));
    await click(resposta);
    expect(state.markMany).toHaveBeenCalledWith(['3']);
    await click([...el.querySelectorAll('button')].find((b) => b.textContent.includes('Marcar tudo como lido')));
    expect(state.markAll).toHaveBeenCalled();
  });

  it('junta os avisos do mesmo assunto numa linha e põe primeiro o que espera resposta', async () => {
    state.items = [
      { id: 'a', kind: 'delivery', title: 'Encomenda expedida', body: 'LEA-9', href: '/profile?tab=orders', order_id: 'o9', read_at: null, created_at: ha(0.01) },
      { id: 'b', kind: 'payment', title: 'Pagamento confirmado', body: 'LEA-9', href: '/profile?tab=orders', order_id: 'o9', read_at: null, created_at: ha(0.02) },
      { id: 'c', kind: 'payment', title: 'Pagamento não confirmado', body: 'LEA-8', href: '/profile?tab=orders', order_id: 'o8', read_at: null, created_at: ha(24 * 3) },
    ];
    const el = await montar();
    expect([...el.querySelectorAll('[data-parte]')].map((x) => x.dataset.parte)).toEqual(['pedem', 'hoje']);
    expect(el.querySelector('[data-parte="pedem"]').textContent).toContain('Pagamento não confirmado');
    const nove = el.querySelector('[data-assunto="encomenda:o9"]');
    expect(nove.textContent).not.toContain('Pagamento confirmado');
    await click([...nove.querySelectorAll('button')].find((b) => b.textContent.includes('Mais 1 deste assunto')));
    expect(nove.textContent).toContain('Pagamento confirmado');
    await click(nove.querySelector('a'));
    expect(state.markMany).toHaveBeenCalledWith(['a', 'b']);
  });

  it('sem avisos mostra o vazio e as preferências', async () => {
    state.items = [];
    const el = await montar();
    expect(el.textContent).toContain('Sem avisos por agora');
    expect(el.textContent).toContain('Respostas, gostos e mensagens na comunidade');
    const aparelho = [...el.querySelectorAll('a')].find((a) => a.textContent.includes('Notificações neste aparelho'));
    expect(aparelho.getAttribute('href')).toBe('/profile?tab=settings');
  });

  it('as mensagens privadas ligam-se e desligam-se, e voltam atrás se não ficou guardado', async () => {
    const el = await montar();
    const interruptor = () => el.querySelector('[role="switch"][aria-labelledby="community-messages-label"]');
    expect(interruptor().getAttribute('aria-checked')).toBe('false');
    await click(interruptor());
    expect(prefs.setCommunityMessages).toHaveBeenCalledWith('u1', true);
    expect(interruptor().getAttribute('aria-checked')).toBe('true');
    prefs.setCommunityMessages.mockRejectedValueOnce(new Error('sem rede'));
    await click(interruptor());
    expect(interruptor().getAttribute('aria-checked')).toBe('true');
    expect(el.textContent).toContain('Não foi possível guardar');
  });
});
