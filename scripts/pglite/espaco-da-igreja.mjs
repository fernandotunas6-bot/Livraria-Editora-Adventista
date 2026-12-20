// O espaço de cada igreja (migração 20261201140000): o link de acesso, quem cuida de uma igreja e o que pode fazer:
//   PGLITE_MODULE=… node scripts/pglite/espaco-da-igreja.mjs supabase/migrations
// Instruções em base.mjs.
import { as, freshDb } from './base.mjs';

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
const user = async (email, role = 'member', permissions = null) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  if (role !== 'member') await q(`update public.profiles set role = $2, permissions = $3 where id = $1`, [u.id, role, permissions]);
  return u.id;
};
const como = (sub, sql, params = []) => as(db, { sub }, async (tx) => (await tx.query(sql, params)).rows[0]);
const anonimo = (sql, params = []) => as(db, { role: 'anon' }, async (tx) => (await tx.query(sql, params)).rows[0]);

const registo = await user('registo@loja.ao', 'manager', { manage_church_registry: true });
const pastor = await user('pastor@igreja.ao');
const ancia = await user('ancia@igreja.ao');
const outro = await user('outro@exemplo.ao');

await q(`insert into public.angola_provinces (id, name, slug) values ('huambo', 'Huambo', 'huambo') on conflict do nothing`);
await q(`insert into public.angola_municipalities (id, name, province) values ('huambo-m', 'Huambo', 'huambo') on conflict do nothing`);
const [campo] = await q(`insert into public.church_fields (name, short_name, kind) values ('Missão de Ensaio', 'ME', 'missao') returning id`);
const [distrito] = await q(`insert into public.church_districts (field_id, name, province_id, municipality_id) values ($1, 'Distrito de Ensaio', 'huambo', 'huambo-m') returning id`, [campo.id]);
const [igreja] = await q(`insert into public.churches (cn, name, district_id) values ('901', 'Igreja de Ensaio', $1) returning id`, [distrito.id]);
const [igreja2] = await q(`insert into public.churches (cn, name, district_id) values ('902', 'Outra Igreja', $1) returning id`, [distrito.id]);
const [cand] = await q(`insert into public.colporteurs (full_name, phone, church_id, recommended_by_name) values ('Carla Candidata', '923000091', $1, 'Anc. Coordenador') returning id`, [igreja.id]);
const [cand2] = await q(`insert into public.colporteurs (full_name, phone, church_id) values ('Duarte de Fora', '923000092', $1) returning id`, [igreja2.id]);

// 1. O link de acesso ---------------------------------------------------------------------------------------------
await raises('quem não é da equipa não gera links', () => como(pastor, `select public.church_invite_create($1)`, [igreja.id]), /Sem permissão/);
const link = (await como(registo, `select public.church_invite_create($1, 'pastor', 'Pr. de ensaio') as l`, [igreja.id])).l;
check('o link tem um token de 64 caracteres e 7 dias', /^[0-9a-f]{64}$/.test(link.token) && Date.parse(link.expires_at) > Date.now() + 6 * 86400000, link);
const guardado = await q(`select token_hash from public.church_invites where id = $1`, [link.id]);
check('o token não fica guardado, só o resumo', guardado[0].token_hash !== link.token && /^[0-9a-f]{64}$/.test(guardado[0].token_hash));
let espreita = (await anonimo(`select public.church_invite_peek($1) as p`, [link.token])).p;
check('sem conta, o link diz de que igreja é', espreita.valid === true && espreita.church === 'Igreja de Ensaio' && espreita.role === 'pastor', espreita);
espreita = (await anonimo(`select public.church_invite_peek('nao-existe') as p`)).p;
check('um link inventado não serve', espreita.valid === false && /não é válido/.test(espreita.reason), espreita);
await raises('sem conta não se aceita', () => anonimo(`select public.church_invite_accept($1)`, [link.token]), /permission denied|Entre na sua conta/);

// 2. Antes de aceitar, nada ---------------------------------------------------------------------------------------
await raises('quem não cuida da igreja não vê o espaço', () => como(pastor, `select public.church_space($1)`, [igreja.id]), /Não cuida/);
check('sem igrejas', JSON.stringify((await como(pastor, `select public.my_churches() as m`)).m) === '[]');

// 3. Aceitar ----------------------------------------------------------------------------------------------------
const aceite = (await como(pastor, `select public.church_invite_accept($1) as a`, [link.token])).a;
check('aceitar: fica a cuidar da igreja', aceite.church_id === igreja.id, aceite);
await raises('o link é de uso único', () => como(ancia, `select public.church_invite_accept($1)`, [link.token]), /já não serve/);
const minhas = (await como(pastor, `select public.my_churches() as m`)).m;
check('a minha igreja, com o código do link', minhas.length === 1 && minhas[0].cn === '901' && minhas[0].role === 'pastor', minhas);
const espaco = (await como(pastor, `select public.church_space($1) as e`, [igreja.id])).e;
check('o espaço: a igreja, as candidaturas e o resumo', espaco.church.name === 'Igreja de Ensaio' && espaco.candidates.length === 1
  && espaco.candidates[0].pastor === 'Anc. Coordenador' && espaco.summary?.candidates === 1, espaco);
await raises('mas não o de outra igreja', () => como(pastor, `select public.church_space($1)`, [igreja2.id]), /Não cuida/);
const vistos = await as(db, { sub: pastor }, async (tx) => (await tx.query(`select church_id from public.church_caretakers`)).rows);
check('vê só a sua linha de acesso', vistos.length === 1 && vistos[0].church_id === igreja.id, vistos);

// 4. Confirmar uma candidatura -----------------------------------------------------------------------------------
const conf = (await como(pastor, `select public.church_confirm_candidate($1, 'sim', 'Membro fiel, recomendo.') as c`, [cand.id])).c;
const [k] = await q(`select church_confirmed, church_note, church_confirmed_by, church_confirmed_at, status from public.colporteurs where id = $1`, [cand.id]);
check('a igreja confirma, com a nota e quem', conf.church_confirmed === 'sim' && k.church_note === 'Membro fiel, recomendo.' && k.church_confirmed_by === pastor && !!k.church_confirmed_at, k);
check('confirmar não aprova: a decisão é da Livraria', k.status === 'candidatura', k);
await raises('uma candidatura de outra igreja não', () => como(pastor, `select public.church_confirm_candidate($1, 'sim')`, [cand2.id]), /não é da sua igreja/);
await raises('só sim ou não', () => como(pastor, `select public.church_confirm_candidate($1, 'talvez')`, [cand.id]), /sim ou não/);
await q(`update public.colporteurs set status = 'activo' where id = $1`, [cand.id]);
await raises('depois de decidida pela Livraria, já não', () => como(pastor, `select public.church_confirm_candidate($1, 'nao')`, [cand.id]), /já foi decidida/);

// 5. Os contactos da igreja ----------------------------------------------------------------------------------------
const contactos = (await como(pastor, `select public.church_update_contacts($1, '+244 923 456 789', 'Igreja@Ensaio.ao', 'Anc. Coordenador', 120) as c`, [igreja.id])).c;
check('os contactos: o telefone sem o indicativo e o email em minúsculas', contactos.phone === '923456789' && contactos.email === 'igreja@ensaio.ao' && contactos.members_count === 120, contactos);
await raises('um telefone errado recusa-se', () => como(pastor, `select public.church_update_contacts($1, '12345', '', '', null)`, [igreja.id]), /check|viola|violat/i);
await raises('não os de outra igreja', () => como(pastor, `select public.church_update_contacts($1, '', '', '', null)`, [igreja2.id]), /Não cuida/);

// 6. A equipa vê, anula e retira -----------------------------------------------------------------------------------
const outroLink = (await como(registo, `select public.church_invite_create($1) as l`, [igreja.id])).l;
await como(registo, `select public.church_invite_revoke($1)`, [outroLink.id]);
check('um link anulado diz porquê', (await anonimo(`select public.church_invite_peek($1) as p`, [outroLink.token])).p.reason === 'Este link foi anulado.');
const velho = (await como(registo, `select public.church_invite_create($1) as l`, [igreja.id])).l;
await q(`update public.church_invites set expires_at = now() - interval '1 minute' where id = $1`, [velho.id]);
check('um link expirado diz porquê', /expirou/.test((await anonimo(`select public.church_invite_peek($1) as p`, [velho.token])).p.reason));
const acesso = (await como(registo, `select public.church_access_list($1) as a`, [igreja.id])).a;
check('a equipa vê quem cuida e os links', acesso.caretakers.length === 1 && acesso.caretakers[0].email === 'pastor@igreja.ao'
  && acesso.invites.map((i) => i.state).sort().join(',') === 'anulado,expirado,usado', acesso);
await raises('quem cuida da igreja não vê a lista da equipa', () => como(pastor, `select public.church_access_list($1)`, [igreja.id]), /Sem permissão/);
await como(registo, `select public.church_caretaker_revoke($1)`, [acesso.caretakers[0].id]);
await raises('retirado o acesso, deixa de ver o espaço', () => como(pastor, `select public.church_space($1)`, [igreja.id]), /Não cuida/);
check('e a igreja sai das suas', JSON.stringify((await como(pastor, `select public.my_churches() as m`)).m) === '[]');
// o próprio também pode deixar de cuidar
const link3 = (await como(registo, `select public.church_invite_create($1) as l`, [igreja.id])).l;
await como(ancia, `select public.church_invite_accept($1)`, [link3.token]);
const [linha] = await q(`select id from public.church_caretakers where profile_id = $1`, [ancia]);
await raises('outra pessoa não retira o acesso de ninguém', () => como(outro, `select public.church_caretaker_revoke($1)`, [linha.id]), /Sem permissão/);
await como(ancia, `select public.church_caretaker_revoke($1)`, [linha.id]);
check('o próprio deixa de cuidar', JSON.stringify((await como(ancia, `select public.my_churches() as m`)).m) === '[]');
const [registos] = await q(`select count(*)::int n from public.security_audit_log where table_name in ('church_invites', 'church_caretakers')`);
check('dar, aceitar e retirar ficam no registo de segurança', registos.n >= 7, registos);

console.log(`\n${ok} cenários certos, ${fail} falhados`);
if (fail) process.exit(1);
