import { describe, expect, it } from 'vitest';
import { PAUSAS, fimDaPausa, mensagemDaPausa } from './pausaDasEntregas';

describe('a pausa nas entregas', () => {
  const agora = new Date(2026, 11, 1, 22, 15, 0);

  it('cada opção acaba à hora certa', () => {
    expect(new Date(fimDaPausa('2h', agora)).getTime() - agora.getTime()).toBe(2 * 3600_000);
    const amanha = new Date(fimDaPausa('amanha', agora));
    expect([amanha.getDate(), amanha.getHours(), amanha.getMinutes()]).toEqual([2, 8, 0]);
    expect(new Date(fimDaPausa('3dias', agora)).getTime() - agora.getTime()).toBe(72 * 3600_000);
    expect(() => fimDaPausa('sempre', agora)).toThrow();
    // todas as opções do ecrã têm fim, e nenhuma passa dos 30 dias da base
    for (const p of PAUSAS) expect(Date.parse(fimDaPausa(p.id, agora)) - agora.getTime()).toBeLessThan(30 * 24 * 3600_000);
  });

  it('a mensagem diz até quando e as ofertas que passaram', () => {
    const quando = () => '02/12, 08:00';
    expect(mensagemDaPausa({ paused_until: 'x', passed: 0 }, quando)).toBe('Em pausa até 02/12, 08:00.');
    expect(mensagemDaPausa({ paused_until: 'x', passed: 1 }, quando)).toMatch(/A oferta que tinha à espera passou/);
    expect(mensagemDaPausa({ paused_until: 'x', passed: 2 }, quando)).toMatch(/As 2 ofertas/);
    expect(mensagemDaPausa({ paused_until: null }, quando)).toBe('Volta a receber entregas');
  });
});
