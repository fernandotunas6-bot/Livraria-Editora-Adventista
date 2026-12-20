// Em que aparelhos cada pessoa usa a livraria (migração 20261201120000, public.admin_aparelhos_em_uso):
//   PGLITE_MODULE=… node scripts/pglite/aparelhos.mjs supabase/migrations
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
const user = async (email, role = 'member') => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  if (role !== 'member') await q(`update public.profiles set role = $2 where id = $1`, [u.id, role]);
  return u.id;
};
const sessao = (uid, ua, { criada = 'now()', fim = `now() + interval '7 days'` } = {}) =>
  q(`insert into auth.sessions (user_id, user_agent, created_at, updated_at, not_after) values ($1, $2, ${criada}, ${criada}, ${fim})`, [uid, ua]);
const aparelhos = async (ids) => (await as(db, { role: 'service_role' }, (tx) => tx.query(`select public.admin_aparelhos_em_uso($1::uuid[]) as a`, [ids]))).rows[0].a;

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A145F; wv) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 LivrariaAdventistaApp/1 (Android)';
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 LivrariaAdventistaApp/1 (iOS)';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36';

const gestora = await user('gestora@loja.ao', 'manager');
const caixa = await user('caixa@loja.ao', 'manager');
const cliente = await user('cliente@exemplo.ao');
const antigo = await user('antigo@exemplo.ao');
const iphone = await user('iphone@exemplo.ao');

// a gestora: a app no telemóvel e o KanGest na loja (os dois ao mesmo tempo)
await sessao(gestora, ANDROID);
const [posto] = await q(`insert into public.kangest_postos (nome, estado, emparelhado_em) values ('Loja do Huambo', 'activo', now()) returning id`);
await q(`insert into public.kangest_sessoes (posto_id, sessao, nome, login, perfil, conta_site, visto_em)
  values ($1, '00112233aabbccdd', 'Gestora', 'Gestora@Loja.ao', 'GESTOR', true, now())`, [posto.id]);
// a caixa: só o KanGest, pela entrada com a senha (a sessão do Auth que o próprio KanGest abre)
await sessao(caixa, 'KanGest/1.4.12');
// o cliente: só o navegador
await sessao(cliente, CHROME);
// o antigo: uma sessão da app com 40 dias, e outra já expirada
await sessao(antigo, ANDROID, { criada: `now() - interval '40 days'` });
await sessao(antigo, ANDROID, { fim: `now() - interval '1 minute'` });
await sessao(iphone, IOS);

const a = await aparelhos([gestora, caixa, cliente, antigo, iphone, null]);
check('a gestora: a app Android e o KanGest, com o nome do posto', !!a[gestora]?.android?.visto && a[gestora]?.kangest?.posto === 'Loja do Huambo', a[gestora]);
check('a gestora não aparece no navegador', !a[gestora]?.web, a[gestora]);
check('a caixa: o KanGest pela sessão do Auth (sem posto)', !!a[caixa]?.kangest?.visto && !a[caixa]?.kangest?.posto && !a[caixa]?.android, a[caixa]);
check('o cliente: só o navegador', !!a[cliente]?.web && !a[cliente]?.android && !a[cliente]?.kangest, a[cliente]);
check('sessões com mais de 30 dias ou expiradas não contam', a[antigo] === undefined, a[antigo]);
check('a app no iPhone', !!a[iphone]?.ios?.visto, a[iphone]);
check('não devolve o navegador nem o IP', !JSON.stringify(a).includes('Mozilla') && !JSON.stringify(a).includes('ip'), a);

// uma sessão do KanGest terminada, ou de um posto revogado, deixa de contar
await q(`update public.kangest_sessoes set fim = now(), motivo = 'terminou'`);
const b = await aparelhos([gestora]);
check('KanGest terminado: a gestora fica só com a app', !!b[gestora]?.android && !b[gestora]?.kangest, b[gestora]);

check('sem pessoas, um objecto vazio', JSON.stringify(await aparelhos([])) === '{}');
await raises('o site não a chama (só a Edge Function)', () => as(db, { sub: gestora }, (tx) => tx.query(`select public.admin_aparelhos_em_uso(array[$1]::uuid[])`, [gestora])), /permission denied/);

console.log(`\n${ok} cenários certos, ${fail} falhados`);
if (fail) process.exit(1);
