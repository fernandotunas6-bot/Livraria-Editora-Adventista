// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Um livro pago pelo seu próprio link de Multicaixa Express, fora do KanGest (migração
// 20261227120000_livro_pago_por_link_proprio), com as migrações reais:
//   PGLITE_MODULE=… node scripts/pglite/livro-pago-por-link.mjs supabase/migrations
// Instruções em base.mjs.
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
const como = (role, sub, sql, params = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', $2, true), set_config('request.jwt.claim.sub', $1, true),
                         set_config('request.headers', '{}', true)`, [sub || '', role]);
  await tx.exec(`set local role ${role}`);
  return (await tx.query(sql, params)).rows;
});
const fila = async (order) => (await q(`select accao from public.kangest_fila where order_id = $1 order by id`, [order])).map((f) => f.accao).join();
const pagar = async (id) => db.transaction(async (tx) => {
  await tx.query(`select set_config('app.payment_sync', 'on', true)`);
  await tx.query(`update public.orders set amount_paid = total, payment_status = payment_status where id = $1`, [id]);
});

const LINK = 'https://pagamento.exemplo.ao/c/teste-123';
await q(`insert into public.kangest_estado (chave, valor) values ('activo', 'true'::jsonb)`);
await q(`insert into public.payment_methods (name, code, type, enabled) values
  ('Multicaixa Express', 'multicaixa', 'p2p', false), ('Transferência Bancária', 'transferencia', 'transfer', true)`);
// O link é do livro, seja em papel ou digital: aqui em papel, levantado na loja.
const [hinario] = await q(`insert into public.stock_books (title, price, stock, active, pagamento_link)
  values ('Hinário Umbundu', 15500, 200, true, $1) returning id`, [LINK]);
const [outro] = await q(`insert into public.stock_books (title, price, stock, active) values ('O Desejado', 5700, 10, true) returning id`);

// --- o link do livro ---------------------------------------------------------------------------------------------
check('um livro sem link fica com o link vazio', (await q(`select pagamento_link from public.stock_books where id = $1`, [outro.id]))[0].pagamento_link === '');
await recusa('o link tem de ser https', () => q(`update public.stock_books set pagamento_link = 'http://pagamento.exemplo.ao/c/1' where id = $1`, [outro.id]), /stock_books_pagamento_link_valido/);
await recusa('o link não pode ter espaços', () => q(`update public.stock_books set pagamento_link = 'https://pagamento.exemplo.ao/c 1' where id = $1`, [outro.id]), /stock_books_pagamento_link_valido/);
const [visto] = await como('anon', null, `select pagamento_link from public.stock_books where id = $1`, [hinario.id]);
check('o público vê o link do livro (o carrinho precisa dele)', visto?.pagamento_link === LINK, visto);

// --- a encomenda pelo link não vai para o KanGest -----------------------------------------------------------------
const placeOrder = async (numero, items, extra = {}) => {
  const order = {
    order_number: numero, customer_email: 'cliente@exemplo.ao', customer_name: 'Cliente', phone: '923000000',
    payment_method_code: 'multicaixa', payment_method_name: 'Multicaixa Express', delivery_status: 'received', status: 'pending',
    shipping_method: 'pickup', ...extra,
  };
  const [r] = await como('service_role', null, `select public.place_order($1::jsonb, $2::jsonb, $3::jsonb) as o`,
    [JSON.stringify(order), JSON.stringify(items), JSON.stringify({ method: 'pickup', free_threshold: 20000, cost: 1500, express_cost: 0 })]);
  return r.o;
};
const pelaLigacao = await placeOrder('LIV-H001', [{ book_id: hinario.id, quantity: 1 }], { fora_do_kangest: true, pagamento_link: LINK });
check('o place_order grava o link e a marca na encomenda', pelaLigacao.pagamento_link === LINK && pelaLigacao.fora_do_kangest === true, pelaLigacao);
check('encomenda fora do KanGest: nada na fila', (await fila(pelaLigacao.id)) === '', await fila(pelaLigacao.id));
await pagar(pelaLigacao.id);
check('paga, continua fora da fila (nem NE nem FR)', (await fila(pelaLigacao.id)) === '', await fila(pelaLigacao.id));
await q(`update public.orders set status = 'cancelled', delivery_status = 'cancelled' where id = $1`, [pelaLigacao.id]);
check('cancelada, continua fora da fila (nada a anular)', (await fila(pelaLigacao.id)) === '', await fila(pelaLigacao.id));

// Tirar o link ao livro depois do teste não muda as encomendas já feitas.
await q(`update public.stock_books set pagamento_link = '' where id = $1`, [hinario.id]);
const depois = (await q(`select pagamento_link, fora_do_kangest from public.orders where id = $1`, [pelaLigacao.id]))[0];
check('o link e a marca ficam na encomenda, mesmo sem o link no livro', depois.pagamento_link === LINK && depois.fora_do_kangest, depois);

// --- as outras encomendas seguem para o KanGest como antes -------------------------------------------------------
const normal = await placeOrder('LIV-H002', [{ book_id: outro.id, quantity: 1 }], {
  payment_method_code: 'transferencia', payment_method_name: 'Transferência Bancária', shipping_method: 'pickup',
});
check('sem a marca, a encomenda vai para o KanGest (NE)', (await fila(normal.id)) === 'ne', await fila(normal.id));
check('sem a marca, a encomenda não fica com link próprio', normal.pagamento_link === '' && normal.fora_do_kangest === false, normal);
await pagar(normal.id);
check('sem a marca, paga: NE e FR', (await fila(normal.id)) === 'ne,fr', await fila(normal.id));

// --- quem pode mudar a marca ---------------------------------------------------------------------------------------
await recusa('o público não muda a encomenda', async () => {
  const r = await como('anon', null, `update public.orders set fora_do_kangest = false where id = $1 returning id`, [pelaLigacao.id]);
  if (!r.length) throw new Error('sem permissão (nenhuma linha)');
});

console.log(`livro pago por link: ${ok} passaram, ${fail} falharam`);
if (fail) process.exit(1);
