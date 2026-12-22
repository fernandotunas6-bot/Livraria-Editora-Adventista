import { describe, expect, it } from 'vitest';
import { emptyText, filterCounts, filterNotifications, filtrarAssuntos, groupByDay, juntarPorAssunto, kindOf, partesDaLista, pedeResposta } from './notificationKinds';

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

  it('junta por assunto: a encomenda (pelo número ou pelo endereço), a conversa e a publicação; o resto fica sozinho', () => {
    const items = [
      { ...N('oferta', 'colportagem', '2026-12-19T06:00:00Z'), title: 'Entrega para si — LEA-1', href: '/colportor?tab=entregas&encomenda=o1' },
      { ...N('retirada', 'colportagem', '2026-12-19T08:00:00Z'), title: 'Oferta passada a outro — LEA-1', order_id: 'o1' },
      { ...N('gosto', 'community', '2026-12-18T08:00:00Z', '2026-12-18T09:00:00Z'), href: '/comunidade/p/p1' },
      { ...N('resposta', 'community', '2026-12-18T07:00:00Z'), href: '/comunidade/p/p1' },
      { ...N('guia-1', 'colportagem', '2026-12-17T08:00:00Z'), href: '/colportor?tab=livros' },
      { ...N('guia-2', 'colportagem', '2026-12-17T07:00:00Z'), href: '/colportor?tab=livros' },
    ];
    const assuntos = juntarPorAssunto(items);
    expect(assuntos.map((a) => [a.ultimo.id, a.anteriores.map((n) => n.id), a.porLer, a.pede])).toEqual([
      ['retirada', ['oferta'], ['retirada', 'oferta'], false], // a oferta já passou a outro: não pede resposta
      ['gosto', ['resposta'], ['resposta'], false],
      ['guia-1', [], ['guia-1'], false],
      ['guia-2', [], ['guia-2'], false],
    ]);
    expect(filtrarAssuntos(assuntos, 'comunidade').map((a) => a.ultimo.id)).toEqual(['gosto']);
    expect(filtrarAssuntos(assuntos, 'por-ler')).toHaveLength(4);
    expect(juntarPorAssunto(undefined)).toEqual([]);
  });

  it('os avisos da mesma conversa privada ficam numa linha', () => {
    const items = ['m1', 'm2'].map((id, i) => ({ ...N(id, 'community', `2026-12-18T0${8 - i}:00:00Z`), href: '/comunidade/mensagens/leitor-abc' }));
    expect(juntarPorAssunto(items)).toHaveLength(1);
  });

  it('o que espera resposta vem primeiro, e deixa de vir depois de lido', () => {
    const now = Date.parse('2026-12-19T10:00:00Z');
    const devolvido = { ...N('d', 'colportagem', '2026-12-15T08:00:00Z'), title: 'Relatório da semana de 07/12 devolvido', href: '/colportor?tab=relatorio&semana=2026-12-07' };
    const guia = { ...N('g', 'colportagem', '2026-12-19T08:00:00Z'), title: 'Guia GUI-1: 3 livros à consignação' };
    expect(pedeResposta(devolvido)).toBe(true);
    expect(pedeResposta({ ...devolvido, title: 'Relatório da semana de 07/12 validado' })).toBe(false);
    expect(partesDaLista(juntarPorAssunto([guia, devolvido]), now).map((g) => g.id)).toEqual(['pedem', 'hoje']);
    expect(partesDaLista(juntarPorAssunto([guia, { ...devolvido, read_at: '2026-12-16T08:00:00Z' }]), now).map((g) => g.id)).toEqual(['hoje', 'semana']);
  });

  it('tem uma frase para o vazio de cada filtro', () => {
    expect(emptyText('por-ler').title).toBe('Está tudo lido');
    expect(emptyText('colportagem').body).toMatch(/guias/);
    expect(emptyText('qualquer').title).toBe('Sem avisos por agora');
  });
});
