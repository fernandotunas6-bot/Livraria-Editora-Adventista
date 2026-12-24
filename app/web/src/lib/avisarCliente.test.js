// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { avisoDaEncomenda, jaAvisado, notaDoAviso } from './avisarCliente';

const base = {
  order_number: 'LA-123', customer_name: 'Joana Mateus', status: 'pending', delivery_status: 'received', payment_status: 'pending',
  shipping_method: 'delivery', payment_method_code: 'entrega', payment_method_name: 'Pagamento na entrega', total: 10500, amount_paid: 0, amount_refunded: 0,
};
const aviso = (o, opcoes) => avisoDaEncomenda({ ...base, ...o }, opcoes);

describe('o aviso ao cliente pelo WhatsApp', () => {
  it('levantamento pronto: onde, quanto se paga lá, e a ligação só com o número', () => {
    const { titulo, texto } = aviso({ shipping_method: 'pickup', pickup_store: 'Loja do Huambo', delivery_status: 'shipped', payment_method_name: 'Pagar no balcão' });
    expect(titulo).toBe('Pronta a levantar');
    expect(texto).toMatch(/^Olá, Joana! A sua encomenda LA-123 está pronta\. Já a pode levantar em: Loja do Huambo\./);
    expect(texto).toMatch(/A pagar quando levantar: Kz 10\s500\./);
    expect(texto).toContain('/track?encomenda=LA-123');
    expect(texto).not.toMatch(/entrega/);
  });

  it('entrega: a caminho, com a data prevista, e o que se paga a quem entrega', () => {
    const { titulo, texto } = aviso({ delivery_status: 'shipped', estimated_delivery: '2026-12-28T00:00:00Z' });
    expect(titulo).toBe('A caminho');
    expect(texto).toContain('Chegada prevista: 28 de dezembro.');
    expect(texto).toMatch(/A pagar na entrega: Kz 10\s500\./);
  });

  it('transferência por pagar: pede o pagamento em vez de dizer que se prepara', () => {
    const o = { payment_method_code: 'transferencia', payment_method_name: 'Transferência bancária' };
    const { titulo, texto } = aviso(o, { upfront: true });
    expect(titulo).toBe('Falta pagar');
    expect(texto).toMatch(/Valor a pagar: Kz 10\s500 \(Transferência bancária\)\./);
    expect(aviso({ ...o, payment_status: 'awaiting_confirmation' }, { upfront: true }).texto).toContain('Estamos a confirmar o pagamento que nos indicou.');
    expect(aviso({ ...o, payment_status: 'paid', amount_paid: 10500 }, { upfront: true })).toMatchObject({ titulo: 'Pagamento confirmado' });
  });

  it('entregue e paga não fala de dinheiro; cancelada com dinheiro recebido fala da devolução', () => {
    expect(aviso({ status: 'delivered', delivery_status: 'delivered', payment_status: 'paid', amount_paid: 10500 }).texto).not.toMatch(/Kz/);
    const cancelada = aviso({ status: 'cancelled', payment_status: 'paid', amount_paid: 10500 });
    expect(cancelada.texto).toMatch(/devolução de Kz 10\s500/);
    expect(cancelada.texto).not.toContain('/track');
  });

  it('sabe se este passo já foi avisado, e por quem', () => {
    const linhas = [
      { at: '2026-12-23T08:00:00Z', quem: 'Rui', resumo: notaDoAviso('Encomenda confirmada') },
      { at: '2026-12-23T10:00:00Z', quem: 'Ana', resumo: notaDoAviso('Pronta a levantar') },
    ];
    expect(jaAvisado(linhas, 'Pronta a levantar').quem).toBe('Ana');
    expect(jaAvisado(linhas, 'Levantada')).toBeNull();
    expect(jaAvisado(null, 'Levantada')).toBeNull();
  });
});
