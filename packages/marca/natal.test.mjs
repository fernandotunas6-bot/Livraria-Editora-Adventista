// KanGest e Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { diaEmLuanda, epocaDeNatal, saudacaoDeNatal } from './natal.mjs';

const em = (iso) => new Date(iso);

describe('o ambiente de Natal', () => {
  it('sem datas, vai de 1 de Dezembro a 6 de Janeiro, no dia de Luanda, e acaba sozinho', () => {
    expect(epocaDeNatal(null, em('2026-11-30T22:59:00Z'))).toBeNull();
    // 23:00 UTC de 30/11 já é 1 de Dezembro em Luanda
    expect(diaEmLuanda(em('2026-11-30T23:00:00Z'))).toBe('2026-12-01');
    expect(epocaDeNatal(null, em('2026-11-30T23:00:00Z'))).toEqual({ saudacao: 'Feliz Natal', epoca: 2026 });
    expect(epocaDeNatal(null, em('2027-01-06T12:00:00Z'))).toEqual({ saudacao: 'Feliz 2027', epoca: 2026 });
    expect(epocaDeNatal(null, em('2027-01-07T12:00:00Z'))).toBeNull();
  });

  it('a saudação muda com os dias, e leva só o primeiro nome', () => {
    const s = (iso, nome) => saudacaoDeNatal(epocaDeNatal(null, em(iso)), nome);
    expect(s('2026-12-25T10:00:00Z', 'Ana Maria')).toBe('Feliz Natal, Ana');
    expect(s('2026-12-26T10:00:00Z')).toBe('Boas Festas');
    expect(s('2026-08-01T10:00:00Z', 'Ana')).toBe('');
  });

  it('o painel desliga-o ou muda as datas; datas trocadas ou incompletas não contam', () => {
    const natal = em('2026-12-20T10:00:00Z');
    expect(epocaDeNatal({ activo: false }, natal)).toBeNull();
    expect(epocaDeNatal({ activo: true, de: '2026-12-23', ate: '2026-12-26' }, natal)).toBeNull();
    expect(epocaDeNatal({ de: '2026-11-15', ate: '2026-12-26' }, em('2026-11-20T10:00:00Z'))?.saudacao).toBe('Feliz Natal');
    expect(epocaDeNatal({ de: '2026-12-26', ate: '2026-12-01' }, natal)).not.toBeNull();
    expect(epocaDeNatal({ de: '2026-12-23' }, natal)).not.toBeNull();
  });
});
