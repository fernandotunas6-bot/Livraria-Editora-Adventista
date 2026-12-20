// Uma loja escondida passa as encomendas da sua zona à loja escolhida (migração 20261202220000): as entregas no Bié, no
// Cuando e no Cubango ficam com o Huambo enquanto a loja do Bié não abre; quando abre, as novas voltam a ser dela; as
// fechadas não mudam de loja; sem escolha, ficam com a própria loja, como antes:
//   PGLITE_MODULE=… node scripts/pglite/loja-fechada.mjs supabase/migrations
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
const svc = (sql, params = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', 'service_role', true), set_config('request.jwt.claim.sub', '', true),
                         set_config('request.headers', '{}', true)`);
  await tx.exec('set local role service_role');
  return (await tx.query(sql, params)).rows;
});
const anon = (sql, params = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', 'anon', true), set_config('request.jwt.claim.sub', '', true),
                         set_config('request.headers', '{}', true)`);
  await tx.exec('set local role anon');
  return (await tx.query(sql, params)).rows;
});

// as lojas que as migrações já trazem (ou criadas, se uma migração as deixar de trazer), com as coordenadas das cidades
const loja = async (nome, provincia, lat, lng, zonas, activa = true) => {
  let [l] = await q(`select id from public.physical_stores where name = $1`, [nome]);
  if (!l) [l] = await q(`insert into public.physical_stores (name, province, address) values ($1, $2, $2) returning id`, [nome, provincia]);
  await q(`update public.physical_stores set latitude = $2, longitude = $3, service_provinces = $4, active = $5 where id = $1`,
    [l.id, lat, lng, zonas, activa]);
  return l.id;
};
const huambo = await loja('Livraria Adventista — Huambo', 'Huambo', -12.7761, 15.7392, ['Huambo']);
const lubango = await loja('Livraria Adventista — Lubango', 'Huíla', -14.9177, 13.4925, ['Huíla', 'Namibe', 'Cunene']);
const catumbela = await loja('Livraria Adventista — Catumbela', 'Benguela', -12.4307, 13.5477, ['Benguela', 'Cuanza Sul']);
const [bieRow] = await q(`select id, active, encomendas_para from public.physical_stores where name = 'Livraria Adventista — Bié'`);
check('a migração deixa a loja do Bié escondida a passar as encomendas ao Huambo', bieRow && !bieRow.active && bieRow.encomendas_para === huambo, bieRow);
const bie = bieRow.id;
await q(`update public.physical_stores set latitude = -12.3833, longitude = 16.9333 where id = $1`, [bie]);

await q(`insert into public.payment_methods (name, code, type, enabled) values ('Pagamento na Entrega', 'entrega', 'offline', true)`);
const [livro] = await q(`insert into public.stock_books (title, price, stock) values ('111 Dicas', 7000, 500) returning id`);
let seq = 0;
const encomenda = async (provincia, extra = {}) => {
  seq++;
  const method = extra.shipping_method || 'express';
  const order = {
    order_number: `ENC-F${seq}`, customer_email: 'cliente@exemplo.ao', customer_name: 'Carlos Cliente',
    phone: '929329830', payment_method_code: 'entrega', payment_method_name: 'Pagamento na Entrega', delivery_status: 'received',
    status: 'pending', shipping_method: method, delivery_province: provincia, delivery_municipality: 'Sede', delivery_locality: 'Centro',
    delivery_street: 'Rua 1', delivery_address_full: `Rua 1, ${provincia}`, ...extra,
  };
  const [r] = await svc(`select public.place_order($1::jsonb, $2::jsonb, $3::jsonb) as o`,
    [JSON.stringify(order), JSON.stringify([{ book_id: livro.id, quantity: 1 }]), JSON.stringify({ method, free_threshold: 20000, cost: 1500, express_cost: 3000 })]);
  return r.o?.id ?? r.o;
};
const lojaDe = async (id) => (await q(`select store_id from public.orders where id = $1`, [id]))[0].store_id;

// ---------------------------------------------------------------------------
// 1. Com a loja do Bié escondida
// ---------------------------------------------------------------------------
const e1 = await encomenda('Bié');
check('uma entrega no Bié fica com o Huambo', (await lojaDe(e1)) === huambo, await lojaDe(e1));
const e2 = await encomenda('Cuando');
const e3 = await encomenda('Cubango', { shipping_method: 'delivery' });
check('no Cuando e no Cubango também', (await lojaDe(e2)) === huambo && (await lojaDe(e3)) === huambo);
check('o Huambo continua com as suas', (await lojaDe(await encomenda('Huambo'))) === huambo);
check('as outras lojas ficam como estavam', (await lojaDe(await encomenda('Benguela'))) === catumbela && (await lojaDe(await encomenda('Namibe'))) === lubango);
const e4 = await encomenda('Bié', { shipping_method: 'pickup', pickup_store: 'Livraria Adventista — Huambo' });
check('o levantamento fica na loja que o cliente escolheu', (await lojaDe(e4)) === huambo);

const zonas = await anon(`select store_id, provincias, de_loja from public.provincias_de_lojas_fechadas()`);
check('o carrinho (sem sessão) sabe que o Huambo recebe o Bié, o Cuando e o Cubango',
  zonas.length === 1 && zonas[0].store_id === huambo && ['Bié', 'Cuando', 'Cubango'].every((p) => zonas[0].provincias.includes(p))
  && zonas[0].de_loja === 'Livraria Adventista — Bié', zonas);

// ---------------------------------------------------------------------------
// 2. A loja do Bié abre
// ---------------------------------------------------------------------------
await q(`update public.orders set status = 'delivered' where id = $1`, [e2]);
await q(`update public.physical_stores set active = true where id = $1`, [bie]);
const e5 = await encomenda('Bié');
check('com a loja aberta, as novas do Bié são dela', (await lojaDe(e5)) === bie, await lojaDe(e5));
check('as que o Huambo já tinha ficam no Huambo', (await lojaDe(e1)) === huambo && (await lojaDe(e3)) === huambo);
check('com todas abertas, o carrinho não recebe nada de lojas fechadas', (await anon(`select * from public.provincias_de_lojas_fechadas()`)).length === 0);

// ---------------------------------------------------------------------------
// 3. Volta a fechar: as abertas passam, as fechadas ficam
// ---------------------------------------------------------------------------
await q(`update public.orders set status = 'delivered' where id = $1`, [e5]);
const e6 = await encomenda('Cuando');
await q(`update public.physical_stores set active = false, encomendas_para = $2 where id = $1`, [bie, lubango]);
check('ao esconder a loja, as entregas abertas passam à escolhida', (await lojaDe(e6)) === lubango, await lojaDe(e6));
check('as entregues ficam na loja que as fez', (await lojaDe(e5)) === bie);
await q(`update public.physical_stores set encomendas_para = null where id = $1`, [bie]);
check('sem escolha, a loja escondida fica com as suas, como antes', (await lojaDe(await encomenda('Cuando'))) === bie);
check('e a que já passou ao Lubango, uma loja aberta, fica lá', (await lojaDe(e6)) === lubango);
check('sem escolha, o carrinho não recebe províncias de lojas escondidas', (await anon(`select * from public.provincias_de_lojas_fechadas()`)).length === 0);
const e7 = await encomenda('Huambo');
await q(`update public.physical_stores set active = false where id = $1`, [huambo]);
check('esconder uma loja sem escolha (por um minuto) não lhe muda as encomendas', (await lojaDe(e7)) === huambo
  && (await lojaDe(await encomenda('Huambo'))) === huambo);
await q(`update public.physical_stores set active = true where id = $1`, [huambo]);

// uma escolha escondida não conta: fica com a própria
await q(`update public.physical_stores set active = false where id = $1`, [lubango]);
await q(`update public.physical_stores set encomendas_para = $2 where id = $1`, [bie, lubango]);
check('a loja escolhida também escondida não recebe: fica com a própria', (await lojaDe(await encomenda('Bié'))) === bie);
await q(`update public.physical_stores set active = true where id = $1`, [lubango]);
await q(`update public.physical_stores set encomendas_para = $2 where id = $1`, [bie, huambo]);
check('escolher o Huambo outra vez passa as abertas do Bié', (await lojaDe(await encomenda('Bié'))) === huambo);

await raises('uma loja não passa as encomendas a si mesma', () => q(`update public.physical_stores set encomendas_para = id where id = $1`, [bie]), /encomendas_para_check/);

console.log(`loja-fechada: ${ok} certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
