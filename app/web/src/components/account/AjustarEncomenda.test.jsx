import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { customerAdjustBlock } from '@/lib/customerOrders';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const sugestoes = vi.fn(async () => [
  { id: 'b2', title: 'O Lar Adventista', author: 'Ellen G. White', cover: '', price: 9000, stock: 5, diferenca: 2000 },
]);
const trocar = vi.fn(async () => ({ total: 12000, diferenca: 2000, titulo: 'O Lar Adventista' }));
vi.mock('@/lib/clienteEncomendaApi', () => ({
  sugestoesDeTroca: (...a) => sugestoes(...a),
  trocarLivro: (...a) => trocar(...a),
  ajustarEncomenda: vi.fn(),
  municipiosDaProvincia: vi.fn(async () => []),
}));
const cancelOrder = vi.fn(async () => ({ ok: true }));
vi.mock('@/api/PlatformApi', () => ({ cancelOrder: (...a) => cancelOrder(...a), getPaymentMethods: vi.fn(async () => ({ methods: [] })) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { default: CancelOrderDialog, textoDiferenca } = await import('./CancelOrderDialog');
const { alteracoesDoCliente } = await import('./AjustarEncomendaDialog');

const order = (extra = {}) => ({
  id: 'o1', order_number: 'ENC-1', status: 'pending', delivery_status: 'received', payment_status: 'pending', amount_paid: 0,
  shipping_method: 'express', items: [{ book_id: 'b1', title: '111 Dicas', quantity: 1, price: 7000 }], ...extra,
});

describe('até quando o cliente ajusta (a mesma regra da base de dados)', () => {
  it('a morada até a loja começar a preparar; o pagamento e a troca também sem pagamento registado', () => {
    expect(customerAdjustBlock(order())).toBeNull();
    expect(customerAdjustBlock(order({ delivery_status: 'confirmed', status: 'confirmed' }))).toBeNull();
    expect(customerAdjustBlock(order({ delivery_status: 'preparing' }))).toMatch(/a preparar/);
    expect(customerAdjustBlock(order({ status: 'cancelled' }))).toMatch(/cancelada/);
    expect(customerAdjustBlock(order({ delivery_status: 'delivered' }))).toMatch(/entregue/);
    expect(customerAdjustBlock(order({ amount_paid: 3000, payment_status: 'partially_paid' }))).toBeNull();
    expect(customerAdjustBlock(order({ amount_paid: 3000, payment_status: 'partially_paid' }), { dinheiro: true })).toMatch(/pagamento/);
    expect(customerAdjustBlock(order({ payment_status: 'awaiting_confirmation' }), { dinheiro: true })).toMatch(/pagamento/);
  });
});

describe('o que o cliente mudou', () => {
  it('só os campos diferentes, sem espaços a mais', () => {
    const o = { delivery_street: 'Rua 1', phone: '923000000', delivery_reference: null };
    expect(alteracoesDoCliente(o, { delivery_street: 'Rua 1 ', phone: '923 111 222', delivery_reference: '' })).toEqual({ phone: '923 111 222' });
    expect(alteracoesDoCliente(o, { delivery_gps_lat: -12.3, delivery_gps_lng: 16.9 })).toEqual({ delivery_gps_lat: -12.3, delivery_gps_lng: 16.9 });
    expect(alteracoesDoCliente(o, {})).toEqual({});
  });

  it('a diferença da troca dita ao cliente', () => {
    expect(textoDiferenca(2000)).toMatch(/^mais Kz.2.?000$/);
    expect(textoDiferenca(-1500)).toMatch(/^menos Kz.1.?500$/);
    expect(textoDiferenca(0)).toBe('o mesmo preço');
  });
});

describe('anular a encomenda', () => {
  let root;
  let host;
  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    document.body.innerHTML = '';
    vi.clearAllMocks();
  });
  async function mount(props) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root.render(<MemoryRouter><CancelOrderDialog orderNumber="ENC-1" order={order()} onClose={() => {}} {...props} /></MemoryRouter>));
  }

  it('sem conta, pede para entrar (a senha confirma que é o dono)', async () => {
    await mount({ user: null });
    expect(document.body.textContent).toContain('entre na sua conta');
    expect(document.body.querySelector('#cancel-senha')).toBeNull();
  });

  it('com conta, pede a senha e só anula com ela', async () => {
    await mount({ user: { id: 'u1' } });
    const anular = [...document.body.querySelectorAll('button')].find((b) => b.textContent.includes('Anular a encomenda'));
    expect(anular.disabled).toBe(true);
    const senha = document.body.querySelector('#cancel-senha');
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      set.call(senha, 'segredo123');
      senha.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(anular.disabled).toBe(false);
    await act(async () => { anular.click(); });
    expect(cancelOrder).toHaveBeenCalledWith({ orderNumber: 'ENC-1', reason: '', password: 'segredo123' });
  });

  it('antes de anular, propõe trocar por um livro parecido, com a diferença', async () => {
    await mount({ user: { id: 'u1' } });
    expect(document.body.textContent).toContain('Em vez de anular, troque por um livro parecido');
    const ver = [...document.body.querySelectorAll('button')].find((b) => b.textContent === 'Ver parecidos');
    await act(async () => { ver.click(); });
    expect(sugestoes).toHaveBeenCalledWith('o1', 'b1');
    const opcao = [...document.body.querySelectorAll('button[aria-pressed]')].find((b) => b.textContent.includes('O Lar Adventista'));
    expect(opcao.textContent).toMatch(/mais Kz.2.?000/);
    await act(async () => { opcao.click(); });
    const confirmar = [...document.body.querySelectorAll('button')].find((b) => b.textContent.includes('Confirmar a troca'));
    await act(async () => { confirmar.click(); });
    expect(trocar).toHaveBeenCalledWith('o1', 'b1', 'b2');
  });

  it('com pagamento registado, não propõe a troca (é com a loja)', async () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root.render(<MemoryRouter><CancelOrderDialog orderNumber="ENC-1" order={order({ amount_paid: 3000, payment_status: 'partially_paid' })} user={{ id: 'u1' }} onClose={() => {}} /></MemoryRouter>));
    expect(document.body.textContent).not.toContain('Em vez de anular');
  });
});
