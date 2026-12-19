// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os relatórios de levantamento por colportor (migração 20261219100000): os livros que levantou, vendeu, devolveu e tem
// em mão, o dinheiro que entregou, e as encomendas do site que levantou numa loja. Os mesmos dados no painel (por
// colportor e o resumo de todos) e na área do colportor (os seus).

import { supabase } from '@/lib/supabaseClient';
import { LEDGER_KINDS } from '@/lib/colporteurReports';
import { estiloBaseImpressao } from '@/lib/fontes';

const MIGRACAO = 'Os relatórios de levantamento ainda não estão na base de dados (migração 20261219100000 por aplicar).';

function erro(error) {
  const msg = error?.message || String(error || '');
  if (/colporteur_levantamentos|function .* does not exist|PGRST202/i.test(msg)) return MIGRACAO;
  return msg || 'Não foi possível ler os levantamentos.';
}

/** O relatório de um colportor (sem id: o da conta). */
export async function loadLevantamentos({ colporteurId = null, desde = null, ate = null } = {}) {
  const { data, error } = await supabase.rpc('colporteur_levantamentos', { p_colporteur: colporteurId, p_desde: desde, p_ate: ate });
  if (error) throw new Error(erro(error));
  return data;
}

/** Uma linha por colportor (só a equipa). */
export async function loadLevantamentosResumo({ desde = null, ate = null, loja = null } = {}) {
  const { data, error } = await supabase.rpc('colporteur_levantamentos_resumo', { p_desde: desde, p_ate: ate, p_store: loja || null });
  if (error) throw new Error(erro(error));
  return data;
}

// ---------------------------------------------------------------------------------------------
// Os períodos
// ---------------------------------------------------------------------------------------------
const LUANDA = 'Africa/Luanda';
/** O dia de hoje em Luanda, AAAA-MM-DD. */
export const hojeEmLuanda = (agora = Date.now()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: LUANDA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);

const isoDia = (d) => d.toISOString().slice(0, 10);
const somarDias = (dia, n) => isoDia(new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86400000));

export const PERIODOS = [
  { id: 'mes', label: 'Este mês' },
  { id: 'mes-passado', label: 'Mês passado' },
  { id: '30', label: 'Últimos 30 dias' },
  { id: '90', label: 'Últimos 90 dias' },
  { id: 'ano', label: 'Este ano' },
];

/** O início e o fim de um período, em dias de Luanda. */
export function periodo(id, agora = Date.now()) {
  const hoje = hojeEmLuanda(agora);
  const [a, m] = hoje.split('-').map(Number);
  switch (id) {
    case 'mes-passado': {
      const ini = new Date(Date.UTC(a, m - 2, 1));
      const fim = new Date(Date.UTC(a, m - 1, 0));
      return { desde: isoDia(ini), ate: isoDia(fim) };
    }
    case '30': return { desde: somarDias(hoje, -29), ate: hoje };
    case '90': return { desde: somarDias(hoje, -89), ate: hoje };
    case 'ano': return { desde: `${a}-01-01`, ate: hoje };
    default: return { desde: `${hoje.slice(0, 7)}-01`, ate: hoje };
  }
}

/** «01/12/2026 a 19/12/2026». */
export function periodoTexto(p) {
  const f = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
  return p?.desde && p?.ate ? `${f(p.desde)} a ${f(p.ate)}` : '';
}

// ---------------------------------------------------------------------------------------------
// Os textos
// ---------------------------------------------------------------------------------------------
export const GUIA_TIPOS = { entrega: 'Entrega à consignação', devolucao: 'Devolução', compra: 'Compra com desconto' };
export const ENTREGA_ESTADOS = {
  offered: 'Oferecida', accepted: 'Com o colportor', delivered: 'Entregue', declined: 'Recusada', expired: 'Sem resposta',
  released: 'Libertada', cancelled: 'Cancelada',
};

export const kzTexto = (v) => `${Number(v || 0).toLocaleString('pt-AO', { maximumFractionDigits: 0 })} Kz`;
const n = (v) => Number(v || 0);

/** O saldo em palavras: quem deve a quem. */
export function saldoTexto(saldo) {
  const s = n(saldo);
  if (s > 0) return `Deve à Livraria ${kzTexto(s)}`;
  if (s < 0) return `A Livraria deve-lhe ${kzTexto(-s)}`;
  return 'Contas certas';
}

// ---------------------------------------------------------------------------------------------
// Excel (CSV) e impressão
// ---------------------------------------------------------------------------------------------
/** As linhas do Excel de um colportor: os livros, depois as guias, o dinheiro e as encomendas. */
export function linhasDoExcel(l) {
  const cab = ['Secção', 'Data', 'Referência', 'Descrição', 'Levantados', 'Vendidos', 'Devolvidos', 'Comprados', 'Em mão', 'Valor (Kz)'];
  const linhas = [];
  for (const b of l?.livros || []) {
    linhas.push(['Livros', '', b.book_code, b.title, b.levantados, b.vendidos, b.devolvidos, b.comprados, b.em_mao, n(b.valor_em_mao)]);
  }
  for (const g of l?.guias || []) {
    linhas.push(['Guias', String(g.created || '').slice(0, 10), g.number, `${GUIA_TIPOS[g.kind] || g.kind}${g.store ? ` · ${g.store}` : ''}`, '', '', '', '', g.qtd, n(g.amount)]);
  }
  for (const m of l?.dinheiro?.movimentos || []) {
    linhas.push(['Conta', m.entry_date, m.reference || '', `${LEDGER_KINDS[m.kind] || m.kind}${m.description ? ` · ${m.description}` : ''}`, '', '', '', '', '', n(m.amount)]);
  }
  for (const e of l?.encomendas || []) {
    linhas.push(['Encomendas levantadas', String(e.picked_up_at || '').slice(0, 10), e.order_number, `${ENTREGA_ESTADOS[e.status] || e.status}${e.store ? ` · ${e.store}` : ''}`, '', '', '', '', '', n(e.fee)]);
  }
  return { cab, linhas };
}

/** As linhas do Excel do resumo. */
export function linhasDoResumo(linhas) {
  const cab = ['Código', 'Colportor', 'Loja', 'Guias', 'Levantados', 'Vendidos', 'Devolvidos', 'Em mão', 'Valor em mão (Kz)',
    'Levantado (Kz)', 'Dinheiro entregue (Kz)', 'Comissões (Kz)', 'Saldo (Kz)', 'Encomendas levantadas'];
  return {
    cab,
    linhas: (linhas || []).map((r) => [r.code, r.name, r.store || '', r.guias, r.levantados, r.vendidos, r.devolvidos, r.em_mao,
      n(r.valor_em_mao), n(r.levantado_valor), n(r.entregue), n(r.comissoes), n(r.saldo), r.encomendas]),
  };
}

/** Os totais do resumo. */
export function totaisDoResumo(linhas) {
  const t = { guias: 0, levantados: 0, vendidos: 0, devolvidos: 0, em_mao: 0, valor_em_mao: 0, levantado_valor: 0, entregue: 0, comissoes: 0, saldo: 0, encomendas: 0 };
  for (const r of linhas || []) for (const k of Object.keys(t)) t[k] += n(r[k]);
  return t;
}

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ESTILO = `body{color:#111;margin:28px;font-size:12px}h1{font-size:19px;margin:0 0 2px}h2{font-size:14px;margin:22px 0 4px}
p{margin:2px 0}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border-bottom:1px solid #ddd;padding:5px 4px;text-align:left}
th{font-size:10px;text-transform:uppercase;color:#555}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
.tot td{font-weight:700;border-top:2px solid #111}.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:14px}
.kpi{border:1px solid #ddd;border-radius:6px;padding:8px}.kpi b{display:block;font-size:15px}.kpi span{font-size:10px;color:#555;text-transform:uppercase}
.sig{display:flex;gap:48px;margin-top:48px}.sig div{flex:1;border-top:1px solid #111;padding-top:4px;text-align:center}
.muted{color:#666}@media print{body{margin:10mm}}`;

/** O relatório de levantamento de um colportor, para imprimir ou guardar em PDF. */
export function levantamentoHtml(l, { brandName = 'Livraria Adventista' } = {}) {
  const c = l?.colportor || {};
  const t = l?.totais || {};
  const d = l?.dinheiro || {};
  const livros = (l?.livros || []).map((b) => `<tr><td>${esc(b.book_code)}</td><td>${esc(b.title)}</td><td class="n">${b.levantados}</td>
    <td class="n">${b.vendidos}</td><td class="n">${b.devolvidos}</td><td class="n">${b.comprados}</td><td class="n">${b.em_mao}</td><td class="n">${kzTexto(b.valor_em_mao)}</td></tr>`).join('');
  const guias = (l?.guias || []).map((g) => `<tr><td>${esc(String(g.created || '').slice(0, 10))}</td><td>${esc(g.number)}</td><td>${esc(GUIA_TIPOS[g.kind] || g.kind)}</td>
    <td>${esc(g.store || '')}</td><td class="n">${g.qtd}</td><td class="n">${kzTexto(g.amount)}</td></tr>`).join('');
  const mov = (d.movimentos || []).map((m) => `<tr><td>${esc(m.entry_date)}</td><td>${esc(LEDGER_KINDS[m.kind] || m.kind)}</td>
    <td>${esc(m.description)}${m.reference ? ` · ${esc(m.reference)}` : ''}</td><td class="n">${kzTexto(m.amount)}</td></tr>`).join('');
  const enc = (l?.encomendas || []).map((e) => `<tr><td>${esc(String(e.picked_up_at || '').slice(0, 10))}</td><td>${esc(e.order_number)}</td>
    <td>${esc(e.store || '')}</td><td>${esc(ENTREGA_ESTADOS[e.status] || e.status)}</td><td class="n">${kzTexto(e.fee)}</td></tr>`).join('');
  const vazio = (cols, texto) => `<tr><td colspan="${cols}" class="muted">${texto}</td></tr>`;
  return `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>Levantamentos ${esc(c.code)}</title><style>${estiloBaseImpressao()}
${ESTILO}</style></head><body>
  <h1>Relatório de levantamentos · ${esc(c.code)} · ${esc(c.name)}</h1>
  <p class="muted">${esc(brandName)}${c.store ? ` · ${esc(c.store)}` : ''} · ${esc(periodoTexto(l?.periodo))} · impresso a ${new Date().toLocaleString('pt-AO')}</p>
  <div class="kpis">
    <div class="kpi"><span>Levantados</span><b>${n(t.levantados)} livros</b></div>
    <div class="kpi"><span>Vendidos</span><b>${n(t.vendidos)} livros</b></div>
    <div class="kpi"><span>Devolvidos</span><b>${n(t.devolvidos)} livros</b></div>
    <div class="kpi"><span>Em mão agora</span><b>${n(t.em_mao)} · ${kzTexto(t.valor_em_mao)}</b></div>
    <div class="kpi"><span>Dinheiro entregue</span><b>${kzTexto(d.entregue)}</b></div>
    <div class="kpi"><span>Comissões</span><b>${kzTexto(d.comissoes)}</b></div>
    <div class="kpi"><span>Saldo no início</span><b>${kzTexto(d.saldo_inicio)}</b></div>
    <div class="kpi"><span>Saldo no fim</span><b>${esc(saldoTexto(d.saldo_fim))}</b></div>
  </div>
  <h2>Livros</h2>
  <table><thead><tr><th>Código</th><th>Título</th><th class="n">Levantados</th><th class="n">Vendidos</th><th class="n">Devolvidos</th><th class="n">Comprados</th><th class="n">Em mão</th><th class="n">Valor em mão</th></tr></thead>
  <tbody>${livros || vazio(8, 'Sem livros neste período.')}</tbody></table>
  <h2>Guias</h2>
  <table><thead><tr><th>Data</th><th>Número</th><th>Tipo</th><th>Loja</th><th class="n">Livros</th><th class="n">Valor</th></tr></thead>
  <tbody>${guias || vazio(6, 'Sem guias neste período.')}</tbody></table>
  <h2>Dinheiro (conta corrente)</h2>
  <table><thead><tr><th>Data</th><th>Movimento</th><th>Descrição</th><th class="n">Valor</th></tr></thead>
  <tbody>${mov || vazio(4, 'Sem movimentos neste período.')}</tbody></table>
  <h2>Encomendas do site levantadas na loja</h2>
  <table><thead><tr><th>Levantada</th><th>Encomenda</th><th>Loja</th><th>Estado</th><th class="n">Portes</th></tr></thead>
  <tbody>${enc || vazio(5, 'Sem encomendas levantadas neste período.')}</tbody></table>
  <div class="sig"><div>Pela Livraria</div><div>O colportor</div></div>
  </body></html>`;
}

/** O resumo de todos os colportores, para imprimir. */
export function resumoHtml(resumo, { loja = '', brandName = 'Livraria Adventista' } = {}) {
  const linhas = resumo?.linhas || [];
  const t = totaisDoResumo(linhas);
  const corpo = linhas.map((r) => `<tr><td>${esc(r.code)}</td><td>${esc(r.name)}</td><td>${esc(r.store || '')}</td><td class="n">${r.guias}</td>
    <td class="n">${r.levantados}</td><td class="n">${r.vendidos}</td><td class="n">${r.devolvidos}</td><td class="n">${r.em_mao}</td>
    <td class="n">${kzTexto(r.valor_em_mao)}</td><td class="n">${kzTexto(r.entregue)}</td><td class="n">${kzTexto(r.comissoes)}</td>
    <td class="n">${kzTexto(r.saldo)}</td><td class="n">${r.encomendas}</td></tr>`).join('');
  return `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>Levantamentos por colportor</title><style>${estiloBaseImpressao()}
${ESTILO}@page{size:A4 landscape}</style></head><body>
  <h1>Levantamentos por colportor</h1>
  <p class="muted">${esc(brandName)}${loja ? ` · ${esc(loja)}` : ''} · ${esc(periodoTexto(resumo?.periodo))} · impresso a ${new Date().toLocaleString('pt-AO')}</p>
  <table><thead><tr><th>Código</th><th>Colportor</th><th>Loja</th><th class="n">Guias</th><th class="n">Levantados</th><th class="n">Vendidos</th>
  <th class="n">Devolvidos</th><th class="n">Em mão</th><th class="n">Valor em mão</th><th class="n">Entregue</th><th class="n">Comissões</th><th class="n">Saldo</th><th class="n">Encomendas</th></tr></thead>
  <tbody>${corpo || '<tr><td colspan="13" class="muted">Sem colportores.</td></tr>'}
  <tr class="tot"><td colspan="3">Total</td><td class="n">${t.guias}</td><td class="n">${t.levantados}</td><td class="n">${t.vendidos}</td><td class="n">${t.devolvidos}</td>
  <td class="n">${t.em_mao}</td><td class="n">${kzTexto(t.valor_em_mao)}</td><td class="n">${kzTexto(t.entregue)}</td><td class="n">${kzTexto(t.comissoes)}</td>
  <td class="n">${kzTexto(t.saldo)}</td><td class="n">${t.encomendas}</td></tr></tbody></table>
  <div class="sig"><div>Pela Livraria</div><div>O Director de Publicações</div></div>
  </body></html>`;
}
