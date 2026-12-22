// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import {
  MENSAGENS_RAPIDAS, diasParaAcabar, estadoDaCampanha, estadoDaMensagem, horaDaMensagem, mensagensPorDia, primeiraNova, progressoDoGrupo, ranking,
  quandoFoi, resumoDaMensagem, totalNaoLidas,
} from './colportagemComunidade';

describe('as campanhas', () => {
  const c = { inicio: '2026-11-01', fim: '2027-01-31', activa: true };
  it('o estado pelo dia de hoje', () => {
    expect(estadoDaCampanha(c, '2026-10-31')).toBe('por começar');
    expect(estadoDaCampanha(c, '2026-12-02')).toBe('a decorrer');
    expect(estadoDaCampanha(c, '2027-02-01')).toBe('terminada');
    expect(estadoDaCampanha({ ...c, activa: false }, '2026-12-02')).toBe('terminada');
  });
  it('os dias que faltam', () => {
    expect(diasParaAcabar(c, '2027-01-30')).toBe(1);
    expect(diasParaAcabar(c, '2027-01-31')).toBe(0);
    expect(diasParaAcabar(c, '2027-02-01')).toBeNull();
  });
});

describe('o progresso do grupo', () => {
  const grupo = {
    membros: [
      { id: 'a', full_name: 'Ana', lider: true, horas_relatorio: 30, minutos: 600, visitas: 40, visitas_contadas: 10, estudos: 2, vendas: 10000 },
      { id: 'b', full_name: 'Bento', lider: false, horas_relatorio: 0, minutos: 1500, visitas: 0, visitas_contadas: 25, estudos: 0, vendas: 0 },
    ],
  };
  it('as horas: as dos relatórios ou as contadas, as que forem mais', () => {
    const p = progressoDoGrupo(grupo, { meta_horas: 220 }, 2);
    expect(p).toMatchObject({ horas: 55, visitas: 65, estudos: 2, vendas: 10000, membros: 2, metaHoras: 110, percentagem: 50 });
    expect(progressoDoGrupo(grupo).percentagem).toBeNull();
    expect(progressoDoGrupo({ membros: [] }, { meta_horas: 10 }).percentagem).toBe(0);
  });
  it('com os totais da base (os colegas não recebem as vendas de cada um), usa-os', () => {
    const g = { membros: [{ id: 'a', minutos: 60 }, { id: 'b', minutos: 120 }], totais: { horas: 3, visitas: 9, estudos: 1, vendas: 5000, membros: 2 } };
    expect(progressoDoGrupo(g, { meta_horas: 6 })).toMatchObject({ horas: 3, visitas: 9, estudos: 1, vendas: 5000, membros: 2, percentagem: 50 });
  });

  it('o ranking pelas horas', () => {
    expect(ranking(grupo).map((m) => m.id)).toEqual(['a', 'b']);
    expect(ranking({ membros: [{ id: 'x', full_name: 'X', minutos: 60 }, { id: 'y', full_name: 'Y', minutos: 120 }] }).map((m) => m.id)).toEqual(['y', 'x']);
  });
});

describe('as mensagens', () => {
  const agora = Date.parse('2026-12-02T20:00:00Z');
  it('agrupadas por dia de Angola', () => {
    const g = mensagensPorDia([
      { id: 1, created: '2026-11-30T10:00:00Z' },
      { id: 2, created: '2026-12-01T09:00:00Z' },
      { id: 3, created: '2026-12-01T23:30:00Z' }, // 00:30 de 2/12 em Angola
      { id: 4, created: '2026-12-02T10:00:00Z' },
    ], agora);
    expect(g.map((x) => [x.dia, x.mensagens.map((m) => m.id)])).toEqual([['30/11/2026', [1]], ['Ontem', [2]], ['Hoje', [3, 4]]]);
  });
  it('na lista: a hora se foi hoje, «Ontem», ou o dia', () => {
    expect(quandoFoi('2026-12-02T13:05:00Z', agora)).toBe('14:05');
    expect(quandoFoi('2026-12-01T09:00:00Z', agora)).toBe('Ontem');
    expect(quandoFoi('2026-11-30T10:00:00Z', agora)).toBe('30/11');
    expect(quandoFoi('2025-11-30T10:00:00Z', agora)).toBe('30/11/2025');
    expect(quandoFoi(null, agora)).toBe('');
  });
  it('a hora e o total por ler', () => {
    expect(horaDaMensagem('2026-12-02T13:05:00Z')).toBe('14:05');
    expect(totalNaoLidas([{ nao_lidas: 2 }, { nao_lidas: 0 }, {}])).toBe(2);
  });
});

describe('as conversas completas', () => {
  it('✓ enviada, ✓✓ vista; num grupo diz por quantos', () => {
    expect(estadoDaMensagem({ minha: true, vistas: 0 })).toEqual({ estado: 'enviada', texto: 'Enviada' });
    expect(estadoDaMensagem({ minha: true, vistas: 1 }, 'directa')).toEqual({ estado: 'vista', texto: 'Vista' });
    expect(estadoDaMensagem({ minha: true, vistas: 1 }, 'grupo').texto).toBe('Vista por 1 pessoa');
    expect(estadoDaMensagem({ minha: true, vistas: '3' }, 'grupo').texto).toBe('Vista por 3 pessoas');
    expect(estadoDaMensagem({ minha: false, vistas: null })).toEqual({ estado: '', texto: '' });
  });
  it('a linha «Mensagens novas» fica antes da primeira nova dos outros', () => {
    expect(primeiraNova([{ id: 1, minha: true, nova: false }, { id: 2, nova: true }, { id: 3, nova: true }])).toBe(2);
    expect(primeiraNova([{ id: 1, nova: false }])).toBeNull();
    expect(primeiraNova(null)).toBeNull();
  });
  it('o resumo de uma mensagem só com a fotografia', () => {
    expect(resumoDaMensagem({ corpo: '', anexo: { caminho: 'x' } })).toBe('Fotografia');
    expect(resumoDaMensagem({ corpo: '  Olá ', anexo: null })).toBe('Olá');
  });
  it('as mensagens rápidas do colportor e da equipa são diferentes', () => {
    expect(MENSAGENS_RAPIDAS.colportor).toContain('Preciso de mais livros.');
    expect(MENSAGENS_RAPIDAS.equipa).toContain('Recebido, obrigado.');
    expect(MENSAGENS_RAPIDAS.colportor.some((f) => MENSAGENS_RAPIDAS.equipa.includes(f))).toBe(false);
  });
});
