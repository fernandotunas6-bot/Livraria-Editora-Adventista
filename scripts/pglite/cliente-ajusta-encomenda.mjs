// O cliente ajusta a sua encomenda (migração 20261202200000): o modo de pagamento, a morada na mesma província, o
// ponto no mapa e os telefones; as sugestões de troca (mesma categoria, à venda, com stock) e a troca com a diferença:
//   PGLITE_MODULE=… node scripts/pglite/cliente-ajusta-encomenda.mjs supabase/migrations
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
  await tx.query(`select set_config('request.jwt.claim.role', 'service_role', true), set_config('request.jwt.claim.sub', '', true), set_config('request.headers', '{}', true)`);
  await tx.exec('set local role service_role');
  return (await tx.query(sql, params)).rows;
});
const asUser = (sub, sql, params = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', $2, true), set_config('request.jwt.claim.sub', $1, true),
                         set_config('request.headers', '{}', true)`, [sub || '', sub ? 'authenticated' : 'anon']);
  await tx.exec(`set local role ${sub ? 'authenticated' : 'anon'}`);
  return (await tx.query(sql, params)).rows;
});
const user = async (email, role = 'member', permissions = null, name = null) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  if (role !== 'member') await q(`update public.profiles set role = $2 where id = $1`, [u.id, role]);
  if (permissions) await q(`update public.profiles set permissions = $2::jsonb where id = $1`, [u.id, JSON.stringify(permissions)]);
  if (name) await q(`update public.profiles set name = $2 where id = $1`, [u.id, name]);
  return u.id;
};

await user('admin@loja.ao', 'admin', null, 'Ana Admin');
const gestora = await user('gestora@loja.ao', 'manager', { manage_orders: true }, 'Gina Gestora');
const cliente = await user('cliente@exemplo.ao', 'member', null, 'Carlos Cliente');
const outro = await user('outro@exemplo.ao', 'member', null, 'Olga Outra');

await q(`insert into public.angola_provinces (id, name, slug) values ('bie', 'Bié', 'bie'), ('huambo', 'Huambo', 'huambo') on conflict do nothing`);
await q(`insert into public.angola_municipalities (id, name, province) values ('cuito', 'Cuito', 'bie'), ('andulo', 'Andulo', 'bie'), ('huambo-m', 'Huambo', 'huambo') on conflict do nothing`);
await q(`insert into public.payment_methods (name, code, type, enabled) values ('Pagamento na Entrega', 'entrega', 'offline', true), ('Transferência', 'transferencia', 'transfer', true), ('Antigo', 'antigo', 'offline', false)`);
await q(`insert into public.payment_methods (name, code, type, enabled, shipping_methods) values ('Só no balcão', 'balcao', 'offline', true, array['pickup'])`);

const livro = async (title, genre, price, stock, active = true) =>
  (await q(`insert into public.stock_books (title, genre, price, stock, active) values ($1, $2, $3, $4, $5) returning id`, [title, genre, price, stock, active]))[0].id;
const A = await livro('111 Dicas para Criar Filhos', 'Família', 7000, 10);
const B = await livro('O Lar Adventista', 'Família', 9000, 5);
const C = await livro('Mensagens aos Jovens', 'Família', 5000, 0);
const D = await livro('Ciência do Bom Viver', 'Saúde', 6000, 10);
const E = await livro('Livro retirado', 'Família', 6500, 10, false);

let seq = 0;
const encomenda = async (extra = {}) => {
  seq++;
  const method = extra.shipping_method || 'express';
  const order = {
    order_number: `ENC-C${seq}`, customer_email: 'cliente@exemplo.ao', customer_name: 'Carlos Cliente', customer_id: cliente,
    phone: '929329830', payment_method_code: 'entrega', payment_method_name: 'Pagamento na Entrega', delivery_status: 'received',
    status: 'pending', shipping_method: method, delivery_province_id: 'bie', delivery_province: 'Bié',
    delivery_municipality_id: 'cuito', delivery_municipality: 'Cuito', delivery_locality: 'Cidade do Cuito',
    delivery_street: 'Rua da mediateca', delivery_address_full: 'Rua da mediateca, Cidade do Cuito, Cuito, Bié', ...extra,
  };
  const [r] = await svc(`select public.place_order($1::jsonb, $2::jsonb, $3::jsonb) as o`,
    [JSON.stringify(order), JSON.stringify([{ book_id: A, quantity: 1 }]), JSON.stringify({ method, free_threshold: 1000000, cost: 1500, express_cost: 3000 })]);
  return r.o?.id ?? r.o;
};
const ajustar = (sub, id, dados) => asUser(sub, `select public.encomenda_cliente_ajustar($1, $2::jsonb) as r`, [id, JSON.stringify(dados)]);
const ordem = async (id) => (await q(`select * from public.orders where id = $1`, [id]))[0];
const stock = async (id) => Number((await q(`select stock from public.stock_books where id = $1`, [id]))[0].stock);

// ---------------------------------------------------------------------------
// 1. Ajustar o pagamento
// ---------------------------------------------------------------------------
const o1 = await encomenda();
await ajustar(cliente, o1, { payment_method_code: 'transferencia', nota: 'Prefiro pagar por transferência' });
let o = await ordem(o1);
check('o modo de pagamento muda', o.payment_method_code === 'transferencia' && o.payment_method_name === 'Transferência', o);
let ev = await q(`select tipo, actor_tipo, motivo, resumo from public.order_events where order_id = $1 and tipo = 'dados'`, [o1]);
check('fica no histórico em nome do cliente, com a nota', ev.some((e) => e.actor_tipo === 'cliente' && /Modo de pagamento/.test(e.resumo) && e.motivo === 'Prefiro pagar por transferência'), ev);
let av = await q(`select staff_id, body from public.staff_notifications where order_id = $1 and kind = 'order_changed'`, [o1]);
check('a equipa que trata a encomenda é avisada', av.length >= 1 && av.some((a) => a.staff_id === gestora) && /pagamento: Transferência/.test(av[0].body), av);
await raises('um modo desactivado, recusa', () => ajustar(cliente, o1, { payment_method_code: 'antigo' }), /não está disponível/);
await raises('um modo só para levantamentos, recusa', () => ajustar(cliente, o1, { payment_method_code: 'balcao' }), /não serve para este modo de entrega/);

// ---------------------------------------------------------------------------
// 2. Ajustar a entrega
// ---------------------------------------------------------------------------
await ajustar(cliente, o1, { delivery_municipality_id: 'andulo', delivery_street: 'Rua 4 de Fevereiro', delivery_reference: 'Ao lado da igreja' });
o = await ordem(o1);
check('o município da mesma província e a rua mudam, e a morada completa refaz-se',
  o.delivery_municipality === 'Andulo' && o.delivery_address_full === 'Rua 4 de Fevereiro, Cidade do Cuito, Andulo, Bié' && o.delivery_reference === 'Ao lado da igreja', o);
await raises('um município de outra província, recusa', () => ajustar(cliente, o1, { delivery_municipality_id: 'huambo-m' }), /mesma província/);
await raises('outra província, recusa', () => ajustar(cliente, o1, { delivery_province_id: 'huambo' }), /outra província/);
await raises('a rua vazia, recusa', () => ajustar(cliente, o1, { delivery_street: '   ' }), /rua/);
await ajustar(cliente, o1, { phone: '+244 923 111 222', delivery_relative_phone: '' });
o = await ordem(o1);
check('o telefone fica com 9 algarismos', o.phone === '923111222', o.phone);
await raises('um telefone inválido, recusa', () => ajustar(cliente, o1, { phone: '12345' }), /9 algarismos/);
await raises('um ponto fora de Angola, recusa', () => ajustar(cliente, o1, { delivery_gps_lat: 38.7, delivery_gps_lng: -9.1 }), /Angola/);
await ajustar(cliente, o1, { delivery_gps_lat: -12.38, delivery_gps_lng: 16.93 });
o = await ordem(o1);
check('o ponto no mapa fica', Math.abs(o.delivery_gps_lat - -12.38) < 1e-6 && Math.abs(o.delivery_gps_lng - 16.93) < 1e-6, o);
const r = await ajustar(cliente, o1, { phone: '923111222' });
check('sem mudanças, não escreve nada', Array.isArray(r[0].r.mudou) && r[0].r.mudou.length === 0, r[0].r);

await raises('outro cliente não mexe', () => ajustar(outro, o1, { delivery_reference: 'x' }), /não encontrada/);
await raises('sem conta, não mexe', () => ajustar(null, o1, { delivery_reference: 'x' }), /Entre na sua conta|permission denied/);
await q(`update public.orders set delivery_status = 'preparing' where id = $1`, [o1]);
await raises('a preparar, já não mexe', () => ajustar(cliente, o1, { delivery_reference: 'x' }), /a preparar/);
const o2 = await encomenda({ shipping_method: 'pickup', pickup_store: 'Livraria Adventista — Huambo' });
await raises('num levantamento não há morada', () => ajustar(cliente, o2, { delivery_street: 'Rua 1' }), /levantamento/);

// ---------------------------------------------------------------------------
// 3. As sugestões de troca
// ---------------------------------------------------------------------------
const o3 = await encomenda();
const sug = await asUser(cliente, `select * from public.encomenda_sugestoes_troca($1, $2)`, [o3, A]);
const ids = sug.map((s) => s.id);
check('sugere da mesma categoria, à venda e com stock', ids.includes(B) && !ids.includes(C) && !ids.includes(D) && !ids.includes(E) && !ids.includes(A), sug.map((s) => s.title));
check('com a diferença do preço', Number(sug.find((s) => s.id === B)?.diferenca) === 2000, sug);
await raises('as sugestões de outro cliente, não', () => asUser(outro, `select * from public.encomenda_sugestoes_troca($1, $2)`, [o3, A]), /não encontrada/);
check('a equipa também as vê', (await asUser(gestora, `select * from public.encomenda_sugestoes_troca($1, $2)`, [o3, A])).length === sug.length);

// ---------------------------------------------------------------------------
// 4. A troca
// ---------------------------------------------------------------------------
const antesA = await stock(A);
const antesB = await stock(B);
const antes = await ordem(o3);
await raises('outra categoria, recusa', () => asUser(cliente, `select public.encomenda_cliente_trocar($1, $2, $3)`, [o3, A, D]), /mesma categoria/);
await raises('sem stock, recusa', () => asUser(cliente, `select public.encomenda_cliente_trocar($1, $2, $3)`, [o3, A, C]), /que chegue/);
const [t] = await asUser(cliente, `select public.encomenda_cliente_trocar($1, $2, $3) as r`, [o3, A, B]);
o = await ordem(o3);
check('o total sobe a diferença (paga-se na entrega)', Number(o.total) === Number(antes.total) + 2000 && Number(t.r.diferenca) === 2000, { antes: antes.total, depois: o.total, t: t.r });
check('o livro novo entra no lugar do antigo, com a nota da troca', o.items[0].book_id === B && o.items[0].troca_de === '111 Dicas para Criar Filhos' && Number(o.items[0].price) === 9000, o.items);
check('o stock acerta-se dos dois lados', (await stock(A)) === antesA + 1 && (await stock(B)) === antesB - 1);
ev = await q(`select tipo, actor_tipo, motivo, resumo from public.order_events where order_id = $1 and tipo = 'artigos'`, [o3]);
check('a troca fica no histórico, em nome do cliente', ev.some((e) => e.actor_tipo === 'cliente' && /Troca pedida pelo cliente/.test(e.motivo) && /total/.test(e.resumo)), ev);
av = await q(`select body from public.staff_notifications where order_id = $1 and kind = 'order_changed'`, [o3]);
check('a equipa é avisada da troca', av.some((a) => /Trocou «111 Dicas para Criar Filhos» por «O Lar Adventista»/.test(a.body)), av);

const o4 = await encomenda();
// um pagamento registado e confirmado (o pagamento da encomenda resulta dos pagamentos registados)
await db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', 'service_role', true), set_config('request.jwt.claim.sub', '', true),
                         set_config('request.headers', $1, true)`, [JSON.stringify({ 'x-actor-id': gestora })]);
  await tx.exec('set local role service_role');
  await tx.query(`select public.order_payment_record($1, 3000)`, [o4]);
});
await raises('com pagamento registado, a troca é com a loja', () => asUser(cliente, `select public.encomenda_cliente_trocar($1, $2, $3)`, [o4, A, B]), /pagamento/);
await raises('com pagamento registado, o modo de pagamento também', () => ajustar(cliente, o4, { payment_method_code: 'transferencia' }), /pagamento/);
await ajustar(cliente, o4, { delivery_reference: 'Portão azul' });
check('com pagamento registado, a morada ainda muda', (await ordem(o4)).delivery_reference === 'Portão azul');

const o5 = await encomenda();
await q(`insert into public.kangest_fila (order_id, accao, estado, resultado) values ($1, 'ne', 'feito', '{"numero":"NE 2026/9"}')`, [o5]);
await raises('com a NE emitida, a troca é com a loja', () => asUser(cliente, `select public.encomenda_cliente_trocar($1, $2, $3)`, [o5, A, B]), /já registou/);

console.log(`cliente-ajusta-encomenda: ${ok} certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
