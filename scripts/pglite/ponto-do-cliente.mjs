// O ponto da entrega marcado pelo cliente chega logo a quem entrega (migração 20261202100000): o sinal «entregas» vai
// à conta do colportor que tem a entrega aceite, só quando o ponto muda:
//   PGLITE_MODULE=… node scripts/pglite/ponto-do-cliente.mjs supabase/migrations
// Instruções em base.mjs. A preparação é a do entregas-passar.mjs.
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


// O serviço de tempo real não existe no PGlite: um `realtime.send` de ensaio guarda os sinais que receberia.
await q(`create schema if not exists realtime`);
await q(`create table realtime.ensaio (topic text, event text, em timestamptz default clock_timestamp())`);
await q(`create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
         returns void language sql as $f$ insert into realtime.ensaio (topic, event) values (topic, event) $f$`);
// só os sinais «entregas» (os gatilhos das encomendas mandam também «orders» ao cliente e ao painel)
const sinais = async () => q(`select topic, event from realtime.ensaio where event = 'entregas' order by em`);
const limpar = () => q(`delete from realtime.ensaio`);
const ponto = (o, lat, lng, acc = 8) => svc(`select public.order_set_destination($1, $2, $3, $4) as r`, [o.id, lat, lng, acc]).then((x) => x[0].r);

// 1. Encomenda paga, aceite pela Ana; o cliente marca o ponto -----------------------------------------------------------
const o1 = await encomenda({ delivery_gps_lat: null, delivery_gps_lng: null });
await pagar(o1);
let d = await activa(o1);
check('sem ponto: oferecida (pelo município)', !!d, d);
await respond(d, d.code, true);
const quem = d.code;
await limpar();
await ponto(o1, -8.905, 13.372);
let s = await sinais();
check('o ponto marcado manda «entregas» à conta de quem a aceitou', s.some((x) => x.topic === `conta:${perfil[quem]}` && x.event === 'entregas'), s);
const aviso = await q(`select title from public.customer_notifications where customer_id = $1 and title like 'O cliente afinou%'`, [perfil[quem]]);
check('e o aviso de sempre continua', aviso.length === 1, aviso);

// 2. Só quando o ponto muda -------------------------------------------------------------------------------------------
await limpar();
await q(`update public.orders set notes = 'Tocar à campainha' where id = $1`, [o1.id]);
await q(`update public.orders set delivery_gps_accuracy = 5 where id = $1`, [o1.id]);
s = await sinais();
check('mudar outra coisa da encomenda não manda sinal', s.length === 0, s);
await q(`update public.orders set delivery_gps_lat = delivery_gps_lat where id = $1`, [o1.id]);
s = await sinais();
check('gravar o mesmo ponto também não', s.length === 0, s);

// 3. Sem colportor (ainda só oferecida) não há a quem avisar ---------------------------------------------------------
const o2 = await encomenda({ delivery_gps_lat: null, delivery_gps_lng: null });
await pagar(o2);
const d2 = await activa(o2);
check('a segunda está só oferecida', d2?.status === 'offered', d2);
await limpar();
await ponto(o2, -8.91, 13.38);
s = await sinais();
check('oferecida, ainda não aceite: o ponto não avisa a conta de ninguém', s.length === 0, s);

console.log(`\n${ok} cenários certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
