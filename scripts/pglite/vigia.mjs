// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Cenários do vigia do sistema (migração 20261128150000_vigia_do_sistema), com as migrações reais:
//   PGLITE_MODULE=… node scripts/pglite/vigia.mjs supabase/migrations
// O que se confere: cada condição dá um aviso aos administradores (e só a eles), uma vez por período; o que não está
// parado não avisa; o site sem resposta só avisa à segunda falha seguida; e ninguém de fora chama o vigia.
import { freshDb } from './base.mjs';

const dir = process.argv[2];
let ok = 0;
let fail = 0;
const check = (nome, cond, extra) => {
  if (cond) ok++;
  else { fail++; console.log('FALHOU:', nome, extra === undefined ? '' : JSON.stringify(extra)); }
};
const recusa = async (nome, fn, re) => {
  try { await fn(); fail++; console.log('FALHOU (devia recusar):', nome); }
  catch (e) { if (re && !re.test(e.message)) { fail++; console.log('FALHOU (mensagem):', nome, '→', e.message); } else ok++; }
};

const db = await freshDb(dir);
const q = async (s, p = []) => (await db.query(s, p)).rows;
const como = (sub, sql, params = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', 'authenticated', true), set_config('request.jwt.claim.sub', $1, true),
                         set_config('request.headers', '{}', true)`, [sub || '']);
  await tx.exec('set local role authenticated');
  return (await tx.query(sql, params)).rows;
});
const pessoa = async (email, role = 'member') => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  if (role !== 'member') await q(`update public.profiles set role = $2 where id = $1`, [u.id, role]);
  return u.id;
};
const vigia = async () => (await q(`select private.vigia_do_sistema() as r`))[0].r;
const avisos = async () => q(`select staff_id, severity, title, body from public.staff_notifications where kind = 'sistema' order by id`);

const admin1 = await pessoa('admin1@x.ao', 'admin');
const admin2 = await pessoa('admin2@x.ao', 'admin');
const gestor = await pessoa('gestor@x.ao', 'manager');
const admins = [admin1, admin2];

// --- sem nada parado, nada -----------------------------------------------------------------------------------------
let r = await vigia();
check('sem nada parado, nenhum aviso', r.avisos === 0, r);

// --- 1. o posto parado -----------------------------------------------------------------------------------------------
await q(`insert into public.kangest_postos (nome, estado, emparelhado_em, ultima_sinc)
         values ('Loja do Huambo', 'activo', now() - interval '3 days', now() - interval '2 days')`);
await q(`insert into public.kangest_postos (nome, estado, emparelhado_em, ultima_sinc)
         values ('Loja do Lubango', 'activo', now() - interval '3 days', now() - interval '5 minutes')`);
await q(`insert into public.kangest_postos (nome, estado, emparelhado_em, ultima_sinc, revogado_em)
         values ('Loja antiga', 'revogado', now() - interval '9 days', now() - interval '8 days', now() - interval '7 days')`);
r = await vigia();
let a = await avisos();
check('o posto parado avisa os dois administradores, e só eles', r.avisos === 2 && a.length === 2 && a.every((x) => admins.includes(x.staff_id)), { r, a });
check('o aviso diz o posto e o que fazer', /Loja do Huambo/.test(a[0]?.title || '') && /revogue-o/.test(a[0]?.body || ''), a[0]);
check('o recente e o revogado não avisam', !a.some((x) => /Lubango|antiga/.test(x.title)), a);
check('o gestor não recebe', !a.some((x) => x.staff_id === gestor), a);
r = await vigia();
check('a volta seguinte não repete', r.avisos === 0 && (await avisos()).length === 2, r);
await q(`update private.vigia_avisos set avisado_em = now() - interval '25 hours' where chave like 'posto-parado:%'`);
r = await vigia();
check('depois de 24 horas, repete', r.avisos === 2, r);

// --- 2. a sincronização com erro -------------------------------------------------------------------------------------
await q(`update public.kangest_postos set ultimo_erro = 'Assinatura inválida.' where nome = 'Loja do Lubango'`);
r = await vigia();
a = await avisos();
check('o erro da última volta avisa', r.avisos === 2 && a.some((x) => /Lubango/.test(x.title) && /Assinatura inválida/.test(x.body)), { r });

// --- 3. os emails que não saem ---------------------------------------------------------------------------------------
await q(`insert into public.email_queue (recipient, subject, status, attempts) values ('cliente@x.ao', 'A sua encomenda', 'failed', 5)`);
r = await vigia();
a = await avisos();
check('os emails falhados avisam', r.avisos === 2 && a.some((x) => /^Email: 1 mensagem/.test(x.title)), { r, ultimo: a[a.length - 1] });

// --- 4. a tarefa agendada que falhou ---------------------------------------------------------------------------------
const [job] = await q(`select jobid, schedule from cron.job where jobname = 'vigia-sistema'`);
check('o vigia fica agendado de 15 em 15 minutos', job?.schedule === '*/15 * * * *', job);
await q(`insert into cron.job_run_details (jobid, status, return_message, start_time) values ($1, 'failed', 'ERROR: relation x does not exist', now() - interval '10 minutes')`, [job.jobid]);
r = await vigia();
a = await avisos();
check('a tarefa que falhou avisa, com a mensagem', r.avisos === 2 && a.some((x) => /vigia-sistema/.test(x.title) && /relation x/.test(x.body)), { r });

// --- 5. os erros do site ---------------------------------------------------------------------------------------------
for (let i = 0; i < 4; i++) await q(`insert into private.site_events (kind, name) values ('error', 'Failed to fetch dynamically imported module')`);
r = await vigia();
check('quatro erros numa hora não avisam', r.avisos === 0, r);
await q(`insert into private.site_events (kind, name) values ('error', 'Failed to fetch dynamically imported module')`);
r = await vigia();
a = await avisos();
check('cinco avisam, com o mais comum', r.avisos === 2 && a.some((x) => x.severity === 'critical' && /5 erros/.test(x.title) && /dynamically imported/.test(x.body)), { r });

// --- 6. o site sem resposta (as respostas do pg_net simulam-se: o http_get do PGlite devolve sempre o pedido 1) ------
await q(`create table if not exists net._http_response (id bigint primary key, status_code integer, error_msg text, created timestamptz default now())`);
await q(`insert into net._http_response (id, status_code) values (1, 503)`);
r = await vigia();
check('uma falha do site não avisa', r.avisos === 0 && (await q(`select falhas from private.vigia_site`))[0]?.falhas === 1, r);
r = await vigia();
a = await avisos();
check('duas falhas seguidas avisam', r.avisos === 2 && a.some((x) => /não responde/.test(x.title) && /503/.test(x.body)), { r });
await q(`update net._http_response set status_code = 200 where id = 1`);
await vigia();
check('a resposta certa volta a zero', (await q(`select falhas, respondeu_em is not null as ok from private.vigia_site`))[0]?.ok === true);

// --- 7. um canal de avisos que só falha (20261203040000) -----------------------------------------------------------
const erro190 = '400 {"error":{"message":"Expected 1 \'.\' in the input between the postcard and the payload","type":"OAuthException","code":190}}';
for (let i = 0; i < 2; i++) await q(`insert into public.notification_logs (type, context, status, detail) values ('whatsapp', 'staff_alert', 'failed', $1)`, [erro190]);
await vigia();
check('duas falhas ainda não avisam', !(await avisos()).some((x) => /WhatsApp/.test(x.title)));
await q(`insert into public.notification_logs (type, context, status, detail) values ('whatsapp', 'staff_alert', 'failed', $1)`, [erro190]);
r = await vigia();
a = (await avisos()).filter((x) => /WhatsApp/.test(x.title));
check('três falhas sem nenhum envio certo avisam os administradores, com o que fazer no erro 190', a.length === 2
  && a[0].title === 'WhatsApp: os avisos não estão a sair' && /3 envios falharam/.test(a[0].body)
  && /erro 190/.test(a[0].body) && /Integrações → WhatsApp Business/.test(a[0].body), a);
await vigia();
check('e só uma vez por dia', (await avisos()).filter((x) => /WhatsApp/.test(x.title)).length === 2);
for (let i = 0; i < 3; i++) await q(`insert into public.notification_logs (type, context, status, detail) values ('email', 'staff_alert', 'failed', 'timeout')`);
await q(`insert into public.notification_logs (type, context, status) values ('email', 'staff_alert', 'sent')`);
await vigia();
check('um canal que também entrega (um email saiu) não avisa', !(await avisos()).some((x) => x.title === 'Email: os avisos não estão a sair'));
for (let i = 0; i < 5; i++) await q(`insert into public.notification_logs (type, context, status) values ('sms', 'staff_alert', 'skipped')`);
await vigia();
check('os «sem canal configurado» (skipped) não contam como falha', !(await avisos()).some((x) => /^SMS/.test(x.title)));

// --- só o servidor chama o vigia ------------------------------------------------------------------------------------
await recusa('um administrador pela API não chama o vigia', () => como(admin1, `select private.vigia_do_sistema()`), /permission denied/);
await recusa('nem lê o que já se avisou', () => como(admin1, `select * from private.vigia_avisos`), /permission denied/);

console.log(`vigia: ${ok} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
