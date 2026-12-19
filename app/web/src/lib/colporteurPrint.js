// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Guias e extractos para imprimir (ou guardar em PDF pelo browser). Abre uma janela só com o
 * documento; o texto vem da base de dados e é escapado.
 */
import { LEDGER_KINDS, ledgerWithBalance } from '@/lib/colporteurReports';
import qrcode from 'qrcode-generator';
import { FONTE_TITULOS, estiloBaseImpressao } from '@/lib/fontes';
import { CATEGORIES } from '@/lib/colporteurCommission';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kz = (v) => `${Number(v || 0).toLocaleString('pt-AO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Kz`;
const KIND = { entrega: 'Guia de entrega à consignação', devolucao: 'Guia de devolução', compra: 'Guia de compra com desconto' };

const STYLE = `body{color:#111;margin:32px;font-size:13px}
h1{font-size:20px;margin:0 0 4px}p{margin:2px 0}table{width:100%;border-collapse:collapse;margin-top:16px}
th,td{border-bottom:1px solid #ddd;padding:6px 4px;text-align:left}th{font-size:11px;text-transform:uppercase;color:#555}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}.tot td{font-weight:700;border-top:2px solid #111}
.sig{display:flex;gap:48px;margin-top:56px}.sig div{flex:1;border-top:1px solid #111;padding-top:4px;text-align:center}
.muted{color:#666}@media print{body{margin:12mm}}`;

/**
 * O cabeçalho dos relatórios para a missão, como no modelo em papel do Departamento de Publicações («UNIÃO SUDOESTE DE
 * ANGOLA · MISSÃO CENTRO · DEPARTAMENTO DE PUBLICAÇÕES»). Sem missão, só o departamento.
 */
export function cabecalhoMissaoHtml({ uniao = '', missao = '' } = {}) {
  const linhas = [uniao, missao, 'Departamento de Publicações'].filter(Boolean);
  return `<div style="text-align:center;margin-bottom:14px;line-height:1.35">${linhas
    .map((l, i) => `<p style="margin:0;${i === linhas.length - 1 ? 'font-size:12px;letter-spacing:.06em' : 'font-weight:700;font-size:13px'}">${esc(String(l).toUpperCase())}</p>`)
    .join('')}</div>`;
}

/** O texto do QR da folha semanal: «LIVRARIA-RELATORIO|CPT-0001|2026-11-30». */
export const qrDaFolha = (code, semana) => `LIVRARIA-RELATORIO|${String(code || '').trim()}|${String(semana || '').slice(0, 10)}`;

/** Lê o QR da folha semanal: { code, semana } ou null. */
export function lerQrDaFolha(texto) {
  const m = String(texto || '').trim().match(/^LIVRARIA-RELATORIO\|(CPT-\d{1,6})\|(\d{4}-\d{2}-\d{2})$/);
  return m ? { code: m[1], semana: m[2] } : null;
}

/** HTML de uma guia. */
export function documentHtml({ doc, colporteur, brandName = 'Livraria Adventista' }) {
  const purchase = doc.kind === 'compra';
  const rows = (doc.lines || []).map((l) => `<tr><td>${esc(l.book_code)}</td><td>${esc(l.title)}</td><td class="n">${esc(l.qty)}</td>
    <td class="n">${kz(l.unit_price)}</td>${purchase ? `<td class="n">${esc(l.pct)}%</td>` : ''}<td class="n">${kz(l.unit_price * l.qty)}</td></tr>`).join('');
  const discount = purchase ? `<tr><td colspan="5">Desconto do colportor</td><td class="n">− ${kz(doc.discount_value)}</td></tr>` : '';
  const totalLabel = doc.kind === 'devolucao' ? 'Total devolvido' : purchase ? 'Total a pagar' : 'Total entregue (a prestar contas)';
  return `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>${esc(doc.number)}</title><style>${estiloBaseImpressao()}
${STYLE}</style></head><body>
  <h1>${esc(KIND[doc.kind] || 'Guia')} · ${esc(doc.number)}</h1>
  <p class="muted">${esc(brandName)} · ${new Date(doc.created).toLocaleString('pt-AO')}</p>
  <p><strong>Colportor:</strong> ${esc(colporteur?.code)} · ${esc(colporteur?.full_name)} · ${esc(colporteur?.phone)}</p>
  ${doc.notes ? `<p><strong>Notas:</strong> ${esc(doc.notes)}</p>` : ''}
  <table><thead><tr><th>Código</th><th>Título</th><th class="n">Qtd</th><th class="n">Preço de capa</th>${purchase ? '<th class="n">Desc.</th>' : ''}<th class="n">Valor</th></tr></thead>
  <tbody>${rows}${discount}<tr class="tot"><td colspan="${purchase ? 5 : 4}">${totalLabel}</td><td class="n">${kz(Math.abs(doc.amount))}</td></tr></tbody></table>
  <div class="sig"><div>Pela Livraria</div><div>O colportor</div></div>
  </body></html>`;
}

/** HTML do extracto da conta corrente. */
export function statementHtml({ colporteur, entries, inHand = [], brandName = 'Livraria Adventista' }) {
  const withBalance = ledgerWithBalance(entries);
  const rows = withBalance.map((e) => `<tr><td>${esc(e.entry_date)}</td><td>${esc(LEDGER_KINDS[e.kind] || e.kind)}</td>
    <td>${esc(e.description)}${e.reference ? ` · ${esc(e.reference)}` : ''}</td><td class="n">${Number(e.amount) > 0 ? kz(e.amount) : ''}</td>
    <td class="n">${Number(e.amount) < 0 ? kz(-e.amount) : ''}</td><td class="n">${kz(e.balance)}</td></tr>`).join('');
  const last = withBalance.at(-1)?.balance || 0;
  const hand = inHand.length ? `<h2 style="font-size:15px;margin-top:24px">Livros à consignação em mão</h2><table><thead><tr><th>Código</th><th>Título</th><th class="n">Qtd</th><th class="n">Valor</th></tr></thead><tbody>${
    inHand.map((b) => `<tr><td>${esc(b.book_code)}</td><td>${esc(b.title)}</td><td class="n">${esc(b.qty)}</td><td class="n">${kz(b.qty * b.unit_price)}</td></tr>`).join('')}</tbody></table>` : '';
  return `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>Extracto ${esc(colporteur?.code)}</title><style>${estiloBaseImpressao()}
${STYLE}</style></head><body>
  <h1>Extracto de conta · ${esc(colporteur?.code)} · ${esc(colporteur?.full_name)}</h1>
  <p class="muted">${esc(brandName)} · ${new Date().toLocaleString('pt-AO')}</p>
  <table><thead><tr><th>Data</th><th>Movimento</th><th>Descrição</th><th class="n">Deve</th><th class="n">Haver</th><th class="n">Saldo</th></tr></thead><tbody>${rows}
  <tr class="tot"><td colspan="5">${last > 0 ? 'O colportor deve à Livraria' : last < 0 ? 'A Livraria deve ao colportor' : 'Contas certas'}</td><td class="n">${kz(Math.abs(last))}</td></tr></tbody></table>
  ${hand}
  <div class="sig"><div>Pela Livraria</div><div>O colportor</div></div>
  </body></html>`;
}

/**
 * O relatório mensal da colportagem (ou de outro período do Resumo), para imprimir ou guardar em
 * PDF e mandar à Missão: uma linha por colportor, igreja, distrito, província, campo ou loja, com
 * as perguntas do relatório de Evangelismo pela Literatura, as vendas e as comissões, e os totais.
 * `rows` e `totals` são os de summarize(); `weeks` (opcional) é o número de semanas do mês.
 */
export function summaryHtml({ title, period, groupLabel, rows, totals, weeks = null, withSite = false, notes = [], brandName = 'Livraria Adventista', cabecalho = null, semDinheiro = false }) {
  const n = (v) => Number(v || 0).toLocaleString('pt-AO', { maximumFractionDigits: 1 });
  const cols = [
    ['Relatórios', (r, total) => (weeks && !total && r.count === 1 ? `${n(r.reports)}/${weeks}` : n(r.reports))],
    ['Horas', (r) => n(r.hours)],
    ['Visitas', (r) => n(r.visits)],
    ['Orações', (r) => n(r.prayers)],
    ['Literatura', (r) => n(r.freeLiterature)],
    ['Estudos', (r) => n(r.bibleStudies)],
    ['Interessados', (r) => n(r.interests)],
    ['Baptismos', (r) => n(r.baptisms)],
    ['Vendas', (r) => kz(r.sales)],
    ...(withSite ? [['No site', (r) => kz(r.site)]] : []),
    ...(semDinheiro ? [] : [['Comissão', (r) => kz(r.totalCommission ?? r.commission)]]),
  ];
  const line = (r, total = false) => `<tr${total ? ' class="tot"' : ''}><td>${esc(total ? 'Total' : r.label)}</td>${cols.map(([, f]) => `<td class="n">${esc(f(r, total))}</td>`).join('')}</tr>`;
  return `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>${esc(title)} · ${esc(period)}</title><style>${estiloBaseImpressao()}
${STYLE}
@page{size:A4 landscape}body{font-size:12px}th,td{padding:5px 4px}</style></head><body>
  ${cabecalho ? cabecalhoMissaoHtml(cabecalho) : ''}
  <h1>${esc(title)} · ${esc(period)}</h1>
  <p class="muted">${esc(brandName)} · ${esc(groupLabel)} · impresso a ${new Date().toLocaleString('pt-AO')}</p>
  <table><thead><tr><th>${esc(groupLabel)}</th>${cols.map(([h]) => `<th class="n">${esc(h)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((r) => line(r)).join('')}${line(totals, true)}</tbody></table>
  ${notes.map((t) => `<p class="muted" style="margin-top:8px">${esc(t)}</p>`).join('')}
  <div class="sig">${cabecalho?.missao ? '<div>O Secretário da Missão</div><div>O Director de Publicações</div>' : '<div>Pela Livraria</div><div>Director de Publicações</div>'}</div>
  </body></html>`;
}

/**
 * O relatório individual de um colportor num período (relatorioIndividual() em colporteurMissoes.js): os dados do
 * colportor, uma linha por semana com o estado e a confirmação da missão, os totais dos validados, as horas contadas no
 * telemóvel e as experiências; assinam o colportor, o pastor da igreja e o director de publicações da missão.
 */
export function individualHtml({ colporteur, info = {}, periodo, linhas = [], totais = {}, porValidar = 0, horasContadas = null, estados = {}, brandName = 'Livraria Adventista', semDinheiro = false }) {
  const n = (v) => Number(v || 0).toLocaleString('pt-AO', { maximumFractionDigits: 1 });
  const semana = (w) => { const d = String(w).slice(0, 10); return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`; };
  const linha = (r) => `<tr><td>${esc(semana(r.week_start))}</td><td class="n">${n(r.hours)}</td><td class="n">${n(r.visits)}</td><td class="n">${n(r.prayers)}</td>
    <td class="n">${n(r.free_literature)}</td><td class="n">${n(r.bible_studies)}</td><td class="n">${n(r.interests)}</td><td class="n">${n(r.baptisms)}</td>
    ${semDinheiro ? '' : `<td class="n">${r.status === 'validado' ? kz(r.sales_value) : '—'}</td>`}
    <td>${esc(estados[r.status] || r.status)}${r.missao_confirmado_em ? ' · confirmado pela missão' : ''}</td></tr>`;
  const experiencias = linhas.filter((r) => String(r.notes || '').trim());
  const dados = [
    ['Código', colporteur?.code], ['Categoria', info.categoria], ['Telefone', colporteur?.phone],
    ['Igreja', info.igreja], ['Distrito', info.distrito], ['Missão', info.missao], ['Loja', info.loja], ['Início', colporteur?.start_date],
  ].filter(([, v]) => v);
  return `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>Relatório individual · ${esc(colporteur?.code)} · ${esc(periodo)}</title><style>${estiloBaseImpressao()}
${STYLE}
@page{size:A4}body{font-size:12px}th,td{padding:5px 4px}.dados{display:grid;grid-template-columns:repeat(4,1fr);gap:4px 16px;margin-top:10px}
.dados p span{color:#666;display:block;font-size:10px;text-transform:uppercase}</style></head><body>
  ${cabecalhoMissaoHtml({ uniao: info.uniao, missao: info.missao })}
  <h1>Relatório individual do colportor · ${esc(periodo)}</h1>
  <p style="font-size:15px;font-weight:700">${esc(colporteur?.full_name)}</p>
  <div class="dados">${dados.map(([l, v]) => `<p><span>${esc(l)}</span>${esc(v)}</p>`).join('')}</div>
  <table><thead><tr><th>Semana</th><th class="n">Horas</th><th class="n">Visitas</th><th class="n">Orações</th><th class="n">Literatura</th><th class="n">Estudos</th><th class="n">Interessados</th><th class="n">Baptismos</th>${semDinheiro ? '' : '<th class="n">Vendas</th>'}<th>Estado</th></tr></thead>
  <tbody>${linhas.length ? linhas.map(linha).join('') : `<tr><td colspan="${semDinheiro ? 9 : 10}" class="muted">Sem relatórios neste período.</td></tr>`}
  <tr class="tot"><td>Total (${n(totais.relatorios)} validados)</td><td class="n">${n(totais.hours)}</td><td class="n">${n(totais.visits)}</td><td class="n">${n(totais.prayers)}</td>
    <td class="n">${n(totais.free_literature)}</td><td class="n">${n(totais.bible_studies)}</td><td class="n">${n(totais.interests)}</td><td class="n">${n(totais.baptisms)}</td>${semDinheiro ? '' : `<td class="n">${kz(totais.sales_value)}</td>`}<td></td></tr></tbody></table>
  ${porValidar ? `<p class="muted" style="margin-top:8px">${porValidar} ${porValidar === 1 ? 'relatório ainda não está validado e não conta' : 'relatórios ainda não estão validados e não contam'} nos totais.</p>` : ''}
  ${horasContadas ? `<p class="muted" style="margin-top:4px">Horas contadas na aplicação no período: ${esc(horasContadas)}.</p>` : ''}
  ${experiencias.length ? `<h2 style="font-size:14px;margin-top:20px">Experiências</h2>${experiencias.map((r) => `<p><strong>${esc(semana(r.week_start))}:</strong> ${esc(r.notes)}</p>`).join('')}` : ''}
  <p class="muted" style="margin-top:10px">${esc(brandName)} · impresso a ${new Date().toLocaleString('pt-AO')}</p>
  <div class="sig"><div>O Colportor</div><div>O Pastor da Igreja</div><div>O Director de Publicações</div></div>
  </body></html>`;
}

/**
 * O relatório do mês do colportor (a app, Relatórios → um mês → «Imprimir o mês»): `mes` é um grupo de
 * relatoriosPorMes() (lib/livrosProprios.js). Uma linha por semana, os totais, as vendas à consignação e as dos livros
 * próprios à parte, os livros vendidos e as experiências; assinam o colportor, o pastor e o director de publicações.
 * `livros` (o catálogo) dá o título das vendas ainda por validar, que a base de dados só preenche ao validar.
 */
export function relatorioDoMesHtml({ colporteur, mes, livros = [], estados = {}, brandName = 'Livraria Adventista' }) {
  const n = (v) => Number(v || 0).toLocaleString('pt-AO', { maximumFractionDigits: 1 });
  const dm = (w) => { const d = String(w).slice(0, 10); return `${d.slice(8, 10)}/${d.slice(5, 7)}`; };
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
  const linha = (r) => `<tr><td>${dm(r.week_start)}</td><td class="n">${n(r.hours)}</td><td class="n">${n(r.visits)}</td><td class="n">${n(r.prayers)}</td>
    <td class="n">${n(r.bible_studies)}</td><td class="n">${n(r.interests)}</td><td class="n">${n(r.baptisms)}</td>
    <td class="n">${n(qtd(r, 'consignacao'))}</td><td class="n">${n(qtd(r, 'proprios'))}</td><td>${esc(estados[r.status] || r.status)}</td></tr>`;
  const experiencias = semanas.filter((r) => String(r.notes || '').trim());
  const lista = [...vendidos.values()].sort((a, b) => (b.consignacao + b.proprios) - (a.consignacao + a.proprios) || a.titulo.localeCompare(b.titulo, 'pt'));
  return `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>Relatório do mês · ${esc(colporteur?.code)} · ${esc(mes?.nome)}</title><style>${estiloBaseImpressao()}
${STYLE}
@page{size:A4}body{font-size:12px}th,td{padding:5px 4px}.resumo{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px}
.resumo div{border:1px solid #ccc;border-radius:6px;padding:6px 8px}.resumo span{display:block;color:#666;font-size:10px;text-transform:uppercase}</style></head><body>
  ${cabecalhoMissaoHtml()}
  <h1>Relatório do mês · ${esc(mes?.nome)}</h1>
  <p style="font-size:15px;font-weight:700">${esc(colporteur?.full_name)} · ${esc(colporteur?.code)}</p>
  ${colporteur?.church?.name ? `<p>${esc(colporteur.church.name)}${colporteur.church.district ? ` · distrito de ${esc(colporteur.church.district)}` : ''}</p>` : ''}
  <div class="resumo">
    <div><span>Livros à consignação vendidos</span>${n(t.consignacao?.qtd)} · ${kz(t.consignacao?.valor)}</div>
    <div><span>Livros próprios vendidos</span>${n(t.proprios?.qtd)} · ${kz(t.proprios?.valor)}</div>
    <div><span>Comissão (relatórios validados)</span>${kz(t.comissao)}</div>
  </div>
  <table><thead><tr><th>Semana</th><th class="n">Horas</th><th class="n">Visitas</th><th class="n">Orações</th><th class="n">Estudos</th><th class="n">Interessados</th><th class="n">Baptismos</th><th class="n">Consignação</th><th class="n">Próprios</th><th>Estado</th></tr></thead>
  <tbody>${semanas.length ? semanas.map(linha).join('') : '<tr><td colspan="10" class="muted">Sem relatórios neste mês.</td></tr>'}
  <tr class="tot"><td>Total</td><td class="n">${n(t.horas)}</td><td class="n">${n(t.visitas)}</td><td class="n">${n(semanas.reduce((s, r) => s + (Number(r.prayers) || 0), 0))}</td>
    <td class="n">${n(t.estudos)}</td><td class="n">${n(semanas.reduce((s, r) => s + (Number(r.interests) || 0), 0))}</td><td class="n">${n(t.baptismos)}</td>
    <td class="n">${n(t.consignacao?.qtd)}</td><td class="n">${n(t.proprios?.qtd)}</td><td></td></tr></tbody></table>
  ${t.porValidar ? `<p class="muted" style="margin-top:8px">${t.porValidar} ${t.porValidar === 1 ? 'relatório ainda está por validar: os valores dele ainda não contam' : 'relatórios ainda estão por validar: os valores deles ainda não contam'}.</p>` : ''}
  ${lista.length ? `<h2 style="font-size:14px;margin-top:18px">Livros vendidos</h2>
  <table><thead><tr><th>Título</th><th>Código</th><th class="n">À consignação</th><th class="n">Próprios</th></tr></thead>
  <tbody>${lista.map((l) => `<tr><td>${esc(l.titulo)}</td><td>${esc(l.codigo)}</td><td class="n">${n(l.consignacao)}</td><td class="n">${n(l.proprios)}</td></tr>`).join('')}</tbody></table>` : ''}
  ${experiencias.length ? `<h2 style="font-size:14px;margin-top:18px">Experiências</h2>${experiencias.map((r) => `<p><strong>${dm(r.week_start)}:</strong> ${esc(r.notes)}</p>`).join('')}` : ''}
  <p class="muted" style="margin-top:10px">${esc(brandName)} · impresso a ${new Date().toLocaleString('pt-AO')}</p>
  <div class="sig"><div>O Colportor</div><div>O Pastor da Igreja</div><div>O Director de Publicações</div></div>
  </body></html>`;
}

/**
 * A folha do relatório semanal em papel, para quem prefere escrever à mão: o colportor, a semana e um QR que a
 * aplicação lê ao fotografar a folha (liga a fotografia à semana certa). As caixas dos números são grandes e separadas,
 * para a leitura automática.
 */
export function folhaSemanalHtml({ colporteur, semana, info = {}, brandName = 'Livraria Adventista' }) {
  const d = String(semana || '').slice(0, 10);
  const fim = d ? new Date(Date.parse(`${d}T00:00:00Z`) + 6 * 86400000).toISOString().slice(0, 10) : '';
  const dm = (x) => (x ? `${x.slice(8, 10)}/${x.slice(5, 7)}/${x.slice(0, 4)}` : '___/___/______');
  const caixas = [
    ['Horas de trabalho', 'horas'], ['Casas / famílias visitadas', 'visitas'], ['Orações feitas', 'oracoes'], ['Literatura oferecida', 'literatura'],
    ['Inscrições em estudos bíblicos', 'estudos'], ['Interessados para o pastor', 'interessados'], ['Baptismos', 'baptismos'],
  ];
  return `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>Relatório semanal · ${esc(colporteur?.code)} · ${esc(d)}</title><style>${estiloBaseImpressao()}
${STYLE}
@page{size:A4}body{font-size:12px}.topo{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
.qr svg{width:110px;height:110px}.caixas{display:grid;grid-template-columns:repeat(2,1fr);gap:10px 20px;margin-top:14px}
.caixa{display:flex;align-items:center;justify-content:space-between;gap:12px;border:1px solid #bbb;border-radius:6px;padding:8px 10px}
.caixa b{display:inline-block;width:90px;height:36px;border:2px solid #111;border-radius:4px}
.linhas td{height:26px}</style></head><body>
  ${cabecalhoMissaoHtml({ uniao: info.uniao, missao: info.missao })}
  <div class="topo"><div>
    <h1>Relatório semanal do colportor</h1>
    <p style="font-size:15px;font-weight:700">${esc(colporteur?.full_name)} · ${esc(colporteur?.code)}</p>
    <p>Semana de ${dm(d)} a ${dm(fim)}${info.igreja ? ` · ${esc(info.igreja)}` : ''}</p>
    <p class="muted">Escreva os números dentro das caixas, com algarismos grandes. Depois fotografe a folha inteira na aplicação (Relatório → Fotografar a folha).</p>
  </div><div class="qr">${qrSvg(qrDaFolha(colporteur?.code, d))}</div></div>
  <div class="caixas">${caixas.map(([l, k]) => `<div class="caixa" data-campo="${k}"><span>${esc(l)}</span><b></b></div>`).join('')}</div>
  <h2 style="font-size:14px;margin-top:18px">Livros vendidos</h2>
  <table class="linhas"><thead><tr><th>Título</th><th class="n" style="width:80px">Quantidade</th><th style="width:140px">Consignação / próprio</th></tr></thead>
  <tbody>${'<tr><td></td><td></td><td></td></tr>'.repeat(6)}</tbody></table>
  <h2 style="font-size:14px;margin-top:18px">Interessados (estudos bíblicos, visita, oração)</h2>
  <table class="linhas"><thead><tr><th>Nome</th><th style="width:130px">Telefone</th><th>Bairro / pedido</th></tr></thead>
  <tbody>${'<tr><td></td><td></td><td></td></tr>'.repeat(4)}</tbody></table>
  <h2 style="font-size:14px;margin-top:18px">Experiências da semana</h2>
  <div style="border:1px solid #bbb;border-radius:6px;height:80px"></div>
  <p class="muted" style="margin-top:8px">${esc(brandName)}</p>
  <div class="sig"><div>O Colportor</div><div>O Pastor da Igreja</div></div>
  </body></html>`;
}

/**
 * A lista de interessados para os pastores: uma página por distrito, com o pastor, e uma linha
 * por pessoa (nome, telefone, bairro, pedido, quem a encontrou e quando). `groups` é o de
 * groupByDistrict() em colporteurInterests.js; `formatPhone` e `weekLabel` dão o texto.
 */
export function interestsHtml({ groups, period, formatPhone, weekLabel, brandName = 'Livraria Adventista' }) {
  const page = (g, i) => `<section${i ? ' style="break-before:page"' : ''}>
  <h1>Interessados · ${esc(g.label)}</h1>
  <p class="muted">${esc(brandName)} · Colportagem · ${esc(period)} · impresso a ${new Date().toLocaleString('pt-AO')}</p>
  <p><strong>Pastor:</strong> ${g.pastor ? `${esc(g.pastor.label)}${g.pastor.phone ? ` · ${esc(formatPhone(g.pastor.phone))}` : ''}${g.pastor.titular ? '' : ' (associado)'}` : 'sem pastor no registo'}</p>
  <table><thead><tr><th>Nome</th><th>Telefone</th><th>Bairro / local</th><th>Pedido</th><th>Colportor</th><th>Igreja</th><th>Semana</th></tr></thead><tbody>${
    g.rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(formatPhone(r.phone))}</td><td>${esc(r.place)}</td><td>${esc(r.request)}</td>
    <td>${esc(r.colporteur ? `${r.colporteur.code} ${r.colporteur.name}` : '')}</td><td>${esc(r.churchLabel)}</td><td>${esc(weekLabel(r.weekStart))}</td></tr>`).join('')
  }</tbody></table>
  <p class="muted" style="margin-top:8px">${g.rows.length} ${g.rows.length === 1 ? 'pessoa' : 'pessoas'}. Para a igreja contactar e visitar.</p>
  <div class="sig"><div>Pela Livraria</div><div>O pastor do distrito</div></div>
  </section>`;
  return `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>Interessados · ${esc(period)}</title><style>${estiloBaseImpressao()}
${STYLE}
@page{size:A4 landscape}body{font-size:12px}th,td{padding:5px 4px}</style></head><body>
  ${groups.length ? groups.map(page).join('') : `<h1>Interessados · ${esc(period)}</h1><p>Não há interessados neste período.</p>`}
  </body></html>`;
}

/** Abre a janela de impressão. Devolve false se o browser bloqueou a janela. */
export function openPrint(html) {
  const w = window.open('', '_blank', 'width=900,height=700');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  // as imagens (a fotografia do cartão, o logótipo) carregam antes de imprimir, e no máximo 4 segundos
  const imagens = Array.from(w.document.images || []).filter((img) => !img.complete);
  const carregadas = Promise.all(imagens.map((img) => new Promise((pronta) => {
    img.addEventListener('load', pronta, { once: true });
    img.addEventListener('error', pronta, { once: true });
  })));
  Promise.race([carregadas, new Promise((pronta) => setTimeout(pronta, 4000))]).then(() => setTimeout(() => w.print(), 300));
  return true;
}

/** O QR de um endereço, em SVG (para o cartão). */
export function qrSvg(texto) {
  const qr = qrcode(0, 'M');
  qr.addData(String(texto || ''));
  qr.make();
  return qr.createSvgTag({ cellSize: 2, margin: 0, scalable: true });
}

const CARD_STYLE = `@page{size:auto;margin:12mm}
body{margin:0;padding:12mm;color:#10233F;background:#fff}
.par{display:flex;flex-wrap:wrap;gap:8mm}
.card{width:85.6mm;height:54mm;border-radius:3.2mm;box-sizing:border-box;position:relative;overflow:hidden;border:0.3mm solid #C9D2DE;page-break-inside:avoid}
.frente{background:linear-gradient(135deg,#FFFFFF 0%,#F2F5F9 62%,#E4ECF5 100%)}
.frente .faixa{position:absolute;left:0;right:0;bottom:0;height:7mm;background:#10233F;color:#F2B705;font-size:2.1mm;font-weight:800;letter-spacing:.08em;white-space:nowrap;text-transform:uppercase;display:flex;align-items:center;justify-content:space-between;padding:0 4mm}
.frente .faixa span:last-child{color:#fff;letter-spacing:.04em}
.logo{position:absolute;left:4mm;top:3.2mm;height:7.5mm}
.foto{position:absolute;left:4mm;top:13mm;width:19mm;height:24mm;border:0.3mm dashed #9AA8BC;border-radius:1.5mm;display:grid;place-items:center;font-size:2.2mm;color:#7A8798;text-align:center;background:#fff}
img.foto{display:block;object-fit:cover;border:0.3mm solid #C9D2DE;background:#E4ECF5}
.dados{position:absolute;left:26.5mm;top:12.5mm;right:4mm}
.dados .lab{font-size:1.9mm;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#5E6A75;margin:0}
.dados .nome{font-family:${FONTE_TITULOS};font-size:4.2mm;font-weight:700;line-height:1.1;margin:.4mm 0 1.6mm}
.dados .linha{font-size:2.5mm;margin:0 0 1.2mm;line-height:1.25}
.dados .cod{font-size:3.6mm;font-weight:800;letter-spacing:.04em;color:#10233F}
.cat{display:inline-block;font-size:2.2mm;font-weight:800;padding:.5mm 1.8mm;border-radius:2mm;background:#E0679A;color:#fff;margin-left:1.5mm;vertical-align:.3mm}
.verso{background:#10233F;color:#E9EEF5}
.verso .qr{position:absolute;right:4mm;top:4mm;width:24mm;height:24mm;background:#fff;padding:1.4mm;border-radius:1.5mm}
.verso .qr svg{width:100%;height:100%;display:block}
.verso .txt{position:absolute;left:4mm;top:4mm;right:32.5mm;font-size:2.3mm;line-height:1.35;overflow-wrap:anywhere}
.verso .txt b{color:#F2B705}
.verso .chk{position:absolute;left:4mm;bottom:9mm;font-size:2.2mm;color:#AEB9C7}
.verso .chk b{display:block;font-size:4.4mm;letter-spacing:.14em;color:#fff;font-family:ui-monospace,monospace;margin-top:.6mm}
.verso .val{position:absolute;right:4mm;bottom:9mm;text-align:right;font-size:2.2mm;color:#AEB9C7}
.verso .val b{display:block;font-size:3.2mm;color:#fff;margin-top:.6mm}
.verso .ass{position:absolute;left:4mm;right:4mm;bottom:3mm;border-top:0.2mm solid #4A5F7D;padding-top:.8mm;font-size:1.9mm;color:#AEB9C7}
.nota{margin-top:6mm;font-size:3mm;color:#5E6A75;max-width:180mm}
@media print{body{padding:0}.nota{display:none}}`;

/**
 * O cartão de identificação do colportor (frente e verso, tamanho de cartão bancário, 85,6 × 54 mm),
 * para imprimir e plastificar. `card` vem de colporteur_card(); `verifyUrl` vai no QR.
 */
export function cardHtml(card, { verifyUrl, logoUrl = '/logo.png', brandName = 'Livraria e Editora Adventista' }) {
  const validade = card.valid_until ? new Date(card.valid_until + 'T12:00:00').toLocaleDateString('pt-AO') : '—';
  const igreja = [card.church || card.church_other, card.district, card.field].filter(Boolean).map(esc).join(' · ');
  const chk = String(card.card_check || '').replace(/(.{4})(.{4})/, '$1-$2');
  return `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>Cartão ${esc(card.code)}</title>
<style>${estiloBaseImpressao()}
${CARD_STYLE}</style></head><body>
<div class="par">
  <div class="card frente">
    <img class="logo" src="${esc(logoUrl)}" alt="">
    ${card.photo ? `<img class="foto" src="${esc(card.photo)}" alt="">` : '<div class="foto">Fotografia<br>tipo passe</div>'}
    <div class="dados">
      <p class="lab">Colportor</p>
      <p class="nome">${esc(card.full_name)}</p>
      <p class="linha"><span class="cod">${esc(card.code)}</span><span class="cat">${esc(CATEGORIES[card.category]?.label || card.category)}</span></p>
      <p class="linha">${igreja || '&nbsp;'}</p>
      ${card.store || card.province ? `<p class="linha">${esc([card.store, card.province].filter(Boolean).join(' · '))}</p>` : ''}
    </div>
    <div class="faixa"><span>Evangelismo pela literatura</span><span>Válido até ${esc(validade)}</span></div>
  </div>
  <div class="card verso">
    <div class="txt">Este cartão identifica um colportor da <b>${esc(brandName)}</b>. Para confirmar que é válido, aponte a câmara ao código ou abra <b>${esc(String(verifyUrl).replace(/^https?:\/\//, '').replace(/\/verificar\/.*$/, '/verificar'))}</b> e escreva os dois códigos do cartão.</div>
    <div class="qr">${qrSvg(verifyUrl)}</div>
    <div class="chk">Código de verificação<b>${esc(chk)}</b></div>
    <div class="val">Válido até<b>${esc(validade)}</b></div>
    <div class="ass">Assinatura do colportor</div>
  </div>
</div>
<p class="nota">Imprima em papel de 200 g ou mais, recorte pelo contorno e plastifique. Se o cartão se perder, a equipa reemite-o no painel (Colportagem → ficha → Cartão): o código de verificação muda e o cartão antigo deixa de ser válido.</p>
</body></html>`;
}
