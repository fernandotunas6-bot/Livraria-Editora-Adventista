// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { aoMedirODesvio, desvioActual, desvioDoRelogio, duracaoEmPalavras, esquecerDesvio, registarDesvio, relogioErrado, textoDoDesvio } from './relogio';
import { fetchPublishedVersion } from './appVersion';

afterEach(() => esquecerDesvio());

const SERVIDOR = 'Wed, 02 Dec 2026 20:00:00 GMT';
const T = Date.parse('2026-12-02T20:00:00Z');

describe('a hora do aparelho', () => {
  it('mede a diferença a partir do meio do pedido', () => {
    expect(desvioDoRelogio(SERVIDOR, T + 400, T + 600)).toBe(0);
    expect(desvioDoRelogio(SERVIDOR, T + 3_600_000, T + 3_601_000)).toBe(3_600_000);
    expect(desvioDoRelogio(SERVIDOR, T - 300_000, T - 299_000)).toBe(-300_000);
  });

  it('sem cabeçalho, com um pedido de mais de 30 segundos ou horas trocadas: não mede', () => {
    expect(desvioDoRelogio(null, T, T + 100)).toBeNull();
    expect(desvioDoRelogio('ontem', T, T + 100)).toBeNull();
    expect(desvioDoRelogio(SERVIDOR, T, T + 31_000)).toBeNull();
    expect(desvioDoRelogio(SERVIDOR, T + 100, T)).toBeNull();
  });

  it('errada a partir de 2 minutos, para os dois lados', () => {
    expect(relogioErrado(60_000)).toBe(false);
    expect(relogioErrado(120_000)).toBe(true);
    expect(relogioErrado(-3_600_000)).toBe(true);
    expect(relogioErrado(null)).toBe(false);
  });

  it('o texto', () => {
    expect(duracaoEmPalavras(3 * 60_000)).toBe('3 minutos');
    expect(duracaoEmPalavras(65 * 60_000)).toBe('1 hora e 5 minutos');
    expect(duracaoEmPalavras(2 * 3_600_000)).toBe('2 horas');
    expect(duracaoEmPalavras(3 * 86_400_000)).toBe('3 dias');
    expect(duracaoEmPalavras(4 * 365 * 86_400_000)).toBe('4 anos');
    expect(textoDoDesvio(-65 * 60_000)).toBe('A hora deste aparelho está 1 hora e 5 minutos atrasada.');
    expect(textoDoDesvio(10 * 60_000)).toBe('A hora deste aparelho está 10 minutos adiantada.');
  });

  it('quem ouve recebe cada medição', () => {
    const f = vi.fn();
    const off = aoMedirODesvio(f);
    registarDesvio(5000);
    registarDesvio(null);
    off();
    registarDesvio(7000);
    expect(f.mock.calls).toEqual([[5000]]);
    expect(desvioActual()).toBe(7000);
  });

  it('a verificação da versão mede a hora com o cabeçalho Date da resposta', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T + 7_200_000); // o aparelho 2 horas adiantado
    const resposta = { ok: true, headers: new Headers({ date: SERVIDOR }), json: async () => ({ version: '2026.12.02-4c92b64' }) };
    expect(await fetchPublishedVersion(async () => resposta)).toBe('2026.12.02-4c92b64');
    vi.useRealTimers();
    expect(Math.round(desvioActual() / 60_000)).toBe(120);
  });

  it('uma resposta sem cabeçalhos (testes antigos, rede estranha) não rebenta', async () => {
    expect(await fetchPublishedVersion(async () => ({ ok: true, json: async () => ({ version: 'x' }) }))).toBe('x');
    expect(desvioActual()).toBeNull();
  });
});
