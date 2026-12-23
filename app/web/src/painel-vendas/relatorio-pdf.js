// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Os relatórios de vendas em PDF: o de uma livraria (painel.js) e o de todas (consolidado-ui.js). Antes abriam uma janela para
 * imprimir, que no telemóvel fica bloqueada ou sai cortada; agora são um ficheiro a sério, que se guarda e se manda pelo
 * WhatsApp. Aqui só se diz o que vai na folha; quem a desenha é packages/pdf/papel.js, como nos outros papéis.
 */
import { MESES_CURTOS } from './modelo.js';
import { kz2, pct1 } from './exportar.js';

const COR = { ano: '#0b7285', comp: '#9ca3af', estimativa: '#a5cdd5', risco: '#e5e7eb', suave: '#6b7280', tinta: '#111827' };
const nbsp = (t) => String(t).replace(/ /g, '\u00a0'); // um valor em Kz não se parte entre duas linhas
const kz = (n) => nbsp(kz2(n));
/** Sem os cêntimos, para as tabelas com os doze meses. */
const inteiro = (n) => (n == null || !Number.isFinite(n) ? '—' : nbsp(String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')));
const quota = (p) => (p == null || !Number.isFinite(p) ? '—' : `${(p * 100).toFixed(1).replace('.', ',')}%`);
const milhoes = (n) => `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.', ',')} M`;

/** As barras dos doze meses, o ano ao lado do ano de comparação; o que é estimativa fica mais claro. */
export function graficoDosMeses({ rows, ano, comp }) {
  const max = Math.max(1, ...rows.flatMap((r) => [comp != null ? r.v1 : 0, r.v2, r.est]).map((v) => Number(v) || 0));
  const altura = 176;
  return {
    tipo: 'desenho',
    altura,
    textos: [`Vendas por mês: ${ano}${comp != null ? ` e ${comp}` : ''}`],
    fazer(pdf, x, y, largura) {
      const [esq, topo, base] = [x + 34, y + 24, y + altura - 26];
      const dir = x + largura;
      let lx = esq;
      for (const [cor, nome] of [...(comp != null ? [[COR.comp, String(comp)]] : []), [COR.ano, String(ano)], ...(rows.some((r) => r.v2 == null && r.est != null) ? [[COR.estimativa, 'estimativa']] : [])]) {
        pdf.rectangulo(lx, y + 5, 7, 7, { cor });
        pdf.texto(lx + 11, y + 11.5, nome, { tamanho: 7.5, cor: COR.suave });
        lx += 22 + nome.length * 4.4;
      }
      for (let i = 0; i <= 4; i += 1) {
        const yy = base - ((base - topo) * i) / 4;
        pdf.linha(esq, yy, dir, yy, { cor: COR.risco, espessura: 0.5 });
        pdf.texto(esq - 5, yy + 2.5, i ? milhoes((max * i) / 4) : '0', { tamanho: 6.5, cor: COR.suave, alinhar: 'direita' });
      }
      const passo = (dir - esq) / 12;
      const barra = Math.min(15, passo * (comp != null ? 0.34 : 0.55));
      rows.forEach((r, i) => {
        const meio = esq + passo * (i + 0.5);
        const por = (v, inicio, cor) => { const a = ((Number(v) || 0) / max) * (base - topo); if (a > 0.2) pdf.rectangulo(inicio, base - a, barra, a, { cor }); };
        if (comp != null) por(r.v1, meio - barra - 0.7, COR.comp);
        por(r.v2 ?? r.est, comp != null ? meio + 0.7 : meio - barra / 2, r.v2 == null ? COR.estimativa : COR.ano);
        pdf.texto(meio, base + 11, MESES_CURTOS[i], { tamanho: 7, cor: COR.suave, alinhar: 'centro' });
      });
    },
  };
}

const doAno = (r) => (r.v2 != null ? kz(r.v2) : r.est != null ? `${kz(r.est)} (est.)` : '—');
const comparado = (p, com) => (p == null ? '' : ` (${pct1(p)} vs ${com})`);

/** O relatório de uma livraria. `d` é o que exportData() dá (o mesmo do Excel). */
export function papelDaLivraria(d) {
  const { R } = d;
  const comp = d.comp || null;
  const semNotas = !d.rows.some((r) => r.obs);
  const linha = (nome, v1, v2, dif, cresc) => [nome, ...(comp ? [v1] : []), v2, ...(comp ? [dif, cresc] : []), '', ...(semNotas ? [] : [''])];
  return {
    titulo: `Vendas ${d.ano}${comp ? ` e ${comp}` : ''}: ${d.loja}`,
    ficheiro: `Vendas ${d.loja} ${d.ano}`,
    marca: 'Livraria Adventista',
    canto: `Gerado em ${d.geradoEm}`,
    blocos: [
      { tipo: 'titulo', texto: d.loja },
      { tipo: 'texto', suave: true, texto: [`Vendas de ${d.ano}${comp ? ` comparadas com ${comp}` : ''}`, d.filtro && `Filtro: ${d.filtro}`, d.fonte && `Fonte: ${d.fonte}`].filter(Boolean).join(' · ') },
      {
        tipo: 'caixas', colunas: 4,
        itens: [
          [`Vendas${R.ultimo ? ` até ${R.ultimo.mes}` : ''}`, kz(R.ytd2)],
          [comp ? `Crescimento vs ${comp}` : 'Meses completos', comp ? pct1(R.cresc_ytd) : String(R.nfech ?? '—')],
          ['Média mensal', kz(R.media2)],
          ['Projecção anual', kz(R.projeccao)],
        ],
      },
      graficoDosMeses({ rows: d.rows, ano: d.ano, comp }),
      {
        tipo: 'tabela',
        colunas: [{ t: 'Mês' }, ...(comp ? [{ t: String(comp), n: true }] : []), { t: String(d.ano), n: true }, ...(comp ? [{ t: 'Diferença', n: true }, { t: 'Crescimento', n: true }] : []), { t: 'Estado' }, ...(semNotas ? [] : [{ t: 'Observação' }])],
        linhas: d.rows.map((r) => [r.mes, ...(comp ? [kz(r.v1)] : []), doAno(r), ...(comp ? [kz(r.dif), pct1(r.cresc)] : []), r.estado || '', ...(semNotas ? [] : [r.obs || ''])]),
        antes: comp ? [linha(`Comparável${R.ultimo ? ` até ${R.ultimo.mes}` : ''}`, kz(R.ytd1), kz(R.ytd2c), kz(R.dif_ytd), pct1(R.cresc_ytd))] : [],
        total: linha(`Total ${d.ano}`, kz(R.total1), kz(R.ytd2), '', ''),
      },
      { tipo: 'texto', suave: true, texto: `Projecção anual de ${kz(R.projeccao)}${comparado(comp ? R.cresc_proj : null, `o total de ${comp}`)}, pelo critério «${d.critTxt}».${R.melhor ? ` Melhor mês: ${R.melhor.mes}, com ${kz(R.melhor.v2)}.` : ''}${d.meta ? ` Previsão para o ano: ${kz(d.meta)}.` : ''}` },
    ],
  };
}

/** O relatório de todas as livrarias. `c` é o conjunto de buildConsolidado (consolidado.js), com `geradoEm`. */
export function papelDeTodas(c) {
  const { R, rows } = c.total;
  const comp = c.comp ?? null;
  const mensal = (nome, valores, total) => [nome, ...valores, inteiro(total)];
  return {
    titulo: `Vendas de todas as livrarias: ${c.ano}${comp != null ? ` e ${comp}` : ''}`,
    ficheiro: `Vendas de todas as livrarias ${c.ano}`,
    deitado: true,
    marca: 'Livraria Adventista',
    canto: `Gerado em ${c.geradoEm}`,
    blocos: [
      { tipo: 'titulo', texto: 'Todas as livrarias' },
      { tipo: 'texto', suave: true, texto: [`Vendas de ${c.ano}${comp != null ? ` comparadas com ${comp}` : ''}`, c.filtro?.texto && `Filtro: ${c.filtro.texto}`].filter(Boolean).join(' · ') },
      {
        tipo: 'caixas', colunas: 5,
        itens: [
          [`Vendas da rede${R.ultimo ? ` até ${R.ultimo.mes}` : ''}`, kz(R.ytd2)],
          ['Crescimento comparável', pct1(R.cresc_ytd)],
          ['Média mensal', kz(R.media2)],
          ['Projecção anual', kz(R.projeccao)],
          ['Livraria com mais vendas', c.melhorLoja ? `${c.melhorLoja.nome} (${quota(c.melhorLoja.quota)})` : '—'],
        ],
      },
      c.nota ? { tipo: 'texto', rotulo: 'Nota:', texto: c.nota } : null,
      graficoDosMeses({ rows, ano: c.ano, comp }),
      { tipo: 'subtitulo', texto: 'Cada livraria' },
      {
        tipo: 'tabela',
        colunas: [{ t: 'Livraria' }, { t: `Vendas ${c.ano}`, n: true }, ...(comp != null ? [{ t: `Comparável ${comp}`, n: true }, { t: 'Crescimento', n: true }] : []), { t: 'Média mensal', n: true }, { t: 'Projecção', n: true }, { t: 'Quota', n: true }, { t: 'Meses' }],
        linhas: c.lojas.map((l) => [l.nome, kz(l.M.R.ytd2), ...(comp != null ? [kz(l.M.R.ytd1), pct1(l.M.R.cresc_ytd)] : []), kz(l.M.R.media2), kz(l.M.R.projeccao), quota(l.quota), `${l.M.R.nregistados} de 12`]),
        total: ['Rede', kz(R.ytd2), ...(comp != null ? [kz(R.ytd1), pct1(R.cresc_ytd)] : []), kz(R.media2), kz(R.projeccao), '', ''],
      },
      c.pendentes?.length ? { tipo: 'texto', rotulo: 'Meses por registar:', texto: c.pendentes.map((p) => `${p.nome}: ${p.meses.join(', ')}`).join(' · ') } : null,
      { tipo: 'subtitulo', texto: 'Mês a mês, em Kz' },
      {
        tipo: 'tabela',
        colunas: [{ t: 'Livraria' }, ...MESES_CURTOS.map((t) => ({ t, n: true })), { t: 'Total', n: true }],
        linhas: c.lojas.map((l) => mensal(l.nome, l.M.rows.map((r) => inteiro(r.v2)), l.M.R.ytd2)),
        antes: comp != null ? [mensal(`Rede ${comp}`, rows.map((r) => inteiro(r.v1)), R.total1)] : [],
        total: mensal(`Rede ${c.ano}`, rows.map((r) => inteiro(r.v2)), R.ytd2),
      },
      { tipo: 'texto', suave: true, texto: 'O crescimento conta só as livrarias e os meses com valor nos dois anos. A projecção é a soma das projecções de cada livraria.' },
    ],
  };
}

/** O que se diz a quem carregou em PDF, conforme o que aconteceu ao ficheiro (hooks/usePapel.js · abrirPapel). */
export const fraseDoPdf = (estado) => ({
  enviado: 'Relatório em PDF pronto.',
  cancelado: '',
  aberto: 'Relatório em PDF aberto noutro separador.',
  guardado: 'Relatório em PDF guardado nas transferências.',
  'sem-ficheiro': 'Esta versão da aplicação ainda não abre documentos. Actualize-a, ou use o site no navegador.',
}[estado] ?? '');
