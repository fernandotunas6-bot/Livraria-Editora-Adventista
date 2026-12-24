// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os relatórios de levantamento por colportor (migração 20261219100000): os livros que levantou, vendeu, devolveu e tem
// em mão, o dinheiro que entregou, e as encomendas do site que levantou numa loja. Os mesmos dados no painel (por
// colportor e o resumo de todos) e na área do colportor (os seus).

import { supabase } from '@/lib/supabaseClient';
import { LEDGER_KINDS } from '@/lib/colporteurReports';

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
/** «1 livro», «10 livros». */
export const livros = (q) => `${n(q)} ${Number(q) === 1 ? 'livro' : 'livros'}`;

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

const MARCA = 'Livraria Adventista';
const feitoA = () => `feito a ${new Date().toLocaleString('pt-AO', { dateStyle: 'short', timeStyle: 'short' })}`;
const col = (...ts) => ts.map((t) => ({ t }));
const num = (...ts) => ts.map((t) => ({ t, n: true }));
const dia = (v) => String(v || '').slice(0, 10).split('-').reverse().join('/');

/** O relatório de levantamento de um colportor, em papel (packages/pdf/papel.js). */
export function levantamentoPapel(l) {
  const c = l?.colportor || {};
  const t = l?.totais || {};
  const d = l?.dinheiro || {};
  const quando = periodoTexto(l?.periodo);
  return {
    titulo: `Levantamentos ${c.code || ''} · ${quando}`, ficheiro: `Levantamentos ${c.code || ''} ${quando.replace(/\//g, '-')}`, marca: MARCA, canto: feitoA(),
    blocos: [
      { tipo: 'titulo', texto: ['Relatório de levantamentos', c.code, c.name].filter(Boolean).join(' · ') },
      { tipo: 'texto', suave: true, texto: [c.store, quando].filter(Boolean).join(' · ') },
      {
        tipo: 'caixas', itens: [
          ['Levantados', livros(t.levantados)], ['Vendidos', livros(t.vendidos)], ['Devolvidos', livros(t.devolvidos)], ['Em mão agora', `${n(t.em_mao)} · ${kzTexto(t.valor_em_mao)}`],
          ['Dinheiro entregue', kzTexto(d.entregue)], ['Comissões', kzTexto(d.comissoes)], ['Saldo no início', kzTexto(d.saldo_inicio)], ['Saldo no fim', saldoTexto(d.saldo_fim)],
        ],
      },
      { tipo: 'subtitulo', texto: 'Livros' },
      {
        tipo: 'tabela', vazio: 'Sem livros neste período.', colunas: [...col('Código', 'Título'), ...num('Levantados', 'Vendidos', 'Devolvidos', 'Comprados', 'Em mão', 'Valor em mão')],
        linhas: (l?.livros || []).map((b) => [b.book_code, b.title, b.levantados, b.vendidos, b.devolvidos, b.comprados, b.em_mao, kzTexto(b.valor_em_mao)]),
      },
      { tipo: 'subtitulo', texto: 'Guias' },
      {
        tipo: 'tabela', vazio: 'Sem guias neste período.', colunas: [...col('Data', 'Número', 'Tipo', 'Loja'), ...num('Livros', 'Valor')],
        linhas: (l?.guias || []).map((g) => [dia(g.created), g.number, GUIA_TIPOS[g.kind] || g.kind, g.store, g.qtd, kzTexto(g.amount)]),
      },
      { tipo: 'subtitulo', texto: 'Dinheiro (conta corrente)' },
      {
        tipo: 'tabela', vazio: 'Sem movimentos neste período.', colunas: [...col('Data', 'Movimento', 'Descrição'), ...num('Valor')],
        linhas: (d.movimentos || []).map((m) => [dia(m.entry_date), LEDGER_KINDS[m.kind] || m.kind, [m.description, m.reference].filter(Boolean).join(' · '), kzTexto(m.amount)]),
      },
      { tipo: 'subtitulo', texto: 'Encomendas do site levantadas na loja' },
      {
        tipo: 'tabela', vazio: 'Sem encomendas levantadas neste período.', colunas: [...col('Levantada', 'Encomenda', 'Loja', 'Estado'), ...num('Portes')],
        linhas: (l?.encomendas || []).map((e) => [dia(e.picked_up_at), e.order_number, e.store, ENTREGA_ESTADOS[e.status] || e.status, kzTexto(e.fee)]),
      },
      { tipo: 'assinaturas', nomes: ['Pela Livraria', 'O colportor'] },
    ],
  };
}

/** O resumo de todos os colportores, em papel. */
export function resumoDosLevantamentosPapel(resumo, { loja = '' } = {}) {
  const linhas = resumo?.linhas || [];
  const t = totaisDoResumo(linhas);
  const quando = periodoTexto(resumo?.periodo);
  const numeros = (r) => [r.guias, r.levantados, r.vendidos, r.devolvidos, r.em_mao, kzTexto(r.valor_em_mao), kzTexto(r.entregue), kzTexto(r.comissoes), kzTexto(r.saldo), r.encomendas];
  return {
    titulo: `Levantamentos por colportor · ${quando}`, ficheiro: `Levantamentos por colportor ${quando.replace(/\//g, '-')}`, deitado: true, marca: MARCA, canto: feitoA(),
    blocos: [
      { tipo: 'titulo', texto: 'Levantamentos por colportor' },
      { tipo: 'texto', suave: true, texto: [loja, quando].filter(Boolean).join(' · ') },
      {
        tipo: 'tabela', vazio: 'Sem colportores.',
        colunas: [...col('Código', 'Colportor', 'Loja'), ...num('Guias', 'Levantados', 'Vendidos', 'Devolvidos', 'Em mão', 'Valor em mão', 'Entregue', 'Comissões', 'Saldo', 'Encomendas')],
        linhas: linhas.map((r) => [r.code, r.name, r.store, ...numeros(r)]),
        total: ['', 'Total', '', ...numeros(t)],
      },
      { tipo: 'assinaturas', nomes: ['Pela Livraria', 'O Director de Publicações'] },
    ],
  };
}
