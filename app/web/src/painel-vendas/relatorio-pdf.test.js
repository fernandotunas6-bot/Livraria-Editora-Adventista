// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { papelPdf, textoDoPapel } from '../../../../packages/pdf/papel.js';
import { buildConsolidado } from './consolidado.js';
import { CRIT, buildYearModel } from './modelo.js';
import { fraseDoPdf, papelDaLivraria, papelDeTodas } from './relatorio-pdf.js';

const HUAMBO = {
  2025: { meses: [218675, 189500, 743550, 1053650, 1018225, 551909.65, 211650, 2904902, 430902, 2623345, 911316, 1101450] },
  2026: { meses: [2171368, 1976988, 4956455, 3624705, 2917373, 2472331, 4779202, 3232271, 6639756, 1332925, null, null], mes_em_curso: 11, observacoes: [...Array(9).fill(''), 'Valor parcial.', '', ''] },
};
const LUBANGO = {
  2025: { meses: [300000, 280000.5, 410000, 395000, 420000, 380000, 360000, 610000, 450000, 520000, 480000, 700000] },
  2026: { meses: [420000, 390000, 560000.25, 510000, 600000, 470000, 530000, 820000, 640000, null, null, null] },
};
const dados = (comp) => {
  const M = buildYearModel(HUAMBO, 2026, comp);
  return { loja: 'Livraria do Huambo', ano: 2026, comp: M.comp, critTxt: CRIT[M.crit], meta: M.meta, fonte: 'KanGest', geradoEm: '23/12/2026, 20:10', rows: M.rows, R: M.R, filtro: '' };
};
const valor = (n) => n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const paginas = (bytes) => Number(/\/Count (\d+)/.exec(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))[1]);

describe('o relatório de vendas em PDF', () => {
  it('uma livraria: os doze meses, o comparável e o total, numa folha', () => {
    const d = dados(2025);
    const papel = papelDaLivraria(d);
    const t = textoDoPapel(papel);
    expect(t).toContain('Janeiro | 218 675,00 Kz | 2 171 368,00 Kz | 1 952 693,00 Kz | +893,0%');
    expect(t).toMatch(/Outubro \|.*\| Valor parcial\./);
    expect(t).toContain(`Total 2026 | ${valor(d.R.total1)} Kz | ${valor(d.R.ytd2)} Kz`);
    expect(t).not.toMatch(/undefined|NaN|null|≈/);
    expect(paginas(papelPdf(papel))).toBe(1);
  });

  it('sem ano de comparação, sem as colunas dele', () => {
    const t = textoDoPapel(papelDaLivraria(dados(null)));
    expect(t).toContain('Mês | 2026 | Estado | Observação');
    expect(t).not.toMatch(/undefined|NaN|null|vs/);
  });

  it('todas as livrarias: cada uma com o total, e a rede mês a mês', () => {
    const c = buildConsolidado([
      { id: 'h', name: 'Livraria do Huambo', province: 'Huambo', active: true, years: HUAMBO },
      { id: 'l', name: 'Livraria do Lubango', province: 'Huíla', active: true, years: LUBANGO },
      { id: 'c', name: 'Livraria de Catumbela', province: 'Benguela', active: true, years: {} },
    ], 2026, 2025);
    const papel = papelDeTodas({ ...c, geradoEm: '23/12/2026, 20:10' });
    const t = textoDoPapel(papel);
    expect(t).toMatch(/Livraria do Lubango \| 4 940 000,25 Kz/);
    expect(t).toMatch(/Rede 2026 \| 2 591 368 \|/);
    expect(t).toContain('Meses por registar:');
    expect(t).not.toMatch(/undefined|NaN|null/);
    expect(paginas(papelPdf(papel))).toBeLessThanOrEqual(2);
  });

  it('diz o que aconteceu ao ficheiro', () => {
    expect(fraseDoPdf('guardado')).toContain('transferências');
    expect(fraseDoPdf('cancelado')).toBe('');
  });
});
