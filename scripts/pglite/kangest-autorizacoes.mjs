// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// As autorizações do KanGest (migração 20261222140000_kangest_autorizacoes), com as migrações reais:
//   PGLITE_MODULE=… node scripts/pglite/kangest-autorizacoes.mjs supabase/migrations
// O que se confere: uma autorização por conta, com um número que não muda; só o servidor emite; cada pessoa lê a sua;
// revogar fecha o KanGest à conta e fica no registo de segurança; o pedido de acesso avisa uma vez por semana; emitir para
// toda a equipa avisa cada um pelo nome, uma vez por versão; e o prazo dos dois passos vale também no KanGest.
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
const como = (sub, sql, params = [], role = 'authenticated') => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', $2, true), set_config('request.jwt.claim.sub', $1, true),
                         set_config('request.headers', '{}', true)`, [sub || '', role]);
  await tx.exec(`set local role ${role}`);
  return (await tx.query(sql, params)).rows;
});
const pessoa = async (email, nome, role = 'member', permissions = null) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  await q(`update public.profiles set name = $2, role = $3, permissions = coalesce($4::jsonb, permissions) where id = $1`,
    [u.id, nome, role, permissions ? JSON.stringify(permissions) : null]);
  return u.id;
};
const servidor = (sql, params) => como(null, sql, params, 'service_role');
const autorizar = async (id, perfil, versao, computador = false) =>
  (await servidor(`select public.kangest_autorizar($1, $2, $3, $4) a`, [id, perfil, versao, computador]))[0].a;
const eu = async (sub) => (await como(sub, `select public.kangest_eu() e`))[0].e;
const avisos = (id) => q(`select title, body from public.staff_notifications where staff_id = $1 and kind = 'kangest_autorizacao' order by created_at, title`, [id]);

const admin = await pessoa('admin@x.ao', 'Direcção', 'admin');
const outroAdmin = await pessoa('admin2@x.ao', 'Segunda Direcção', 'admin');
const definicoes = await pessoa('def@x.ao', 'Sara Definições', 'manager', { manage_settings: true });
const pessoal = await pessoa('pessoal@x.ao', 'Paulo Pessoal', 'manager', { manage_users: true });
const caixa = await pessoa('caixa@x.ao', 'Ana Caixa', 'manager', { kangest_caixa: true });
const cliente = await pessoa('cliente@x.ao', 'Marta Cliente');

// --- emitir ---------------------------------------------------------------------------------------------------------
const a1 = await autorizar(caixa, 'CAIXA', '1.4.17');
check('a primeira autorização: número, nome, perfil e versão', a1.nova && /^KG-\d{4}-00001$/.test(a1.numero) && a1.nome === 'Ana Caixa'
  && a1.perfil === 'CAIXA' && a1.ambito === 'livraria' && a1.estado === 'activa' && a1.versao === '1.4.17', a1);
const a2 = await autorizar(caixa, 'CAIXA', '', true);
check('a mesma conta guarda o número; a versão vazia não apaga a que havia; conta o computador',
  !a2.nova && a2.numero === a1.numero && a2.versao === '1.4.17' && a2.computadores === 1, a2);
const [log] = await q(`select summary, alerted from public.security_audit_log where table_name = 'kangest_autorizacoes' order by at desc limit 1`);
check('um computador novo fica no registo de segurança', /KanGest novo ligado com a conta de Ana Caixa/.test(log?.summary || ''), log);
const c1 = await autorizar(cliente, null, '1.4.17');
check('uma conta de cliente: autorizada para a sua empresa, sem perfil da livraria', c1.ambito === 'empresa' && c1.perfil === null && c1.numero !== a1.numero, c1);
await recusa('uma conta que não existe', () => autorizar('00000000-0000-0000-0000-000000000000', null, '1'), /não encontrada/);
await recusa('um perfil inventado', () => autorizar(pessoal, 'DONO', '1'), /check|perfil/);

// --- quem lê e quem escreve -----------------------------------------------------------------------------------------
for (const role of ['anon', 'authenticated']) {
  await recusa(`${role}: não emite`, () => como(cliente, `select public.kangest_autorizar($1, 'ADMIN', '1', false)`, [cliente], role), /permission denied/);
  await recusa(`${role}: não pede em nome de outro`, () => como(cliente, `select public.kangest_pedir_acesso($1, '')`, [caixa], role), /permission denied/);
}
await recusa('ninguém escreve na tabela', () => como(cliente, `update public.kangest_autorizacoes set perfil = 'ADMIN'`), /permission denied/);
await recusa('o público não lê', () => como(null, `select * from public.kangest_autorizacoes`, [], 'anon'), /permission denied/);
check('cada pessoa lê só a sua', (await como(cliente, `select numero from public.kangest_autorizacoes`)).length === 1);
check('quem gere as configurações lê todas', (await como(definicoes, `select numero from public.kangest_autorizacoes`)).length === 2);
check('quem só gere pessoal não lê as dos outros', (await como(pessoal, `select numero from public.kangest_autorizacoes`)).length === 0);

// --- pedir acesso ----------------------------------------------------------------------------------------------------
const pedir = async (id, nota) => (await servidor(`select public.kangest_pedir_acesso($1, $2) p`, [id, nota]))[0].p;
check('o pedido avisa', await pedir(cliente, 'Trabalho na loja do Lubango') === true);
check('e avisa os administradores e quem gere os utilizadores, com a nota',
  (await avisos(admin)).length === 1 && (await avisos(pessoal)).length === 1 && /Lubango/.test((await avisos(admin))[0].body)
  && (await avisos(definicoes)).length === 0, await avisos(admin));
check('outra vez na mesma semana: não volta a avisar', await pedir(cliente, 'outra vez') === false && (await avisos(admin)).length === 1);
await recusa('sem autorização, não há pedido', () => pedir(pessoal, ''), /Abra primeiro/);

// --- revogar ---------------------------------------------------------------------------------------------------------
const [doCaixa] = await q(`select id from public.kangest_autorizacoes where profile_id = $1`, [caixa]);
const estado = (sub, id, activa, motivo = '') => como(sub, `select public.kangest_autorizacao_estado($1, $2, $3)`, [id, activa, motivo]);
await recusa('um cliente não revoga', () => estado(cliente, doCaixa.id, false), /Sem permissão/);
await recusa('quem só gere pessoal não revoga', () => estado(pessoal, doCaixa.id, false), /Sem permissão/);
check('antes: a caixa entra no KanGest', (await eu(caixa)).perfil === 'CAIXA');
await estado(definicoes, doCaixa.id, false, 'Saiu da loja');
const e1 = await eu(caixa);
check('revogada: a conta deixa de ter perfil no KanGest', e1.perfil === null && e1.revogada === true && e1.mfa === true, e1);
const rev = await autorizar(caixa, 'CAIXA', '1.4.18', true);
check('uma revogada não se renova sozinha', rev.estado === 'revogada' && rev.versao === '1.4.17' && rev.computadores === 1, rev);
await recusa('nem pede acesso', () => pedir(caixa, ''), /revogada/);
const [seg] = await q(`select summary, alerted, changes from public.security_audit_log where summary like 'Autorização do KanGest revogada%'`);
check('a revogação fica no registo de segurança, com aviso', /Ana Caixa/.test(seg?.summary || '') && seg.alerted === true, seg);
await estado(admin, doCaixa.id, true);
check('dada outra vez: a conta volta a entrar', (await eu(caixa)).perfil === 'CAIXA');
await autorizar(admin, 'ADMIN', '1.4.17');
await autorizar(outroAdmin, 'ADMIN', '1.4.17');
const [doAdmin] = await q(`select id from public.kangest_autorizacoes where profile_id = $1`, [admin]);
await recusa('ninguém revoga a sua', () => estado(admin, doAdmin.id, false), /sua própria/);
await recusa('um gestor não revoga a de um administrador', () => estado(definicoes, doAdmin.id, false), /Só um administrador/);
await estado(outroAdmin, doAdmin.id, false);
check('um administrador revoga a de outro', (await eu(admin)).perfil === null);
await estado(outroAdmin, doAdmin.id, true);

// --- toda a equipa ---------------------------------------------------------------------------------------------------
const todos = async (sub, versao) => (await como(sub, `select public.kangest_autorizar_equipa($1) n`, [versao]))[0].n;
await recusa('um cliente não emite para a equipa', () => todos(cliente, '1.4.17'), /Sem permissão/);
await recusa('sem versão, nada', () => todos(admin, ' '), /Falta a versão/);
check('emite para quem falta (Sara, Paulo): os outros já a têm nesta versão', await todos(admin, '1.4.17') === 2);
const daSara = await avisos(definicoes);
check('cada um é cumprimentado pelo nome, com o número', /^Olá, Sara: o seu KanGest 1\.4\.17 está autorizado$/.test(daSara[0]?.title || '') && /KG-\d{4}-\d{5}/.test(daSara[0].body), daSara);
check('a segunda vez não avisa ninguém', await todos(admin, '1.4.17') === 0);
check('uma versão nova avisa toda a equipa', await todos(admin, '1.4.18') === 5);
check('o perfil é o do site', (await q(`select perfil from public.kangest_autorizacoes where profile_id = $1`, [caixa]))[0].perfil === 'CAIXA');

// --- a regra de quem liga computadores ---------------------------------------------------------------------------------
check('por omissão, toda a equipa', (await q(`select column_default d from information_schema.columns where table_name = 'site_settings' and column_name = 'kangest_autorizar'`))[0].d.startsWith("'equipa'"));

// --- os dois passos também valem no KanGest ----------------------------------------------------------------------------
await q(`update private.staff_mfa_policy set obrigatoria_admin = true, enforce_after_admin = now() - interval '1 day', updated = now()`);
const semPassos = await eu(admin);
check('passado o prazo, o administrador sem os dois passos não entra no KanGest', semPassos.perfil === null && semPassos.mfa === false && semPassos.revogada === false, semPassos);

console.log(`kangest-autorizacoes: ${ok} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
