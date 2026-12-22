import { describe, expect, it, vi } from 'vitest';
import { textoDoPapel } from '../../../../packages/pdf/papel.js';

vi.mock('@/lib/supabaseClient', () => ({ supabase: { rpc: vi.fn() } }));

const {
  hojeEmLuanda, levantamentoPapel, linhasDoExcel, linhasDoResumo, periodo, periodoTexto, resumoDosLevantamentosPapel, saldoTexto, totaisDoResumo,
} = await import('./colporteurLevantamentos');

const L = {
  colportor: { code: 'CPT-0001', name: 'Ana <Colportora>', store: 'Livraria Adventista — Huambo' },
  periodo: { desde: '2026-12-01', ate: '2026-12-19' },
  totais: { levantados: 15, vendidos: 3, devolvidos: 2, em_mao: 10, valor_em_mao: 44000 },
  livros: [{ book_code: 'LIV-1', title: 'O Grande Conflito', levantados: 10, vendidos: 3, devolvidos: 0, comprados: 0, em_mao: 7, valor_em_mao: 35000 }],
  guias: [{ created: '2026-12-02T10:00:00Z', number: 'GUI-000001', kind: 'entrega', store: 'Huambo', qtd: 15, amount: 65000 }],
  dinheiro: { entregue: 10500, comissoes: 4500, saldo_inicio: 0, saldo_fim: 44000, movimentos: [{ entry_date: '2026-12-05', kind: 'pagamento_recebido', amount: -10500, description: '', reference: 'REC-1' }] },
  encomendas: [{ picked_up_at: '2026-12-06T09:00:00Z', order_number: 'LEA-77', store: 'Huambo', status: 'delivered', fee: 1500 }],
};

describe('colporteurLevantamentos', () => {
  it('o dia de hoje e os períodos em hora de Luanda', () => {
    const agora = Date.parse('2026-12-31T23:30:00Z'); // já 1 de Janeiro em Luanda
    expect(hojeEmLuanda(agora)).toBe('2027-01-01');
    expect(periodo('mes', agora)).toEqual({ desde: '2027-01-01', ate: '2027-01-01' });
    expect(periodo('mes-passado', agora)).toEqual({ desde: '2026-12-01', ate: '2026-12-31' });
    const dez = Date.parse('2026-12-19T10:00:00Z');
    expect(periodo('30', dez)).toEqual({ desde: '2026-11-20', ate: '2026-12-19' });
    expect(periodo('ano', dez)).toEqual({ desde: '2026-01-01', ate: '2026-12-19' });
    expect(periodo('mes-passado', Date.parse('2026-03-10T10:00:00Z'))).toEqual({ desde: '2026-02-01', ate: '2026-02-28' });
    expect(periodoTexto({ desde: '2026-12-01', ate: '2026-12-19' })).toBe('01/12/2026 a 19/12/2026');
  });

  it('o saldo em palavras', () => {
    expect(saldoTexto(44000)).toMatch(/^Deve à Livraria 44.000 Kz$/);
    expect(saldoTexto(-1500)).toMatch(/^A Livraria deve-lhe 1.500 Kz$/);
    expect(saldoTexto(0)).toBe('Contas certas');
  });

  it('o Excel de um colportor tem os livros, as guias, a conta e as encomendas', () => {
    const { cab, linhas } = linhasDoExcel(L);
    expect(cab).toHaveLength(10);
    expect(linhas.map((r) => r[0])).toEqual(['Livros', 'Guias', 'Conta', 'Encomendas levantadas']);
    expect(linhas[1]).toEqual(['Guias', '2026-12-02', 'GUI-000001', 'Entrega à consignação · Huambo', '', '', '', '', 15, 65000]);
    expect(linhas[2][3]).toBe('Pagamento recebido');
    expect(linhasDoExcel(null).linhas).toEqual([]);
  });

  it('o resumo: as linhas do Excel e os totais', () => {
    const linhas = [{ code: 'CPT-0001', name: 'Ana', guias: 3, levantados: 15, vendidos: 3, devolvidos: 2, em_mao: 10, valor_em_mao: 44000, levantado_valor: 65000, entregue: 10500, comissoes: 4500, saldo: 44000, encomendas: 1 },
      { code: 'CPT-0002', name: 'Bento', guias: 0, levantados: 0, vendidos: 0, devolvidos: 0, em_mao: 0, valor_em_mao: 0, levantado_valor: 0, entregue: 0, comissoes: 0, saldo: -500, encomendas: 0 }];
    expect(linhasDoResumo(linhas).linhas[0].slice(0, 5)).toEqual(['CPT-0001', 'Ana', '', 3, 15]);
    expect(totaisDoResumo(linhas)).toMatchObject({ guias: 3, levantados: 15, saldo: 43500, encomendas: 1 });
  });

  it('o papel diz os livros, as guias, o dinheiro e o saldo', () => {
    const html = textoDoPapel(levantamentoPapel(L));
    expect(html).toContain('CPT-0001 · Ana <Colportora>');
    expect(html).toContain('LIV-1 | O Grande Conflito | 10 | 3 | 0 | 0 | 7 |');
    expect(html).toContain('GUI-000001');
    expect(html).toContain('LEA-77');
    expect(html).toContain('Deve à Livraria');
    expect(html).toContain('01/12/2026 a 19/12/2026');
    const vazio = textoDoPapel(levantamentoPapel({ colportor: {}, periodo: L.periodo }));
    expect(vazio).toContain('Sem guias neste período.');
    expect(textoDoPapel(resumoDosLevantamentosPapel({ periodo: L.periodo, linhas: [] }))).toContain('Sem colportores.');
  });
});
