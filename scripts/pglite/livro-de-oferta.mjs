// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Livro de oferta por email (migração 20261222170000), com as migrações reais:
//   PGLITE_MODULE=… node scripts/pglite/livro-de-oferta.mjs supabase/migrations
// O que se confere: ninguém recebe duas vezes nem depois de pedir para não receber; nada sai antes de alguém enviar; o
// limite por dia; dois lotes nunca levam a mesma pessoa; parar e continuar; e o livro oferecido descarrega-se sem comprar.
import { freshDb } from './base.mjs';

const dir = process.argv[2];
let ok = 0;
let fail = 0;
const check = (nome, cond, extra) => {
  if (cond) ok++;
  else { fail++; console.log('FALHOU:', nome, extra === undefined ? '' : JSON.stringify(extra)); }
};
const recusa = async (nome, fn, re) => {
  try { await fn(); fail++; console.log('FALHOU (devia recusar):', nome); }
  catch (e) { if (re && !re.test(e.message)) { fail++; console.log('FALHOU (mensagem):', nome, '→', e.message); } else ok++; }
};
const db = await freshDb(dir);
const q = async (s, p = []) => (await db.query(s, p)).rows;
const como = (role, sub, sql, params = [], headers = {}) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', $1, true), set_config('request.jwt.claim.sub', $2, true),
                         set_config('request.headers', $3, true)`, [role, sub || '', JSON.stringify(headers)]);
  await tx.exec(`set local role ${role}`);
  return (await tx.query(sql, params)).rows;
});
const svc = (sql, params = [], actor = null) => como('service_role', null, sql, params, actor ? { 'x-actor-id': actor } : {});
const pessoa = async (email, nome, role = 'member', permissions = null) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  await q(`update public.profiles set name = $2, role = $3, permissions = coalesce($4::jsonb, permissions), email = $5 where id = $1`,
    [u.id, nome, role, permissions ? JSON.stringify(permissions) : null, email]);
  return u.id;
};
if (!(await q('select 1 from public.site_settings')).length) await q(`insert into public.site_settings (site_name) values ('Livraria')`);

// --- quem é quem ---------------------------------------------------------------------------------------------------
const caixa = await pessoa('caixa@loja.ao', 'Caixa', 'manager', { manage_orders: true, confirm_payments: true });
const ana = await pessoa('ana@x.ao', 'Ana Domingos');
const rui = await pessoa('rui@x.ao', 'Rui Sem Compras');
await pessoa('suspenso@x.ao', 'Conta Suspensa');
await q(`update auth.users set banned_until = now() + interval '1 year' where email = 'suspenso@x.ao'`);
await q(`insert into public.payment_methods (name, code, type, enabled) values ('Transferência Bancária', 'transferencia', 'transfer', true)`);
await q(`insert into public.stock_books (id, title, price, stock, active) values ('livronormal0001', 'Normal', 1000, 99, true)`);
let seq = 0;
const encomenda = async (quem, email, nome, pagar) => {
  seq += 1;
  const [{ o }] = await svc('select public.place_order($1::jsonb, $2::jsonb, $3::jsonb) as o', [
    JSON.stringify({ order_number: `ENC-O${seq}`, customer_email: email, customer_name: nome, customer_id: quem, phone: '923000000',
      payment_method_code: 'transferencia', payment_method_name: 'Transferência Bancária', delivery_status: 'received', status: 'pending', shipping_method: 'pickup' }),
    JSON.stringify([{ book_id: 'livronormal0001', quantity: 1 }]), JSON.stringify({ method: 'pickup', free_threshold: 20000, cost: 1500, express_cost: 0 })]);
  if (pagar) await svc('select public.order_payment_record($1, $2::numeric) as r', [o.id, o.total], caixa);
};
await encomenda(ana, 'Ana@x.ao', 'Ana Domingos', true);
await encomenda(ana, 'ana@x.ao', 'Ana D.', true);
await encomenda(null, 'visita@x.ao', 'Visita com Compra', true);
await encomenda(null, 'porpagar@x.ao', 'Ainda Não Pagou', false);
await q(`insert into public.contacts (name, email, is_buyer, tags) values ('Saiu', 'saiu@x.ao', true, '["nao-contactar"]'), ('Saiu outra ficha', 'SAIU@x.ao', true, '[]')`);
await q(`insert into public.contacts (name, email, is_buyer) values ('Beto', 'beto@x.ao', true), ('Sem email', '', true), ('Email torto', 'torto@', true)`);
await q(`insert into public.contacts (name, email, source) values ('Agenda Google', 'google@x.ao', 'google')`);
await q(`insert into public.newsletter (email, confirmed_at) values ('leitora@x.ao', now()), ('porconfirmar@x.ao', null)`);

// --- o rascunho que já vem pronto --------------------------------------------------------------------------------------
const lista = async () => (await svc('select public.book_gift_list() l'))[0].l;
const [g] = await lista();
check('já há um rascunho, com «Caminho a Cristo»', g.status === 'rascunho' && g.livro.slug === 'caminho-a-cristo' && g.total === 0, g);
const publico = (await svc('select public.book_gift_audience() a'))[0].a;
check('o rascunho é para todos, e não fala de nenhuma época do ano', g.audience === 'todos' && !/natal|festas/i.test(`${g.subject} ${g.message}`), g);
check('quantos receberiam: quem comprou; e todos, com contas e newsletter', publico.clientes === 3 && publico.nao_contactar === 1, publico);
check('nada sai de um rascunho', (await svc('select * from public.book_gift_claim(50)')).length === 0);

const baixa = (role, sub) => como(role, sub, `select public.start_download($1, 'download') r`, [g.livro.id]);
await recusa('antes da oferta, descarregar continua a ser para clientes', () => baixa('anon', null), /é para clientes/);

for (const role of ['anon', 'authenticated']) {
  await recusa(`${role}: não lê as ofertas`, () => como(role, ana, 'select * from public.book_gifts'), /permission denied/);
  await recusa(`${role}: não envia`, () => como(role, ana, 'select public.book_gift_start($1, null)', [g.id]), /permission denied/);
  await recusa(`${role}: não leva a lista de emails`, () => como(role, ana, 'select * from public.book_gift_claim(5)'), /permission denied/);
}

// --- enviar ---------------------------------------------------------------------------------------------------------
await svc('update public.book_gifts set per_day = 2, audience = $2 where id = $1', [g.id, 'clientes']);
const r = (await svc('select public.book_gift_start($1, $2) r', [g.id, caixa]))[0].r;
check('a lista: Ana (uma vez), a visita e o Beto', r.por_enviar === 3, r);
const nomes = (await q('select s.email from public.book_gift_sends s order by 1')).map((x) => x.email);
check('sem quem saiu, quem não pagou, a agenda do Google nem emails tortos', JSON.stringify(nomes) === JSON.stringify(['ana@x.ao', 'beto@x.ao', 'visita@x.ao']), nomes);
await svc('select public.book_gift_start($1, $2) r', [g.id, caixa]);
check('carregar outra vez não duplica ninguém', (await q('select 1 from public.book_gift_sends')).length === 3);
check('o livro oferecido descarrega-se sem conta e sem comprar', (await baixa('anon', null))[0].r.url.includes('CC(SC)'));
check('o botão do site sabe-o', (await como('anon', null, 'select public.library_gifts() l'))[0].l.includes(g.livro.id));
const [outro] = await q(`select id from public.downloads where access = 'free' and book_id is null and id <> $1 and file_path = '' limit 1`, [g.livro.id]);
await recusa('os outros livros seguem a regra de sempre', () => como('anon', null, `select public.start_download($1, 'download') r`, [outro.id]), /é para clientes/);

const l1 = await svc('select * from public.book_gift_claim(1)');
const l2 = await svc('select * from public.book_gift_claim(1)');
check('cada lote leva pessoas diferentes, com o nome, o livro e o código para sair',
  l1.length === 1 && l2.length === 1 && l1[0].contact_id !== l2[0].contact_id && l1[0].unsubscribe_token.length === 64
  && l1[0].book_title === 'Caminho a Cristo' && l1[0].book_slug === 'caminho-a-cristo' && !!l1[0].name, l1);
for (const l of [l1[0], l2[0]]) await svc(`update public.book_gift_sends set status = 'enviado', sent_at = now() where gift_id = $1 and contact_id = $2`, [l.gift_id, l.contact_id]);
check('chegado ao limite do dia, espera por amanhã', (await svc('select * from public.book_gift_claim(10)')).length === 0);
await svc(`update public.book_gifts set status = 'parada' where id = $1`, [g.id]);
await q(`update public.book_gift_sends set sent_at = now() - interval '25 hours' where sent_at is not null`);
check('parada, não sai nada', (await svc('select * from public.book_gift_claim(10)')).length === 0);

// quem pede para sair com a oferta a meio
const [falta] = await q(`select contact_id, email from public.book_gift_sends where status = 'espera'`);
await q(`insert into public.contacts (name, email, marketing_opt_out_at) values ('Pediu hoje', upper($1), now())`, [falta.email]);
await encomenda(null, 'nova@x.ao', 'Cliente Nova', true);
const c = (await svc('select public.book_gift_start($1, $2) r', [g.id, caixa]))[0].r;
check('continuar segue de onde ficou, e junta quem comprou entretanto', c.por_enviar === 2, c);
const l3 = await svc('select * from public.book_gift_claim(10)');
check('quem pediu para sair a meio é saltado à saída', l3.length === 1 && l3[0].email === 'nova@x.ao', l3);

// o fornecedor falhou: a fila de emails repete e a oferta fica a sabê-lo
await svc(`update public.book_gift_sends set status = 'fila' where email = 'nova@x.ao'`);
await q(`insert into public.email_queue (recipient, subject, html, status, dedupe_key) values ('nova@x.ao', 'x', 'x', 'pending', $1)`, [`oferta:${g.id}:${l3[0].contact_id}`]);
let [e] = await lista();
check('na fila, ainda não acabou', e.status === 'a_enviar' && e.por_enviar === 1 && e.enviados === 2 && e.saltados === 1, e);
await q(`update public.email_queue set status = 'sent'`);
[e] = await lista();
check('a fila entregou: a oferta está enviada', e.status === 'enviada' && e.enviados === 3 && e.por_enviar === 0 && !!e.finished_at, e);
await recusa('uma oferta enviada não se envia outra vez', () => svc('select public.book_gift_start($1, null)', [g.id]), /já foi enviada/);

// --- para todos, e uma máquina que caiu a meio ----------------------------------------------------------------------------
const [t] = await svc(`insert into public.book_gifts (download_id, subject, message, audience) values ($1, 'Para todos', 'Um livro para toda a gente.', 'todos') returning id`, [g.livro.id]);
await svc('select public.book_gift_start($1, null) r', [t.id]);
const todos = (await q('select email from public.book_gift_sends where gift_id = $1 order by 1', [t.id])).map((x) => x.email);
check('todos: também as contas e a newsletter confirmada; nunca as suspensas nem as por confirmar',
  ['rui@x.ao', 'leitora@x.ao', 'nova@x.ao', ...nomes.filter((x) => x !== falta.email)].every((x) => todos.includes(x))
  && !todos.some((x) => ['suspenso@x.ao', 'porconfirmar@x.ao', 'saiu@x.ao', 'google@x.ao', 'caixa@loja.ao', falta.email].includes(x)), todos);
const [m] = await svc('select * from public.book_gift_claim(1)');
await q(`update public.book_gift_sends set claimed_at = now() - interval '20 minutes' where gift_id = $1 and contact_id = $2`, [m.gift_id, m.contact_id]);
const resto = await svc('select * from public.book_gift_claim(200)');
check('um lote abandonado volta a sair ao fim de 15 minutos', resto.some((x) => x.contact_id === m.contact_id) && resto.length === todos.length, resto.length);
await recusa('só livros gratuitos e publicados', async () => {
  const [p] = await svc(`insert into public.book_gifts (subject, message) values ('Sem livro', 'Uma oferta sem livro nenhum.') returning id`);
  await svc('select public.book_gift_start($1, null)', [p.id]);
}, /gratuito e publicado/);
await q(`delete from public.contacts where email = 'beto@x.ao'`);
check('apagar um contacto apaga o rasto do envio', (await q(`select 1 from public.book_gift_sends where email = 'beto@x.ao'`)).length === 0);
await q(`select private.run_book_gifts('2026-12-22 02:00+01')`);
ok++;

console.log(`${ok} ok, ${fail} falharam`);
process.exit(fail ? 1 : 0);
