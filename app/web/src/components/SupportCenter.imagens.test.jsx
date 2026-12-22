// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const PEDIDO = {
  id: 'p1', customer_id: 'c1', subject: 'Entrega', status: 'open', ticket_number: 1001, last_sender_id: 'c1', created_at: '2026-12-01T09:00:00Z',
  last_message_at: '2026-12-01T09:00:00Z', customer_last_read_at: '2026-12-01T09:00:00Z', staff_last_read_at: '2026-12-01T08:00:00Z', customer: { name: 'Ana Paula' },
};
const api = vi.hoisted(() => ({
  listSupportThreads: vi.fn(), listSupportMessages: vi.fn(async () => []), sendSupportMessage: vi.fn(async () => {}), addSupportNote: vi.fn(async () => {}),
}));
vi.mock('@/lib/supportApi', () => ({
  ...api, createSupportThread: vi.fn(), getSupportThread: vi.fn(async () => null), listCustomerNotifications: vi.fn(async () => []),
  listCustomerOrdersForSupport: vi.fn(async () => []), listStaffNotifications: vi.fn(async () => []), listSupportAssignees: vi.fn(async () => []),
  listSupportTeams: vi.fn(async () => []), listSavedReplies: vi.fn(async () => []), saveSavedReply: vi.fn(), deleteSavedReply: vi.fn(), fillSavedReply: vi.fn(),
  setSupportTeam: vi.fn(), slaState: () => ({ first: '', resolution: '' }), markCustomerNotificationRead: vi.fn(), markStaffNotificationRead: vi.fn(),
  markSupportThreadRead: vi.fn(async () => {}), updateSupportThread: vi.fn(), rateSupportThread: vi.fn(),
}));
vi.mock('@/lib/opsApi', () => ({ suggestSupportReply: vi.fn() }));
vi.mock('@/components/admin/SupportReport', () => ({ default: () => null }));
vi.mock('@/hooks/useSignal', () => ({ useSignal: () => false }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'eu' }, isAdmin: true, hasPermission: () => true }) }));
const ficheiros = vi.hoisted(() => ({ carregarImagem: vi.fn(async (pasta) => ({ caminho: `${pasta}/foto-1-1.jpg`, largura: 800, altura: 600, blob: null })), assinar: vi.fn() }));
vi.mock('@/lib/fotografiasDasConversas', () => ficheiros);

const { default: SupportCenter } = await import('./SupportCenter');

let root;
let host;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });
const botao = (rotulo) => [...host.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === rotulo || b.textContent.trim() === rotulo);

async function abrirPedido() {
  api.listSupportThreads.mockResolvedValue([PEDIDO]);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<MemoryRouter><SupportCenter /></MemoryRouter>));
  await act(async () => {});
  await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Entrega')).click());
  await act(async () => {});
}
async function escolher(ficheiro) {
  const campo = host.querySelector('[data-support-photo-input]');
  Object.defineProperty(campo, 'files', { value: [ficheiro], configurable: true });
  await act(async () => campo.dispatchEvent(new Event('change', { bubbles: true })));
}
const imagem = () => new File(['x'], 'talao.jpg', { type: 'image/jpeg' });

describe('Atendimento: a equipa responde com imagens', () => {
  it('a imagem vai para a pasta do pedido e de quem responde, com ou sem texto', async () => {
    await abrirPedido();
    expect(botao('Enviar mensagem').disabled).toBe(true);
    await escolher(imagem());
    expect(host.querySelector('[data-support-photo]')).toBeTruthy();
    await act(async () => botao('Enviar mensagem').click());
    await act(async () => {});
    expect(ficheiros.carregarImagem).toHaveBeenCalledWith('livraria/p1/eu', expect.anything());
    expect(api.sendSupportMessage).toHaveBeenCalledWith('p1', 'Fotografia', { caminho: 'livraria/p1/eu/foto-1-1.jpg', largura: 800, altura: 600 });
    expect(host.querySelector('[data-support-photo]')).toBeNull();
  });

  it('se a resposta falhar, a imagem fica e não se volta a enviar', async () => {
    api.sendSupportMessage.mockRejectedValueOnce(new Error('Sem rede.'));
    await abrirPedido();
    await escolher(imagem());
    await act(async () => botao('Enviar mensagem').click());
    await act(async () => {});
    expect(host.textContent).toContain('Sem rede.');
    await act(async () => botao('Enviar mensagem').click());
    await act(async () => {});
    expect(ficheiros.carregarImagem).toHaveBeenCalledTimes(1);
    expect(api.sendSupportMessage).toHaveBeenCalledTimes(2);
  });

  it('uma nota interna não leva a imagem, e um ficheiro que não é imagem é recusado', async () => {
    await abrirPedido();
    await escolher(new File(['x'], 'a.pdf', { type: 'application/pdf' }));
    expect(host.querySelector('[data-support-photo]')).toBeNull();
    expect(host.textContent).toContain('Escolha uma fotografia');
    await escolher(imagem());
    await act(async () => botao('Nota interna').click());
    expect(host.querySelector('[data-support-photo]')).toBeNull();
    expect(botao('Guardar nota').disabled).toBe(true);
    await act(async () => botao('Responder ao cliente').click());
    expect(host.querySelector('[data-support-photo]')).toBeTruthy();
  });
});
