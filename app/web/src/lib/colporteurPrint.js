// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Os papéis da colportagem: guias, extractos, relatórios, a folha semanal e o cartão. Cada função diz o que vai escrito, em
 * blocos; quem o desenha em PDF é packages/pdf/papel.js e quem o abre, guarda ou envia é hooks/usePapel.js. Antes eram
 * páginas para a janela de impressão do navegador, que a aplicação Android não tem.
 */
import { LEDGER_KINDS, ledgerWithBalance } from '@/lib/colporteurReports';
import qrcode from 'qrcode-generator';
import { CATEGORIES } from '@/lib/colporteurCommission';

const MARCA = 'Livraria Adventista';
const kz = (v) => `${Number(v || 0).toLocaleString('pt-AO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Kz`;
const n = (v) => Number(v || 0).toLocaleString('pt-AO', { maximumFractionDigits: 1 });
const dma = (w) => { const d = String(w || '').slice(0, 10); return d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '___/___/______'; };
const dm = (w) => dma(w).slice(0, 5);
const feitoA = () => `feito a ${new Date().toLocaleString('pt-AO', { dateStyle: 'short', timeStyle: 'short' })}`;
const num = (...ts) => ts.map((t) => ({ t, n: true }));
const col = (...ts) => ts.map((t) => ({ t }));
const KIND = { entrega: 'Guia de entrega à consignação', devolucao: 'Guia de devolução', compra: 'Guia de compra com desconto' };

/**
 * O cabeçalho dos relatórios para a missão, como no modelo em papel do Departamento de Publicações («UNIÃO SUDOESTE DE
 * ANGOLA · MISSÃO CENTRO · DEPARTAMENTO DE PUBLICAÇÕES»). Sem missão, só o departamento.
 */
export const cabecalhoDaMissao = ({ uniao = '', missao = '' } = {}) => ({ tipo: 'missao', linhas: [uniao, missao, 'Departamento de Publicações'] });

/** O texto do QR da folha semanal: «LIVRARIA-RELATORIO|CPT-0001|2026-11-30». */
export const qrDaFolha = (code, semana) => `LIVRARIA-RELATORIO|${String(code || '').trim()}|${String(semana || '').slice(0, 10)}`;

/** Lê o QR da folha semanal: { code, semana } ou null. */
export function lerQrDaFolha(texto) {
  const m = String(texto || '').trim().match(/^LIVRARIA-RELATORIO\|(CPT-\d{1,6})\|(\d{4}-\d{2}-\d{2})$/);
  return m ? { code: m[1], semana: m[2] } : null;
}

/** Desenha um QR com o canto de cima em x, y; os quadrados seguidos vão numa só barra, para o leitor não ver riscos. */
export function desenharQr(pdf, texto, x, y, lado, cor = '#000000') {
  const qr = qrcode(0, 'M');
  qr.addData(String(texto || ''));
  qr.make();
  const total = qr.getModuleCount();
  const m = lado / total;
  for (let l = 0; l < total; l += 1) {
    for (let c = 0; c < total; c += 1) {
      if (!qr.isDark(l, c)) continue;
      let fim = c;
      while (fim + 1 < total && qr.isDark(l, fim + 1)) fim += 1;
      pdf.rectangulo(x + c * m, y + l * m, (fim - c + 1) * m, m + 0.04, { cor });
      c = fim;
    }
  }
}

/** Uma guia. */
export function guiaPapel({ doc, colporteur }) {
  const compra = doc.kind === 'compra';
  return {
    titulo: `${KIND[doc.kind] || 'Guia'} ${doc.number}`, ficheiro: `Guia ${doc.number}`, marca: MARCA, canto: new Date(doc.created).toLocaleString('pt-AO', { dateStyle: 'short', timeStyle: 'short' }),
    blocos: [
      { tipo: 'titulo', texto: `${KIND[doc.kind] || 'Guia'} · ${doc.number}` },
      { tipo: 'texto', rotulo: 'Colportor:', texto: [colporteur?.code, colporteur?.full_name, colporteur?.phone].filter(Boolean).join(' · ') },
      doc.notes && { tipo: 'texto', rotulo: 'Notas:', texto: doc.notes },
      {
        tipo: 'tabela',
        colunas: [...col('Código', 'Título'), ...num('Qtd', 'Preço de capa', ...(compra ? ['Desc.'] : []), 'Valor')],
        linhas: (doc.lines || []).map((l) => [l.book_code, l.title, l.qty, kz(l.unit_price), ...(compra ? [`${l.pct}%`] : []), kz(l.unit_price * l.qty)]),
        antes: compra ? [['', 'Desconto do colportor', '', '', '', `− ${kz(doc.discount_value)}`]] : [],
        total: ['', doc.kind === 'devolucao' ? 'Total devolvido' : compra ? 'Total a pagar' : 'Total entregue (a prestar contas)', '', '', ...(compra ? [''] : []), kz(Math.abs(doc.amount))],
      },
      { tipo: 'assinaturas', nomes: ['Pela Livraria', 'O colportor'] },
    ],
  };
}

/** O extracto da conta corrente, com os livros em mão. */
export function extractoPapel({ colporteur, entries, inHand = [] }) {
  const linhas = ledgerWithBalance(entries);
  const saldo = linhas.at(-1)?.balance || 0;
  return {
    titulo: `Extracto de conta ${colporteur?.code || ''}`, ficheiro: `Extracto ${colporteur?.code || ''}`, marca: MARCA, canto: feitoA(),
    blocos: [
      { tipo: 'titulo', texto: `Extracto de conta · ${[colporteur?.code, colporteur?.full_name].filter(Boolean).join(' · ')}` },
      {
        tipo: 'tabela', colunas: [...col('Data', 'Movimento', 'Descrição'), ...num('Deve', 'Haver', 'Saldo')], vazio: 'Sem movimentos.',
        linhas: linhas.map((e) => [dma(e.entry_date), LEDGER_KINDS[e.kind] || e.kind, [e.description, e.reference].filter(Boolean).join(' · '),
          Number(e.amount) > 0 ? kz(e.amount) : '', Number(e.amount) < 0 ? kz(-e.amount) : '', kz(e.balance)]),
        total: ['', '', saldo > 0 ? 'O colportor deve à Livraria' : saldo < 0 ? 'A Livraria deve ao colportor' : 'Contas certas', '', '', kz(Math.abs(saldo))],
      },
      ...(inHand.length ? [
        { tipo: 'subtitulo', texto: 'Livros à consignação em mão' },
        { tipo: 'tabela', colunas: [...col('Código', 'Título'), ...num('Qtd', 'Valor')], linhas: inHand.map((b) => [b.book_code, b.title, b.qty, kz(b.qty * b.unit_price)]) },
      ] : []),
      { tipo: 'assinaturas', nomes: ['Pela Livraria', 'O colportor'] },
    ],
  };
}

/**
 * O relatório mensal da colportagem (ou de outro período do Resumo), para mandar à Missão: uma linha por colportor, igreja,
 * distrito, província, campo ou loja, com as perguntas do relatório de Evangelismo pela Literatura, as vendas e as comissões,
 * e os totais. `rows` e `totals` são os de summarize(); `weeks` (opcional) é o número de semanas do mês.
 */
export function resumoPapel({ title, period, groupLabel, rows, totals, weeks = null, withSite = false, notes = [], cabecalho = null, semDinheiro = false }) {
  const cols = [
    ['Relatórios', (r, total) => (weeks && !total && r.count === 1 ? `${n(r.reports)}/${weeks}` : n(r.reports))],
    ['Horas', (r) => n(r.hours)], ['Visitas', (r) => n(r.visits)], ['Orações', (r) => n(r.prayers)], ['Literatura', (r) => n(r.freeLiterature)],
    ['Estudos', (r) => n(r.bibleStudies)], ['Interessados', (r) => n(r.interests)], ['Baptismos', (r) => n(r.baptisms)], ['Vendas', (r) => kz(r.sales)],
    ...(withSite ? [['No site', (r) => kz(r.site)]] : []),
    ...(semDinheiro ? [] : [['Comissão', (r) => kz(r.totalCommission ?? r.commission)]]),
  ];
  const linha = (r, total = false) => [total ? 'Total' : r.label, ...cols.map(([, f]) => f(r, total))];
  return {
    titulo: `${title} · ${period}`, ficheiro: `${title} ${period}`, deitado: true, ...(cabecalho ? {} : { marca: MARCA, canto: feitoA() }),
    blocos: [
      cabecalho && cabecalhoDaMissao(cabecalho),
      { tipo: 'titulo', texto: `${title} · ${period}` },
      { tipo: 'texto', suave: true, texto: `${MARCA} · ${groupLabel} · ${feitoA()}` },
      { tipo: 'tabela', colunas: [...col(groupLabel), ...num(...cols.map(([h]) => h))], linhas: rows.map((r) => linha(r)), total: linha(totals, true) },
      ...notes.map((t) => ({ tipo: 'texto', suave: true, tamanho: 8, texto: t })),
      { tipo: 'assinaturas', nomes: cabecalho?.missao ? ['O Secretário da Missão', 'O Director de Publicações'] : ['Pela Livraria', 'Director de Publicações'] },
    ],
  };
}

/** As experiências escritas nos relatórios, com a semana de cada uma. */
const experiencias = (relatorios, data) => {
  const com = relatorios.filter((r) => String(r.notes || '').trim());
  return com.length ? [{ tipo: 'subtitulo', texto: 'Experiências' }, ...com.map((r) => ({ tipo: 'texto', rotulo: `${data(r.week_start)}:`, texto: r.notes }))] : [];
};
const ASSINAM_TRES = { tipo: 'assinaturas', nomes: ['O Colportor', 'O Pastor da Igreja', 'O Director de Publicações'] };

/**
 * O relatório individual de um colportor num período (relatorioIndividual() em colporteurMissoes.js): os dados do
 * colportor, uma linha por semana com o estado e a confirmação da missão, os totais dos validados, as horas contadas no
 * telemóvel e as experiências; assinam o colportor, o pastor da igreja e o director de publicações da missão.
 */
export function individualPapel({ colporteur, info = {}, periodo, linhas = [], totais = {}, porValidar = 0, horasContadas = null, estados = {}, semDinheiro = false }) {
  return {
    titulo: `Relatório individual · ${colporteur?.code || ''} · ${periodo}`, ficheiro: `Relatório ${colporteur?.code || ''} ${periodo}`,
    blocos: [
      cabecalhoDaMissao({ uniao: info.uniao, missao: info.missao }),
      { tipo: 'titulo', texto: `Relatório individual do colportor · ${periodo}` },
      { tipo: 'texto', texto: colporteur?.full_name, forte: true, tamanho: 11.5 },
      {
        tipo: 'campos', pares: [
          ['Código', colporteur?.code], ['Categoria', info.categoria], ['Telefone', colporteur?.phone], ['Igreja', info.igreja],
          ['Distrito', info.distrito], ['Missão', info.missao], ['Loja', info.loja], ['Início', colporteur?.start_date ? dma(colporteur.start_date) : ''],
        ],
      },
      {
        tipo: 'tabela', vazio: 'Sem relatórios neste período.',
        colunas: [...col('Semana'), ...num('Horas', 'Visitas', 'Orações', 'Literatura', 'Estudos', 'Interessados', 'Baptismos', ...(semDinheiro ? [] : ['Vendas'])), ...col('Estado')],
        linhas: linhas.map((r) => [dma(r.week_start), n(r.hours), n(r.visits), n(r.prayers), n(r.free_literature), n(r.bible_studies), n(r.interests), n(r.baptisms),
          ...(semDinheiro ? [] : [r.status === 'validado' ? kz(r.sales_value) : '—']), `${estados[r.status] || r.status}${r.missao_confirmado_em ? ' · confirmado pela missão' : ''}`]),
        total: [`Total (${n(totais.relatorios)} validados)`, n(totais.hours), n(totais.visits), n(totais.prayers), n(totais.free_literature), n(totais.bible_studies), n(totais.interests), n(totais.baptisms),
          ...(semDinheiro ? [] : [kz(totais.sales_value)]), ''],
      },
      porValidar && { tipo: 'texto', suave: true, texto: `${porValidar} ${porValidar === 1 ? 'relatório ainda não está validado e não conta' : 'relatórios ainda não estão validados e não contam'} nos totais.` },
      horasContadas && { tipo: 'texto', suave: true, texto: `Horas contadas na aplicação no período: ${horasContadas}.` },
      ...experiencias(linhas, dma),
      { tipo: 'texto', suave: true, tamanho: 8, texto: `${MARCA} · ${feitoA()}` },
      ASSINAM_TRES,
    ],
  };
}

/**
 * O relatório do mês do colportor (a app, Relatórios → um mês): `mes` é um grupo de relatoriosPorMes()
 * (lib/livrosProprios.js). Uma linha por semana, os totais, as vendas à consignação e as dos livros próprios à parte, os
 * livros vendidos e as experiências; assinam o colportor, o pastor e o director de publicações. `livros` (o catálogo) dá o
 * título das vendas ainda por validar, que a base de dados só preenche ao validar.
 */
export function mesPapel({ colporteur, mes, livros = [], estados = {} }) {
  const t = mes?.totais || {};
  const semanas = [...(mes?.relatorios || [])].sort((a, b) => String(a.week_start).localeCompare(String(b.week_start)));
  const titulo = new Map(livros.map((b) => [b.id, b.title]));
  const vendidos = new Map();
  for (const r of semanas) {
    for (const v of r.sales || []) {
      const k = v.book_id;
      if (!vendidos.has(k)) vendidos.set(k, { titulo: v.title || titulo.get(k) || 'Livro', codigo: v.book_code || '', consignacao: 0, proprios: 0 });
      vendidos.get(k)[v.source === 'proprio' ? 'proprios' : 'consignacao'] += Number(v.qty) || 0;
    }
  }
  const qtd = (r, lado) => (r.sales || []).filter((v) => (v.source === 'proprio') === (lado === 'proprios')).reduce((s, v) => s + (Number(v.qty) || 0), 0);
  const somar = (k) => semanas.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  const lista = [...vendidos.values()].sort((a, b) => (b.consignacao + b.proprios) - (a.consignacao + a.proprios) || a.titulo.localeCompare(b.titulo, 'pt'));
  const igreja = colporteur?.church;
  return {
    titulo: `Relatório do mês · ${colporteur?.code || ''} · ${mes?.nome || ''}`, ficheiro: `Relatório ${colporteur?.code || ''} ${mes?.nome || ''}`,
    blocos: [
      cabecalhoDaMissao(),
      { tipo: 'titulo', texto: `Relatório do mês · ${mes?.nome || ''}` },
      { tipo: 'texto', forte: true, tamanho: 11.5, texto: [colporteur?.full_name, colporteur?.code].filter(Boolean).join(' · ') },
      igreja?.name && { tipo: 'texto', texto: `${igreja.name}${igreja.district ? ` · distrito de ${igreja.district}` : ''}` },
      {
        tipo: 'caixas', colunas: 3, itens: [
          ['Livros à consignação vendidos', `${n(t.consignacao?.qtd)} · ${kz(t.consignacao?.valor)}`],
          ['Livros próprios vendidos', `${n(t.proprios?.qtd)} · ${kz(t.proprios?.valor)}`],
          ['Comissão (relatórios validados)', kz(t.comissao)],
        ],
      },
      {
        tipo: 'tabela', vazio: 'Sem relatórios neste mês.',
        colunas: [...col('Semana'), ...num('Horas', 'Visitas', 'Orações', 'Estudos', 'Interessados', 'Baptismos', 'Consignação', 'Próprios'), ...col('Estado')],
        linhas: semanas.map((r) => [dm(r.week_start), n(r.hours), n(r.visits), n(r.prayers), n(r.bible_studies), n(r.interests), n(r.baptisms), n(qtd(r, 'consignacao')), n(qtd(r, 'proprios')), estados[r.status] || r.status]),
        total: ['Total', n(t.horas), n(t.visitas), n(somar('prayers')), n(t.estudos), n(somar('interests')), n(t.baptismos), n(t.consignacao?.qtd), n(t.proprios?.qtd), ''],
      },
      t.porValidar && { tipo: 'texto', suave: true, texto: `${t.porValidar} ${t.porValidar === 1 ? 'relatório ainda está por validar: os valores dele ainda não contam' : 'relatórios ainda estão por validar: os valores deles ainda não contam'}.` },
      ...(lista.length ? [
        { tipo: 'subtitulo', texto: 'Livros vendidos' },
        { tipo: 'tabela', colunas: [...col('Título', 'Código'), ...num('À consignação', 'Próprios')], linhas: lista.map((l) => [l.titulo, l.codigo, n(l.consignacao), n(l.proprios)]) },
      ] : []),
      ...experiencias(semanas, dm),
      { tipo: 'texto', suave: true, tamanho: 8, texto: `${MARCA} · ${feitoA()}` },
      ASSINAM_TRES,
    ],
  };
}

/** Os rótulos das caixas da folha semanal. A leitura automática (lib/leituraDaFolha.js) procura-os na fotografia. */
export const CAIXAS_DA_FOLHA = [
  'Horas de trabalho', 'Casas / famílias visitadas', 'Orações feitas', 'Literatura oferecida', 'Inscrições em estudos bíblicos', 'Interessados para o pastor', 'Baptismos',
];

/**
 * A folha do relatório semanal em papel, para quem prefere escrever à mão: o colportor, a semana e um QR que a
 * aplicação lê ao fotografar a folha (liga a fotografia à semana certa). As caixas dos números são grandes e separadas,
 * para a leitura automática. Cabe tudo numa página: é uma só fotografia.
 */
export function folhaSemanalPapel({ colporteur, semana, info = {} }) {
  const d = String(semana || '').slice(0, 10);
  const fim = d ? new Date(Date.parse(`${d}T00:00:00Z`) + 6 * 86400000).toISOString().slice(0, 10) : '';
  const quando = `Semana de ${dma(d)} a ${dma(fim)}${info.igreja ? ` · ${info.igreja}` : ''}`;
  const quem = [colporteur?.full_name, colporteur?.code].filter(Boolean).join(' · ');
  const ajuda = ['Escreva os números dentro das caixas, com algarismos grandes. Depois fotografe', 'a folha inteira na aplicação (Relatório, «Fotografar a folha»).'];
  const emBranco = (linhas, colunas) => Array.from({ length: linhas }, () => Array(colunas).fill(''));
  const alturaDasCaixas = 34;
  return {
    titulo: `Relatório semanal · ${colporteur?.code || ''} · ${d}`, ficheiro: `Folha semanal ${colporteur?.code || ''} ${d}`,
    blocos: [
      cabecalhoDaMissao({ uniao: info.uniao, missao: info.missao }),
      {
        tipo: 'desenho', altura: 92, textos: ['Relatório semanal do colportor', quem, quando, ...ajuda, qrDaFolha(colporteur?.code, d)],
        fazer(pdf, x, y, largura) {
          pdf.texto(x, y + 14, 'Relatório semanal do colportor', { tamanho: 14.5, negrito: true });
          pdf.texto(x, y + 32, quem, { tamanho: 11.5, negrito: true });
          pdf.texto(x, y + 47, quando, { tamanho: 9.5 });
          ajuda.forEach((t, i) => pdf.texto(x, y + 62 + i * 11, t, { tamanho: 8.5, cor: '#6b7280' }));
          desenharQr(pdf, qrDaFolha(colporteur?.code, d), x + largura - 82, y, 82);
        },
      },
      {
        tipo: 'desenho', altura: Math.ceil(CAIXAS_DA_FOLHA.length / 2) * (alturaDasCaixas + 7) + 4, textos: CAIXAS_DA_FOLHA,
        fazer(pdf, x, y, largura) {
          const larg = (largura - 14) / 2;
          CAIXAS_DA_FOLHA.forEach((rotulo, i) => {
            const cx = x + (i % 2) * (larg + 14);
            const cy = y + 6 + Math.floor(i / 2) * (alturaDasCaixas + 7);
            pdf.rectangulo(cx, cy, larg, alturaDasCaixas, { contorno: '#b4b4b4', raio: 4 });
            pdf.texto(cx + 8, cy + 20.5, rotulo, { tamanho: 9.5 });
            pdf.rectangulo(cx + larg - 74, cy + 4, 68, alturaDasCaixas - 8, { contorno: '#111111', espessura: 1.5, raio: 3 });
          });
        },
      },
      { tipo: 'subtitulo', texto: 'Livros vendidos' },
      { tipo: 'tabela', altura: 17.5, colunas: [{ t: 'Título', f: 6 }, { t: 'Quantidade', f: 1.6 }, { t: 'Consignação / próprio', f: 2.4 }], linhas: emBranco(6, 3) },
      { tipo: 'subtitulo', texto: 'Interessados (estudos bíblicos, visita, oração)' },
      { tipo: 'tabela', altura: 17.5, colunas: [{ t: 'Nome', f: 4 }, { t: 'Telefone', f: 2 }, { t: 'Bairro / pedido', f: 4 }], linhas: emBranco(4, 3) },
      { tipo: 'subtitulo', texto: 'Experiências da semana' },
      { tipo: 'desenho', altura: 58, fazer: (pdf, x, y, largura) => pdf.rectangulo(x, y + 4, largura, 52, { contorno: '#b4b4b4', raio: 4 }) },
      { tipo: 'assinaturas', nomes: ['O Colportor', 'O Pastor da Igreja'] },
    ],
  };
}

/**
 * A lista de interessados para os pastores: uma página por distrito, com o pastor, e uma linha
 * por pessoa (nome, telefone, bairro, pedido, quem a encontrou e quando). `groups` é o de
 * groupByDistrict() em colporteurInterests.js; `formatPhone` e `weekLabel` dão o texto.
 */
export function interessadosPapel({ groups, period, formatPhone, weekLabel }) {
  const pastor = (p) => (p ? `${p.label}${p.phone ? ` · ${formatPhone(p.phone)}` : ''}${p.titular ? '' : ' (associado)'}` : 'sem pastor no registo');
  return {
    titulo: `Interessados · ${period}`, ficheiro: `Interessados ${period}`, marca: MARCA, canto: feitoA(),
    blocos: groups.length ? groups.flatMap((g, i) => [
      i > 0 && { tipo: 'pagina' },
      { tipo: 'titulo', texto: `Interessados · ${g.label}` },
      { tipo: 'texto', suave: true, texto: `${MARCA} · Colportagem · ${period}` },
      { tipo: 'texto', rotulo: 'Pastor:', texto: pastor(g.pastor) },
      {
        tipo: 'tabela', colunas: col('Nome', 'Telefone', 'Bairro / local', 'Pedido', 'Colportor', 'Igreja', 'Semana'),
        linhas: g.rows.map((r) => [r.name, formatPhone(r.phone), r.place, r.request, r.colporteur ? `${r.colporteur.code} ${r.colporteur.name}` : '', r.churchLabel, weekLabel(r.weekStart)]),
      },
      { tipo: 'texto', suave: true, texto: `${g.rows.length} ${g.rows.length === 1 ? 'pessoa' : 'pessoas'}. Para a igreja contactar e visitar.` },
      { tipo: 'assinaturas', nomes: ['Pela Livraria', 'O pastor do distrito'] },
    ]) : [{ tipo: 'titulo', texto: `Interessados · ${period}` }, { tipo: 'texto', texto: 'Não há interessados neste período.' }],
  };
}

const MM = 72 / 25.4;
/** O lugar da fotografia no cartão, em milímetros: a imagem corta-se a esta medida antes de entrar (hooks/usePapel.js). */
export const FOTO_DO_CARTAO = { largura: 19, altura: 24 };

/**
 * O cartão de identificação do colportor (frente e verso, tamanho de cartão bancário, 85,6 × 54 mm),
 * para imprimir e plastificar. `card` vem de colporteur_card(); `verifyUrl` vai no QR; `logo` e `foto` são imagens já lidas
 * (packages/pdf, lerImagem) ou null: sem fotografia fica o lugar para a colar.
 */
export function cartaoPapel(card, { verifyUrl, logo = null, foto = null, brandName = 'Livraria e Editora Adventista' }) {
  const validade = card.valid_until ? new Date(`${card.valid_until}T12:00:00`).toLocaleDateString('pt-AO') : '—';
  const igreja = [card.church || card.church_other, card.district, card.field].filter(Boolean).join(' · ');
  const loja = [card.store, card.province].filter(Boolean).join(' · ');
  const chk = String(card.card_check || '').replace(/(.{4})(.{4})/, '$1-$2');
  const categoria = CATEGORIES[card.category]?.label || card.category || '';
  const onde = String(verifyUrl).replace(/^https?:\/\//, '').replace(/\/verificar\/.*$/, '/verificar');
  const L = 85.6 * MM;
  const A = 54 * MM;
  const R = 3.2 * MM;
  const NAVE = '#10233f';
  return {
    titulo: `Cartão ${card.code}`, ficheiro: `Cartão ${card.code}`,
    blocos: [
      {
        tipo: 'desenho', altura: 2 * A + 9 * MM,
        textos: ['Colportor', card.full_name, `${card.code} ${categoria}`, igreja, loja, `Válido até ${validade}`, foto ? '[fotografia]' : 'Fotografia tipo passe', onde, chk],
        fazer(pdf, x0, y0) {
          const p = (mm) => mm * MM;
          // --- a frente ---
          pdf.rectangulo(x0, y0, L, A, { cor: NAVE, raio: R });
          const k = R * 0.4477;
          const b = A - p(7);
          pdf.caminho(`M0 ${b}L0 ${R}C0 ${k} ${k} 0 ${R} 0L${L - R} 0C${L - k} 0 ${L} ${k} ${L} ${R}L${L} ${b}Z`, x0, y0, 1, '#f3f6fa');
          pdf.rectangulo(x0, y0, L, A, { contorno: '#c9d2de', raio: R });
          if (logo) pdf.imagem(logo, x0 + p(4), y0 + p(3.2), (logo.largura / logo.altura) * p(7.5), p(7.5));
          if (foto) pdf.imagem(foto, x0 + p(4), y0 + p(13), p(FOTO_DO_CARTAO.largura), p(FOTO_DO_CARTAO.altura));
          else {
            pdf.rectangulo(x0 + p(4), y0 + p(13), p(19), p(24), { cor: '#ffffff', contorno: '#9aa8bc', raio: p(1.5) });
            pdf.texto(x0 + p(13.5), y0 + p(24.5), 'Fotografia', { tamanho: 6.2, cor: '#7a8798', alinhar: 'centro' });
            pdf.texto(x0 + p(13.5), y0 + p(27.3), 'tipo passe', { tamanho: 6.2, cor: '#7a8798', alinhar: 'centro' });
          }
          const xd = x0 + p(26.5);
          const larg = L - p(30.5);
          let y = y0 + p(14.4);
          pdf.texto(xd, y, 'COLPORTOR', { tamanho: 5.4, negrito: true, cor: '#5e6a75' });
          y += p(4.2);
          for (const l of pdf.partir(card.full_name, larg, 11.5, true).slice(0, 2)) { pdf.texto(xd, y, l, { tamanho: 11.5, negrito: true, cor: NAVE }); y += p(4.4); }
          y += p(0.9);
          const lc = pdf.texto(xd, y, card.code, { tamanho: 10, negrito: true, cor: NAVE });
          if (categoria) {
            const lt = pdf.largura(categoria, 6.2, true) + p(3.4);
            pdf.rectangulo(xd + lc + p(1.5), y - p(2.6), lt, p(3.3), { cor: '#c2417a', raio: p(1.65) });
            pdf.texto(xd + lc + p(1.5) + lt / 2, y - p(0.25), categoria, { tamanho: 6.2, negrito: true, cor: '#ffffff', alinhar: 'centro' });
          }
          y += p(4);
          for (const t of [igreja, loja].filter(Boolean)) for (const l of pdf.partir(t, larg, 7).slice(0, 2)) { pdf.texto(xd, y, l, { tamanho: 7, cor: NAVE }); y += p(3); }
          pdf.texto(x0 + p(4), y0 + A - p(2.7), 'EVANGELISMO PELA LITERATURA', { tamanho: 5.8, negrito: true, cor: '#f2b705' });
          pdf.texto(x0 + L - p(4), y0 + A - p(2.7), `VÁLIDO ATÉ ${validade}`, { tamanho: 5.8, negrito: true, cor: '#ffffff', alinhar: 'direita' });

          // --- o verso ---
          const yv = y0 + A + p(8);
          pdf.rectangulo(x0, yv, L, A, { cor: NAVE, raio: R });
          let yt = yv + p(6);
          const frase = `Este cartão identifica um colportor da ${brandName}. Para confirmar que é válido, aponte a câmara ao código ou abra ${onde} e escreva os dois códigos do cartão.`;
          for (const l of pdf.partir(frase, L - p(38), 6.6)) { pdf.texto(x0 + p(4), yt, l, { tamanho: 6.6, cor: '#e9eef5' }); yt += p(3.15); }
          pdf.rectangulo(x0 + L - p(28), yv + p(4), p(24), p(24), { cor: '#ffffff', raio: p(1.5) });
          desenharQr(pdf, verifyUrl, x0 + L - p(26.4), yv + p(5.6), p(20.8));
          pdf.texto(x0 + p(4), yv + A - p(14.6), 'Código de verificação', { tamanho: 6.2, cor: '#aeb9c7' });
          pdf.texto(x0 + p(4), yv + A - p(10), chk, { tamanho: 12.5, negrito: true, cor: '#ffffff' });
          pdf.texto(x0 + L - p(4), yv + A - p(14.6), 'Válido até', { tamanho: 6.2, cor: '#aeb9c7', alinhar: 'direita' });
          pdf.texto(x0 + L - p(4), yv + A - p(10.4), validade, { tamanho: 9, negrito: true, cor: '#ffffff', alinhar: 'direita' });
          pdf.linha(x0 + p(4), yv + A - p(5.6), x0 + L - p(4), yv + A - p(5.6), { cor: '#4a5f7d', espessura: 0.6 });
          pdf.texto(x0 + p(4), yv + A - p(3), 'Assinatura do colportor', { tamanho: 5.4, cor: '#aeb9c7' });
        },
      },
      { tipo: 'texto', suave: true, texto: 'Imprima em papel de 200 g ou mais, sem reduzir («tamanho real»), recorte pelo contorno e plastifique. Se o cartão se perder, a equipa reemite-o no painel (Colportagem, ficha do colportor, Cartão): o código de verificação muda e o cartão antigo deixa de ser válido.' },
    ],
  };
}
