// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os livros próprios do colportor (migração 20261219130000): comprados pelas guias de compra, vendidos nos relatórios
// validados, por validar, em mão, o custo e o ganho estimado; quem vê:
//   PGLITE_MODULE=… node scripts/pglite/colportor-livros-proprios.mjs supabase/migrations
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
const as = (sub, sql, params = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', 'authenticated', true), set_config('request.jwt.claim.sub', $1, true),
                         set_config('request.headers', '{}', true)`, [sub]);
  await tx.exec('set local role authenticated');
  return (await tx.query(sql, params)).rows;
});
const one = async (sub, sql, params = []) => Object.values((await as(sub, sql, params))[0])[0];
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
const colportor = async (code, nome, conta) => {
  const [c] = await q(`insert into public.colporteurs (code, full_name, phone, status, profile_id, start_date)
    values ($1, $2, $3, 'activo', $4, '2026-02-01') returning id`, [code, nome, `92330000${code.slice(-1)}`, conta]);
  return c.id;
};
const A = await colportor('CPT-0001', 'Ana Colportora', contaA);
const B = await colportor('CPT-0002', 'Bento Colportor', contaB);
await q(`update public.colporteur_settings set base_pct = 30 where id = 1`);
const [l1] = await q(`insert into public.stock_books (title, price, stock) values ('O Grande Conflito', 5000, 100) returning id`);
const [l2] = await q(`insert into public.stock_books (title, price, stock) values ('Daniel', 3000, 100) returning id`);
const [l3] = await q(`insert into public.stock_books (title, price, stock) values ('Caminho a Cristo', 2000, 100) returning id`);

let p = await one(contaA, `select public.colporteur_livros_proprios()`);
check('sem compras, nada em mão', p.livros.length === 0 && Number(p.totais.em_mao) === 0 && Number(p.totais.gasto) === 0, p);

// duas guias de compra (com desconto) e uma entrega à consignação (que não conta aqui)
await as(gestor, `select public.colporteur_issue_document($1, 'compra', $2::jsonb)`, [A, JSON.stringify([{ book_id: l1.id, qty: 10 }, { book_id: l2.id, qty: 4 }])]);
await as(gestor, `select public.colporteur_issue_document($1, 'compra', $2::jsonb)`, [A, JSON.stringify([{ book_id: l1.id, qty: 2 }])]);
await as(gestor, `select public.colporteur_issue_document($1, 'entrega', $2::jsonb)`, [A, JSON.stringify([{ book_id: l3.id, qty: 5 }])]);
const [{ pct }] = await q(`select (lines -> 0 ->> 'pct')::numeric as pct from public.colporteur_documents where colporteur_id = $1 and kind = 'compra' limit 1`, [A]);

// relatórios: um validado (vende 3 do Grande Conflito próprios e 1 Caminho à consignação), um enviado (2 Daniel),
// um rascunho (não conta) e outro validado com mais Daniel do que comprou
const semana = (n) => {
  const h = new Date();
  const seg = new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth(), h.getUTCDate() - ((h.getUTCDay() + 6) % 7) - 7 * n));
  return seg.toISOString().slice(0, 10);
};
const relatorio = async (n, sales, submit = true) => as(contaA, `select public.colporteur_report_save($1::jsonb, $2)`,
  [JSON.stringify({ week_start: semana(n), hours: 10, sales }), submit]);
const r1 = await one(contaA, `select public.colporteur_report_save($1::jsonb, true)`,
  [JSON.stringify({ week_start: semana(3), hours: 10, sales: [{ book_id: l1.id, qty: 3, source: 'proprio' }, { book_id: l3.id, qty: 1, source: 'consignacao' }] })]);
await as(gestor, `select public.colporteur_report_validate($1)`, [r1]);
await relatorio(2, [{ book_id: l2.id, qty: 2, source: 'proprio' }]);
await relatorio(1, [{ book_id: l1.id, qty: 5, source: 'proprio' }], false);

p = await one(contaA, `select public.colporteur_livros_proprios()`);
const gc = p.livros.find((x) => x.book_id === l1.id);
const dn = p.livros.find((x) => x.book_id === l2.id);
check('comprados pelas guias de compra (as duas)', gc.comprados === 12 && dn.comprados === 4, p.livros);
check('vendidos só nos validados; por validar os enviados; o rascunho não conta', gc.vendidos === 3 && gc.por_validar === 0
  && dn.vendidos === 0 && dn.por_validar === 2, { gc, dn });
check('em mão = comprados − vendidos − por validar', gc.em_mao === 9 && dn.em_mao === 2, { gc, dn });
check('a consignação não entra nos próprios', !p.livros.some((x) => x.book_id === l3.id));
check('o custo médio é o preço com o desconto da compra', Number(gc.custo_medio) === Math.round(5000 * (1 - Number(pct) / 100) * 100) / 100, { gc, pct });
check('o valor vendido e o ganho estimado', Number(gc.vendido_valor) === 15000
  && Number(p.totais.ganho) === Math.round((15000 - 3 * Number(gc.custo_medio)) * 100) / 100, p.totais);
check('os totais', Number(p.totais.comprados) === 16 && Number(p.totais.em_mao) === 11 && Number(p.totais.valor_em_mao) === 9 * 5000 + 2 * 3000
  && Number(p.totais.compras) === 2 && Number(p.totais.titulos) === 2, p.totais);
check('o que gastou nas compras (preço menos desconto)', Number(p.totais.gasto) > 0 && Number(p.totais.gasto) < 14 * 5000 && p.compras.length === 2
  && p.compras[0].qtd + p.compras[1].qtd === 16, p);
check('os livros com exemplares em mão vêm primeiro', p.livros[0].em_mao > 0);

// vendeu mais do que comprou (livros de fora, ou um engano): não fica negativo, fica «a mais»
const r4 = await one(contaA, `select public.colporteur_report_save($1::jsonb, true)`,
  [JSON.stringify({ week_start: semana(4), hours: 5, sales: [{ book_id: l2.id, qty: 5, source: 'proprio' }] })]);
await as(gestor, `select public.colporteur_report_validate($1)`, [r4]);
p = await one(contaA, `select public.colporteur_livros_proprios()`);
const dn2 = p.livros.find((x) => x.book_id === l2.id);
check('vender mais do que comprou: em mão 0 e a diferença em «a mais»', dn2.em_mao === 0 && dn2.a_mais === 3 && dn2.vendidos === 5, dn2);

// quem vê
check('a equipa vê os de qualquer colportor', (await one(gestor, `select public.colporteur_livros_proprios($1)`, [A])).colporteur_id === A);
await raises('um colportor não vê os de outro', () => as(contaB, `select public.colporteur_livros_proprios($1)`, [A]), /Sem permissão/);
check('o Bento vê os seus (nenhuns)', (await one(contaB, `select public.colporteur_livros_proprios()`)).livros.length === 0);
await raises('um cliente não tem livros próprios', () => as(cliente, `select public.colporteur_livros_proprios()`), /não é de um colportor/);
await raises('ninguém sem sessão', () => db.transaction(async (tx) => {
  await tx.exec('set local role anon');
  await tx.query(`select public.colporteur_livros_proprios()`);
}), /permission denied/);

console.log(`colportor-livros-proprios: ${ok} certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
