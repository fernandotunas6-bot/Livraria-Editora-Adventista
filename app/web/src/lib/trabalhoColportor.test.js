// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it, vi } from 'vitest';
import {
  comecar, contar, continuar, emPausa, enviarFila, erroDeRede, msTrabalhados, novoClientId, pausar, porNaFila, relogio, sessaoAMao, terminar,
} from './trabalhoColportor';

const H = 3600000;
const T0 = Date.parse('2026-12-01T07:00:00Z'); // 8h de Angola

describe('o cronómetro do trabalho', () => {
  it('conta o tempo sem as pausas, e sobrevive a fechar a aplicação (só guarda as horas)', () => {
    let s = comecar(T0, 'sessao-teste-1');
    expect(msTrabalhados(s, T0 + H)).toBe(H);
    s = pausar(s, T0 + H);
    expect(emPausa(s)).toBe(true);
    expect(msTrabalhados(s, T0 + 2 * H)).toBe(H);
    s = continuar(s, T0 + 2 * H);
    expect(emPausa(s)).toBe(false);
    expect(msTrabalhados(s, T0 + 3.5 * H)).toBe(2.5 * H);
    // o estado é JSON: o que fica no telemóvel volta igual
    expect(msTrabalhados(JSON.parse(JSON.stringify(s)), T0 + 3.5 * H)).toBe(2.5 * H);
    expect(pausar(pausar(s, T0 + 4 * H), T0 + 5 * H).pausas).toHaveLength(2);
  });

  it('os contadores não descem abaixo de zero', () => {
    let s = comecar(T0, 'sessao-teste-2');
    s = contar(contar(contar(s, 'visits', 1), 'visits', 1), 'prayers', -1);
    expect(s.contadores).toMatchObject({ visits: 2, prayers: 0 });
    expect(contar(s, 'inventado', 1)).toBe(s);
  });

  it('terminar dá a sessão para o servidor; em pausa, acaba no início da pausa; nunca mais de 24 horas', () => {
    let s = contar(comecar(T0, 'sessao-teste-3'), 'visits', 3);
    s = { ...s, place: '  Bairro Académico ' };
    const fim = terminar(s, T0 + 2 * H + 30 * 60000);
    expect(fim).toMatchObject({ client_id: 'sessao-teste-3', minutes: 150, visits: 3, place: 'Bairro Académico', source: 'cronometro' });
    expect(fim.started_at).toBe('2026-12-01T07:00:00.000Z');
    const pausada = terminar(pausar(s, T0 + H), T0 + 5 * H);
    expect(pausada.minutes).toBe(60);
    expect(pausada.ended_at).toBe(new Date(T0 + H).toISOString());
    const esquecida = terminar(s, T0 + 40 * H);
    expect(esquecida.minutes).toBe(24 * 60);
  });

  it('o relógio e o identificador', () => {
    expect(relogio(H + 5 * 60000 + 9000)).toBe('1:05:09');
    expect(relogio(-5)).toBe('0:00:00');
    expect(novoClientId(T0, () => 0.5)).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(novoClientId(T0)).not.toBe(novoClientId(T0));
  });
});

describe('a sessão escrita à mão', () => {
  it('o dia e as horas de Angola', () => {
    const { sessao } = sessaoAMao({ dia: '2026-12-01', inicio: '08:00', fim: '12:30', contadores: { visits: '4' } }, T0 + 10 * H, 'mao-00001');
    expect(sessao).toMatchObject({ started_at: '2026-12-01T07:00:00.000Z', ended_at: '2026-12-01T11:30:00.000Z', minutes: 270, visits: 4, source: 'manual' });
  });
  it('recusa horas trocadas, dias futuros e campos vazios', () => {
    expect(sessaoAMao({ dia: '2026-12-01', inicio: '12:00', fim: '08:00' }, T0 + 10 * H).erro).toMatch(/depois do início/);
    expect(sessaoAMao({ dia: '2026-12-09', inicio: '08:00', fim: '09:00' }, T0).erro).toMatch(/ainda não chegou/);
    expect(sessaoAMao({ dia: '', inicio: '08:00', fim: '09:00' }, T0).erro).toMatch(/Indique/);
  });
});

describe('a fila sem Internet', () => {
  const a = { client_id: 'a-0000001', minutes: 60 };
  const b = { client_id: 'b-0000001', minutes: 30 };
  it('a mesma sessão não entra duas vezes', () => {
    expect(porNaFila(porNaFila([a], b), { ...a, minutes: 90 }).map((x) => [x.client_id, x.minutes])).toEqual([['b-0000001', 30], ['a-0000001', 90]]);
  });
  it('envia tudo quando há rede', async () => {
    const enviar = vi.fn(async () => {});
    const r = await enviarFila([a, b], enviar);
    expect(r).toEqual({ fila: [], enviadas: 2 });
    expect(enviar.mock.calls[0][0]).not.toHaveProperty('erro');
  });
  it('sem rede, pára e guarda tudo', async () => {
    const enviar = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    const r = await enviarFila([a, b], enviar);
    expect(r.enviadas).toBe(0);
    expect(r.fila).toHaveLength(2);
    expect(enviar).toHaveBeenCalledTimes(1);
  });
  it('uma recusada pelo servidor fica com a mensagem e as outras seguem', async () => {
    const enviar = vi.fn(async (s) => { if (s.client_id === 'a-0000001') throw new Error('O relatório dessa semana já foi validado.'); });
    const r = await enviarFila([a, b], enviar);
    expect(r.enviadas).toBe(1);
    expect(r.fila).toEqual([{ ...a, erro: 'O relatório dessa semana já foi validado.' }]);
    expect(erroDeRede(new Error('O relatório dessa semana já foi validado.'))).toBe(false);
  });
});
