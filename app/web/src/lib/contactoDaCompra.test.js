// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { contactoDaCompra } from '@/lib/contactoDaCompra';

describe('contactoDaCompra', () => {
  it('distingue o email do telefone', () => {
    expect(contactoDaCompra(' maria@exemplo.ao ')).toEqual({ email: 'maria@exemplo.ao' });
    expect(contactoDaCompra('923 456 789')).toEqual({ phone: '923 456 789' });
    expect(contactoDaCompra('+244 923 456 789')).toEqual({ phone: '+244 923 456 789' });
  });
  it('sem nada que sirva, é null', () => {
    for (const v of ['', null, 'maria', '+244 ', '923']) expect(contactoDaCompra(v)).toBeNull();
  });
});
