import { describe, expect, it } from 'vitest';
import { emptyText, filterCounts, filterNotifications, groupByDay, kindOf } from './notificationKinds';

const N = (id, kind, created_at, read_at = null) => ({ id, kind, created_at, read_at, title: id });

describe('notificationKinds', () => {
  it('dá um tipo seguro aos tipos que o site não conhece', () => {
    expect(kindOf({ kind: 'colportagem' }).label).toBe('Colportagem');
    expect(kindOf({ kind: 'novo-tipo' })).toMatchObject({ label: 'Aviso', filter: 'outros' });
    expect(kindOf(null).filter).toBe('outros');
  });

  it('filtra por ler e por tipo; pagamentos e reposições contam como encomendas', () => {
    const items = [N('a', 'order', '2026-12-19T08:00:00Z'), N('b', 'payment', '2026-12-19T07:00:00Z', '2026-12-19T07:30:00Z'),
      N('c', 'reposicao', '2026-12-18T07:00:00Z'), N('d', 'colportagem', '2026-12-18T06:00:00Z')];
    expect(filterNotifications(items, 'todos')).toHaveLength(4);
    expect(filterNotifications(items, 'por-ler').map((n) => n.id)).toEqual(['a', 'c', 'd']);
    expect(filterNotifications(items, 'encomendas').map((n) => n.id)).toEqual(['a', 'b', 'c']);
    expect(filterNotifications(items, 'colportagem').map((n) => n.id)).toEqual(['d']);
    expect(filterNotifications(undefined, 'todos')).toEqual([]);
  });

  it('mostra só os filtros com avisos, além de «Todos» e «Por ler», com os números', () => {
    const counts = filterCounts([N('a', 'order', '2026-12-19T08:00:00Z'), N('b', 'delivery', '2026-12-19T07:00:00Z', '2026-12-19T07:30:00Z')]);
    expect(counts.map((f) => f.id)).toEqual(['todos', 'por-ler', 'encomendas', 'entregas']);
    expect(counts.find((f) => f.id === 'todos')).toMatchObject({ total: 2, unread: 1 });
    expect(counts.find((f) => f.id === 'entregas')).toMatchObject({ total: 1, unread: 0 });
    expect(filterCounts([]).map((f) => f.id)).toEqual(['todos', 'por-ler']);
  });

  it('agrupa por dia em hora de Luanda (a meia-noite de Luanda é às 23h UTC)', () => {
    const now = Date.parse('2026-12-19T10:00:00Z'); // 11h em Luanda
    const groups = groupByDay([
      N('hoje-cedo', 'order', '2026-12-18T23:30:00Z'), // 00h30 de 19/12 em Luanda: hoje
      N('ontem', 'order', '2026-12-18T22:30:00Z'), // 23h30 de 18/12 em Luanda: ontem
      N('semana', 'order', '2026-12-14T10:00:00Z'),
      N('antigo', 'order', '2026-11-30T10:00:00Z'),
      N('sem-data', 'order', 'nao-e-data'),
    ], now);
    expect(groups.map((g) => [g.label, g.items.map((n) => n.id)])).toEqual([
      ['Hoje', ['hoje-cedo']],
      ['Ontem', ['ontem']],
      ['Esta semana', ['semana']],
      ['Mais antigos', ['antigo', 'sem-data']],
    ]);
    expect(groupByDay([], now)).toEqual([]);
  });

  it('tem uma frase para o vazio de cada filtro', () => {
    expect(emptyText('por-ler').title).toBe('Está tudo lido');
    expect(emptyText('colportagem').body).toMatch(/guias/);
    expect(emptyText('qualquer').title).toBe('Sem avisos por agora');
  });
});
