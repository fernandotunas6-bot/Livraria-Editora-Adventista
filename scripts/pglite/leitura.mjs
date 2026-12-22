// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Cenários da leitura (migração leitura_planos_e_conversas): a conversa de cada livro, a estante, as notas, os planos com
// agendamento automático, o calendário e os lembretes, com as migrações reais:
//   PGLITE_MODULE=… node scripts/pglite/leitura.mjs supabase/migrations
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
const as = (sub, sql, params = [], ip = '') => db.transaction(async (tx) => {
  const role = sub ? 'authenticated' : 'anon';
  await tx.query(`select set_config('request.jwt.claim.role', $2, true), set_config('request.jwt.claim.sub', $1, true),
                         set_config('request.headers', $3, true)`, [sub || '', role, JSON.stringify(ip ? { 'cf-connecting-ip': ip } : {})]);
  await tx.exec(`set local role ${role}`);
  return (await tx.query(sql, params)).rows;
});
const user = async (email, role = 'member', permissions = null) => {
  const [u] = await q('insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id', [email]);
  if (role !== 'member') await q('update public.profiles set role = $2, permissions = $3 where id = $1', [u.id, role, permissions]);
  return u.id;
};
const maria = await user('maria@exemplo.ao', 'manager', { manage_orders: true });
const joao = await user('joao@exemplo.ao');
const [livro] = await q(`select id, slug, title from public.downloads where slug = 'caminho-a-cristo'`);
const [outro] = await q(`select id from public.downloads where slug = 'educacao'`);
const hoje = (await q(`select ((now() at time zone 'Africa/Luanda')::date)::text as d`))[0].d;
const dia = (n) => { const d = new Date(`${hoje}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// --- 1. A conversa de cada livro ------------------------------------------------------------------
const publica = (who, c) => as(who, `insert into public.community_posts (user_id, body, quote, quote_page, download_id, parent_id)
  values ($1, $2, $3, $4, $5, $6) returning id, download_id`, [who, c.body, c.quote || '', c.page || '', c.livro || null, c.pai || null]);
const [p1] = await publica(maria, { body: 'Este capítulo mudou a minha semana.', quote: 'Deus é amor.', page: '9', livro: livro.id });
await publica(maria, { body: 'Outra conversa.', livro: outro.id });
const doLivro = await as(null, `select * from public.community_list(p_download_id => $1)`, [livro.id]);
check('a conversa de um livro só traz as desse livro', doLivro.length === 1 && doLivro[0].id === p1.id);
check('com o título e o endereço de leitura', doLivro[0].library_title === livro.title && doLivro[0].library_slug === 'caminho-a-cristo' && doLivro[0].quote_page === '9');
check('sem email nem id da conta', !('user_id' in doLivro[0]) && !JSON.stringify(doLivro[0]).includes('exemplo.ao'));
const [r1] = await publica(maria, { body: 'E continuo a pensar nele.', pai: p1.id });
check('a resposta herda o livro', r1.download_id === livro.id, r1);
check('a publicação aberta também o traz', (await as(null, 'select library_slug from public.community_thread($1)', [p1.id]))[0].library_slug === 'caminho-a-cristo');
await raises('livro que não está na Biblioteca', () => publica(maria, { body: 'Olá', livro: 'nao-existe' }), /Biblioteca|foreign key/);
check('a pesquisa encontra pelo título do livro', (await as(null, `select id from public.community_list(p_query => 'Caminho a Cristo')`)).length === 1);
check('quantas publicações tem cada livro', Number((await as(null, 'select * from public.library_talk($1)', [[livro.id, outro.id]])).find((x) => x.download_id === livro.id).posts) === 2);
check('o pedido antigo (sem livro) continua a funcionar', (await as(null, `select id from public.community_list(p_topic => null, p_kind => null, p_sort => 'recentes', p_book_id => null, p_query => null, p_before => null, p_offset => 0, p_limit => 20)`)).length === 2);

// --- 2. A estante e as notas ------------------------------------------------------------------------
await as(joao, 'insert into public.library_shelf (download_id, saved, page, total) values ($1, true, 12, 88)', [livro.id]);
check('a estante é de quem a tem', (await as(joao, 'select page from public.library_shelf')).length === 1 && (await as(maria, 'select page from public.library_shelf')).length === 0);
await raises('não se escreve na estante de outra pessoa', () => as(joao, 'insert into public.library_shelf (user_id, download_id) values ($1, $2)', [maria, livro.id]), /row-level security/);
await raises('um visitante não tem estante', () => as(null, 'select 1 from public.library_shelf'), /permission denied/);
await as(joao, `insert into public.library_notes (download_id, page, quote, note) values ($1, 9, 'Deus é amor.', 'Reler no sábado')`, [livro.id]);
check('as notas são privadas, também para a equipa', (await as(joao, 'select 1 from public.library_notes')).length === 1 && (await as(maria, 'select 1 from public.library_notes')).length === 0);
await raises('nota vazia', () => as(joao, 'insert into public.library_notes (download_id) values ($1)', [livro.id]), /library_notes_something/);

// --- 3. Os planos -------------------------------------------------------------------------------------
const novoPlano = async (who, c) => (await as(who, `insert into public.reading_plans (download_id, kind, title, unit, total, weekdays, start_date, end_date, remind_at)
  values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning *`, [c.livro === undefined ? livro.id : c.livro, c.kind || 'livro', c.title || 'Caminho a Cristo', c.unit || 'paginas', c.total || 88,
  c.weekdays || [0, 1, 2, 3, 4, 5, 6], c.start || hoje, c.end || dia(9), c.remind || null]))[0];
const parte = async (id, d = hoje) => (await q('select private.reading_plan_part(p, $2::date)::text as r from public.reading_plans p where id = $1', [id, d]))[0].r;
const plano = await novoPlano(joao, {});
check('88 páginas em 10 dias: 9 hoje', await parte(plano.id) === '[1,10)', await parte(plano.id));
const feito = async (who, id, page = null, undo = false) => (await as(who, 'select * from public.reading_plan_done($1, $2, $3)', [id, page, undo]))[0];
check('marcar o dia avança a parte dele', (await feito(joao, plano.id)).progress === 9);
check('marcar até uma página soma no mesmo dia', (await feito(joao, plano.id, 20)).progress === 20
  && (await as(joao, 'select amount from public.reading_plan_days'))[0].amount === 20);
check('desfazer volta atrás', (await feito(joao, plano.id, null, true)).progress === 0 && (await as(joao, 'select 1 from public.reading_plan_days')).length === 0);
check('quem se atrasa recebe a conta refeita', await parte(plano.id, dia(5)) === '[1,19)', await parte(plano.id, dia(5)));
check('depois da data, o que falta fica para hoje', await parte(plano.id, dia(30)) === '[1,89)', await parte(plano.id, dia(30)));
check('acabar o livro conclui o plano', (await feito(joao, plano.id, 500)).status === 'concluido');
check('desfazer volta a abri-lo', (await feito(joao, plano.id, null, true)).status === 'activo');
await raises('o plano de outra pessoa', () => feito(maria, plano.id), /já não existe/);
check('nem se vê', (await as(maria, 'select 1 from public.reading_plans')).length === 0);
await raises('os dias só se escrevem pela função', () => as(joao, 'insert into public.reading_plan_days (plan_id, day, amount) values ($1, current_date, 5)', [plano.id]), /permission denied/);
await raises('sem dias da semana', () => novoPlano(joao, { weekdays: [] }), /weekdays/);
await raises('dia que não existe', () => novoPlano(joao, { weekdays: [7] }), /weekdays/);
await raises('a data final antes da inicial', () => novoPlano(joao, { end: dia(-1) }), /dates/);
const dow = new Date(`${hoje}T12:00:00Z`).getUTCDay();
const folga = await novoPlano(joao, { weekdays: [(dow + 1) % 7], end: dia(20) });
check('num dia que não é de leitura não há parte', await parte(folga.id) === null);

// --- 4. Os lembretes ------------------------------------------------------------------------------------
const as8 = `(date '${hoje}' + time '08:05') at time zone 'Africa/Luanda'`;
const lembra = async (quando = as8) => (await q(`select private.reading_reminders(${quando}) as n`))[0].n;
await q(`update public.reading_plans set remind_at = '08:00' where id = any($1)`, [[plano.id, folga.id]]);
check('antes da hora não lembra', await lembra(`(date '${hoje}' + time '07:50') at time zone 'Africa/Luanda'`) === 0);
check('à hora lembra o plano do dia, e só esse', await lembra() === 1);
const [aviso] = await q(`select kind, title, body, href from public.customer_notifications where customer_id = $1`, [joao]);
check('o aviso diz as páginas', aviso.kind === 'leitura' && aviso.body === 'Caminho a Cristo: páginas 1 a 9.' && aviso.href === '/leitura', aviso);
check('uma vez por dia', await lembra() === 0);
await q('update public.reading_plans set last_reminded = null where id = $1', [plano.id]);
const licao = await novoPlano(joao, { livro: null, kind: 'licao', title: 'Lição da Escola Sabatina', unit: 'minutos', total: 15, end: dia(60), remind: '06:00' });
await feito(joao, plano.id);
check('quem já leu não recebe; a lição lembra', await lembra() === 1 && (await q(`select body from public.customer_notifications where customer_id = $1 order by created_at desc, id limit 5`, [joao])).some((a) => /lição de hoje/.test(a.body)));
check('um plano por minutos marca-se uma vez', (await feito(joao, licao.id)).status === 'activo' && (await q('select amount from public.reading_plan_days where plan_id = $1', [licao.id]))[0].amount === 15);
check('ficou agendado', (await q(`select schedule from cron.job where jobname = 'lembretes-de-leitura'`)).length === 1);

// --- 5. O calendário --------------------------------------------------------------------------------------
const codigo = async (who, novo = false) => (await as(who, 'select public.reading_calendar_token($1) as t', [novo]))[0].t;
const c1 = await codigo(joao);
check('o código é longo e fica o mesmo', /^[a-f0-9]{64}$/.test(c1) && await codigo(joao) === c1);
check('mudar o endereço troca-o', await codigo(joao, true) !== c1);
await raises('a tabela dos códigos não se lê', () => as(joao, 'select token from public.reading_calendars'), /permission denied/);
await raises('sem sessão não há código', () => as(null, 'select public.reading_calendar_token(false)'), /permission denied/);

console.log(`${ok} verificações passaram, ${fail} falharam`);
process.exit(fail ? 1 : 0);
