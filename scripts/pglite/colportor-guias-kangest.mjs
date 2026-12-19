// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// As guias do colportor emitidas no KanGest (migração 20261219110000):
//   PGLITE_MODULE=… node scripts/pglite/colportor-guias-kangest.mjs supabase/migrations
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
const vendedor = await user('balcao@loja.ao', 'manager', { manage_orders: true });
const contaA = await user('ana@colportor.ao');

const loja = async (nome, codigo) => {
  const [l] = await q(`insert into public.physical_stores (name, province, address, active, codigo) values ($1, 'Huíla', 'Lubango', true, $2) returning id, name`, [nome, codigo]);
  return l;
};
const huambo = await loja('Loja de Ensaio Huambo', 'TH');
const lubango = await loja('Loja de Ensaio Lubango', 'TL');

const colportor = async (code, nome, conta, store, status = 'activo') => {
  const [c] = await q(`insert into public.colporteurs (code, full_name, phone, status, profile_id, store_id, start_date)
    values ($1, $2, $6, $3, $4, $5, '2026-02-01') returning id`, [code, nome, status, conta, store, `92310${code.slice(-4)}`]);
  return c.id;
};
const A = await colportor('CPT-0101', 'Ana do Huambo', contaA, huambo.id);
const B = await colportor('CPT-0102', 'Bento do Lubango', null, lubango.id);
const C = await colportor('CPT-0103', 'Carlos Parado', null, huambo.id, 'inactivo');
const [l1] = await q(`insert into public.stock_books (title, price, stock, kigest_ref) values ('O Grande Conflito', 5000, 40, 'ART-1') returning id`);
const [l2] = await q(`insert into public.stock_books (title, price, stock, kigest_ref) values ('Daniel', 3000, 40, 'ART-2') returning id`);
await q(`insert into public.stock_books (title, price, stock) values ('Sem referência', 1000, 10)`);
const stock = async (id) => Number((await q(`select stock from public.stock_books where id = $1`, [id]))[0].stock);

// ---------------------------------------------------------------------------
// 1. A guia pelas referências do KanGest
// ---------------------------------------------------------------------------
const [{ g }] = await asUser(gestor, `select public.colporteur_issue_document_kangest($1, 'entrega', $2::jsonb, '', 'Loja de Ensaio Huambo') as g`,
  [A, JSON.stringify([{ referencia: 'ART-1', qty: 10 }, { referencia: 'ART-2', qty: 4 }])]);
check('a guia sai com número, valor e a loja do KanGest', /^GUI-\d+$/.test(g.number) && Number(g.amount) === 62000 && g.store === huambo.name, g);
check('as linhas trazem a referência do KanGest', g.lines.length === 2 && g.lines.find((l) => l.referencia === 'ART-1')?.qty === 10
  && g.lines.find((l) => l.referencia === 'ART-2')?.book_id === l2.id, g.lines);
check('o stock à venda desce, como no painel', await stock(l1.id) === 30 && await stock(l2.id) === 36);
const [doc] = await q(`select notes, store_id from public.colporteur_documents where id = $1`, [g.id]);
check('a guia diz que foi emitida no KanGest e fica na loja dele', doc.notes === 'Emitida no KanGest' && doc.store_id === huambo.id, doc);
const av = await q(`select title from public.customer_notifications where customer_id = $1`, [contaA]);
check('o colportor é avisado na hora', av.length === 1 && av[0].title.endsWith('14 livros à consignação'), av);

// a loja pelo código; a do colportor quando o KanGest não diz
const [{ g: g2 }] = await asUser(gestor, `select public.colporteur_issue_document_kangest($1, 'entrega', $2::jsonb, 'Campanha de Natal', 'TL') as g`,
  [B, JSON.stringify([{ referencia: 'ART-1', qty: 2 }])]);
check('a loja pelo código', g2.store === lubango.name);
const [{ g: g3 }] = await asUser(gestor, `select public.colporteur_issue_document_kangest($1, 'entrega', $2::jsonb) as g`,
  [B, JSON.stringify([{ referencia: 'ART-2', qty: 1 }])]);
check('sem loja, fica a do colportor', g3.store === lubango.name);

// ---------------------------------------------------------------------------
// 2. O que tem em mão e a devolução
// ---------------------------------------------------------------------------
const [{ m }] = await asUser(gestor, `select public.colporteur_em_mao_kangest($1) as m`, [A]);
check('o que tem em mão, com a referência', m.length === 2 && m.find((x) => x.referencia === 'ART-1')?.qty === 10
  && m.find((x) => x.referencia === 'ART-2')?.qty === 4, m);
const [{ g: dv }] = await asUser(gestor, `select public.colporteur_issue_document_kangest($1, 'devolucao', $2::jsonb, '', 'TH') as g`,
  [A, JSON.stringify([{ referencia: 'ART-2', qty: 3 }])]);
check('a devolução volta ao stock e desconta na conta', Number(dv.amount) === -9000 && await stock(l2.id) === 36 - 1 + 3, dv);
await raises('não devolve mais do que tem', () => asUser(gestor, `select public.colporteur_issue_document_kangest($1, 'devolucao', $2::jsonb)`,
  [A, JSON.stringify([{ referencia: 'ART-2', qty: 5 }])]), /só tem 1/);

// ---------------------------------------------------------------------------
// 3. A lista para o KanGest
// ---------------------------------------------------------------------------
await q(`insert into public.colporteur_stock_moves (colporteur_id, book_id, qty, kind, unit_price) values ($1, $2, 2, 'entrega', 5000)`, [C, l1.id]);
const [{ lista }] = await asUser(gestor, `select public.colporteur_guias_kangest_lista('Loja de Ensaio Huambo') as lista`);
const codigos = lista.colportores.map((c) => c.code);
check('a loja do KanGest', lista.loja?.id === huambo.id);
check('os da loja primeiro, o parado com livros para devolver, sem os parados vazios', codigos[0] === 'CPT-0101' && codigos.includes('CPT-0103')
  && codigos.indexOf('CPT-0102') > codigos.indexOf('CPT-0101'), codigos);
const ana = lista.colportores.find((c) => c.code === 'CPT-0101');
check('cada um com o que tem em mão e o saldo', ana.em_mao === 11 && Number(ana.valor_em_mao) === 53000 && Number(ana.saldo) === 53000 && ana.da_loja === true, ana);
await q(`insert into public.colporteur_stock_moves (colporteur_id, book_id, qty, kind, unit_price) values ($1, $2, -2, 'devolucao', 5000)`, [C, l1.id]);
const [{ lista: l2a }] = await asUser(gestor, `select public.colporteur_guias_kangest_lista() as lista`);
check('o parado sem livros sai da lista', !l2a.colportores.some((c) => c.code === 'CPT-0103') && l2a.loja === null);

// ---------------------------------------------------------------------------
// 4. As recusas
// ---------------------------------------------------------------------------
await raises('sem permissão de colportagem', () => asUser(vendedor, `select public.colporteur_issue_document_kangest($1, 'entrega', $2::jsonb)`,
  [A, JSON.stringify([{ referencia: 'ART-1', qty: 1 }])]), /Sem permissão/);
await raises('a lista também pede a permissão', () => asUser(vendedor, `select public.colporteur_guias_kangest_lista()`), /Sem permissão/);
await raises('o em mão também', () => asUser(contaA, `select public.colporteur_em_mao_kangest($1)`, [A]), /Sem permissão/);
await raises('a referência que o site não tem', () => asUser(gestor, `select public.colporteur_issue_document_kangest($1, 'entrega', $2::jsonb)`,
  [A, JSON.stringify([{ referencia: 'NAO-EXISTE', qty: 1 }])]), /NAO-EXISTE não está no site/);
await raises('a linha sem referência', () => asUser(gestor, `select public.colporteur_issue_document_kangest($1, 'entrega', $2::jsonb)`,
  [A, JSON.stringify([{ qty: 1 }])]), /não tem a referência/);
await raises('a guia vazia', () => asUser(gestor, `select public.colporteur_issue_document_kangest($1, 'entrega', '[]'::jsonb)`, [A]), /não tem livros/);
await raises('mais do que o stock', () => asUser(gestor, `select public.colporteur_issue_document_kangest($1, 'entrega', $2::jsonb)`,
  [A, JSON.stringify([{ referencia: 'ART-1', qty: 999 }])]), /Stock insuficiente/);
await raises('o colportor parado não recebe livros', () => asUser(gestor, `select public.colporteur_issue_document_kangest($1, 'entrega', $2::jsonb)`,
  [C, JSON.stringify([{ referencia: 'ART-1', qty: 1 }])]), /activo recebe/);
check('nada mudou com as recusas', await stock(l1.id) === 28);

console.log(`\n${ok} passaram, ${fail} falharam`);
process.exit(fail ? 1 : 0);
