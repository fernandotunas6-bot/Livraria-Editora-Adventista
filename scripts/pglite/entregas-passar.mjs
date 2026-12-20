// As entregas geridas pela loja (migração 20261201150000): os colportores possíveis, passar ao seguinte e oferecer a um
// escolhido, também numa encomenda que ficou com a loja:
//   PGLITE_MODULE=… node scripts/pglite/entregas-passar.mjs supabase/migrations
// Instruções em base.mjs. A preparação é a do entregas.mjs.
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
const svc = (sql, params = [], actor = null) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', 'service_role', true), set_config('request.jwt.claim.sub', '', true),
                         set_config('request.headers', $1, true)`, [JSON.stringify(actor ? { 'x-actor-id': actor } : {})]);
  await tx.exec('set local role service_role');
  return (await tx.query(sql, params)).rows;
});
const asUser = (sub, sql, params = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', 'authenticated', true), set_config('request.jwt.claim.sub', $1, true),
                         set_config('request.headers', '{}', true)`, [sub]);
  await tx.exec('set local role authenticated');
  return (await tx.query(sql, params)).rows;
});
const user = async (email, role = 'member') => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  if (role !== 'member') await q(`update public.profiles set role = $2 where id = $1`, [u.id, role]);
  return u.id;
};

// Geografia: Luanda (Viana, Belas) e Huambo.
await q(`insert into public.angola_provinces (id, name, slug) values ('luanda', 'Luanda', 'luanda'), ('huambo', 'Huambo', 'huambo')`);
await q(`insert into public.angola_municipalities (id, name, province) values ('viana', 'Viana', 'luanda'), ('belas', 'Belas', 'luanda'), ('huambo-m', 'Huambo', 'huambo')`);

const admin = await user('admin@loja.ao', 'admin');
const cliente = await user('cliente@exemplo.ao');
const perfil = {};
const colportor = async (code, nome, mun, prov, lat = null, lng = null) => {
  const pid = await user(`${code.toLowerCase()}@colportor.ao`);
  perfil[code] = pid;
  const [c] = await q(`insert into public.colporteurs (code, full_name, phone, status, profile_id, municipality_id, province_id, latitude, longitude)
    values ($1, $2, $3, 'activo', $4, $5, $6, $7, $8) returning id`,
  [code, nome, `92300${String(Object.keys(perfil).length).padStart(4, '0')}`, pid, mun, prov, lat, lng]);
  return c.id;
};
// Cliente em Viana (-8.90, 13.37). A: a 2 km, com os livros. B: Viana, sem GPS. C: a ~40 km (Belas).
// D: no Huambo.
const A = await colportor('CPT-0001', 'Ana Colportora', 'viana', 'luanda', -8.885, 13.37);
const B = await colportor('CPT-0002', 'Bento Colportor', 'viana', 'luanda');
const C = await colportor('CPT-0003', 'Carla Colportora', 'belas', 'luanda', -9.25, 13.25);
const D = await colportor('CPT-0004', 'Duarte Colportor', 'huambo-m', 'huambo', -12.77, 15.73);

await q(`insert into public.payment_methods (name, code, type, enabled) values ('Transferência', 'transferencia', 'transfer', true), ('Pagamento na Entrega', 'entrega', 'offline', true)`);
const [livro] = await q(`insert into public.stock_books (title, price, stock) values ('Livro A', 5000, 100) returning id`);
// A tem 5 livros à consignação (guia de entrega).
await q(`insert into public.colporteur_stock_moves (colporteur_id, book_id, qty, kind, unit_price) values ($1, $2, 5, 'entrega', 5000)`, [A, livro.id]);
await q(`insert into public.colporteur_ledger (colporteur_id, kind, amount, description) values ($1, 'entrega', 25000, 'GUI-0001')`, [A]);

let seq = 0;
const encomenda = async (extra = {}, qtd = 2) => {
  seq++;
  const method = extra.shipping_method || 'delivery';
  const order = {
    order_number: `ENC-E${seq}`, customer_email: 'cliente@exemplo.ao', customer_name: 'Cliente Teste', customer_id: cliente,
    phone: '923000000', payment_method_code: 'transferencia', payment_method_name: 'Transferência', delivery_status: 'received',
    status: 'pending', shipping_method: method, delivery_province_id: 'luanda', delivery_province: 'Luanda',
    delivery_municipality_id: 'viana', delivery_municipality: 'Viana', delivery_locality: 'Zango',
    delivery_street: 'Rua 1', delivery_address_full: 'Rua 1, Zango, Viana, Luanda', delivery_gps_lat: -8.90, delivery_gps_lng: 13.37,
    ...extra,
  };
  const [r] = await svc(`select public.place_order($1::jsonb, $2::jsonb, $3::jsonb) as o`,
    [JSON.stringify(order), JSON.stringify([{ book_id: livro.id, quantity: qtd }]), JSON.stringify({ method, free_threshold: 20000, cost: 1500, express_cost: 0 })]);
  return r.o;
};
const pagar = (o) => svc(`select public.order_payment_record($1, $2::numeric, 'transferencia', $3)`, [o.id, o.total, `TRF-${o.order_number}`], admin);
const ofertas = (o) => q(`select d.*, c.code from public.colporteur_deliveries d join public.colporteurs c on c.id = d.colporteur_id where order_id = $1 order by offered_at, d.id`, [o.id]);
const activa = async (o) => (await ofertas(o)).find((d) => ['offered', 'accepted'].includes(d.status));
const order = async (id) => (await q(`select * from public.orders where id = $1`, [id]))[0];
const respond = (d, code, accept, reason = '') => svc(`select public.colporteur_delivery_respond($1::uuid, $2::uuid, $3, $4) as r`, [d.id, perfil[code], accept, reason]).then((x) => x[0].r);
const step = (d, code, s, extra = {}) => svc(`select public.colporteur_delivery_step($1::uuid, $2::uuid, $3, $4, $5, $6, $7) as r`,
  [d.id, perfil[code], s, extra.name || '', extra.bi || '', extra.sig || '', extra.reason || '']).then((x) => x[0].r);
const SIG = 'data:image/png;base64,iVBORw0KGgo=';


const lista = async (o, sub = admin) => (await asUser(sub, `select public.order_delivery_candidates($1) as l`, [o.id]))[0].l;
const passar = (o, colportor = null) => svc(`select public.colporteur_delivery_pass($1, $2::uuid) as r`, [o.id, colportor], admin).then((x) => x[0].r);

// 1. A lista dos possíveis, pela ordem da oferta automática ----------------------------------------------------------
const o1 = await encomenda();
await pagar(o1);
let d = await activa(o1);
check('paga: oferecida à Ana (a 2 km, com os livros)', d?.code === 'CPT-0001', d);
let l = await lista(o1);
check('os possíveis, sem quem já a tem: Bento (município) e Carla (40 km)', l.map((x) => x.code).join(',') === 'CPT-0002,CPT-0003', l);
check('com a distância e se tem os livros', l[1].km > 30 && l[0].has_stock === false && l[0].name === 'Bento Colportor', l);
await (async () => {
  try { await asUser(cliente, `select public.order_delivery_candidates($1)`, [o1.id]); fail++; console.log('FALHOU: o cliente não vê a lista'); }
  catch (e) { if (/Sem acesso/.test(e.message)) ok++; else { fail++; console.log('FALHOU (mensagem):', e.message); } }
})();

// 2. Passar ao seguinte sem esperar pelo prazo ---------------------------------------------------------------------
let r = await passar(o1);
check('passada: vai ao seguinte (o Bento)', r.result === 'offered' && r.colporteur === 'Bento Colportor' && r.previous === 'Ana Colportora', r);
const ana = (await ofertas(o1)).find((x) => x.code === 'CPT-0001');
check('a oferta da Ana fecha como recusada, «Passada pela loja»', ana.status === 'declined' && ana.reason === 'Passada pela loja', ana);
const avisoAna = await q(`select title from public.customer_notifications where customer_id = $1 and title like 'Oferta passada%'`, [perfil['CPT-0001']]);
check('a Ana é avisada de que já não precisa de responder', avisoAna.length === 1, avisoAna);

// 3. Oferecer a um escolhido (a Carla, a 40 km) ----------------------------------------------------------------------
r = await passar(o1, C);
check('escolhida: vai à Carla', r.result === 'offered' && r.colporteur === 'Carla Colportora', r);
d = await activa(o1);
check('a oferta escolhida tem o prazo e o nível de sempre', d.code === 'CPT-0003' && d.match_level === 'gps' && Date.parse(d.expires_at) > Date.now(), d);
await raises('não a quem não pode (o Duarte, no Huambo)', () => passar(o1, D), /não pode fazer esta entrega/);
d = await activa(o1);
check('a recusa não mexe na oferta de agora', d.code === 'CPT-0003' && d.status === 'offered', d);

// 4. Aceite não se passa: retira-se primeiro --------------------------------------------------------------------------
await respond(d, 'CPT-0003', true);
await raises('uma entrega aceite não se passa', () => passar(o1), /já foi aceite/);

// 5. Sem mais ninguém: fica com a loja; e da loja volta a ir aos colportores -----------------------------------------
const o2 = await encomenda();
await pagar(o2);
for (let i = 0; i < 3; i++) await passar(o2);
let e2 = await order(o2.id);
check('sem mais colportores: fica com a loja', e2.delivery_route === 'loja' && !(await activa(o2)), e2.delivery_route);
// um colportor novo aceita entregas em Viana: a loja volta a oferecê-la
const E = await colportor('CPT-0005', 'Eva Colportora', 'viana', 'luanda', -8.91, 13.38);
r = await passar(o2);
e2 = await order(o2.id);
check('da loja, volta a ir aos colportores (à Eva, a ~1,5 km)', r.result === 'offered' && r.colporteur === 'Eva Colportora' && e2.delivery_route === '', { r, rota: e2.delivery_route });
check('só a Eva tem oferta activa', (await ofertas(o2)).filter((x) => x.status === 'offered').length === 1 && E);

// 6. Só o servidor passa ------------------------------------------------------------------------------------------------
await raises('o site não chama a acção directamente', () => asUser(admin, `select public.colporteur_delivery_pass($1)`, [o2.id]), /permission denied|pelo site/);

console.log(`\n${ok} cenários certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
