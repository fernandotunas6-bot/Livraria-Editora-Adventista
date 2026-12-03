// Colportagem: campanhas, grupos e conversas (migração 20261202233000): quem cria, o líder que gere o grupo, as
// conversas do grupo, com a equipa e entre colportores, e os avisos:
//   PGLITE_MODULE=… node scripts/pglite/colportagem-grupos.mjs supabase/migrations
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

// O realtime de ensaio guarda os sinais que receberia.
await q(`create schema if not exists realtime`);
await q(`create table if not exists realtime.ensaio (topic text, event text)`);
await q(`create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
         returns void language sql as $f$ insert into realtime.ensaio (topic, event) values (topic, event) $f$`);

const livraria = await user('colportagem@loja.ao', 'manager', { manage_colporteurs: true }, 'Lúcia Livraria');
const centro = await user('centro@missao.ao', 'manager', { colportagem_missao: true }, 'Carlos Centro');
const sul = await user('sul@missao.ao', 'manager', { colportagem_missao: true }, 'Sara Sul');
const cliente = await user('cliente@exemplo.ao');
const contas = {};
for (const n of ['ana', 'bento', 'clara', 'davi']) contas[n] = await user(`${n}@colportor.ao`);

await q(`insert into public.angola_provinces (id, name, slug) values ('huambo', 'Huambo', 'huambo'), ('huila', 'Huíla', 'huila') on conflict do nothing`);
const [mC] = await q(`insert into public.church_fields (name, kind) values ('Missão Centro', 'missao') returning id`);
const [mS] = await q(`insert into public.church_fields (name, kind) values ('Missão Sul', 'missao') returning id`);
const [dC] = await q(`insert into public.church_districts (field_id, name, province_id) values ($1, 'Distrito Central', 'huambo') returning id`, [mC.id]);
await q(`insert into public.church_districts (field_id, name, province_id) values ($1, 'Distrito Lubango', 'huila')`, [mS.id]);
const [ig] = await q(`insert into public.churches (cn, name, district_id) values ('001', 'Igreja Central', $1) returning id`, [dC.id]);
let tel = 0;
const colportor = async (code, nome, conta, extra = {}) => {
  tel++;
  const [c] = await q(`insert into public.colporteurs (code, full_name, phone, status, profile_id, church_id, church_other, province_id, start_date)
    values ($1, $2, $3, 'activo', $4, $5, $6, $7, '2026-02-01') returning id`,
  [code, nome, `92310000${tel}`, conta, extra.church ?? null, extra.other ?? '', extra.province ?? null]);
  return c.id;
};
const A = await colportor('CPT-0001', 'Ana', contas.ana, { church: ig.id }); // Centro
const B = await colportor('CPT-0002', 'Bento', contas.bento, { church: ig.id }); // Centro
const C = await colportor('CPT-0003', 'Clara', contas.clara, { other: 'Igreja do Bairro', province: 'huambo' }); // Centro, pela província
const D = await colportor('CPT-0004', 'Davi', contas.davi, { other: 'Lubango', province: 'huila' }); // Sul
await as(livraria, `select public.colportagem_missao_definir($1, $2)`, [mC.id, centro]);
await as(livraria, `select public.colportagem_missao_definir($1, $2)`, [mS.id, sul]);

// ---------------------------------------------------------------------------
// 1. Campanhas
// ---------------------------------------------------------------------------
// datas relativas a hoje: a campanha está sempre a decorrer quando o cenário corre
const dia = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const camp = { nome: 'Campanha de Férias', descricao: 'Estudantes no Huambo', inicio: dia(-30), fim: dia(60), meta_horas: 500 };
await raises('um colportor não cria campanhas', () => as(contas.ana, `select public.colportagem_campanha_gravar($1::jsonb)`, [JSON.stringify(camp)]), /Só a livraria/);
await raises('a missão não cria campanhas para todas as missões', () => as(centro, `select public.colportagem_campanha_gravar($1::jsonb)`, [JSON.stringify(camp)]), /Só a livraria/);
await raises('a Missão Sul não cria campanhas do Centro', () => as(sul, `select public.colportagem_campanha_gravar($1::jsonb)`, [JSON.stringify({ ...camp, field_id: mC.id })]), /Só a livraria/);
const campC = await one(centro, `select public.colportagem_campanha_gravar($1::jsonb)`, [JSON.stringify({ ...camp, field_id: mC.id })]);
const campGeral = await one(livraria, `select public.colportagem_campanha_gravar($1::jsonb)`, [JSON.stringify({ ...camp, nome: 'Semana do Livro' })]);
check('a missão cria as suas; a livraria cria para todas', !!campC && !!campGeral);
check('os colportores do Centro vêem a do Centro e a geral', (await as(contas.ana, `select nome from public.colportagem_campanhas order by nome`)).length === 2);
check('um colportor do Sul só vê a geral', (await as(contas.davi, `select nome from public.colportagem_campanhas`)).map((r) => r.nome).join() === 'Semana do Livro');
check('a Missão Sul não vê a do Centro', (await as(sul, `select id from public.colportagem_campanhas`)).length === 0);
await raises('fim antes do início', () => as(centro, `select public.colportagem_campanha_gravar($1::jsonb)`, [JSON.stringify({ ...camp, field_id: mC.id, fim: dia(-31) })]));

// ---------------------------------------------------------------------------
// 2. Grupos: o líder gere
// ---------------------------------------------------------------------------
const g1 = await one(centro, `select public.colportagem_grupo_gravar($1::jsonb)`, [JSON.stringify({ nome: 'Grupo Esperança', campanha_id: campC, lider_id: A })]);
const [grupo] = await q(`select field_id, lider_id from public.colportagem_grupos where id = $1`, [g1]);
check('o grupo da campanha fica com a missão da campanha e o líder entra como membro',
  grupo.field_id === mC.id && grupo.lider_id === A && (await q(`select 1 from public.colportagem_grupo_membros where grupo_id = $1 and colporteur_id = $2`, [g1, A])).length === 1);
check('o grupo nasce com a sua conversa', (await q(`select 1 from public.colportagem_conversas where tipo = 'grupo' and grupo_id = $1`, [g1])).length === 1);
await raises('a Missão Sul não cria grupos na campanha do Centro', () => as(sul, `select public.colportagem_grupo_gravar($1::jsonb)`, [JSON.stringify({ nome: 'X', campanha_id: campC })]), /Só a livraria/);
await as(contas.ana, `select public.colportagem_grupo_membro($1, $2, true)`, [g1, B]);
await as(contas.ana, `select public.colportagem_grupo_membro($1, $2, true)`, [g1, C]);
check('o líder junta colegas da missão', (await q(`select count(*)::int n from public.colportagem_grupo_membros where grupo_id = $1`, [g1]))[0].n === 3);
await raises('o líder não junta um colportor de outra missão', () => as(contas.ana, `select public.colportagem_grupo_membro($1, $2, true)`, [g1, D]), /outra missão/);
await raises('um membro que não é líder não mexe no grupo', () => as(contas.bento, `select public.colportagem_grupo_membro($1, $2, false)`, [g1, C]), /Só o líder/);
await raises('o líder não sai do grupo sozinho', () => as(contas.ana, `select public.colportagem_grupo_membro($1, $2, false)`, [g1, A]), /líder não sai/);
await as(contas.ana, `select public.colportagem_grupo_membro($1, $2, false)`, [g1, C]);
check('o líder retira um membro', (await q(`select count(*)::int n from public.colportagem_grupo_membros where grupo_id = $1`, [g1]))[0].n === 2);
await as(livraria, `select public.colportagem_grupo_membro($1, $2, true)`, [g1, D]);
check('a livraria junta um colportor de outra missão', (await q(`select 1 from public.colportagem_grupo_membros where grupo_id = $1 and colporteur_id = $2`, [g1, D])).length === 1);
check('os membros vêem o grupo; quem não é, não', (await as(contas.bento, `select id from public.colportagem_grupos`)).length === 1
  && (await as(contas.clara, `select id from public.colportagem_grupos`)).length === 0
  && (await as(cliente, `select id from public.colportagem_grupos`)).length === 0);
const lista = await one(contas.ana, `select public.colportagem_campanhas_lista()`);
check('a lista da aplicação: as campanhas e o grupo com os membros e «sou líder»', lista.campanhas.length === 2 && lista.grupos.length === 1
  && lista.grupos[0].sou_lider === true && lista.grupos[0].membros.length === 3 && !!lista.grupos[0].conversa_id, lista);
await raises('um cliente não abre a lista', () => as(cliente, `select public.colportagem_campanhas_lista()`), /Só para colportores/);

// Só o necessário aos colegas (20261203020000): as horas de cada um e os totais; as vendas, só o próprio e quem gere.
await q(`insert into public.colporteur_reports (colporteur_id, week_start, hours, visits, bible_studies, sales_value, status)
         values ($1, date_trunc('week', current_date)::date, 12, 30, 2, 25000, 'validado')`, [B]);
const daAna = (await one(contas.ana, `select public.colportagem_campanhas_lista()`)).grupos[0];
const bentoParaAna = daAna.membros.find((m) => m.id === B);
check('a Ana vê as horas do Bento, mas não as vendas, as visitas nem os estudos dele',
  Number(bentoParaAna.horas_relatorio) === 12 && !('vendas' in bentoParaAna) && !('visitas' in bentoParaAna) && !('estudos' in bentoParaAna), bentoParaAna);
check('e vê os totais do grupo', Number(daAna.totais.vendas) === 25000 && Number(daAna.totais.horas) >= 12 && daAna.totais.membros === 3, daAna.totais);
const doBento = (await one(contas.bento, `select public.colportagem_campanhas_lista()`)).grupos[0].membros.find((m) => m.id === B);
check('o Bento vê os seus números', Number(doBento.vendas) === 25000 && Number(doBento.estudos) === 2, doBento);
const daMissao = (await one(centro, `select public.colportagem_campanhas_lista()`)).grupos[0].membros.find((m) => m.id === B);
check('a missão do grupo vê os números de cada um', Number(daMissao.vendas) === 25000, daMissao);
await raises('ninguém chama a função dos números directamente', () => as(contas.ana, `select * from private.colportagem_numeros_do_grupo($1, null)`, [daAna.id]), /permission denied/);
const colegas = await as(contas.ana, `select code from public.colportagem_colegas() order by code`);
check('os colegas da Ana: os da missão e os dos grupos (o Davi, do Sul, está no grupo)', colegas.map((c) => c.code).join() === 'CPT-0002,CPT-0003,CPT-0004', colegas);

// ---------------------------------------------------------------------------
// 3. Conversas
// ---------------------------------------------------------------------------
const convGrupo = lista.grupos[0].conversa_id;
await q(`delete from realtime.ensaio`);
await as(contas.ana, `select public.colportagem_enviar($1, 'Bom dia, equipa! Hoje no Bairro São João.')`, [convGrupo]);
const sinais = await q(`select topic from realtime.ensaio where event = 'colportagem'`);
check('a mensagem do grupo dá o sinal aos outros membros, à missão e ao painel (não a quem escreveu)',
  sinais.some((s) => s.topic === `conta:${contas.bento}`) && sinais.some((s) => s.topic === `conta:${contas.davi}`) && sinais.some((s) => s.topic === `conta:${centro}`)
  && sinais.some((s) => s.topic === 'painel') && !sinais.some((s) => s.topic === `conta:${contas.ana}`), sinais);
check('e um aviso no sino a cada membro', (await q(`select count(*)::int n from public.customer_notifications where kind = 'colportagem' and href like '%conversa=' || $1`, [convGrupo]))[0].n === 2);
await as(contas.ana, `select public.colportagem_enviar($1, 'Levem os folhetos.')`, [convGrupo]);
check('um segundo aviso não se repete enquanto o primeiro está por ler', (await q(`select count(*)::int n from public.customer_notifications where customer_id = $1 and href like '%conversa=' || $2`, [contas.bento, convGrupo]))[0].n === 1);
let minhas = await one(contas.bento, `select public.colportagem_conversas_minhas()`);
check('o Bento vê a conversa do grupo com 2 por ler', minhas.length === 1 && minhas[0].nao_lidas === 2 && minhas[0].titulo === 'Grupo Esperança', minhas);
const msgs = await one(contas.bento, `select public.colportagem_mensagens_ler($1)`, [convGrupo]);
check('ler traz as mensagens por ordem, com o autor', msgs.length === 2 && msgs[0].autor_nome === 'Ana' && msgs[1].corpo === 'Levem os folhetos.' && msgs[0].minha === false, msgs);
minhas = await one(contas.bento, `select public.colportagem_conversas_minhas()`);
check('depois de ler, nada por ler, e o aviso fica lido', minhas[0].nao_lidas === 0
  && (await q(`select count(*)::int n from public.customer_notifications where customer_id = $1 and read_at is null and href like '%conversa=%'`, [contas.bento]))[0].n === 0);
await raises('quem não é do grupo não lê', () => as(contas.clara, `select public.colportagem_mensagens_ler($1)`, [convGrupo]), /Sem acesso/);
await raises('nem escreve', () => as(contas.clara, `select public.colportagem_enviar($1, 'olá')`, [convGrupo]), /Sem acesso/);
await raises('a Missão Sul não lê o grupo do Centro', () => as(sul, `select public.colportagem_mensagens_ler($1)`, [convGrupo]), /Sem acesso/);
await as(centro, `select public.colportagem_enviar($1, 'Força, grupo!')`, [convGrupo]);
const ultima = (await one(contas.ana, `select public.colportagem_mensagens_ler($1)`, [convGrupo])).at(-1);
check('a missão escreve no grupo com o nome da missão', ultima.autor_lado === 'missao' && ultima.autor_nome === 'Missão Centro · Carlos Centro', ultima);

// com a equipa
const convEq = await one(contas.clara, `select public.colportagem_conversa_equipa()`);
check('a conversa com a equipa é uma só', convEq === await one(contas.clara, `select public.colportagem_conversa_equipa()`));
await as(contas.clara, `select public.colportagem_enviar($1, 'Preciso de mais 10 livros de saúde.')`, [convEq]);
const avisosEq = await q(`select staff_id from public.staff_notifications where kind = 'colporteur_message'`);
check('a mensagem à equipa avisa a livraria e a missão da Clara', avisosEq.some((a) => a.staff_id === livraria) && avisosEq.some((a) => a.staff_id === centro)
  && !avisosEq.some((a) => a.staff_id === sul), avisosEq);
await as(livraria, `select public.colportagem_enviar($1, 'Passe amanhã na loja do Huambo.')`, [convEq]);
const resp = (await one(contas.clara, `select public.colportagem_mensagens_ler($1)`, [convEq])).at(-1);
check('a livraria responde com o seu nome', resp.autor_lado === 'livraria' && resp.autor_nome === 'Livraria · Lúcia Livraria', resp);
check('a livraria vê as conversas com a equipa e os grupos', (await one(livraria, `select public.colportagem_conversas_minhas()`)).length === 2);
await raises('a Missão Sul não lê a conversa da Clara (do Centro)', () => as(sul, `select public.colportagem_mensagens_ler($1)`, [convEq]), /Sem acesso/);
await raises('um colportor não abre a conversa de outro com a equipa', () => as(contas.ana, `select public.colportagem_conversa_equipa($1)`, [C]), /Sem acesso/);

// directa
const convD = await one(contas.ana, `select public.colportagem_conversa_directa($1)`, [B]);
check('a conversa directa é a mesma dos dois lados', convD === await one(contas.bento, `select public.colportagem_conversa_directa($1)`, [A]));
await as(contas.bento, `select public.colportagem_enviar($1, 'Ana, trocamos de bairro amanhã?')`, [convD]);
await raises('a livraria não lê as conversas directas', () => as(livraria, `select public.colportagem_mensagens_ler($1)`, [convD]), /Sem acesso/);
await raises('nem a missão', () => as(centro, `select public.colportagem_mensagens_ler($1)`, [convD]), /Sem acesso/);
await raises('um colportor não abre conversa com quem não é colega', () => as(contas.clara, `select public.colportagem_conversa_directa($1)`, [D]), /colegas/);
await raises('ninguém lê as tabelas directamente', () => as(contas.ana, `select * from public.colportagem_mensagens`), /permission denied/);
await raises('mensagem vazia', () => as(contas.ana, `select public.colportagem_enviar($1, '   ')`, [convD]), /Escreva/);
let limite = false;
try { for (let i = 0; i < 25; i++) await as(contas.ana, `select public.colportagem_enviar($1, $2)`, [convD, `msg ${i}`]); } catch (e) { limite = /espere um minuto/.test(e.message); }
check('no máximo 20 mensagens por minuto', limite);

console.log(`colportagem-grupos: ${ok} certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
