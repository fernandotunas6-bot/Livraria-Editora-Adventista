// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  abrirComprovativo: vi.fn(), confirmOrderPayment: vi.fn(), getOrderPayments: vi.fn(), recordOrderPayment: vi.fn(),
  recordOrderRefund: vi.fn(), rejectOrderPayment: vi.fn(), voidOrderPayment: vi.fn(),
  getPaymentMethods: async () => ({ methods: [{ code: 'transferencia', name: 'Transferência', type: 'transfer' }, { code: 'multicaixa', name: 'Multicaixa', type: 'p2p' }] }),
}));
vi.mock('@/api/PlatformApi', () => api);
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
import OrderPaymentsPanel from './OrderPaymentsPanel';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const PAGAMENTO = {
  id: 'p1', kind: 'payment', status: 'reported', amount: 9000, method_code: 'transferencia', method_name: 'Transferência', reference: '',
  source: 'customer', created: '2026-12-24T10:00:00Z', duplicates: [], proof_path: '', proof_duplicates: [],
};
const COM_PDF = { ...PAGAMENTO, proof_path: 'o1/comprovativo-a.pdf', proof_name: 'BAI.pdf', proof_type: 'application/pdf', proof_size: 2048, proof_at: '2026-12-24T10:00:00Z' };
let raiz; let caixa;
const abrir = async (pagamento, props = {}) => {
  api.getOrderPayments.mockResolvedValue({ order: { payment_status: 'awaiting_confirmation', total: 9000, amount_paid: 0 }, payments: [pagamento] });
  await act(async () => { raiz.render(<OrderPaymentsPanel order={{ id: 'o1', total: 9000 }} canConfirm {...props} />); });
};

describe('os pagamentos de uma encomenda, no painel', () => {
  beforeEach(() => {
    Object.values(api).forEach((f) => f.mockReset?.());
    api.abrirComprovativo.mockResolvedValue('https://ficheiros.exemplo/assinado');
    caixa = document.createElement('div'); document.body.append(caixa); raiz = createRoot(caixa);
  });
  afterEach(() => { act(() => raiz.unmount()); caixa.remove(); });

  it('o comprovativo abre-se num separador novo, com um endereço temporário', async () => {
    await abrir(COM_PDF);
    const ligacao = [...caixa.querySelectorAll('a')].find((a) => a.textContent.includes('Ver o comprovativo'));
    expect(api.abrirComprovativo).toHaveBeenCalledWith('o1/comprovativo-a.pdf');
    expect(ligacao.href).toBe('https://ficheiros.exemplo/assinado');
    expect(ligacao.target).toBe('_blank');
    expect(ligacao.textContent).toContain('BAI.pdf · 2 KB');
  });

  it('se não abrir, diz-se, e não fica uma ligação morta', async () => {
    api.abrirComprovativo.mockRejectedValue(new Error('x'));
    await abrir(COM_PDF);
    expect(caixa.textContent).toContain('O comprovativo não abriu');
    expect(caixa.querySelector('a')).toBeNull();
  });

  it('o mesmo documento noutra encomenda é assinalado', async () => {
    await abrir({ ...COM_PDF, proof_duplicates: [{ order_id: 'o9', order_number: 'ENC-9', status: 'confirmed' }] });
    expect(caixa.textContent).toContain('O mesmo comprovativo foi enviado em ENC-9');
  });

  it('uma transferência sem comprovativo assinala-se; no Multicaixa não', async () => {
    await abrir({ ...PAGAMENTO, reference: 'TRF-1' });
    expect(caixa.textContent).toContain('Sem comprovativo');
    await act(async () => raiz.unmount());
    raiz = createRoot(caixa);
    await abrir({ ...PAGAMENTO, reference: 'MCX-1', method_code: 'multicaixa' });
    expect(caixa.textContent).not.toContain('Sem comprovativo');
  });

  it('o que o cliente trocou fica recolhido, abaixo do que está por verificar', async () => {
    const trocado = { ...COM_PDF, id: 'p0', status: 'rejected', decision_reason: 'Substituída pelo cliente por outro comprovativo.', proof_name: 'antigo.pdf' };
    api.getOrderPayments.mockResolvedValue({ order: { payment_status: 'awaiting_confirmation', total: 9000, amount_paid: 0 }, payments: [trocado, COM_PDF] });
    await act(async () => { raiz.render(<OrderPaymentsPanel order={{ id: 'o1', total: 9000 }} canConfirm />); });
    const recolhido = caixa.querySelector('details');
    expect(recolhido.open).toBe(false);
    expect(recolhido.textContent).toContain('antigo.pdf');
    expect(caixa.querySelector('ul > li').textContent).toContain('BAI.pdf');
  });

  it('pede-se outro ao cliente com o motivo', async () => {
    api.rejectOrderPayment.mockResolvedValue({});
    await abrir(COM_PDF);
    const botao = (texto) => [...caixa.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
    await act(async () => botao('Não confirmar').click());
    await act(async () => botao('O comprovativo não se lê').click());
    await act(async () => botao('Enviar ao cliente').click());
    expect(api.rejectOrderPayment).toHaveBeenCalledWith('p1', 'O comprovativo não se lê');
  });
});
