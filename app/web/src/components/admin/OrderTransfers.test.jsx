// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { ESTADOS_DA_TRANSFERENCIA, linhaDaTransferencia } from './OrderTransfers';

describe('as transferências entre lojas de uma encomenda', () => {
  const nomes = new Map([['cat', 'Catumbela'], ['hua', 'Huambo']]);

  it('dizem quantos, que livro e de onde para onde', () => {
    expect(linhaDaTransferencia({ quantidade: 2, titulo: 'O Grande Conflito', de_loja: 'cat', para_loja: 'hua' }, nomes))
      .toBe('2 × O Grande Conflito: Catumbela → Huambo');
    expect(linhaDaTransferencia({ quantidade: 1, titulo: '', de_loja: 'x', para_loja: 'hua' }, nomes))
      .toBe('1 × livro: outra loja → Huambo');
  });

  it('andam pela ordem: pedida, enviada, recebida (e só a pedida se cancela)', () => {
    expect(ESTADOS_DA_TRANSFERENCIA.pedida.seguinte).toBe('enviada');
    expect(ESTADOS_DA_TRANSFERENCIA.enviada.seguinte).toBe('recebida');
    expect(ESTADOS_DA_TRANSFERENCIA.recebida.seguinte).toBeNull();
    expect(ESTADOS_DA_TRANSFERENCIA.cancelada.seguinte).toBeNull();
  });
});
