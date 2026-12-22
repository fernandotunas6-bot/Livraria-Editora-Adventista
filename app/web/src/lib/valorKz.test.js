// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { escreverKz, lerKz } from './valorKz';

describe('lerKz', () => {
  it.each([
    ['25000', 25000], ['25.000', 25000], ['25 000', 25000], ['25\u00a0000', 25000], ['25,000', 25000], ['1.250.000', 1250000],
    ['25.000,50', 25000.5], ['25 000,5', 25000.5], ['25,000.50', 25000.5], ['2500.50', 2500.5], ['2500,5', 2500.5], ['5000.00', 5000],
    ['25 000 Kz', 25000], ['Kz 1.500', 1500], ['0', 0], ['0,5', 0.5], ['25.', 25], ['-500', -500], ['−1.500', -1500],
    ['1234.560000001', 1234.56], [4000.125, 4000.13], [25.5, 25.5],
  ])('%s → %s', (texto, valor) => expect(lerKz(texto)).toBe(valor));

  it('vazio não é zero, e o que não se percebe não se adivinha', () => {
    expect([lerKz(''), lerKz('  '), lerKz(null), lerKz(undefined)]).toEqual([null, null, null, null]);
    for (const t of ['abc', '25.00.0', '1.234,567', '25 mil', '12.3456,7', '--5', '1.23.456']) expect(lerKz(t)).toBeNaN();
  });
});

it('escreverKz separa os milhares, e lê-se outra vez igual', () => {
  expect([25000, 1234.5, 999, 0, -1500, '', null, 'abc'].map(escreverKz)).toEqual(['25 000', '1 234,50', '999', '0', '-1 500', '', '', '']);
  for (const n of [1, 12, 123, 1234, 25000, 1250000, 25000.5, 0.05]) expect(lerKz(escreverKz(n))).toBe(n);
});
