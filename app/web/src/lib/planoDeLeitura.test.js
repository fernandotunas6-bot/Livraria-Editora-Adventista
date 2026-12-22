// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import {
  calendarioDoPlano, contarDias, dataFinal, diasSeguidos, grelhaDoMes, hojeEmLuanda, ligacaoGoogle, mesSeguinte, parteDoDia, ritmo, TODOS_OS_DIAS, textoDaParte,
} from './planoDeLeitura';

const plano = (m = {}) => ({ unit: 'paginas', total: 100, progress: 0, weekdays: TODOS_OS_DIAS, start_date: '2026-12-22', end_date: '2026-12-31', title: 'Caminho a Cristo', ...m });

describe('a parte de cada dia', () => {
  it('reparte as páginas pelos dias que faltam', () => {
    expect(parteDoDia(plano(), '2026-12-22')).toEqual({ de: 1, ate: 10, paginas: 10 });
    // Falhou dois dias: o que falta reparte-se pelos que restam.
    expect(parteDoDia(plano({ progress: 10 }), '2026-12-25')).toEqual({ de: 11, ate: 23, paginas: 13 });
    // Passou a data: fica tudo para o dia.
    expect(parteDoDia(plano({ progress: 90 }), '2027-01-05')).toEqual({ de: 91, ate: 100, paginas: 10 });
    expect(parteDoDia(plano({ progress: 100 }), '2026-12-25')).toBeNull();
    expect(parteDoDia(plano(), '2026-12-21')).toBeNull();
  });
  it('respeita os dias da semana e os planos em minutos', () => {
    // 22/12/2026 é terça.
    expect(parteDoDia(plano({ weekdays: [1, 3] }), '2026-12-22')).toBeNull();
    expect(parteDoDia(plano({ weekdays: [1, 3] }), '2026-12-23')).toEqual({ de: 1, ate: 34, paginas: 34 });
    expect(parteDoDia(plano({ unit: 'minutos', total: 15 }), '2026-12-23')).toEqual({ minutos: 15 });
    expect(contarDias('2026-12-21', '2026-12-27', [6])).toBe(1);
  });
  it('o calendário acaba o livro na data', () => {
    const c = calendarioDoPlano(plano(), '2026-12-22');
    expect(c).toHaveLength(10);
    expect(c.at(-1)).toEqual({ dia: '2026-12-31', de: 91, ate: 100, paginas: 10 });
    expect(textoDaParte(c[0])).toBe('Páginas 1 a 10');
    expect(textoDaParte({ de: 4, ate: 4 })).toBe('Página 4');
  });
  it('diz a data em que se acaba', () => {
    expect(dataFinal({ paginas: 100, porDia: 10, inicio: '2026-12-22' })).toBe('2026-12-31');
    expect(dataFinal({ paginas: 20, porDia: 10, inicio: '2026-12-22', semana: [6] })).toBe('2027-01-02');
  });
  it('conta os dias seguidos sem castigar o dia de hoje nem as folgas', () => {
    expect(diasSeguidos(['2026-12-20', '2026-12-21'], TODOS_OS_DIAS, '2026-12-22')).toBe(2);
    expect(diasSeguidos(['2026-12-19', '2026-12-21'], TODOS_OS_DIAS, '2026-12-22')).toBe(1);
    expect(diasSeguidos(['2026-12-18', '2026-12-21'], [1, 5], '2026-12-22')).toBe(2);
    expect(diasSeguidos([], TODOS_OS_DIAS, '2026-12-22')).toBe(0);
  });
  it('diz se está em dia', () => {
    expect(ritmo(plano({ progress: 30 }), '2026-12-25')).toBe('em-dia');
    expect(ritmo(plano({ progress: 5 }), '2026-12-26')).toBe('atrasado');
    expect(ritmo(plano({ progress: 80 }), '2026-12-25')).toBe('adiantado');
  });
});

describe('datas', () => {
  it('o dia é o de Luanda', () => {
    expect(hojeEmLuanda(new Date('2026-12-22T23:30:00Z'))).toBe('2026-12-23');
    expect(mesSeguinte('2026-12')).toBe('2027-01');
    expect(mesSeguinte('2027-01', -1)).toBe('2026-12');
  });
  it('a grelha do mês começa à segunda', () => {
    const g = grelhaDoMes('2026-12');
    expect(g[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(g.flat().filter(Boolean)).toHaveLength(31);
  });
  it('a ligação do Google leva a repetição e o fuso', () => {
    const u = new URL(ligacaoGoogle(plano({ weekdays: [1, 3], remind_at: '19:45:00' }), 'https://loja.ao'));
    expect(u.searchParams.get('dates')).toBe('20261223T194500/20261223T201500');
    expect(u.searchParams.get('recur')).toBe('RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261231T225959Z');
    expect(u.searchParams.get('ctz')).toBe('Africa/Luanda');
  });
});
