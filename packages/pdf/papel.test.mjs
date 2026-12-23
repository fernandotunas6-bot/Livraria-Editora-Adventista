// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { larguraDoTexto } from './pdf.js';
import { largurasDasColunas, papelPdf, textoDoPapel } from './papel.js';

const latin = (bytes) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');
const paginas = (bytes) => Number(/\/Count (\d+)/.exec(latin(bytes))[1]);
/** As posições em que há texto: [x, y] a contar de baixo. */
const posicoes = (bytes) => [...latin(bytes).matchAll(/Tf (-?[\d.]+) (-?[\d.]+) Td/g)].map((m) => [Number(m[1]), Number(m[2])]);

describe('as larguras das colunas', () => {
  const colunas = [{ t: 'Código' }, { t: 'Título' }, { t: 'Valor', n: true }];
  const linhas = [['LIV-1', 'O Grande Conflito', '1 000 000,00 Kz'], ['LIV-2', 'Um título muito comprido que não cabe numa linha só de uma folha destas, de certeza', '5,00 Kz']];
  it('ocupam sempre a folha toda e os números cabem numa linha', () => {
    for (const util of [260, 515, 760]) {
      const l = largurasDasColunas(colunas, linhas, util, 8.6);
      expect(l.reduce((s, x) => s + x, 0)).toBeCloseTo(util, 3);
      expect(l[2]).toBeGreaterThan(larguraDoTexto('1 000 000,00 Kz', 8.6));
    }
  });
  it('quando nem apertadas cabem, dizem-no, para se tentar com letra mais pequena', () => {
    expect(largurasDasColunas(colunas, linhas, 90, 8.6)).toBe(null);
  });
});

describe('o papel', () => {
  const tabela = (n) => ({ tipo: 'tabela', colunas: [{ t: 'Título' }, { t: 'Qtd', n: true }], linhas: Array.from({ length: n }, (_, i) => [`Livro ${i + 1}`, i]), total: ['Total', n] });

  it('uma tabela comprida repete o cabeçalho em cada folha e nada sai fora', () => {
    const bytes = papelPdf({ titulo: 'Extracto', marca: 'Livraria Adventista', canto: 'hoje', blocos: [{ tipo: 'titulo', texto: 'Extracto' }, tabela(118), { tipo: 'texto', texto: 'fim' }] });
    expect(paginas(bytes)).toBeGreaterThan(2);
    const cabeca = [...'TÍTULO'].map((c) => c.charCodeAt(0).toString(16)).join('');
    expect(latin(bytes).split(`<${cabeca}>`).length - 1).toBe(paginas(bytes));
    for (const [x, y] of posicoes(bytes)) { expect(x).toBeGreaterThan(30); expect(x).toBeLessThan(560); expect(y).toBeGreaterThan(18); expect(y).toBeLessThan(815); }
  });

  it('deitado, sem linhas, com o aviso; e cada bloco se desenha', () => {
    const m = {
      titulo: 'T', deitado: true, blocos: [
        { tipo: 'missao', linhas: ['União', '', 'Departamento'] }, null, false, { tipo: 'texto', rotulo: 'Notas:', texto: 'uma nota comprida '.repeat(30) },
        { tipo: 'campos', pares: [['Código', 'C-1'], ['Vazio', '']] }, { tipo: 'caixas', itens: [['Vendidos', '3']] },
        { tipo: 'tabela', colunas: [{ t: 'A' }], linhas: [], vazio: 'Sem nada.' }, { tipo: 'pagina' }, { tipo: 'desenho', altura: 20, textos: ['desenho'], fazer: (pdf, x, y, l) => pdf.rectangulo(x, y, l, 10, { cor: '#000' }) },
      ],
    };
    const bytes = papelPdf(m);
    expect(latin(bytes)).toContain('/MediaBox [0 0 841.89 595.28]');
    expect(paginas(bytes)).toBe(2);
    const t = textoDoPapel(m);
    for (const x of ['UNIÃO', 'Notas: uma nota', 'Código: C-1', 'Vendidos: 3', 'Sem nada.', 'desenho']) expect(t).toContain(x);
    expect(t).not.toContain('Vazio');
  });
});
