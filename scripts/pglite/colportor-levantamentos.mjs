// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os avisos ao colportor (guias e relatórios) e os relatórios de levantamento por colportor (migração 20261219100000):
//   PGLITE_MODULE=… node scripts/pglite/colportor-levantamentos.mjs supabase/migrations
// Instruções em base.mjs.
import { freshDb } from './base.mjs';

const dir = process.argv[2];
let ok = 0;
let fail = 0;
const check = (name, cond, extra) => {
  if (cond) ok++;
  else { fail++; console.log('FALHOU:', name, extra === undefined ? '' : JSON.stringify(extra)); }
};
const raises = async (name, fn, re) => {
  try { await fn(); fail++; console.log('FALHOU (devia recusar):', name); }
  catch (e) { if (re && !re.test(e.message)) { fail++; console.log('FALHOU (mensagem):', name, '→', e.message); } else ok++; }
};

const db = await freshDb(dir);
const q = async (s, p = []) => (await db.query(s, p)).rows;
const asUser = (sub, sql, params = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', 'authenticated', true), set_config('request.jwt.claim.sub', $1, true),
                         set_config('request.headers', '{}', true)`, [sub]);
  await tx.exec('set local role authenticated');
  return (await tx.query(sql, params)).rows;
});
const user = async (email, role = 'member', permissions = null) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  if (role !== 'member') await q(`update public.profiles set role = $2 where id = $1`, [u.id, role]);
  if (permissions) await q(`update public.profiles set permissions = $2::jsonb where id = $1`, [u.id, JSON.stringify(permissions)]);
  return u.id;
};

const gestor = await user('colportagem@loja.ao', 'manager', { manage_colporteurs: true });
const cliente = await user('cliente@exemplo.ao');
const contaA = await user('ana@colportor.ao');
const contaB = await user('bento@colportor.ao');

let [loja] = await q(`select id, name from public.physical_stores where name ilike '%Huambo%' limit 1`);
if (!loja) [loja] = await q(`insert into public.physical_stores (name, province, address, active) values ('Livraria Adventista — Huambo', 'Huambo', 'Huambo', true) returning id, name`);

const colportor = async (code, nome, conta) => {
  const [c] = await q(`insert into public.colporteurs (code, full_name, phone, status, profile_id, store_id, start_date)
    values ($1, $2, $3, 'activo', $4, $5, '2026-02-01') returning id`, [code, nome, `92300000${code.slice(-1)}`, conta, loja.id]);
  return c.id;
};
const A = await colportor('CPT-0001', 'Ana Colportora', contaA);
const B = await colportor('CPT-0002', 'Bento Colportor', contaB);
const [l1] = await q(`insert into public.stock_books (title, price, stock) values ('O Grande Conflito', 5000, 100) returning id`);
const [l2] = await q(`insert into public.stock_books (title, price, stock) values ('Daniel', 3000, 100) returning id`);

const avisos = (conta) => q(`select title, body, href, kind from public.customer_notifications where customer_id = $1 order by created_at, id`, [conta]);

// ---------------------------------------------------------------------------
// 1. Os avisos das guias
// ---------------------------------------------------------------------------
await asUser(gestor, `select public.colporteur_issue_document($1, 'entrega', $2::jsonb)`,
  [A, JSON.stringify([{ book_id: l1.id, qty: 10 }, { book_id: l2.id, qty: 5 }])]);
let av = await avisos(contaA);
check('a guia de entrega avisa o colportor, com os livros, o valor e a loja', av.length === 1 && av[0].kind === 'colportagem'
  && /^Guia GUI-\d+: 15 livros à consignação$/.test(av[0].title) && av[0].body.includes('65 000 Kz') && av[0].body.includes('Huambo')
  && av[0].href === '/colportor?tab=livros', av);
check('o outro colportor não recebe nada', (await avisos(contaB)).length === 0);

await asUser(gestor, `select public.colporteur_issue_document($1, 'devolucao', $2::jsonb)`, [A, JSON.stringify([{ book_id: l2.id, qty: 2 }])]);
await asUser(gestor, `select public.colporteur_issue_document($1, 'compra', $2::jsonb)`, [A, JSON.stringify([{ book_id: l2.id, qty: 1 }])]);
av = await avisos(contaA);
check('a devolução e a compra também avisam', av.length === 3 && /^Devolução GUI-\d+: 2 livros$/.test(av[1].title)
  && /^Compra GUI-\d+: 1 livro$/.test(av[2].title) && av[1].href === '/colportor?tab=levantamentos', av);

// a guia automática de uma entrega feita não avisa (o aviso da entrega já disse tudo)
const [auto] = await q(`insert into public.colporteur_documents (number, colporteur_id, kind, notes) values ('GUI-999999', $1, 'devolucao', 'Entregue ao cliente na encomenda LEA-1 (automática).') returning id`, [A]);
await q(`update public.colporteur_documents set lines = $2::jsonb where id = $1`, [auto.id, JSON.stringify([{ book_id: l1.id, qty: 1 }])]);
check('a guia automática da entrega não avisa', (await avisos(contaA)).length === 3);
await q(`delete from public.colporteur_documents where id = $1`, [auto.id]);

// ---------------------------------------------------------------------------
// 2. Os avisos dos relatórios
// ---------------------------------------------------------------------------
const hoje = new Date();
const seg = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate() - ((hoje.getUTCDay() + 6) % 7) - 7));
const SEMANA = seg.toISOString().slice(0, 10);
const [r] = await q(`insert into public.colporteur_reports (colporteur_id, week_start, hours, status, return_reason, submitted_at)
  values ($1, $2, 30, 'enviado', '', now()) returning id`, [A, SEMANA]);
await q(`update public.colporteur_reports set status = 'devolvido', return_reason = 'Faltam as horas de sábado.' where id = $1`, [r.id]);
av = await avisos(contaA);
const dm = `${SEMANA.slice(8, 10)}/${SEMANA.slice(5, 7)}`;
check('o relatório devolvido avisa, com a razão e a ligação para a semana', av.length === 4
  && av[3].title === `Relatório da semana de ${dm} devolvido` && av[3].body.startsWith('Faltam as horas de sábado.')
  && av[3].href === `/colportor?tab=relatorio&semana=${SEMANA}`, av[3]);
await q(`update public.colporteur_reports set status = 'validado', sales_value = 20000, commission_value = 6000 where id = $1`, [r.id]);
av = await avisos(contaA);
check('o relatório validado avisa com as vendas e a comissão', av.length === 5 && av[4].title.endsWith('validado')
  && av[4].body.includes('20 000 Kz') && av[4].body.includes('6 000 Kz') && av[4].href === '/colportor?tab=historico', av[4]);
await q(`update public.colporteur_reports set notes = 'nota' where id = $1`, [r.id]);
check('mexer no relatório sem mudar o estado não avisa outra vez', (await avisos(contaA)).length === 5);

// ---------------------------------------------------------------------------
// 3. O relatório de levantamento
// ---------------------------------------------------------------------------
// uma venda validada de 3 «Grande Conflito» (o que o relatório validado escreve) e o dinheiro entregue
await q(`insert into public.colporteur_stock_moves (colporteur_id, book_id, qty, kind, unit_price, report_id) values ($1, $2, -3, 'venda', 5000, $3)`, [A, l1.id, r.id]);
await q(`insert into public.colporteur_ledger (colporteur_id, kind, amount, description, report_id) values ($1, 'comissao', -4500, 'Comissão', $2)`, [A, r.id]);
await asUser(gestor, `select public.colporteur_record_payment($1, 'recebido', 10500, 'numerario', 'REC-1')`, [A]);
// uma encomenda do site levantada na loja
await q(`insert into public.orders (id, order_number, customer_name, customer_phone, items, subtotal, total, payment_status, status)
  values ('o-lev-1', 'LEA-77', 'Cliente', '923111111', '[]'::jsonb, 5000, 5000, 'paid', 'shipped')`).catch(() => null);
const temEncomenda = (await q(`select 1 from public.orders where id = 'o-lev-1'`)).length === 1;
if (temEncomenda) {
  await q(`insert into public.colporteur_deliveries (order_id, colporteur_id, status, source, pickup_store_id, picked_up_at, fee)
    values ('o-lev-1', $1, 'accepted', 'loja', $2, now(), 1500)`, [A, loja.id]).catch((e) => console.log('nota: entrega de ensaio sem inserir:', e.message));
}

const [{ l }] = await asUser(gestor, `select public.colporteur_levantamentos($1) as l`, [A]);
const gc = l.livros.find((x) => x.book_id === l1.id);
const dn = l.livros.find((x) => x.book_id === l2.id);
check('o colportor e o período (do dia 1 do mês até hoje)', l.colportor.code === 'CPT-0001' && l.colportor.store === loja.name
  && l.periodo.desde.endsWith('-01') && l.periodo.desde <= l.periodo.ate, l.colportor);
check('os livros: levantados, vendidos e em mão', gc.levantados === 10 && gc.vendidos === 3 && gc.devolvidos === 0 && gc.em_mao === 7
  && Number(gc.valor_em_mao) === 35000, gc);
check('as devoluções e as compras por livro', dn.levantados === 5 && dn.devolvidos === 2 && dn.comprados === 1 && dn.em_mao === 3, dn);
check('os totais', l.totais.levantados === 15 && l.totais.devolvidos === 2 && l.totais.vendidos === 3 && l.totais.em_mao === 10
  && l.totais.guias === 3, l.totais);
check('as guias do período, com a loja e a quantidade', l.guias.length === 3 && l.guias.every((g) => g.store === loja.name)
  && l.guias.map((g) => g.qtd).sort().join(',') === '1,15,2', l.guias);
check('o dinheiro: entregue, comissões, levantado e devolvido', Number(l.dinheiro.entregue) === 10500 && Number(l.dinheiro.comissoes) === 4500
  && Number(l.dinheiro.levantado_valor) === 65000 && Number(l.dinheiro.devolvido_valor) === 6000 && Number(l.dinheiro.saldo_inicio) === 0
  && l.dinheiro.movimentos.length === 5, l.dinheiro);
check('o saldo no fim é a soma da conta', Number(l.dinheiro.saldo_fim) === Number((await q(`select sum(amount) s from public.colporteur_ledger where colporteur_id = $1`, [A]))[0].s), l.dinheiro);
if (temEncomenda) check('as encomendas levantadas na loja', l.encomendas.length <= 1 && (l.encomendas.length === 0 || l.encomendas[0].order_number === 'LEA-77'), l.encomendas);

// o próprio colportor vê o seu (sem dizer quem); não vê o de outro; um cliente não vê nada
const [{ l: meu }] = await asUser(contaA, `select public.colporteur_levantamentos() as l`);
check('o colportor vê os seus levantamentos', meu.colportor.id === A && meu.totais.levantados === 15);
await raises('o colportor não vê os de outro', () => asUser(contaA, `select public.colporteur_levantamentos($1)`, [B]), /Sem permissão/);
await raises('um cliente não é colportor', () => asUser(cliente, `select public.colporteur_levantamentos()`), /não é de um colportor/);
await raises('o período ao contrário', () => asUser(gestor, `select public.colporteur_levantamentos($1, '2026-12-10', '2026-12-01')`, [A]), /depois do fim/);
await raises('o período acima de 400 dias', () => asUser(gestor, `select public.colporteur_levantamentos($1, '2025-01-01', '2026-12-01')`, [A]), /400 dias/);
const [{ l: velho }] = await asUser(gestor, `select public.colporteur_levantamentos($1, '2026-01-01', '2026-01-31') as l`, [A]);
check('um período sem movimentos: só o que tem em mão', velho.guias.length === 0 && velho.totais.levantados === 0 && velho.totais.em_mao === 10, velho.totais);

// ---------------------------------------------------------------------------
// 4. O resumo por colportor
// ---------------------------------------------------------------------------
const [{ r: resumo }] = await asUser(gestor, `select public.colporteur_levantamentos_resumo() as r`);
const ra = resumo.linhas.find((x) => x.code === 'CPT-0001');
const rb = resumo.linhas.find((x) => x.code === 'CPT-0002');
check('o resumo tem uma linha por colportor activo', resumo.linhas.length === 2 && rb && rb.levantados === 0, resumo.linhas);
check('a linha da Ana tem os totais', ra.guias === 3 && ra.levantados === 15 && ra.devolvidos === 2 && ra.vendidos === 3 && ra.em_mao === 10
  && Number(ra.entregue) === 10500 && Number(ra.comissoes) === 4500 && Number(ra.valor_em_mao) === 44000, ra);
const [{ r: outraLoja }] = await asUser(gestor, `select public.colporteur_levantamentos_resumo(null, null, 'loja-que-nao-existe') as r`);
check('filtra pela loja', outraLoja.linhas.length === 0);
await raises('o colportor não vê o resumo', () => asUser(contaA, `select public.colporteur_levantamentos_resumo()`), /Sem permissão/);

console.log(`colportor-levantamentos: ${ok} certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
