// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { disponiveisNoRelatorio, mesDoRelatorio, nomeDoMes, relatoriosPorMes, vendasDoRelatorio } from './livrosProprios';

describe('os livros próprios no relatório', () => {
  const livros = [{ book_id: 'a', em_mao: 9 }, { book_id: 'b', em_mao: 0 }];
  it('os que tem em mão', () => {
    const d = disponiveisNoRelatorio(livros, null);
    expect(d.get('a')).toBe(9);
    expect(d.get('b')).toBe(0);
  });
  it('num relatório devolvido, os dele voltam a contar', () => {
    const r = { status: 'devolvido', sales: [{ book_id: 'b', qty: 2, source: 'proprio' }, { book_id: 'a', qty: 1, source: 'consignacao' }] };
    const d = disponiveisNoRelatorio(livros, r);
    expect(d.get('b')).toBe(2);
    expect(d.get('a')).toBe(9);
  });
  it('num rascunho não (a base de dados não os conta)', () => {
    expect(disponiveisNoRelatorio(livros, { status: 'rascunho', sales: [{ book_id: 'b', qty: 2, source: 'proprio' }] }).get('b')).toBe(0);
  });
});

describe('os relatórios por mês', () => {
  it('o mês é o do domingo da semana', () => {
    expect(mesDoRelatorio('2026-11-30')).toBe('2026-12');
    expect(mesDoRelatorio('2026-11-23')).toBe('2026-11');
    expect(nomeDoMes('2026-12')).toBe('Dezembro de 2026');
  });
  it('junta por mês, do mais recente, com a consignação e os próprios à parte', () => {
    const meses = relatoriosPorMes([
      { week_start: '2026-11-23', hours: 10, visits: 5, status: 'validado', commission_value: 3000,
        sales: [{ book_id: 'a', qty: 2, source: 'consignacao', unit_price: 5000 }, { book_id: 'b', qty: 1, source: 'proprio', unit_price: 3000 }] },
      { week_start: '2026-11-30', hours: 7.5, visits: 3, bible_studies: 1, status: 'enviado',
        sales: [{ book_id: 'b', qty: 4, source: 'proprio' }] },
      { week_start: '2026-12-07', hours: 5, status: 'validado', commission_value: 0, sales: [] },
    ]);
    expect(meses.map((m) => m.mes)).toEqual(['2026-12', '2026-11']);
    const dez = meses[0].totais;
    expect(dez).toMatchObject({ horas: 12.5, estudos: 1, validados: 1, porValidar: 1 });
    expect(dez.proprios).toEqual({ qtd: 4, valor: 0 });
    const nov = meses[1].totais;
    expect(nov.consignacao).toEqual({ qtd: 2, valor: 10000 });
    expect(nov.proprios).toEqual({ qtd: 1, valor: 3000 });
    expect(nov.comissao).toBe(3000);
  });
  it('as vendas de um relatório', () => {
    expect(vendasDoRelatorio({ sales: [{ qty: 2 }, { qty: 3, source: 'proprio' }] })).toEqual({ consignacao: 2, proprios: 3 });
  });
});
