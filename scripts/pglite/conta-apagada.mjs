// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Quem apaga a conta deixa de receber campanhas (migração 20261222180000), com as migrações reais:
//   PGLITE_MODULE=… node scripts/pglite/conta-apagada.mjs supabase/migrations
import { freshDb } from './base.mjs';

let ok = 0;
let fail = 0;
const check = (nome, cond, extra) => {
  if (cond) ok++;
  else { fail++; console.log('FALHOU:', nome, extra === undefined ? '' : JSON.stringify(extra)); }
};
const db = await freshDb(process.argv[2]);
const q = async (s, p = []) => (await db.query(s, p)).rows;
const conta = async (email, nome) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  await q(`update public.profiles set name = $2, email = $3 where id = $1`, [u.id, nome, email]);
  return u.id;
};
if (!(await q('select 1 from public.site_settings')).length) await q(`insert into public.site_settings (site_name) values ('Livraria')`);
await q(`insert into public.payment_methods (name, code, type, enabled) values ('Transferência Bancária', 'transferencia', 'transfer', true)`);
await q(`insert into public.stock_books (id, title, price, stock, active) values ('livronormal0001', 'Normal', 1000, 99, true)`);
const caixa = await conta('caixa@loja.ao', 'Caixa');
await q(`update public.profiles set role = 'manager', permissions = '{"manage_orders": true, "confirm_payments": true}' where id = $1`, [caixa]);

let seq = 0;
const comprar = async (quem, email) => {
  seq += 1;
  const servico = (sql, params, actor) => db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.role', 'service_role', true), set_config('request.headers', $1, true)`,
      [JSON.stringify(actor ? { 'x-actor-id': actor } : {})]);
    await tx.exec('set local role service_role');
    return (await tx.query(sql, params)).rows;
  });
  const [{ o }] = await servico('select public.place_order($1::jsonb, $2::jsonb, $3::jsonb) as o', [
    JSON.stringify({ order_number: `ENC-A${seq}`, customer_email: email, customer_name: 'Cliente', customer_id: quem, phone: '923000000',
      payment_method_code: 'transferencia', payment_method_name: 'Transferência Bancária', delivery_status: 'received', status: 'pending', shipping_method: 'pickup' }),
    JSON.stringify([{ book_id: 'livronormal0001', quantity: 1 }]), JSON.stringify({ method: 'pickup', free_threshold: 20000, cost: 1500, express_cost: 0 })]);
  await servico('select public.order_payment_record($1, $2::numeric) as r', [o.id, o.total], caixa);
};
const ana = await conta('ana@x.ao', 'Ana');
const rui = await conta('rui@x.ao', 'Rui');
const eva = await conta('eva@x.ao', 'Eva');
await comprar(ana, 'Ana@x.ao');
await comprar(rui, 'rui@x.ao');
await q(`delete from public.contacts`);
await q(`insert into public.contacts (name, email, is_buyer, tags) values ('Ana', 'ANA@x.ao', true, '["comprador"]'), ('Beto', 'beto@x.ao', true, '["comprador"]')`);
await q(`insert into public.newsletter (email) values ('ana@x.ao'), ('beto@x.ao')`);

for (const id of [ana, rui, eva]) await q('delete from auth.users where id = $1', [id]);

const contacto = async (email) => (await q(`select name, tags, marketing_opt_out_at from public.contacts where lower(email) = $1`, [email]));
const [a] = await contacto('ana@x.ao');
check('o contacto de quem apagou fica com «não contactar»', a?.marketing_opt_out_at && a.tags.includes('nao-contactar'), a);
check('e não perde as outras etiquetas', a?.tags.includes('comprador'), a);
const r = await contacto('rui@x.ao');
check('com encomendas e sem contacto, a marca fica criada, sem o nome', r.length === 1 && r[0].marketing_opt_out_at && r[0].name === 'Conta apagada', r);
check('sem encomendas nem contacto, não se guarda nada', (await contacto('eva@x.ao')).length === 0);
const [b] = await contacto('beto@x.ao');
check('os outros contactos ficam como estavam', !b.marketing_opt_out_at && !b.tags.includes('nao-contactar'), b);
check('a newsletter de quem apagou sai, a dos outros fica',
  (await q('select email from public.newsletter')).map((n) => n.email).join() === 'beto@x.ao');
check('as encomendas ficam', (await q('select count(*)::int as n from public.orders'))[0].n === 2);

// o livro de oferta vai buscar os compradores às encomendas: quem apagou não pode voltar por aí
await q(`select private.book_gift_fill_contacts('todos', $1)`, [caixa]);
const publico = (await q(`select email from private.book_gift_contacts('todos')`)).map((x) => x.email);
check('quem apagou a conta não volta à lista do livro de oferta', !publico.includes('ana@x.ao') && !publico.includes('rui@x.ao') && publico.includes('beto@x.ao'), publico);

const [anonimo] = await q(`select has_function_privilege('anon', 'private.conta_apagada_sem_campanhas()', 'execute') as pode`);
check('ninguém chama a função de fora', !anonimo.pode);

console.log(`${ok} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
