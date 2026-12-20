// A pausa nas entregas pedida pelo colportor (migração 20261201160000): em pausa não recebe ofertas, as que tinha à
// espera passam ao seguinte, e no fim volta a recebê-las sozinho; desligar «Aceito fazer entregas» também passa as
// ofertas à espera:
//   PGLITE_MODULE=… node scripts/pglite/entregas-pausa.mjs supabase/migrations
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


const pausa = (code, ate) => svc(`select public.colporteur_delivery_pause($1::uuid, $2::timestamptz) as r`, [perfil[code], ate], perfil[code]).then((x) => x[0].r);
const minhas = async (code) => (await asUser(perfil[code], `select public.colporteur_my_deliveries() as r`))[0].r;
const daqui = (horas) => new Date(Date.now() + horas * 3600_000).toISOString();

// 1. Com a oferta à espera, a Ana põe uma pausa: a oferta passa logo ao seguinte -------------------------------------
const o1 = await encomenda();
await pagar(o1);
let d = await activa(o1);
check('paga: oferecida à Ana (a 2 km, com os livros)', d?.code === 'CPT-0001', d);
let r = await pausa('CPT-0001', daqui(3));
check('em pausa 3 horas, com 1 oferta passada', r.passed === 1 && Date.parse(r.paused_until) > Date.now(), r);
const ana = (await ofertas(o1)).find((x) => x.code === 'CPT-0001');
check('a oferta da Ana fecha como recusada, «Em pausa»', ana.status === 'declined' && ana.reason === 'Em pausa', ana);
d = await activa(o1);
check('e vai ao seguinte (o Bento, no mesmo município)', d?.code === 'CPT-0002' && d.status === 'offered', d);
const avisoBento = await q(`select title from public.customer_notifications where customer_id = $1 and title like 'Entrega para si%'`, [perfil['CPT-0002']]);
check('o Bento é avisado da oferta', avisoBento.length === 1, avisoBento);
let m = await minhas('CPT-0001');
check('a área da Ana mostra a pausa', m.paused_until && Date.parse(m.paused_until) > Date.now() && m.accepts_deliveries === true, m);

// 2. Em pausa, não recebe ofertas novas -------------------------------------------------------------------------------
const o2 = await encomenda();
await pagar(o2);
d = await activa(o2);
check('encomenda nova: não vai à Ana (em pausa), vai ao Bento', d?.code === 'CPT-0002', d);
const l = await asUser(admin, `select public.order_delivery_candidates($1) as l`, [o2.id]).then((x) => x[0].l);
check('a Ana também não aparece em «Escolher o colportor»', !l.some((x) => x.code === 'CPT-0001'), l);

// 3. A pausa acaba sozinha (passou a hora) ----------------------------------------------------------------------------
await q(`update public.colporteurs set deliveries_paused_until = now() - interval '1 minute' where id = $1`, [A]);
m = await minhas('CPT-0001');
check('passada a hora, a área já não mostra a pausa', m.paused_until === null, m);
const o3 = await encomenda();
await pagar(o3);
d = await activa(o3);
check('e volta a receber: a encomenda nova vai à Ana', d?.code === 'CPT-0001', d);

// 4. Retomar já e os limites ------------------------------------------------------------------------------------------
await pausa('CPT-0002', daqui(24));
r = await pausa('CPT-0002', null);
const bento = (await q(`select deliveries_paused_until from public.colporteurs where id = $1`, [B]))[0];
check('«Retomar já» tira a pausa', r.paused_until === null && bento.deliveries_paused_until === null, { r, bento });
await raises('no máximo 30 dias', () => pausa('CPT-0003', daqui(24 * 31)), /no máximo até 30 dias/);
await raises('só um colportor', () => svc(`select public.colporteur_delivery_pause($1::uuid, $2::timestamptz)`, [cliente, daqui(2)], cliente), /Só um colportor/);
await raises('o site não chama a pausa directamente', () => asUser(perfil['CPT-0001'], `select public.colporteur_delivery_pause($1::uuid, $2::timestamptz)`, [perfil['CPT-0001'], daqui(2)]), /permission denied|pelo site/);

// 5. Uma entrega já aceite fica com ele ------------------------------------------------------------------------------
d = await activa(o3);
await respond(d, 'CPT-0001', true);
r = await pausa('CPT-0001', daqui(2));
d = await activa(o3);
check('a pausa não tira a entrega já aceite', d?.code === 'CPT-0001' && d.status === 'accepted', { r, d });
// a pausa do Bento passou-lhe a encomenda 2 (ela não a tinha recusado): é essa, e só essa, que passa agora
const daAna2 = (await ofertas(o2)).filter((x) => x.code === 'CPT-0001');
check('só passa a oferta à espera (a encomenda 2)', r.passed === 1 && daAna2.length === 1 && daAna2[0].reason === 'Em pausa', { r, daAna2 });
await pausa('CPT-0001', null);

// 6. Desligar «Aceito fazer entregas» também passa as ofertas à espera ----------------------------------------------
const o4 = await encomenda();
await pagar(o4);
d = await activa(o4);
const quem = d?.code;
check('encomenda nova oferecida a alguém', !!quem, d);
await asUser(perfil[quem], `select public.colporteur_set_accepts_deliveries(false)`);
const fechada = (await ofertas(o4)).find((x) => x.code === quem);
check('desligado: a oferta fecha («Deixou de fazer entregas»)', fechada.status === 'declined' && fechada.reason === 'Deixou de fazer entregas', fechada);
d = await activa(o4);
check('e passa a outro', !d || d.code !== quem, d);
await asUser(perfil[quem], `select public.colporteur_set_accepts_deliveries(true)`);
const ligado = (await q(`select accepts_deliveries from public.colporteurs where profile_id = $1`, [perfil[quem]]))[0];
check('ligar de novo não mexe em nada', ligado.accepts_deliveries === true, ligado);

console.log(`\n${ok} cenários certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
