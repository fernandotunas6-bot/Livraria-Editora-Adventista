// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { contactoDaCompra, faltaNoContacto } from './orderContact';

describe('contacto da compra', () => {
  it('distingue o email do telefone', () => {
    expect(contactoDaCompra(' ana@exemplo.invalid ')).toEqual({ email: 'ana@exemplo.invalid', phone: '' });
    expect(contactoDaCompra('+244 923 456 789')).toEqual({ email: '', phone: '+244 923 456 789' });
    expect(contactoDaCompra(undefined)).toEqual({ email: '', phone: '' });
  });

  it('diz o que falta, e nada quando serve', () => {
    expect(faltaNoContacto('ana@exemplo.invalid')).toBe('');
    expect(faltaNoContacto('923 456 789')).toBe('');
    expect(faltaNoContacto('')).toMatch(/Escreva o email ou o telefone/);
    expect(faltaNoContacto('ana@exemplo')).toMatch(/incompleto/);
    expect(faltaNoContacto('92345')).toMatch(/9 algarismos/);
  });
});
