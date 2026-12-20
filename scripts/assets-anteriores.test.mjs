// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { diasAntes, planear } from './assets-anteriores.mjs';

describe('os ficheiros das publicações anteriores ficam (uma página aberta continua a encontrar o seu código)', () => {
  it('junta os anteriores que faltam, sem tapar os desta publicação', () => {
    const p = planear({
      atuais: ['index-novo.js', 'Loja-aaaa1111.js'],
      anteriores: ['index-velho.js', 'Loja-aaaa1111.js', 'PwaInstallBanner-bbbb2222.js'],
      idades: { 'index-velho.js': '2026-11-27', 'Loja-aaaa1111.js': '2026-11-20', 'PwaInstallBanner-bbbb2222.js': '2026-11-26' },
      hoje: '2026-11-28',
    });
    expect(p.copiar).toEqual(['PwaInstallBanner-bbbb2222.js', 'index-velho.js']);
    // o desta publicação guarda o dia em que apareceu; o novo, o de hoje
    expect(p.idades['Loja-aaaa1111.js']).toBe('2026-11-20');
    expect(p.idades['index-novo.js']).toBe('2026-11-28');
    expect(p.idades['index-velho.js']).toBe('2026-11-27');
  });

  it('deixa cair os que têm mais de sete dias', () => {
    const p = planear({
      atuais: ['index-novo.js'],
      anteriores: ['antigo-cccc3333.js', 'recente-dddd4444.js'],
      idades: { 'antigo-cccc3333.js': '2026-11-20', 'recente-dddd4444.js': '2026-11-21' },
      hoje: '2026-11-28',
    });
    expect(p.copiar).toEqual(['recente-dddd4444.js']);
    expect(Object.keys(p.idades).sort()).toEqual(['index-novo.js', 'recente-dddd4444.js']);
  });

  it('sem idades (a primeira publicação com isto), conta como de hoje', () => {
    const p = planear({ atuais: [], anteriores: ['x-eeee5555.js'], idades: { 'x-eeee5555.js': 'lixo' }, hoje: '2026-11-28' });
    expect(p.copiar).toEqual(['x-eeee5555.js']);
    expect(p.idades['x-eeee5555.js']).toBe('2026-11-28');
  });

  it('conta os dias pelo calendário', () => {
    expect(diasAntes('2026-12-03', 7)).toBe('2026-11-26');
    expect(diasAntes('2027-01-02', 7)).toBe('2026-12-26');
  });
});
