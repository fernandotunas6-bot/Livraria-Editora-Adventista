// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { mesPapel } from '@/lib/colporteurPrint';
import { relatoriosPorMes } from '@/lib/livrosProprios';
import { textoDoPapel } from '../../../../packages/pdf/papel.js';

// O relatório do mês em papel, a partir dos relatórios arrumados por mês.
const REPORTS = [
  {
    id: 'r1', week_start: '2026-12-07', status: 'validado', hours: 20, visits: 30, prayers: 12, bible_studies: 2, interests: 1, baptisms: 0,
    commission_value: 6300, notes: 'Uma família pediu estudos <b>bíblicos</b>.',
    sales: [
      { book_id: 'b1', qty: 3, source: 'consignacao', unit_price: 5000, title: 'O Grande Conflito', book_code: 'LIV-1' },
      { book_id: 'b2', qty: 2, source: 'proprio', unit_price: 3000, title: 'Vida de Jesus', book_code: 'LIV-2' },
    ],
  },
  { id: 'r2', week_start: '2026-12-14', status: 'enviado', hours: 10, visits: 12, sales: [{ book_id: 'b2', qty: 1, source: 'proprio' }] },
];
const [MES] = relatoriosPorMes(REPORTS);
const COLPORTOR = { code: 'CPT-0001', full_name: 'Ana Colportora', church: { name: 'IASD Central', district: 'Huambo' } };

describe('o relatório do mês em papel', () => {
  const t = textoDoPapel(mesPapel({
    colporteur: COLPORTOR, mes: MES, livros: [{ id: 'b2', title: 'Vida de Jesus' }], estados: { validado: 'Validado', enviado: 'Por validar' },
  }));

  it('o mês, o colportor e as semanas pela ordem do calendário', () => {
    expect(t).toContain('Relatório do mês · Dezembro de 2026');
    expect(t).toContain('Ana Colportora · CPT-0001');
    expect(t).toContain('IASD Central · distrito de Huambo');
    expect(t.indexOf('07/12 |')).toBeGreaterThan(0);
    expect(t.indexOf('07/12 |')).toBeLessThan(t.indexOf('14/12 |'));
    expect(t).toContain('| Por validar');
    expect(t).toContain('1 relatório ainda está por validar');
  });

  it('as vendas à consignação e as dos livros próprios à parte, e os livros vendidos', () => {
    expect(t).toContain('Livros à consignação vendidos: 3 ·');
    expect(t).toContain('Livros próprios vendidos: 3 ·');
    expect(t).toContain('Vida de Jesus | LIV-2 | 0 | 3');
    expect(t).toContain('O Grande Conflito | LIV-1 | 3 | 0');
  });

  it('as experiências vão como se escreveram e assinam três pessoas', () => {
    expect(t).toContain('07/12: Uma família pediu estudos <b>bíblicos</b>.');
    expect(t).toContain('O Colportor | O Pastor da Igreja | O Director de Publicações');
  });
});
