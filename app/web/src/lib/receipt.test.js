// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { buildReceiptText, receiptBrand, receiptFromOrder, receiptTitle } from './receipt';

describe('recibo ou nota de encomenda', () => {
  it('só se chama "Recibo" com o pagamento confirmado', () => {
    expect(receiptTitle({ paymentStatus: 'paid' })).toBe('Recibo');
    for (const s of ['pending', 'awaiting_confirmation', 'partially_paid', 'failed', 'refunded', '', undefined]) {
      expect(receiptTitle({ paymentStatus: s })).toBe('Nota de encomenda');
    }
  });

  it('o texto diz o mesmo que o documento', () => {
    const o = { id: 'x', order_number: 'ENC-1', items: [{ title: 'Livro', quantity: 2, price: 5750 }], total: 11500, payment_status: 'partially_paid', amount_paid: 6000 };
    expect(buildReceiptText(receiptFromOrder(o))).toContain('NOTA DE ENCOMENDA — ');
    expect(buildReceiptText(receiptFromOrder({ ...o, payment_status: 'paid' }))).toContain('*RECIBO — ');
  });

  it('da base de dados para o recibo: as contas, a assinatura e o que está pago', () => {
    const r = receiptFromOrder({ id: 'x', order_number: 'ENC-2', items: [{ title: 'Livro', quantity: 2, price: 5750 }], total: 12500, shipping_cost: 1000, amount_paid: '6000', checkout_signature_data: 'data:…' });
    expect(r).toMatchObject({ orderNumber: 'ENC-2', subtotal: 11500, shippingCost: 1000, total: 12500, amountPaid: 6000, checkoutSignature: 'data:…' });
    expect(receiptBrand({ site_name: 'L', company_nif: '541', company_legal_name: 'LEA' })).toMatchObject({ name: 'L', nif: '541', legalName: 'LEA' });
  });
});
