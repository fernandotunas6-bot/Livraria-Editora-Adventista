// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { buildWhatsAppOrderMessage } from './whatsapp';

const liso = (s) => s.replace(/[\u00a0\u202f]/g, ' ');
const encomenda = {
  orderNumber: 'ENC-7', customerName: 'Ana', email: '', phone: '+244 923 000 000', shippingMethod: 'delivery',
  address: 'Rua 12, Bairro Azul, Lobito', city: 'Lobito', items: [{ title: 'O Desejado', quantity: 2, price: 5750 }, { title: 'Camisola (M)', quantity: 1, price: 900 }],
  vale: 1000, shippingCost: 1500, total: 12900, paymentMethod: 'Transferência', notes: 'De tarde',
};

describe('a encomenda escrita para o WhatsApp da livraria', () => {
  it('leva a morada, o que custou cada livro, o vale e os portes: as contas batem certo com o total', () => {
    const m = liso(buildWhatsAppOrderMessage(encomenda));
    expect(m).toContain('📍 Rua 12, Bairro Azul, Lobito');
    expect(m).toMatch(/2× O Desejado — Kz 11 ?500/);
    expect(m).toContain('1× Camisola (M) — Kz 900');
    expect(m).toMatch(/Vale da casa: -Kz 1 ?000/);
    expect(m).toMatch(/Envio: Kz 1 ?500/);
    expect(m).toMatch(/\*Total: Kz 12 ?900\*/);
    expect(m).not.toMatch(/undefined|📧/);
  });

  it('levantamento e edição digital dizem-se; sem vale nem portes, não há linhas a zero', () => {
    const m = buildWhatsAppOrderMessage({ ...encomenda, shippingMethod: 'pickup', pickupStore: 'Lubango', vale: undefined, shippingCost: 0, notes: '' });
    expect(m).toContain('📍 Levantamento: Lubango');
    expect(m).not.toMatch(/Vale|Envio|Notas/);
    expect(buildWhatsAppOrderMessage({ ...encomenda, shippingMethod: 'digital' })).toContain('Edição digital');
  });
});
