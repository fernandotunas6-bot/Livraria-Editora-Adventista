// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import {
  REGRAS_DE_OMISSAO, insigniasGanhas, insigniasNovas, limparRegras, lugar, nomeDoPeriodo, percentagemDaEstrela, periodoAo,
  progressoDasInsignias, proximaEstrela,
} from './pontuacao';

const METAS = {
  horas: [100, 500, 1000, 2000], vendas: [1e6, 5e6, 1e7], estudos: [10, 50, 100], baptismos: [1, 10, 25],
  pontual: [4, 12, 52], entregas: [10, 50, 100], anos: [1, 5, 10], avaliacao: [1, 2],
};

describe('as estrelas', () => {
  it('quantas e quanto falta para a próxima', () => {
    expect(proximaEstrela(0)).toEqual({ estrelas: 0, proxima: 100, faltam: 100 });
    expect(proximaEstrela(495)).toEqual({ estrelas: 2, proxima: 600, faltam: 105 });
    expect(proximaEstrela(1300)).toEqual({ estrelas: 5, proxima: null, faltam: 0 });
    expect(proximaEstrela(450, [50, 100, 200, 300, 400]).estrelas).toBe(5);
  });
  it('a percentagem do caminho entre duas estrelas', () => {
    expect(percentagemDaEstrela(450)).toBe(50);
    expect(percentagemDaEstrela(50)).toBe(50);
    expect(percentagemDaEstrela(5000)).toBe(100);
  });
});

describe('as insígnias', () => {
  it('as ganhas, da mais alta para a mais baixa, com o nome da meta', () => {
    const g = insigniasGanhas({ horas: 2, baptismos: 1, vendas: 1, avaliacao: 1 }, METAS);
    expect(g[0]).toMatchObject({ familia: 'horas', nivel: 2, titulo: '500 horas', grau: 'Prata' });
    expect(g.find((x) => x.familia === 'baptismos').titulo).toBe('O primeiro baptismo');
    expect(g.find((x) => x.familia === 'vendas').titulo).toBe('1 milhão de Kz');
    expect(g.find((x) => x.familia === 'avaliacao').titulo).toBe('Média de 4,5 em 5 avaliações');
    expect(insigniasGanhas({ desconhecida: 3, horas: 0 }, METAS)).toEqual([]);
  });
  it('o caminho para a próxima', () => {
    const p = progressoDasInsignias({ horas: 250, vendas: 6e6, baptismos: 1, avaliacoes: 3, anos: 12 }, METAS, { horas: 1, vendas: 2, baptismos: 1, anos: 3 });
    const de = (f) => p.find((x) => x.familia === f);
    expect(de('horas')).toMatchObject({ nivel: 1, proxima: 500, percentagem: 50 });
    expect(de('horas').texto).toBe('250 de 500 horas');
    expect(de('vendas').texto).toMatch(/^6.000.000 Kz de 10.000.000 Kz$/);
    expect(de('baptismos').texto).toBe('1 de 10 baptismos');
    expect(de('anos')).toMatchObject({ proxima: null, texto: 'Completa', percentagem: 100 });
    expect(de('avaliacao')).toMatchObject({ proxima: 5, percentagem: 60 });
  });
  it('as novas desde a última vez (a primeira vez só guarda)', () => {
    const mem = new Map();
    const armazem = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
    expect(insigniasNovas('c1', { horas: 1 }, armazem)).toEqual([]);
    expect(insigniasNovas('c1', { horas: 1 }, armazem)).toEqual([]);
    expect(insigniasNovas('c1', { horas: 2, baptismos: 1 }, armazem)).toEqual([{ familia: 'horas', nivel: 2 }, { familia: 'baptismos', nivel: 1 }]);
    expect(insigniasNovas('c2', { horas: 2 }, armazem)).toEqual([]);
  });
});

describe('as regras da equipa', () => {
  it('aceita números e 5 limiares a subir', () => {
    expect(limparRegras({ ...REGRAS_DE_OMISSAO, hora: '6' })).toMatchObject({ hora: 6, estrelas: [100, 300, 600, 900, 1300] });
  });
  it('recusa o que não serve, em português', () => {
    expect(() => limparRegras({ ...REGRAS_DE_OMISSAO, hora: -1 })).toThrow('Por hora de trabalho');
    expect(() => limparRegras({ ...REGRAS_DE_OMISSAO, estrelas: [100, 300] })).toThrow('5 limiares');
    expect(() => limparRegras({ ...REGRAS_DE_OMISSAO, estrelas: [100, 300, 200, 900, 1300] })).toThrow('mais pontos');
  });
});

describe('os períodos', () => {
  it('o nome e o anterior/seguinte', () => {
    expect(nomeDoPeriodo('2026-12-01')).toBe('Dezembro de 2026');
    expect(nomeDoPeriodo('2026-01-01', 'ano')).toBe('2026');
    expect(periodoAo('2026-01-01', 'mes', -1)).toBe('2025-12-01');
    expect(periodoAo('2026-12-01', 'mes', 1)).toBe('2027-01-01');
    expect(periodoAo('2026-01-01', 'ano', -1)).toBe('2025-01-01');
    expect(lugar(1)).toBe('1.º');
  });
});
