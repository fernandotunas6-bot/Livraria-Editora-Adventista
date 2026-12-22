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

async function abrirPedido(pedidos = [PEDIDO]) {
  api.listSupportThreads.mockResolvedValue(pedidos);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<MemoryRouter><SupportCenter /></MemoryRouter>));
  await act(async () => {});
  await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Entrega')).click());
  await act(async () => {});
}
const escrever = async (valor) => {
  const caixa = host.querySelector('textarea[aria-label="Mensagem de atendimento"]');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  await act(async () => { setter.call(caixa, valor); caixa.dispatchEvent(new Event('input', { bubbles: true })); });
};
const naCaixa = () => host.querySelector('textarea[aria-label="Mensagem de atendimento"]').value;
const pedido = async (assunto) => {
  await act(async () => [...host.querySelectorAll('button')].find((b) => b.className.includes('rounded-xl') && b.textContent.includes(assunto)).click());
  await act(async () => {});
};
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

describe('Atendimento: cada pedido com o que é seu', () => {
  const OUTRO = { ...PEDIDO, id: 'p2', customer_id: 'c2', subject: 'Factura', ticket_number: 1002, customer: { name: 'Rui' } };

  it('o que se escreve para um cliente não passa para a conversa de outro, e volta com a dele', async () => {
    await abrirPedido([PEDIDO, OUTRO]);
    await escrever('Ana, a sua encomenda sai hoje.');
    await pedido('Factura');
    expect(naCaixa()).toBe('');
    await escrever('Rui, segue a factura.');
    await pedido('Entrega');
    expect(naCaixa()).toBe('Ana, a sua encomenda sai hoje.');
    await act(async () => botao('Enviar mensagem').click());
    await act(async () => {});
    expect(api.sendSupportMessage).toHaveBeenCalledWith('p1', 'Ana, a sua encomenda sai hoje.');
    expect(naCaixa()).toBe('');
    await pedido('Factura');
    expect(naCaixa()).toBe('Rui, segue a factura.');
  });

  it('as mensagens de um pedido que chegam tarde não aparecem noutro', async () => {
    let largar;
    const mensagem = (thread, body) => [{ id: `${thread}-1`, thread_id: thread, sender_id: 'x', author_kind: 'customer', body, created_at: '2026-12-01T09:00:00Z' }];
    api.listSupportMessages.mockImplementation((id) => (id === 'p1' ? new Promise((r) => { largar = () => r(mensagem('p1', 'Sou a Ana.')); }) : Promise.resolve(mensagem('p2', 'Sou o Rui.'))));
    await abrirPedido([PEDIDO, OUTRO]);
    expect(host.querySelector('[data-support-messages]').textContent).toContain('A carregar');
    await pedido('Factura');
    await act(async () => largar());
    expect(host.querySelector('[data-support-messages]').textContent).toContain('Sou o Rui.');
    expect(host.querySelector('[data-support-messages]').textContent).not.toContain('Sou a Ana.');
    api.listSupportMessages.mockImplementation(async () => []);
  });

  it('um pedido novo, que ninguém da equipa abriu, conta como por ler', async () => {
    const agora = '2026-12-01T09:00:00Z';
    const lido = { ...PEDIDO, id: 'p3', subject: 'Já visto', staff_last_read_at: '2026-12-01T09:00:01Z' };
    api.listSupportThreads.mockResolvedValue([{ ...PEDIDO, last_message_at: agora, staff_last_read_at: agora }, lido]);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root.render(<MemoryRouter><SupportCenter /></MemoryRouter>));
    await act(async () => {});
    expect(botao('Conversas (1)')).toBeTruthy();
    expect([...host.querySelectorAll('button')].find((b) => b.textContent.includes('Já visto')).textContent).not.toContain('Por ler');
  });

  it('«Conversas» volta à lista (no telemóvel, o pedido aberto toma o lugar dela)', async () => {
    await abrirPedido();
    expect(host.querySelector('input[aria-label="Pesquisar conversas"]').closest('.max-lg\\:hidden')).toBeTruthy();
    const voltar = [...host.querySelectorAll('section button')].find((b) => b.textContent.trim() === 'Conversas');
    await act(async () => voltar.click());
    expect(host.querySelector('input[aria-label="Pesquisar conversas"]').closest('.max-lg\\:hidden')).toBeNull();
  });
});
