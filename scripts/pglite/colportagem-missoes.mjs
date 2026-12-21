// Colportagem: as missões confirmam os relatórios, as horas contadas no telemóvel e as fotografias do relatório em
// papel (migração 20261202230000):
//   PGLITE_MODULE=… node scripts/pglite/colportagem-missoes.mjs supabase/migrations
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
const asUser = (sub, sql, params = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', 'authenticated', true), set_config('request.jwt.claim.sub', $1, true),
                         set_config('request.headers', '{}', true)`, [sub]);
  await tx.exec('set local role authenticated');
  return (await tx.query(sql, params)).rows;
});
const user = async (email, role = 'member', permissions = null) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  if (role !== 'member') await q(`update public.profiles set role = $2 where id = $1`, [u.id, role]);
  if (permissions) await q(`update public.profiles set permissions = $2::jsonb where id = $1`, [u.id, JSON.stringify(permissions)]);
  return u.id;
};

// A semana passada (segunda-feira), em texto. Conta-se a partir de há dois dias: as sessões de trabalho do cenário
// caem na segunda e na terça da semana seguinte (até às 15h UTC), e a base recusa uma sessão que ainda não começou.
// A partir de hoje, numa segunda-feira (ou na terça de manhã) a de terça ficava no futuro e o cenário falhava.
const hoje = new Date(Date.now() - 2 * 86400000);
const seg = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate() - ((hoje.getUTCDay() + 6) % 7) - 7));
const SEMANA = seg.toISOString().slice(0, 10);
const diaDaSemana = (n, h) => new Date(seg.getTime() + n * 86400000 + h * 3600000).toISOString();

const admin = await user('admin@loja.ao', 'admin');
const livraria = await user('colportagem@loja.ao', 'manager', { manage_colporteurs: true });
const centro = await user('director.centro@missao.ao', 'manager', { colportagem_missao: true });
const sul = await user('director.sul@missao.ao', 'manager', { colportagem_missao: true });
const semMissao = await user('semmissao@missao.ao', 'manager', { colportagem_missao: true });
const cliente = await user('cliente@exemplo.ao');
const contaA = await user('ana@colportor.ao');
const contaB = await user('bento@colportor.ao');

await q(`insert into public.angola_provinces (id, name, slug) values ('huambo', 'Huambo', 'huambo'), ('huila', 'Huíla', 'huila') on conflict do nothing`);
const [mCentro] = await q(`insert into public.church_fields (name, kind) values ('Missão Centro', 'missao') returning id`);
const [mSul] = await q(`insert into public.church_fields (name, kind) values ('Missão Sul', 'missao') returning id`);
const [dCentro] = await q(`insert into public.church_districts (field_id, name, province_id) values ($1, 'Distrito Central', 'huambo') returning id`, [mCentro.id]);
await q(`insert into public.church_districts (field_id, name, province_id) values ($1, 'Distrito Lubango', 'huila')`, [mSul.id]);
const [igreja] = await q(`insert into public.churches (cn, name, district_id) values ('001', 'Igreja Central do Huambo', $1) returning id`, [dCentro.id]);

const colportor = async (code, nome, conta, extra) => {
  const [c] = await q(`insert into public.colporteurs (code, full_name, phone, status, profile_id, church_id, church_other, province_id, start_date)
    values ($1, $2, $7, 'activo', $3, $4, $5, $6, '2026-02-01') returning id`,
  [code, nome, conta, extra.church ?? null, extra.other ?? '', extra.province ?? null, `92300000${code.slice(-1)}`]);
  return c.id;
};
const A = await colportor('CPT-0001', 'Ana Colportora', contaA, { church: igreja.id });
// sem igreja registada: a missão vem da província (Huíla → Missão Sul)
const B = await colportor('CPT-0002', 'Bento Colportor', contaB, { other: 'Igreja do Bairro', province: 'huila' });

// ---------------------------------------------------------------------------
// 1. A missão de cada colportor e a equipa da missão
// ---------------------------------------------------------------------------
const [mA] = await q(`select private.missao_do_colportor($1) as m`, [A]);
const [mB] = await q(`select private.missao_do_colportor($1) as m`, [B]);
check('a missão vem da igreja (Ana → Centro) ou da província (Bento → Sul)', mA.m === mCentro.id && mB.m === mSul.id, [mA, mB]);

await raises('só quem gere a colportagem define a equipa da missão', () => asUser(centro, `select public.colportagem_missao_definir($1, $2)`, [mCentro.id, centro]), /permiss/i);
await raises('um cliente não responde por uma missão', () => asUser(livraria, `select public.colportagem_missao_definir($1, $2)`, [mCentro.id, cliente]), /conta da equipa/);
await asUser(livraria, `select public.colportagem_missao_definir($1, $2, 'director')`, [mCentro.id, centro]);
await asUser(livraria, `select public.colportagem_missao_definir($1, $2, 'secretario')`, [mSul.id, sul]);
const painel = (await asUser(livraria, `select public.colportagem_missoes_painel() as p`))[0].p;
check('o painel das missões traz a equipa com nomes e os gestores que podem entrar',
  painel.equipa.length === 2 && painel.equipa.every((e) => e.com_permissao && e.email) && painel.candidatos.length === 3, painel);
await raises('a missão não abre o painel das missões', () => asUser(centro, `select public.colportagem_missoes_painel()`), /permiss|colport/i);
const eq = await asUser(centro, `select field_id, papel from public.colportagem_missao_equipa`);
check('o director da missão vê só a sua linha', eq.length === 1 && eq[0].field_id === mCentro.id && eq[0].papel === 'director', eq);

// ---------------------------------------------------------------------------
// 2. Cada missão lê só os seus
// ---------------------------------------------------------------------------
let vis = await asUser(centro, `select code from public.colporteurs order by code`);
check('a Missão Centro vê a Ana e não o Bento', vis.length === 1 && vis[0].code === 'CPT-0001', vis);
vis = await asUser(sul, `select code from public.colporteurs order by code`);
check('a Missão Sul vê o Bento', vis.length === 1 && vis[0].code === 'CPT-0002', vis);
check('com a permissão mas sem missão, não vê ninguém', (await asUser(semMissao, `select id from public.colporteurs`)).length === 0);
check('a livraria vê todos', (await asUser(livraria, `select id from public.colporteurs`)).length === 2);
check('a missão lê o registo da Igreja (só leitura)', (await asUser(centro, `select id from public.church_fields`)).length === 2);
check('a missão não lê as contas dos colportores', (await asUser(centro, `select id from public.colporteur_ledger`)).length === 0);

// ---------------------------------------------------------------------------
// 3. Relatórios: enviar, aviso, confirmar, devolver, validar
// ---------------------------------------------------------------------------
const rel = { week_start: SEMANA, hours: 32, visits: 40, prayers: 25, free_literature: 60, bible_studies: 3, interests: 2, baptisms: 0, sales: [], interest_contacts: [], notes: 'Semana boa' };
const [{ colporteur_report_save: rA }] = await asUser(contaA, `select public.colporteur_report_save($1::jsonb, true)`, [JSON.stringify(rel)]);
const [{ colporteur_report_save: rB }] = await asUser(contaB, `select public.colporteur_report_save($1::jsonb, true)`, [JSON.stringify(rel)]);
const avisos = await q(`select staff_id from public.staff_notifications where kind = 'colporteur_report' and title like '%confirmar%'`);
check('o relatório enviado avisa a equipa da missão dele (só ela)', avisos.length === 2 && avisos.some((a) => a.staff_id === centro) && avisos.some((a) => a.staff_id === sul), avisos);
check('a missão lê os relatórios dos seus', (await asUser(centro, `select id from public.colporteur_reports`)).map((r) => r.id).join() === rA);

await raises('com a missão por confirmar, a livraria não valida', () => asUser(livraria, `select public.colporteur_report_validate($1)`, [rA]), /ainda não confirmou/);
await raises('a Missão Sul não confirma um relatório do Centro', () => asUser(sul, `select public.colportagem_missao_confirmar($1)`, [rA]), /Só a equipa da missão/);
await raises('a missão não valida (é da livraria)', () => asUser(centro, `select public.colporteur_report_validate($1)`, [rA]), /permiss|42501|colport/i);
await asUser(centro, `select public.colportagem_missao_devolver($1, 'Faltam os interessados')`, [rA]);
let [r] = await q(`select status, return_reason from public.colporteur_reports where id = $1`, [rA]);
check('a missão devolve com o motivo, que o colportor vê', r.status === 'devolvido' && r.return_reason === 'Missão: Faltam os interessados', r);
await asUser(contaA, `select public.colporteur_report_save($1::jsonb, true)`, [JSON.stringify({ ...rel, interests: 3 })]);
await asUser(centro, `select public.colportagem_missao_confirmar($1, 'Conferido com o pastor')`, [rA]);
[r] = await q(`select status, missao_confirmado_por, missao_nota from public.colporteur_reports where id = $1`, [rA]);
check('a missão confirma (quem e a nota)', r.status === 'enviado' && r.missao_confirmado_por === centro && r.missao_nota === 'Conferido com o pastor', r);
await asUser(livraria, `select public.colporteur_report_validate($1)`, [rA]);
[r] = await q(`select status from public.colporteur_reports where id = $1`, [rA]);
check('depois de confirmado, a livraria valida', r.status === 'validado');

// voltar a enviar perde a confirmação
await asUser(sul, `select public.colportagem_missao_confirmar($1)`, [rB]);
await asUser(livraria, `select public.colporteur_report_return($1, 'Corrigir as horas')`, [rB]);
await asUser(contaB, `select public.colporteur_report_save($1::jsonb, true)`, [JSON.stringify({ ...rel, hours: 30 })]);
[r] = await q(`select missao_confirmado_em from public.colporteur_reports where id = $1`, [rB]);
check('enviado de novo, o relatório perde a confirmação', r.missao_confirmado_em === null, r);
// a regra desliga-se nas definições
await q(`update public.colporteur_settings set missao_confirma_antes = false where id = 1`);
await asUser(livraria, `select public.colporteur_report_validate($1)`, [rB]);
check('com a regra desligada, a livraria valida sem a confirmação', (await q(`select status from public.colporteur_reports where id = $1`, [rB]))[0].status === 'validado');
await q(`update public.colporteur_settings set missao_confirma_antes = true where id = 1`);

// ---------------------------------------------------------------------------
// 4. As horas contadas no telemóvel
// ---------------------------------------------------------------------------
const sessao = { client_id: 'sessao-0001', started_at: diaDaSemana(7, 8), ended_at: diaDaSemana(7, 12), minutes: 210, visits: 6, prayers: 4, free_literature: 10, place: 'Bairro São João' };
await asUser(contaA, `select public.colporteur_work_save($1::jsonb)`, [JSON.stringify(sessao)]);
await asUser(contaA, `select public.colporteur_work_save($1::jsonb)`, [JSON.stringify({ ...sessao, visits: 7 })]);
let ss = await q(`select minutes, visits, source from public.colporteur_work_sessions where colporteur_id = $1`, [A]);
check('a mesma sessão enviada duas vezes (fila sem Internet) fica uma, com o último valor', ss.length === 1 && ss[0].visits === 7 && ss[0].minutes === 210 && ss[0].source === 'cronometro', ss);
await asUser(contaA, `select public.colporteur_work_save($1::jsonb)`, [JSON.stringify({ client_id: 'sessao-0002', started_at: diaDaSemana(8, 14), ended_at: diaDaSemana(8, 15), minutes: 500 })]);
ss = await q(`select minutes from public.colporteur_work_sessions where client_id = 'sessao-0002'`);
check('os minutos nunca passam do tempo entre o início e o fim', ss[0].minutes === 60, ss);
await raises('fim antes do início', () => asUser(contaA, `select public.colporteur_work_save($1::jsonb)`, [JSON.stringify({ client_id: 'sessao-0003', started_at: diaDaSemana(8, 15), ended_at: diaDaSemana(8, 14) })]), /antes do início/);
await raises('uma sessão de 30 horas', () => asUser(contaA, `select public.colporteur_work_save($1::jsonb)`, [JSON.stringify({ client_id: 'sessao-0004', started_at: diaDaSemana(7, 0), ended_at: diaDaSemana(8, 6) })]), /24 horas/);
await raises('na semana já validada, não se acrescenta trabalho', () => asUser(contaA, `select public.colporteur_work_save($1::jsonb)`, [JSON.stringify({ client_id: 'sessao-0005', started_at: diaDaSemana(1, 8), ended_at: diaDaSemana(1, 10) })]), /validado/);
await raises('um cliente não regista trabalho', () => asUser(cliente, `select public.colporteur_work_save($1::jsonb)`, [JSON.stringify(sessao)]), /colportor activo/);
await raises('o identificador do telemóvel só com letras e algarismos', () => asUser(contaA, `select public.colporteur_work_save($1::jsonb)`, [JSON.stringify({ ...sessao, client_id: "x'; drop" })]));
check('a missão vê as sessões dos seus; a outra não', (await asUser(centro, `select id from public.colporteur_work_sessions`)).length === 2
  && (await asUser(sul, `select id from public.colporteur_work_sessions`)).length === 0);
check('o colportor vê as suas', (await asUser(contaA, `select id from public.colporteur_work_sessions`)).length === 2);
check('ninguém escreve na tabela directamente', await (async () => {
  try { await asUser(contaA, `insert into public.colporteur_work_sessions (colporteur_id, client_id, started_at, ended_at, minutes) values ($1, 'directo-01', now(), now(), 0)`, [A]); return false; } catch { return true; }
})());
await asUser(contaA, `select public.colporteur_work_delete('sessao-0002')`);
check('o colportor apaga uma sessão sua', (await q(`select id from public.colporteur_work_sessions where client_id = 'sessao-0002'`)).length === 0);

// ---------------------------------------------------------------------------
// 5. As fotografias do relatório em papel
// ---------------------------------------------------------------------------
const SEMANA_ACTUAL = new Date(seg.getTime() + 7 * 86400000).toISOString().slice(0, 10);
const foto = `relatorios/${A}/semana-1.jpg`;
await asUser(contaA, `insert into storage.objects (bucket_id, name) values ('colportagem', $1)`, [foto]);
await raises('não se envia para a pasta de outro colportor', () => asUser(contaA, `insert into storage.objects (bucket_id, name) values ('colportagem', $1)`, [`relatorios/${B}/x.jpg`]));
const [{ colporteur_report_fotos: rF }] = await asUser(contaA, `select public.colporteur_report_fotos($1::date, $2::text[])`, [SEMANA_ACTUAL, [foto]]);
[r] = await q(`select status, fotos from public.colporteur_reports where id = $1`, [rF]);
check('a fotografia cria o rascunho da semana', r.status === 'rascunho' && r.fotos.length === 1 && r.fotos[0] === foto, r);
await raises('uma fotografia de fora da pasta do colportor', () => asUser(contaA, `select public.colporteur_report_fotos($1::date, $2::text[])`, [SEMANA_ACTUAL, [`relatorios/${B}/x.jpg`]]), /fora da pasta/);
await raises('no relatório validado não se mudam as fotografias', () => asUser(contaA, `select public.colporteur_report_fotos($1::date, $2::text[])`, [SEMANA, [foto]]), /validado/);
check('a missão do colportor lê a fotografia; a outra não; um cliente não',
  (await asUser(centro, `select name from storage.objects where bucket_id = 'colportagem'`)).length === 1
  && (await asUser(sul, `select name from storage.objects where bucket_id = 'colportagem'`)).length === 0
  && (await asUser(cliente, `select name from storage.objects where bucket_id = 'colportagem'`)).length === 0);
const [balde] = await q(`select public from storage.buckets where id = 'colportagem'`);
check('o balde das fotografias é privado', balde.public === false);

// ---------------------------------------------------------------------------
// 6. A chave nova nas três listas
// ---------------------------------------------------------------------------
check('a chave colportagem_missao está na lista da base', (await q(`select 'colportagem_missao' = any (private.permission_keys()) as ok`))[0].ok);
check('o administrador continua a ver tudo pela colportagem', (await asUser(admin, `select id from public.colporteur_reports`)).length === 3);

console.log(`colportagem-missoes: ${ok} certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
