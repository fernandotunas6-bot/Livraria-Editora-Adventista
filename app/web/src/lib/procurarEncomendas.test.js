// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { encomendaCorresponde } from '@/lib/procurarEncomendas';

const O = {
  id: 'abc', order_number: 'ENC-67P6I6QJ3', customer_name: 'Maria da Conceição', customer_email: 'maria@exemplo.ao', phone: '+244 923 456 789',
  payment_reference: 'TRF-0042', items: [{ book_code: 'LIV-063', title: 'O Desejado de Todas as Nações' }],
};
const acha = (q) => encomendaCorresponde(O, q);

describe('encomendaCorresponde', () => {
  it('o telefone, escrito de qualquer maneira', () => {
    for (const q of ['923456789', '923 456 789', '+244923456789', '244 923456789', '456 789']) expect(acha(q), q).toBe(true);
    expect(acha('923456780')).toBe(false);
  });
  it('o nome com ou sem acentos, o número, o email e a referência', () => {
    for (const q of ['conceicao', 'CONCEIÇÃO', '67p6i6', 'maria@', 'trf-0042', '']) expect(acha(q), q).toBe(true);
    expect(acha('joana')).toBe(false);
  });
  it('os produtos: o código tem de ser esse, o nome basta uma parte', () => {
    expect(acha('liv63')).toBe(true);
    expect(acha('LIV-064')).toBe(false);
    expect(acha('desejado de todas as nacoes')).toBe(true);
  });
});
