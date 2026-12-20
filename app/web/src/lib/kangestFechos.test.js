// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { COLUNAS_DO_RESUMO, csvDoResumo, linhaDoResumo, resumirFechos } from '@/lib/kangestFechos';

const fecho = (id, loja, dia, quem, vendido, esperado, contado, obs = null, extra = {}) => ({
  id,
  store_id: loja,
  numero_z: id,
  posto: 'Caixa 1',
  aberta_em: `${dia}T08:00:00`,
  fechada_em: `${dia}T18:00:00`,
  operador: quem,
  fechado_por: quem,
  total_vendido: vendido,
  numerario_esperado: esperado,
  valor_contado: contado,
  online_total: 5000,
  online_incluidas: true,
  reconstruido: false,
  resumo: {
    sessao: { valor_inicial: 500000, observacoes: obs },
    documentos: 3,
    entradas: 0,
    saidas: 10000,
    por_modo: [{ codigo: 'NU', descricao: 'Numerário', total: vendido / 2 }, { codigo: 'MB', descricao: 'Multicaixa', total: vendido / 2 }],
    analise: { resumo: { vendas: 3, devolucoes: 1, devolvido: 2000, descontos: 100 } },
    online: { quantidade: 1 },
  },
  ...extra,
});
const lojas = { h: 'Huambo', l: 'Lubango' };

describe('o resumo dos fechos do painel', () => {
  const fechos = [
    fecho(1, 'h', '2026-12-01', 'Ana', 200000, 600000, 600000),
    fecho(2, 'l', '2026-12-01', 'Bento', 100000, 550000, 546000, 'Faltam 40 Kz'),
    fecho(3, 'h', '2026-12-02', 'Ana', 300000, 650000, 652000),
  ];
  const r = resumirFechos(fechos, (id) => lojas[id]);

  it('soma as vendas, os pagamentos e as vendas online', () => {
    expect(r.fechos).toBe(3);
    expect(r.total_vendido).toBe(600000);
    expect(r.documentos).toBe(9);
    expect(r.por_modo.map((m) => [m.codigo, m.total])).toEqual([['NU', 300000], ['MB', 300000]]);
    expect(r.online).toEqual({ quantidade: 3, total: 15000 });
    expect(r.vendas).toEqual({ vendas: 9, devolucoes: 3, devolvido: 6000, descontos: 300 });
  });

  it('a gaveta: as sobras e as faltas à parte, e as diferenças sem explicação', () => {
    expect(r.gaveta).toMatchObject({ fundo: 1500000, saidas: 30000, esperado: 1800000, contado: 1798000, sobras: 2000, faltas: 4000, diferenca: -2000 });
    expect(r.gaveta.com_diferenca).toBe(2);
    expect(r.gaveta.sem_explicacao).toBe(1);
  });

  it('por dia, por quem fechou e por loja', () => {
    expect(r.por_dia).toEqual([
      { dia: '2026-12-01', fechos: 2, vendido: 300000, diferenca: -4000 },
      { dia: '2026-12-02', fechos: 1, vendido: 300000, diferenca: 2000 },
    ]);
    expect(r.por_operador.find((o) => o.nome === 'Ana')).toMatchObject({ fechos: 2, sobras: 2000, faltas: 0 });
    expect(r.por_loja.map((l) => [l.loja, l.fechos])).toEqual([['Huambo', 2], ['Lubango', 1]]);
    expect(r.lista[1]).toMatchObject({ loja: 'Lubango', diferenca: -4000, observacoes: 'Faltam 40 Kz' });
  });

  it('um fecho sem o contado não conta como diferença; as vendas online desmarcadas não contam', () => {
    const s = resumirFechos([fecho(9, 'h', '2026-12-03', 'Rui', 1000, 5000, null, null, { online_incluidas: false })]);
    expect(s.gaveta.com_diferenca).toBe(0);
    expect(s.online.total).toBe(0);
    expect(s.lista[0].loja).toBe('Sem loja');
  });

  it('o CSV para o Excel: «;», vírgula decimal, marca UTF-8 e sem fórmulas escondidas', () => {
    const perigoso = resumirFechos([fecho(4, 'h', '2026-12-04', '=HYPERLINK("x")', 1000, 1000, 900, '+cmd|calc')], (id) => lojas[id]);
    const csv = csvDoResumo(perigoso);
    expect(csv.startsWith('﻿Z;Loja;Posto;')).toBe(true);
    expect(csv).toContain(';10,00;10,00;9,00;-1,00;');
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain(`"'+cmd|calc"`);
    expect(csv.trim().split('\r\n').at(-1)).toMatch(/^Total;/);
  });

  it('as colunas pedidas à base voltam para dentro do resumo', () => {
    expect(COLUNAS_DO_RESUMO).toContain('por_modo:resumo->por_modo');
    expect(COLUNAS_DO_RESUMO).not.toMatch(/artigos|documentos_lista/);
    const l = linhaDoResumo({ id: 7, total_vendido: 10, por_modo: [{ codigo: 'NU', total: 10 }], sessao: { observacoes: 'x' }, vendas: { vendas: 1 }, online_quantidade: 2 });
    expect(l).toMatchObject({ id: 7, total_vendido: 10, resumo: { por_modo: [{ codigo: 'NU', total: 10 }], sessao: { observacoes: 'x' }, analise: { resumo: { vendas: 1 } }, online: { quantidade: 2 } } });
    expect(l.por_modo).toBeUndefined();
  });
});
