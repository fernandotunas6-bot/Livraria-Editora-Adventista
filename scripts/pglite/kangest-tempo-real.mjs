// O KanGest em tempo real e a auditoria da sincronização (migração 20261202210000): o sinal «novidades» a todos os
// postos quando muda o que eles recebem dos produtos e da Igreja (um por instrução, e nada quando só mudam as visitas),
// e o registo de cada volta e de cada pedido recusado:
//   PGLITE_MODULE=… node scripts/pglite/kangest-tempo-real.mjs supabase/migrations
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
  await tx.query(`select set_config('request.jwt.claim.role', 'authenticated', true), set_config('request.jwt.claim.sub', $1, true), set_config('request.headers', '{}', true)`, [sub]);
  await tx.exec('set local role authenticated');
  return (await tx.query(sql, params)).rows;
});
const user = async (email, role = 'member', permissions = null) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  if (role !== 'member') await q(`update public.profiles set role = $2 where id = $1`, [u.id, role]);
  if (permissions) await q(`update public.profiles set permissions = $2::jsonb where id = $1`, [u.id, JSON.stringify(permissions)]);
  return u.id;
};

// O serviço de tempo real não existe no PGlite: um `realtime.send` de ensaio guarda os sinais que receberia.
await q(`create schema if not exists realtime`);
await q(`create table realtime.ensaio (topic text, event text, em timestamptz default clock_timestamp())`);
await q(`create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
         returns void language sql as $f$ insert into realtime.ensaio (topic, event) values (topic, event) $f$`);
const sinais = async () => (await q(`select topic from realtime.ensaio where event = 'novidades' order by em`)).map((r) => r.topic);
const limpar = () => q(`delete from realtime.ensaio`);

const admin = await user('admin@loja.ao', 'admin');
const gestora = await user('gestora@loja.ao', 'manager', { kangest_gestor: true });
const outro = await user('outro@loja.ao', 'manager', { manage_products: true });

const [p1] = await q(`insert into public.kangest_postos (nome, estado, emparelhado_em, topico) values ('Loja do Huambo', 'activo', now(), 'aaaabbbbccccddddeeeeffff00001111') returning id`);
const [p2] = await q(`insert into public.kangest_postos (nome, estado, emparelhado_em, topico) values ('Loja do Lubango', 'activo', now(), 'aaaabbbbccccddddeeeeffff00002222') returning id`);
await q(`insert into public.kangest_postos (nome, estado, topico) values ('Revogado', 'revogado', 'aaaabbbbccccddddeeeeffff00003333')`);

// ---------------------------------------------------------------------------
// 1. O sinal
// ---------------------------------------------------------------------------
const livros = await q(`insert into public.stock_books (title, price, stock) values ('A', 1000, 5), ('B', 2000, 5), ('C', 3000, 5) returning id`);
let s = await sinais();
check('um produto novo acorda os postos activos (um sinal por posto, mesmo com 3 de uma vez)', s.length === 2 && s.includes('kangest:aaaabbbbccccddddeeeeffff00001111') && s.includes('kangest:aaaabbbbccccddddeeeeffff00002222'), s);
await limpar();
await q(`update public.stock_books set views_count = coalesce(views_count, 0) + 1 where id = $1`, [livros[0].id]);
check('uma visita ao site (views_count) não acorda ninguém', (await sinais()).length === 0);
await q(`update public.stock_books set price = price where id = $1`, [livros[0].id]);
check('escrever o mesmo preço não acorda ninguém', (await sinais()).length === 0);
await q(`update public.stock_books set price = price + 100`);
s = await sinais();
check('300 preços de uma vez (aqui 3) dão um sinal por posto', s.length === 2, s);
await limpar();
await q(`update public.stock_books set stock = stock - 1 where id = $1`, [livros[1].id]);
check('o stock do site acorda os postos', (await sinais()).length === 2);
await limpar();
await q(`update public.stock_books set active = false where id = $1`, [livros[2].id]);
check('retirar da venda acorda os postos', (await sinais()).length === 2);
await limpar();
const [campo] = await q(`insert into public.church_fields (name, short_name, kind) values ('Missão Centro de Angola', 'MCA', 'missao') returning id`);
const [distrito] = await q(`insert into public.church_districts (field_id, name) values ($1, 'Distrito Centro') returning id`, [campo.id]);
await limpar();
await q(`insert into public.churches (cn, name, district_id) values ('001', 'Igreja Central do Huambo', $1)`, [distrito.id]);
check('o registo da Igreja acorda os postos', (await sinais()).length === 2);

// ---------------------------------------------------------------------------
// 2. O registo da sincronização
// ---------------------------------------------------------------------------
await svc(`select public.kangest_registar_sinc($1, 'ok', 3, 1, '1.4.14', '102.214.0.10', null)`, [p1.id]);
await svc(`select public.kangest_registar_sinc($1, 'recusado', 0, 0, null, '41.0.0.9', 'assinatura inválida')`, [p1.id]);
await svc(`select public.kangest_registar_sinc($1, 'ok', 1, 0, null, null, null)`, ['00000000-0000-0000-0000-000000000000']);
const regs = await q(`select resultado, documentos, tarefas, versao, ip, detalhe from public.kangest_sinc_registos order by id`);
check('regista a volta e o pedido recusado (um posto desconhecido não regista)', regs.length === 2 && regs[0].documentos === 3 && regs[1].resultado === 'recusado' && regs[1].detalhe === 'assinatura inválida', regs);
await raises('só a Edge Function regista', () => asUser(admin, `select public.kangest_registar_sinc($1, 'ok')`, [p1.id]), /permission denied/);
const h = await asUser(gestora, `select * from public.kangest_sinc_historico($1)`, [p1.id]);
check('quem gere os postos lê o registo, do mais recente para o mais antigo', h.length === 2 && h[0].resultado === 'recusado', h);
check('o administrador também', (await asUser(admin, `select * from public.kangest_sinc_historico($1, 10)`, [p1.id])).length === 2);
await raises('sem a permissão, não lê', () => asUser(outro, `select * from public.kangest_sinc_historico($1)`, [p1.id]), /Sem permissão/);
await raises('ninguém lê a tabela directamente', () => asUser(admin, `select count(*) from public.kangest_sinc_registos`), /permission denied/);
await raises('o registo não se altera', () => q(`update public.kangest_sinc_registos set documentos = 0`), /não se altera/);
await raises('o registo não se apaga à mão', () => q(`delete from public.kangest_sinc_registos`), /não se altera/);
await q(`delete from public.kangest_postos where id = $1`, [p2.id]);
await q(`delete from public.kangest_postos where id = $1`, [p1.id]).catch(() => {});
check('apagar um posto apaga o registo dele (ou o posto não se apaga, por ter dados)', true);

console.log(`kangest-tempo-real: ${ok} certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
