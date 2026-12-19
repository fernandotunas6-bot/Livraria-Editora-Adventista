// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Conversas da colportagem completas (migração 20261219120000): responder a uma mensagem, fotografias da câmara ou da
// galeria (no balde privado), «visto» (✓✓), «Mensagens novas» e procurar:
//   PGLITE_MODULE=… node scripts/pglite/colportagem-conversas.mjs supabase/migrations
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
const as = (sub, sql, params = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', 'authenticated', true), set_config('request.jwt.claim.sub', $1, true),
                         set_config('request.headers', '{}', true)`, [sub]);
  await tx.exec('set local role authenticated');
  return (await tx.query(sql, params)).rows;
});
const one = async (sub, sql, params = []) => Object.values((await as(sub, sql, params))[0])[0];
const user = async (email, role = 'member', permissions = null, name = null) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  if (role !== 'member') await q(`update public.profiles set role = $2 where id = $1`, [u.id, role]);
  if (permissions) await q(`update public.profiles set permissions = $2::jsonb where id = $1`, [u.id, JSON.stringify(permissions)]);
  if (name) await q(`update public.profiles set name = $2 where id = $1`, [u.id, name]);
  return u.id;
};

await q(`create schema if not exists realtime`);
await q(`create table if not exists realtime.ensaio (topic text, event text, payload jsonb)`);
await q(`create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
         returns void language sql as $f$ insert into realtime.ensaio (topic, event, payload) values (topic, event, payload) $f$`);

const livraria = await user('colportagem@loja.ao', 'manager', { manage_colporteurs: true }, 'Lúcia Livraria');
const cliente = await user('cliente@exemplo.ao');
const contas = {};
for (const n of ['ana', 'bento', 'clara']) contas[n] = await user(`${n}@colportor.ao`);

await q(`insert into public.angola_provinces (id, name, slug) values ('huambo', 'Huambo', 'huambo') on conflict do nothing`);
const [mC] = await q(`insert into public.church_fields (name, kind) values ('Missão Centro', 'missao') returning id`);
const [dC] = await q(`insert into public.church_districts (field_id, name, province_id) values ($1, 'Distrito Central', 'huambo') returning id`, [mC.id]);
const [ig] = await q(`insert into public.churches (cn, name, district_id) values ('001', 'Igreja Central', $1) returning id`, [dC.id]);
let tel = 0;
const colportor = async (code, nome, conta) => {
  tel++;
  const [c] = await q(`insert into public.colporteurs (code, full_name, phone, status, profile_id, church_id, start_date)
    values ($1, $2, $3, 'activo', $4, $5, '2026-02-01') returning id`, [code, nome, `92320000${tel}`, conta, ig.id]);
  return c.id;
};
const A = await colportor('CPT-0001', 'Ana', contas.ana);
const B = await colportor('CPT-0002', 'Bento', contas.bento);
await colportor('CPT-0003', 'Clara', contas.clara);

const convD = await one(contas.ana, `select public.colportagem_conversa_directa($1)`, [B]);
const convEq = await one(contas.ana, `select public.colportagem_conversa_equipa()`);

// ---------------------------------------------------------------------------
// 1. «Visto» e «Mensagens novas»
// ---------------------------------------------------------------------------
const m1 = await one(contas.ana, `select public.colportagem_enviar($1, 'Bento, já depositei o dinheiro.')`, [convD]);
let daAna = await one(contas.ana, `select public.colportagem_mensagens_ler($1)`, [convD]);
check('a minha mensagem fica com ✓ (ninguém a leu)', daAna[0].minha === true && Number(daAna[0].vistas) === 0 && daAna[0].nova === false, daAna);
await q(`delete from realtime.ensaio`);
const doBento = await one(contas.bento, `select public.colportagem_mensagens_ler($1)`, [convD]);
check('para o Bento a mensagem é nova e não traz «vistas»', doBento[0].nova === true && doBento[0].vistas === null && doBento[0].minha === false, doBento);
const sinal = await q(`select topic, payload from realtime.ensaio where event = 'colportagem'`);
check('ler avisa quem escreveu (o sinal do ✓✓)', sinal.some((s) => s.topic === `conta:${contas.ana}` && s.payload?.visto === true), sinal);
daAna = await one(contas.ana, `select public.colportagem_mensagens_ler($1)`, [convD]);
check('depois de o Bento ler, ✓✓', Number(daAna[0].vistas) === 1, daAna);
await q(`delete from realtime.ensaio`);
const outraVez = await one(contas.bento, `select public.colportagem_mensagens_ler($1)`, [convD]);
check('na segunda leitura já não é nova, e não há sinal outra vez', outraVez[0].nova === false
  && (await q(`select 1 from realtime.ensaio where topic = $1`, [`conta:${contas.ana}`])).length === 0, outraVez);

// ---------------------------------------------------------------------------
// 2. Responder a uma mensagem
// ---------------------------------------------------------------------------
const m2 = await one(contas.bento, `select public.colportagem_enviar($1, 'Obrigado! Recebi.', $2)`, [convD, m1]);
daAna = await one(contas.ana, `select public.colportagem_mensagens_ler($1)`, [convD]);
const resposta = daAna.find((m) => m.id === Number(m2));
check('a resposta traz a citação da mensagem', resposta?.responde?.id === Number(m1) && resposta.responde.autor_nome === 'Ana'
  && resposta.responde.corpo === 'Bento, já depositei o dinheiro.', resposta);
const outra = await one(contas.ana, `select public.colportagem_enviar($1, 'Para a equipa.')`, [convEq]);
await raises('não se responde a uma mensagem de outra conversa', () => as(contas.bento, `select public.colportagem_enviar($1, 'x', $2)`, [convD, outra]), /não é desta conversa/);

// ---------------------------------------------------------------------------
// 3. Fotografias
// ---------------------------------------------------------------------------
const foto = `conversas/${convD}/${contas.ana}/foto-talao.jpg`;
await raises('a fotografia tem de estar carregada antes', () => as(contas.ana, `select public.colportagem_enviar($1, '', null, $2::jsonb)`,
  [convD, JSON.stringify({ caminho: foto })]), /não chegou/);
await as(contas.ana, `insert into storage.objects (bucket_id, name) values ('colportagem', $1)`, [foto]);
await raises('não se carrega na pasta de outra pessoa', () => as(contas.ana, `insert into storage.objects (bucket_id, name) values ('colportagem', $1)`,
  [`conversas/${convD}/${contas.bento}/x.jpg`]));
await raises('nem numa conversa que não é minha', () => as(contas.clara, `insert into storage.objects (bucket_id, name) values ('colportagem', $1)`,
  [`conversas/${convD}/${contas.clara}/x.jpg`]));
await raises('nem numa pasta que não é uma conversa', () => as(contas.ana, `insert into storage.objects (bucket_id, name) values ('colportagem', $1)`,
  [`conversas/nao-e-uuid/${contas.ana}/x.jpg`]));
const mFoto = await one(contas.ana, `select public.colportagem_enviar($1, '', null, $2::jsonb)`,
  [convD, JSON.stringify({ caminho: foto, largura: 1200, altura: 1600, outra: 'ignorada' })]);
const [guardada] = await q(`select corpo, anexo from public.colportagem_mensagens where id = $1`, [mFoto]);
check('uma mensagem só com a fotografia (e só com o que interessa do anexo)', guardada.corpo === ''
  && guardada.anexo.caminho === foto && guardada.anexo.largura === 1200 && guardada.anexo.altura === 1600 && !('outra' in guardada.anexo), guardada);
await raises('a fotografia de outra pessoa não se envia como minha', () => as(contas.bento, `select public.colportagem_enviar($1, 'olhe', null, $2::jsonb)`,
  [convD, JSON.stringify({ caminho: foto })]), /não é desta conversa/);
await raises('nem a de outra conversa', () => as(contas.ana, `select public.colportagem_enviar($1, 'x', null, $2::jsonb)`,
  [convEq, JSON.stringify({ caminho: foto })]), /não é desta conversa/);
check('o Bento vê a fotografia; a Clara e um cliente não',
  (await as(contas.bento, `select name from storage.objects where bucket_id = 'colportagem' and name like 'conversas/%'`)).length === 1
  && (await as(contas.clara, `select name from storage.objects where bucket_id = 'colportagem' and name like 'conversas/%'`)).length === 0
  && (await as(cliente, `select name from storage.objects where bucket_id = 'colportagem'`)).length === 0);
const avisoFoto = await q(`select body from public.customer_notifications where customer_id = $1 and href like '%' || $2 order by id desc limit 1`, [contas.bento, convD]);
check('o aviso diz que chegou uma fotografia', avisoFoto[0]?.body === 'Enviou uma fotografia.', avisoFoto);
const lista = await one(contas.bento, `select public.colportagem_conversas_minhas()`);
check('na lista, a última mensagem diz «Fotografia»', lista[0].ultima.corpo === 'Fotografia' && lista[0].ultima.anexo === true && lista[0].ultima.minha === false, lista[0]);
const lidas = await one(contas.bento, `select public.colportagem_mensagens_ler($1)`, [convD]);
check('ler traz a fotografia com as medidas', lidas.at(-1).anexo?.caminho === foto && lidas.at(-1).anexo.largura === 1200, lidas.at(-1));
await raises('a Clara não apaga a fotografia', async () => {
  const r = await as(contas.clara, `delete from storage.objects where name = $1 returning name`, [foto]);
  if (!r.length) throw new Error('nada apagado');
});
await raises('mensagem vazia sem fotografia', () => as(contas.ana, `select public.colportagem_enviar($1, '   ')`, [convD]), /Escreva/);
await raises('ninguém grava uma mensagem sem texto nem fotografia directamente', () => q(
  `insert into public.colportagem_mensagens (conversa_id, autor_nome, autor_lado, corpo) values ($1, 'x', 'colportor', '')`, [convD]));

// ---------------------------------------------------------------------------
// 4. Procurar
// ---------------------------------------------------------------------------
const achadas = await one(contas.bento, `select public.colportagem_procurar('depositei')`);
check('procura nas minhas conversas', achadas.length === 1 && achadas[0].conversa_id === convD && achadas[0].autor_nome === 'Ana', achadas);
check('sem distinguir maiúsculas', (await one(contas.bento, `select public.colportagem_procurar('OBRIGADO')`)).length === 1);
check('a Clara não encontra o que é dos outros', (await one(contas.clara, `select public.colportagem_procurar('depositei')`)).length === 0);
check('a livraria encontra o que está com a equipa, não as conversas directas',
  (await one(livraria, `select public.colportagem_procurar('equipa')`)).length === 1
  && (await one(livraria, `select public.colportagem_procurar('depositei')`)).length === 0);
check('% e _ procuram-se à letra', (await one(contas.bento, `select public.colportagem_procurar('%%')`)).length === 0);
check('só numa conversa', (await one(contas.ana, `select public.colportagem_procurar('para', $1)`, [convEq])).length === 1
  && (await one(contas.ana, `select public.colportagem_procurar('para', $1)`, [convD])).length === 0);
await raises('pelo menos 2 letras', () => as(contas.bento, `select public.colportagem_procurar('a')`), /2 letras/);
await raises('um cliente não procura', () => as(cliente, `select public.colportagem_procurar('depositei')`), /Só para colportores/);

// ---------------------------------------------------------------------------
// 5. A equipa: o «visto» chega ao painel
// ---------------------------------------------------------------------------
await as(livraria, `select public.colportagem_mensagens_ler($1)`, [convEq]);
await as(livraria, `select public.colportagem_enviar($1, 'Recebido, Ana.')`, [convEq]);
await q(`delete from realtime.ensaio`);
await as(contas.ana, `select public.colportagem_mensagens_ler($1)`, [convEq]);
check('quando o colportor lê a resposta da equipa, o painel fica a saber',
  (await q(`select 1 from realtime.ensaio where topic = 'painel' and payload ->> 'visto' = 'true'`)).length === 1);
const daEquipa = await one(livraria, `select public.colportagem_mensagens_ler($1)`, [convEq]);
check('e a resposta da equipa fica com ✓✓', Number(daEquipa.at(-1).vistas) === 1, daEquipa.at(-1));

console.log(`colportagem-conversas: ${ok} certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
