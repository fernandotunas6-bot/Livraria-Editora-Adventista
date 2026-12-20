// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { relatorioDoMesHtml } from '@/lib/colporteurPrint';
import { relatoriosPorMes } from '@/lib/livrosProprios';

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

describe('relatorioDoMesHtml', () => {
  const html = relatorioDoMesHtml({
    colporteur: COLPORTOR, mes: MES, livros: [{ id: 'b2', title: 'Vida de Jesus' }], estados: { validado: 'Validado', enviado: 'Por validar' },
  });

  it('o mês, o colportor e as semanas pela ordem do calendário', () => {
    expect(html).toContain('Relatório do mês · Dezembro de 2026');
    expect(html).toContain('Ana Colportora · CPT-0001');
    expect(html).toContain('IASD Central · distrito de Huambo');
    expect(html.indexOf('<td>07/12</td>')).toBeLessThan(html.indexOf('<td>14/12</td>'));
    expect(html).toContain('Por validar');
    expect(html).toContain('1 relatório ainda está por validar');
  });

  it('as vendas à consignação e as dos livros próprios à parte, e os livros vendidos', () => {
    expect(html).toContain('Livros à consignação vendidos</span>3 ·');
    expect(html).toContain('Livros próprios vendidos</span>3 ·');
    expect(html).toMatch(/<td>Vida de Jesus<\/td><td>LIV-2<\/td><td class="n">0<\/td><td class="n">3<\/td>/);
    expect(html).toMatch(/<td>O Grande Conflito<\/td><td>LIV-1<\/td><td class="n">3<\/td><td class="n">0<\/td>/);
  });

  it('as experiências vão escapadas e assinam três pessoas', () => {
    expect(html).toContain('estudos &lt;b&gt;bíblicos&lt;/b&gt;.');
    expect(html).toContain('<div>O Colportor</div><div>O Pastor da Igreja</div><div>O Director de Publicações</div>');
  });
});
