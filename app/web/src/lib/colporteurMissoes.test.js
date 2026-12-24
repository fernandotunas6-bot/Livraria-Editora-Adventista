// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { duracao, esperaPelaMissao, estadoDaMissao, missaoDoColportor, relatorioIndividual, semanaDaSessao, somaDasSessoes } from './colporteurMissoes';
import { CAMPOS_DA_FOLHA } from './leituraDaFolha';
import { folhaSemanalPapel, individualPapel, lerQrDaFolha, qrDaFolha, resumoPapel } from './colporteurPrint';
import { papelPdf, textoDoPapel } from '../../../../packages/pdf/papel.js';

const idx = {
  churchesById: new Map([
    ['ig1', { id: 'ig1', field_id: 'centro', district_id: 'd1' }],
    ['ig2', { id: 'ig2', field_id: null, district_id: 'd2' }],
  ]),
  districts: new Map([
    ['d1', { id: 'd1', field_id: 'centro', province_id: 'huambo' }],
    ['d2', { id: 'd2', field_id: 'sul', province_id: 'huila' }],
    ['d3', { id: 'd3', field_id: 'sul', province_id: 'namibe' }],
    ['d4', { id: 'd4', field_id: 'litoral', province_id: 'namibe' }],
    ['d5', { id: 'd5', field_id: 'sul', province_id: 'namibe' }],
  ]),
};

describe('a missão de cada colportor (a regra de private.missao_do_colportor)', () => {
  it('a da igreja; senão a do distrito; senão a que tem mais distritos na província', () => {
    expect(missaoDoColportor({ church_id: 'ig1' }, idx)).toBe('centro');
    expect(missaoDoColportor({ church_id: 'ig2' }, idx)).toBe('sul');
    expect(missaoDoColportor({ church_id: null, province_id: 'namibe' }, idx)).toBe('sul');
    expect(missaoDoColportor({ church_id: null, province_id: 'luanda' }, idx)).toBe('');
    expect(missaoDoColportor(null, idx)).toBe('');
  });
});

describe('a confirmação da missão', () => {
  const equipa = [{ field_id: 'centro' }];
  it('espera pela missão só com a regra ligada, a missão com equipa e o relatório enviado por confirmar', () => {
    const r = { status: 'enviado' };
    expect(esperaPelaMissao({ report: r, missaoId: 'centro', equipa })).toBe(true);
    expect(esperaPelaMissao({ report: r, missaoId: 'sul', equipa })).toBe(false);
    expect(esperaPelaMissao({ report: { ...r, missao_confirmado_em: '2026-12-01' }, missaoId: 'centro', equipa })).toBe(false);
    expect(esperaPelaMissao({ report: r, missaoId: 'centro', equipa, regra: false })).toBe(false);
    expect(esperaPelaMissao({ report: { status: 'validado' }, missaoId: 'centro', equipa })).toBe(false);
  });
  it('a etiqueta', () => {
    expect(estadoDaMissao({ report: { missao_confirmado_em: 'x' } }).label).toBe('Confirmado pela missão');
    expect(estadoDaMissao({ report: { status: 'enviado' }, missaoId: 'centro', equipa }).label).toBe('Por confirmar pela missão');
    expect(estadoDaMissao({ report: { status: 'enviado' }, missaoId: 'sul', equipa })).toBeNull();
  });
});

describe('as horas contadas no telemóvel', () => {
  const sessoes = [
    // segunda 30/11 às 8h e 14h de Angola (7h e 13h UTC)
    { started_at: '2026-11-30T07:00:00Z', minutes: 200, visits: 5, prayers: 3, free_literature: 10, bible_studies: 1, interests: 0 },
    { started_at: '2026-11-30T13:00:00Z', minutes: 95, visits: 2, prayers: 2, free_literature: 0, bible_studies: 0, interests: 1 },
    // domingo 29/11 às 23h30 de Angola (22h30 UTC): ainda é a semana de 23/11
    { started_at: '2026-11-29T22:30:00Z', minutes: 30, visits: 1 },
  ];
  it('a semana de cada sessão é a de Angola', () => {
    expect(semanaDaSessao(sessoes[0])).toBe('2026-11-30');
    expect(semanaDaSessao(sessoes[2])).toBe('2026-11-23');
    expect(semanaDaSessao({ started_at: 'x' })).toBe('');
  });
  it('soma a semana: horas à meia hora, os números e os dias', () => {
    const s = somaDasSessoes(sessoes, '2026-11-30');
    expect(s).toMatchObject({ sessoes: 2, minutos: 295, hours: 5, visits: 7, prayers: 5, free_literature: 10, bible_studies: 1, interests: 1, dias: 1 });
    expect(somaDasSessoes(sessoes, '2026-11-23')).toMatchObject({ sessoes: 1, minutos: 30, hours: 0.5 });
    expect(somaDasSessoes([], '2026-11-30')).toMatchObject({ sessoes: 0, hours: 0 });
  });
  it('duracao', () => {
    expect(duracao(45)).toBe('45 min');
    expect(duracao(120)).toBe('2 h');
    expect(duracao(205)).toBe('3 h 25 min');
  });
});

describe('o relatório individual', () => {
  const reports = [
    { colporteur_id: 'a', week_start: '2026-11-02', status: 'validado', hours: 30, visits: 40, sales_value: 10000, notes: 'Boa semana' },
    { colporteur_id: 'a', week_start: '2026-11-09', status: 'enviado', hours: 20, visits: 10 },
    { colporteur_id: 'a', week_start: '2026-11-16', status: 'rascunho', hours: 5 },
    { colporteur_id: 'b', week_start: '2026-11-02', status: 'validado', hours: 99 },
    { colporteur_id: 'a', week_start: '2026-10-26', status: 'validado', hours: 7 },
  ];
  it('as semanas do período por ordem, sem os rascunhos; os totais só dos validados', () => {
    const r = relatorioIndividual({ reports, colporteurId: 'a', from: '2026-11-02', to: '2026-11-30' });
    expect(r.linhas.map((l) => l.week_start)).toEqual(['2026-11-02', '2026-11-09']);
    expect(r.totais).toMatchObject({ relatorios: 1, hours: 30, visits: 40, sales_value: 10000 });
    expect(r.porValidar).toBe(1);
  });
  it('o HTML escapa o texto e leva o cabeçalho da missão e as assinaturas', () => {
    const r = relatorioIndividual({ reports, colporteurId: 'a' });
    const html = textoDoPapel(individualPapel({
      colporteur: { code: 'CPT-0001', full_name: 'Ana <script>' }, periodo: 'Novembro de 2026', ...r,
      info: { missao: 'Missão Centro', uniao: 'União Sudoeste de Angola', igreja: 'Central' },
    }));
    expect(html).toContain('Ana <script>'); // num PDF é só texto
    expect(html).toContain('MISSÃO CENTRO');
    expect(html).toContain('UNIÃO SUDOESTE DE ANGOLA');
    expect(html).toContain('DEPARTAMENTO DE PUBLICAÇÕES');
    expect(html).toContain('O Director de Publicações');
    expect(html).toContain('Boa semana');
    expect(textoDoPapel(individualPapel({ colporteur: {}, periodo: 'x', semDinheiro: true, ...r }))).not.toContain('Vendas');
  });
  it('o resumo da missão sem a comissão', () => {
    const html = textoDoPapel(resumoPapel({ title: 'Relatório geral', period: 'Nov', groupLabel: 'Colportor', rows: [], totals: {}, cabecalho: { missao: 'Missão Sul' }, semDinheiro: true }));
    expect(html).toContain('MISSÃO SUL');
    expect(html).not.toContain('Comissão');
    expect(html).toContain('O Secretário da Missão');
  });
});

describe('a folha semanal em papel', () => {
  it('o QR liga a folha ao colportor e à semana', () => {
    expect(qrDaFolha('CPT-0001', '2026-11-30')).toBe('LIVRARIA-RELATORIO|CPT-0001|2026-11-30');
    expect(lerQrDaFolha('LIVRARIA-RELATORIO|CPT-0001|2026-11-30')).toEqual({ code: 'CPT-0001', semana: '2026-11-30' });
    expect(lerQrDaFolha('https://outro.site')).toBeNull();
    expect(lerQrDaFolha('LIVRARIA-RELATORIO|CPT-1|2026-11-30|mais')).toBeNull();
  });
  it('a folha tem as caixas dos números e o QR', () => {
    const folha = folhaSemanalPapel({ colporteur: { code: 'CPT-0001', full_name: 'Ana' }, semana: '2026-11-30', info: { uniao: 'União Sudoeste de Angola', missao: 'Missão Centro', igreja: 'IASD Central do Huambo' } });
    const t = textoDoPapel(folha);
    expect(t).toContain('Semana de 30/11/2026 a 06/12/2026 · IASD Central do Huambo');
    expect(t).toContain('LIVRARIA-RELATORIO|CPT-0001|2026-11-30');
    // a leitura automática procura estes rótulos na fotografia (lib/leituraDaFolha.js)
    const semAcentos = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    for (const { rotulo, palavras } of CAMPOS_DA_FOLHA) expect(palavras.some((p) => semAcentos.includes(p)), rotulo).toBe(true);
    // é uma só fotografia: tem de caber tudo numa página
    expect(String.fromCharCode(...papelPdf(folha))).toContain('/Count 1');
  });
});
