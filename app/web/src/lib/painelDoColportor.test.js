// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import {
  daSemanaPassada, kzCurto, pendenciasDoColportor, primeiroNome, rotuloCurto, saudacao, semanasDoPainel, valorDoRelatorio,
} from './painelDoColportor';

// Sexta-feira, 4 de Dezembro de 2026: a semana começou a 30/11; a passada, a 23/11.
const HOJE = '2026-12-04';
const books = [{ id: 'b1', price: 2500 }, { id: 'b2', price: 4000 }];

describe('valorDoRelatorio', () => {
  it('o validado conta o valor da livraria; antes, a previsão pelos preços de capa', () => {
    const precos = new Map(books.map((b) => [b.id, b.price]));
    expect(valorDoRelatorio({ status: 'validado', sales_value: 9000, sales: [{ book_id: 'b1', qty: 1 }] }, precos)).toBe(9000);
    expect(valorDoRelatorio({ status: 'enviado', sales: [{ book_id: 'b1', qty: 2 }, { book_id: 'b2', qty: 1 }, { book_id: 'x', qty: 9 }] }, precos)).toBe(9000);
    expect(valorDoRelatorio({ status: 'rascunho', sales: [{ book_id: 'b1', qty: -3 }] }, precos)).toBe(0);
    expect(valorDoRelatorio(null, precos)).toBe(0);
  });
});

describe('semanasDoPainel', () => {
  it('as 8 semanas, da mais antiga para a de agora, com as horas, as vendas e o site', () => {
    const s = semanasDoPainel({
      hoje: HOJE,
      books,
      reports: [
        { week_start: '2026-11-23', status: 'validado', hours: 20, sales_value: 30000, sales: [{ book_id: 'b1', qty: 12 }] },
        { week_start: '2026-11-16', status: 'enviado', hours: 0, sales: [{ book_id: 'b2', qty: 2 }] },
      ],
      // Sem horas no relatório de 16/11: contam as sessões dessa semana (3 h 20 → 3,5 h).
      sessoes: [{ started_at: '2026-11-17T08:00:00Z', minutes: 200 }],
      siteSales: [
        { created: '2026-12-01T10:00:00Z', products_value: 7000, status: 'pending' },
        { created: '2026-12-02T10:00:00Z', products_value: 5000, status: 'cancelled' },
        { created: '2026-11-30T09:00:00Z', products_value: 1000, cancelled_commission: true },
        // Domingo 29/11 às 23:30 em Luanda é ainda a semana de 23/11.
        { created: '2026-11-29T22:30:00Z', products_value: 2000, status: 'delivered' },
      ],
    });
    expect(s).toHaveLength(8);
    expect(s[0].semana).toBe('2026-10-12');
    expect(s.at(-1)).toMatchObject({ semana: '2026-11-30', rotulo: '30/11', vendas: 0, site: 7000, encomendas: 1, estado: '' });
    expect(s.at(-2)).toMatchObject({ semana: '2026-11-23', horas: 20, vendas: 30000, livros: 12, site: 2000, estado: 'validado' });
    expect(s.at(-3)).toMatchObject({ semana: '2026-11-16', horas: 3.5, vendas: 8000, estado: 'enviado' });
  });

  it('o rascunho deste telemóvel conta enquanto a semana não foi enviada', () => {
    const rascunho = { week_start: '2026-11-30', hours: '6', sales: [{ book_id: 'b1', qty: 2 }] };
    let s = semanasDoPainel({ hoje: HOJE, books, rascunho });
    expect(s.at(-1)).toMatchObject({ horas: 6, vendas: 5000, livros: 2, estado: '' });
    // Já enviado: conta o que foi enviado, e não o rascunho que ficou.
    s = semanasDoPainel({ hoje: HOJE, books, rascunho, reports: [{ week_start: '2026-11-30', status: 'enviado', hours: 4, sales: [] }] });
    expect(s.at(-1)).toMatchObject({ horas: 4, vendas: 0, estado: 'enviado' });
  });
});

describe('daSemanaPassada', () => {
  it('quanto a semana de agora já leva da anterior', () => {
    expect(daSemanaPassada(73, 100)).toBe(73);
    expect(daSemanaPassada(150, 100)).toBe(150);
    expect(daSemanaPassada(0, 100)).toBe(0);
    expect(daSemanaPassada(30, 0)).toBeNull();
    expect(daSemanaPassada(30, null)).toBeNull();
  });
});

describe('pendenciasDoColportor', () => {
  it('o devolvido primeiro, depois o da semana passada por enviar, depois as mensagens', () => {
    const p = pendenciasDoColportor({
      hoje: HOJE,
      naoLidas: 3,
      reports: [{ week_start: '2026-11-16', status: 'devolvido', return_reason: 'Faltam as vendas de sábado.' }],
    });
    expect(p.map((x) => x.id)).toEqual(['devolvido-2026-11-16', 'por-enviar-2026-11-23', 'conversas']);
    expect(p[0]).toMatchObject({ tom: 'vermelho', separador: 'relatorio', semana: '2026-11-16' });
    expect(p[0].texto).toContain('Faltam as vendas de sábado.');
    expect(p[1].titulo).toBe('Falta enviar o relatório de 23/11 a 29/11');
    expect(p[2].titulo).toBe('3 mensagens por ler');
  });

  it('com tudo em dia, nada por fazer', () => {
    expect(pendenciasDoColportor({ hoje: HOJE, reports: [{ week_start: '2026-11-23', status: 'enviado' }] })).toEqual([]);
    expect(pendenciasDoColportor({ hoje: HOJE, naoLidas: 1, reports: [{ week_start: '2026-11-23', status: 'validado' }] })[0].titulo).toBe('1 mensagem por ler');
  });
});

describe('textos', () => {
  it('a saudação pela hora de Luanda', () => {
    expect(saudacao(Date.parse('2026-12-04T06:30:00Z'))).toBe('Bom dia');
    expect(saudacao(Date.parse('2026-12-04T11:00:00Z'))).toBe('Boa tarde');
    expect(saudacao(Date.parse('2026-12-04T18:30:00Z'))).toBe('Boa noite');
    expect(saudacao(Date.parse('2026-12-04T03:00:00Z'))).toBe('Boa noite');
  });

  it('o primeiro nome, os kwanzas curtos e o rótulo da semana', () => {
    expect(primeiroNome('  Maria   da Graça ')).toBe('Maria');
    expect(primeiroNome(null)).toBe('');
    expect(kzCurto(950)).toBe(`${(950).toLocaleString('pt-AO')} Kz`);
    expect(kzCurto(12500)).toBe(`${(12.5).toLocaleString('pt-AO')} mil Kz`);
    expect(kzCurto(1200000)).toBe(`${(1.2).toLocaleString('pt-AO')} M Kz`);
    expect(rotuloCurto('2026-11-30')).toBe('30/11');
  });
});
