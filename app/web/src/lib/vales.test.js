// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import casos from './vales.casos.json';
import { descontoDoVale, linhasDoCarrinho, valePorUnidade, valesQueServem } from './vales';

describe('o vale repartido pelos livros (os mesmos casos correm na base de dados)', () => {
  it.each(casos.map((c) => [c.nome, c]))('%s', (_, caso) => {
    const linhas = caso.itens.map(([price, quantity]) => ({ price, quantity }));
    expect(valePorUnidade(linhas, caso.valor)).toEqual(caso.por_unidade);
    expect(descontoDoVale(linhas, caso.valor)).toBe(caso.desconto);
  });
});

describe('os vales que servem', () => {
  const agora = Date.parse('2026-12-24T12:00:00Z');
  const linhas = [{ price: 3000, quantity: 1 }];
  const vale = (id, extra = {}) => ({ id, valor: 500, minimo: 0, valido_ate: '2027-01-30T00:00:00Z', ...extra });
  it('fora do prazo ou abaixo do mínimo não servem; o que desconta mais vem primeiro', () => {
    const r = valesQueServem([vale('a'), vale('b', { valor: 1000 }), vale('c', { minimo: 3001 }), vale('d', { valido_ate: '2026-12-24T11:00:00Z' }), vale('e', { minimo: 3000 })], linhas, agora);
    expect(r.map((v) => v.id)).toEqual(['b', 'a', 'e']);
  });
  it('com o mesmo desconto, primeiro o que acaba mais cedo', () => {
    expect(valesQueServem([vale('a'), vale('b', { valido_ate: '2027-01-02T00:00:00Z' })], linhas, agora).map((v) => v.id)).toEqual(['b', 'a']);
  });
  it('sem vales ou sem livros', () => {
    expect(valesQueServem(null, linhas, agora)).toEqual([]);
    expect(valesQueServem([vale('a')], [], agora)).toEqual([]);
  });
});

it('as linhas do carrinho levam o preço em promoção', () => {
  expect(linhasDoCarrinho([{ variant: { price_in_cents: 300000, sale_price_in_cents: 250000 }, quantity: 2 }, { variant: { price_in_cents: 70050, sale_price_in_cents: null }, quantity: 1 }]))
    .toEqual([{ price: 2500, quantity: 2 }, { price: 700.5, quantity: 1 }]);
});
