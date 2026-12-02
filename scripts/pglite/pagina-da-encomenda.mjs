// A página da encomenda (migração 20261202190000): o histórico com quem mexeu e porquê, passar para outra loja e para
// outra equipa (com motivo), anotar, a linha do tempo e os avisos da equipa escolhida:
//   PGLITE_MODULE=… node scripts/pglite/pagina-da-encomenda.mjs supabase/migrations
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
const user = async (email, role = 'member', permissions = null, name = null) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  if (role !== 'member') await q(`update public.profiles set role = $2 where id = $1`, [u.id, role]);
  if (permissions) await q(`update public.profiles set permissions = $2::jsonb where id = $1`, [u.id, JSON.stringify(permissions)]);
  if (name) await q(`update public.profiles set name = $2 where id = $1`, [u.id, name]);
  return u.id;
};

const admin = await user('admin@loja.ao', 'admin', null, 'Ana Admin');
const gestora = await user('gestora@loja.ao', 'manager', { manage_orders: true }, 'Gina Gestora');
const semPermissao = await user('outro@loja.ao', 'manager', { manage_products: true }, 'Óscar Outro');
const cliente = await user('cliente@exemplo.ao', 'member', null, 'Carlos Cliente');

// as lojas que as migrações já trazem (ou criadas, se uma migração as deixar de trazer)
const lojaChamada = async (nome, provincia) => {
  const [l] = await q(`select id from public.physical_stores where name = $1`, [nome]);
  if (l) {
    await q(`update public.physical_stores set active = true where id = $1`, [l.id]);
    return l;
  }
  return (await q(`insert into public.physical_stores (name, province, address, active) values ($1, $2, $2, true) returning id`, [nome, provincia]))[0];
};
const bie = await lojaChamada('Livraria Adventista — Bié', 'Bié');
const huambo = await lojaChamada('Livraria Adventista — Huambo', 'Huambo');
const [equipa] = await q(`insert into public.staff_teams (name, duties, active) values ('Entregas Huambo', array['delivery'], true) returning id`);
await q(`insert into public.staff_team_members (team_id, profile_id, is_lead) values ($1, $2, true)`, [equipa.id, gestora]);

await q(`insert into public.payment_methods (name, code, type, enabled) values ('Pagamento na Entrega', 'entrega', 'offline', true)`);
const [livro] = await q(`insert into public.stock_books (title, price, stock) values ('111 Dicas', 7000, 50) returning id`);

let seq = 0;
const encomenda = async (extra = {}) => {
  seq++;
  const method = extra.shipping_method || 'express';
  const order = {
    order_number: `ENC-P${seq}`, customer_email: 'cliente@exemplo.ao', customer_name: 'Carlos Cliente', customer_id: cliente,
    phone: '929329830', payment_method_code: 'entrega', payment_method_name: 'Pagamento na Entrega', delivery_status: 'received',
    status: 'pending', shipping_method: method, delivery_province: 'Bié', delivery_municipality: 'Cuito', delivery_locality: 'Cidade do Cuito',
    delivery_street: 'Rua da mediateca', delivery_address_full: 'Rua da mediateca, Cuito, Bié', ...extra,
  };
  const [r] = await svc(`select public.place_order($1::jsonb, $2::jsonb, $3::jsonb) as o`,
    [JSON.stringify(order), JSON.stringify([{ book_id: livro.id, quantity: 1 }]), JSON.stringify({ method, free_threshold: 20000, cost: 1500, express_cost: 3000 })]);
  const id = r.o?.id ?? r.o;
  await q(`update public.orders set store_id = $2 where id = $1`, [id, bie.id]);
  return id;
};
const eventos = async (id) => q(`select tipo, resumo, motivo, actor_tipo, actor_nome from public.order_events where order_id = $1 order by id`, [id]);

// ---------------------------------------------------------------------------
// 1. Criar fica no histórico
// ---------------------------------------------------------------------------
const o1 = await encomenda();
let ev = await eventos(o1);
check('criar escreve «criada» em nome do cliente', ev[0]?.tipo === 'criada' && ev[0]?.actor_tipo === 'cliente' && /criada no site/.test(ev[0]?.resumo), ev);

// ---------------------------------------------------------------------------
// 2. Passar para outra loja
// ---------------------------------------------------------------------------
await raises('sem motivo, recusa', () => asUser(admin, `select public.encomenda_passar_loja($1, $2, '  ')`, [o1, huambo.id]), /motivo/);
await raises('sem a permissão das encomendas, recusa', () => asUser(semPermissao, `select public.encomenda_passar_loja($1, $2, 'teste')`, [o1, huambo.id]), /Sem permissão/);
await raises('a mesma loja, recusa', () => asUser(admin, `select public.encomenda_passar_loja($1, $2, 'teste')`, [o1, bie.id]), /já é desta loja/);
await asUser(admin, `select public.encomenda_passar_loja($1, $2, 'O Bié ainda não tem KanGest')`, [o1, huambo.id]);
let [o] = await q(`select store_id from public.orders where id = $1`, [o1]);
check('a loja muda', o.store_id === huambo.id, o);
ev = await eventos(o1);
const loja = ev.find((e) => e.tipo === 'loja');
check('o histórico diz de onde, para onde, quem e porquê',
  loja && /Bié → Livraria Adventista — Huambo/.test(loja.resumo) && loja.motivo === 'O Bié ainda não tem KanGest' && loja.actor_nome === 'Ana Admin' && loja.actor_tipo === 'equipa', ev);
const avisosLoja = await q(`select staff_id, title, body from public.staff_notifications where order_id = $1 and kind = 'order_store'`, [o1]);
check('quem gere encomendas é avisado (e não quem mudou)', avisosLoja.length === 1 && avisosLoja[0].staff_id === gestora && /Motivo: O Bié/.test(avisosLoja[0].body), avisosLoja);

// a NE já emitida no KanGest da loja de agora bloqueia
const o2 = await encomenda();
await q(`insert into public.kangest_fila (order_id, accao, estado, resultado) values ($1, 'ne', 'feito', '{"numero": "NE 2026/7"}')`, [o2]);
await raises('com a NE emitida, recusa', () => asUser(admin, `select public.encomenda_passar_loja($1, $2, 'teste')`, [o2, huambo.id]), /NE 2026\/7.*anule-a/);
await q(`insert into public.kangest_fila (order_id, accao, estado) values ($1, 'anular', 'feito')`, [o2]);
await asUser(admin, `select public.encomenda_passar_loja($1, $2, 'NE anulada no Bié')`, [o2, huambo.id]);
check('com a NE anulada, passa', (await q(`select store_id from public.orders where id = $1`, [o2]))[0].store_id === huambo.id);

// já saiu
const o3 = await encomenda();
await q(`update public.orders set delivery_status = 'shipped' where id = $1`, [o3]);
await raises('depois de sair, recusa', () => asUser(admin, `select public.encomenda_passar_loja($1, $2, 'teste')`, [o3, huambo.id]), /já saiu/);

// levantamento: só com o cliente avisado, e a loja de levantamento acompanha
const o4 = await encomenda({ shipping_method: 'pickup', pickup_store: 'Livraria Adventista — Bié' });
await raises('levantamento sem avisar o cliente, recusa', () => asUser(admin, `select public.encomenda_passar_loja($1, $2, 'teste')`, [o4, huambo.id]), /avisou/);
await asUser(admin, `select public.encomenda_passar_loja($1, $2, 'Cliente prefere o Huambo', true)`, [o4, huambo.id]);
[o] = await q(`select store_id, pickup_store from public.orders where id = $1`, [o4]);
check('levantamento: muda a loja e a loja de levantamento', o.store_id === huambo.id && o.pickup_store === 'Livraria Adventista — Huambo', o);

// ---------------------------------------------------------------------------
// 3. Passar para outra equipa, e os avisos seguintes vão para ela
// ---------------------------------------------------------------------------
await raises('equipa sem motivo, recusa', () => asUser(admin, `select public.encomenda_passar_equipa($1, $2, '')`, [o1, equipa.id]), /motivo/);
await asUser(admin, `select public.encomenda_passar_equipa($1, $2, 'A equipa de entregas do Huambo trata')`, [o1, equipa.id]);
[o] = await q(`select team_id from public.orders where id = $1`, [o1]);
check('a equipa fica na encomenda', o.team_id === equipa.id, o);
ev = await eventos(o1);
check('o histórico regista a equipa com o motivo', ev.some((e) => e.tipo === 'equipa' && /Entregas Huambo/.test(e.resumo) && /equipa de entregas/.test(e.motivo)), ev);
const avisosEquipa = await q(`select staff_id from public.staff_notifications where order_id = $1 and kind = 'order_team'`, [o1]);
check('os membros da equipa são avisados', avisosEquipa.length === 1 && avisosEquipa[0].staff_id === gestora, avisosEquipa);
const rec = await svc(`select profile_id, is_lead from public.ops_recipients_da_encomenda($1, 'new_order', null, false)`, [o1]);
check('os avisos da encomenda vão para a equipa escolhida', rec.length === 1 && rec[0].profile_id === gestora, rec);
const recOutra = await svc(`select profile_id from public.ops_recipients_da_encomenda($1, 'new_order', null, false)`, [o3]);
check('sem equipa escolhida, os de sempre (quem gere encomendas)', recOutra.some((r) => r.profile_id === admin), recOutra);
await asUser(admin, `select public.encomenda_passar_equipa($1, null, 'Volta ao normal')`, [o1]);
check('sem equipa, volta às automáticas', (await q(`select team_id from public.orders where id = $1`, [o1]))[0].team_id === null);

// ---------------------------------------------------------------------------
// 4. Assumir, mudar a entrega, anotar: tudo com o nome de quem fez
// ---------------------------------------------------------------------------
await asUser(gestora, `select public.order_acknowledge($1)`, [o1]);
// a equipa muda o estado (as colunas que o painel pode mudar directamente: grant update (status, …))
await asUser(gestora, `update public.orders set status = 'confirmed' where id = $1`, [o1]);
await asUser(admin, `select public.encomenda_anotar($1, 'O cliente ligou: entregar depois das 14h')`, [o1]);
ev = await eventos(o1);
check('assumir fica com o nome', ev.some((e) => e.tipo === 'assumida' && /Assumida por Gina Gestora/.test(e.resumo)), ev);
check('o estado fica com o nome', ev.some((e) => /Estado: Pendente → Confirmada/.test(e.resumo) && e.actor_nome === 'Gina Gestora'), ev);
check('a nota fica', ev.some((e) => e.tipo === 'nota' && /depois das 14h/.test(e.resumo) && e.actor_nome === 'Ana Admin'), ev);
await raises('anotar sem permissão, recusa', () => asUser(semPermissao, `select public.encomenda_anotar($1, 'x')`, [o1]), /Sem permissão/);

// o cliente muda a morada (pelo servidor, em nome dele)
await svc(`update public.orders set delivery_reference = 'Ao lado da mediateca' where id = $1`, [o1], cliente);
ev = await eventos(o1);
check('a mudança feita em nome do cliente fica como do cliente', ev.some((e) => e.tipo === 'dados' && e.actor_tipo === 'cliente' && /Morada de entrega/.test(e.resumo)), ev);

// ---------------------------------------------------------------------------
// 5. A linha do tempo da página
// ---------------------------------------------------------------------------
await raises('sem permissão, não lê o histórico', () => asUser(semPermissao, `select * from public.encomenda_historico($1)`, [o1]), /Sem permissão/);
const linhas = await asUser(admin, `select * from public.encomenda_historico($1)`, [o1]);
check('a linha do tempo junta o histórico e os avisos', linhas.some((l) => l.tipo === 'loja') && linhas.some((l) => l.tipo === 'nota') && linhas.some((l) => l.origem === 'avisos'), linhas.map((l) => l.tipo));
const aviso = linhas.find((l) => l.origem === 'avisos' && /passou para a equipa/.test(l.resumo));
check('os avisos dizem quem ainda não viu', aviso && /Gina Gestora \(por ver\)/.test(aviso.resumo), aviso);
check('a linha do tempo vem da mais recente para a mais antiga', linhas.every((l, i) => i === 0 || new Date(linhas[i - 1].at) >= new Date(l.at)));
await q(`update public.staff_notifications set read_at = now() where order_id = $1 and kind = 'order_team'`, [o1]);
const depois = await asUser(admin, `select * from public.encomenda_historico($1)`, [o1]);
check('lido, passa a «visto»', depois.some((l) => l.origem === 'avisos' && /Gina Gestora \(visto\)/.test(l.resumo)), depois.filter((l) => l.origem === 'avisos'));

// ---------------------------------------------------------------------------
// 6. O histórico só acrescenta, e ninguém o lê directamente
// ---------------------------------------------------------------------------
await raises('o histórico não se altera', () => q(`update public.order_events set resumo = 'x' where order_id = $1`, [o1]), /não se altera/);
await raises('o histórico não se apaga à mão', () => q(`delete from public.order_events where order_id = $1`, [o1]), /não se altera/);
await raises('a equipa não lê a tabela directamente', () => asUser(admin, `select count(*) from public.order_events`), /permission denied/);
await q(`delete from public.orders where id = $1`, [o3]);
check('apagar uma encomenda apaga o histórico dela', (await q(`select count(*)::int as n from public.order_events where order_id = $1`, [o3]))[0].n === 0);

console.log(`pagina-da-encomenda: ${ok} certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
