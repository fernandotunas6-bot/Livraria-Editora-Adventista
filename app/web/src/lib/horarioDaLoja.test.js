// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { eFeriado, estadoDaLoja, lerHorario } from './horarioDaLoja';

// os horários verdadeiros das lojas (physical_stores)
const HUAMBO = 'Seg–Qui 8h–17h30 · Sex, Dom e feriados 8h–13h';
const CATUMBELA = 'Seg–Sex 9h–18h';
/** Um instante em hora de Angola. */
const em = (iso) => new Date(`${iso}+01:00`);

describe('o horário da loja', () => {
  it('lê os horários das lojas', () => {
    const h = lerHorario(HUAMBO);
    expect(h[1]).toEqual([[480, 1050]]);
    expect(h[4]).toEqual([[480, 1050]]);
    expect(h[5]).toEqual([[480, 780]]);
    expect(h[0]).toEqual([[480, 780]]);
    expect(h[7]).toEqual([[480, 780]]);
    expect(h[6]).toBeUndefined();
    expect(Object.keys(lerHorario(CATUMBELA))).toEqual(['1', '2', '3', '4', '5']);
  });

  it('lê outras maneiras de escrever, e com os caracteres invisíveis da página', () => {
    expect(lerHorario('Segunda a Sexta: 8h00 às 12h e 14:00 - 17:30')[2]).toEqual([[480, 720], [840, 1050]]);
    expect(lerHorario('Seg\u2060–\u2060Sex 8h\u2060–\u206017h; Domingo: encerrado')[0]).toEqual([]);
    expect(lerHorario('Segundas e quartas-feiras 8h-12h')[3]).toEqual([[480, 720]]);
  });

  it('com o que não percebe, não diz nada', () => {
    for (const t of ['', null, 'Todos os dias', 'Seg–Qui 8h–17h30 (menos em Agosto)', 'Por marcação 8h–12h', 'Seg 17h–8h', '8h–17h']) {
      expect(lerHorario(t), String(t)).toBeNull();
      expect(estadoDaLoja(t)).toBeNull();
    }
  });

  it('diz se está aberta e quando muda, em hora de Angola', () => {
    // 2026-12-22 é terça-feira
    expect(estadoDaLoja(HUAMBO, em('2026-12-22T10:00:00'))).toEqual({ aberta: true, texto: 'Aberta agora', nota: 'fecha às 17h30' });
    expect(estadoDaLoja(HUAMBO, em('2026-12-22T17:30:00')).nota).toBe('abre amanhã às 8h');
    expect(estadoDaLoja(HUAMBO, em('2026-12-22T07:00:00'))).toMatchObject({ aberta: false, nota: 'abre às 8h' });
    // no sábado não abre; abre no domingo
    expect(estadoDaLoja(HUAMBO, em('2026-12-19T10:00:00')).nota).toBe('abre amanhã às 8h');
    // Catumbela fecha ao fim-de-semana
    expect(estadoDaLoja(CATUMBELA, em('2026-12-18T18:30:00')).nota).toBe('abre segunda às 9h');
  });

  it('num feriado vale o que o horário diz dos feriados; sem isso, não adivinha', () => {
    // 25 de Dezembro de 2026, uma sexta-feira
    expect(estadoDaLoja(HUAMBO, em('2026-12-25T10:00:00'))).toMatchObject({ aberta: true, nota: 'fecha às 13h' });
    expect(estadoDaLoja(CATUMBELA, em('2026-12-25T10:00:00'))).toBeNull();
    // na véspera à noite não se diz quando abre: o dia seguinte é feriado e o horário não fala deles
    expect(estadoDaLoja(CATUMBELA, em('2026-12-24T19:00:00'))).toEqual({ aberta: false, texto: 'Fechada agora', nota: '' });
  });

  it('os feriados que mudam de dia', () => {
    const dia = (t) => new Date(`${t}T00:00:00Z`);
    expect(eFeriado(dia('2026-02-17'))).toBe(true); // Carnaval
    expect(eFeriado(dia('2026-04-03'))).toBe(true); // Sexta-Feira Santa
    expect(eFeriado(dia('2027-02-09'))).toBe(true);
    expect(eFeriado(dia('2027-03-26'))).toBe(true);
    expect(eFeriado(dia('2026-12-24'))).toBe(false);
  });
});
