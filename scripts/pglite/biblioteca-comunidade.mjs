// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Cenários da Biblioteca dentro da Comunidade (migração biblioteca_na_comunidade): gostos, avaliações, comentários, quem
// descarrega, novidades das fontes e cópias. Instruções em base.mjs.
import { freshDb } from './base.mjs';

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
const db = await freshDb(process.argv[2]);
const q = async (s, p = []) => (await db.query(s, p)).rows;
const as = (sub, sql, params = [], papel = sub ? 'authenticated' : 'anon') => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', $2, true), set_config('request.jwt.claim.sub', $1, true),
                         set_config('request.headers', '{}', true)`, [sub || '', papel]);
  await tx.exec(`set local role ${papel}`);
  return (await tx.query(sql, params)).rows;
});
const user = async (email, role = 'member', permissions = null) => {
  const [u] = await q('insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id', [email]);
  if (role !== 'member') await q('update public.profiles set role = $2, permissions = $3 where id = $1', [u.id, role, permissions]);
  return u.id;
};
const ana = await user('ana@exemplo.ao');
const rui = await user('rui@exemplo.ao');
const eva = await user('eva@exemplo.ao');
const catalogo = await user('catalogo@loja.ao', 'manager', { manage_catalog: true });
if (!(await q('select 1 from public.site_settings')).length) await q('insert into public.site_settings (site_name) values (\'Livraria\')');
const [cc] = await q(`select id from public.downloads where slug = 'caminho-a-cristo'`);
const livro = async () => (await as(null, `select likes_count, rating, rating_count from public.downloads_list(null, 'caminho-a-cristo')`))[0];

// --- 1. Gostos e avaliações -------------------------------------------------------------------
await as(ana, 'insert into public.library_likes (download_id) values ($1)', [cc.id]);
await as(rui, 'insert into public.library_likes (download_id) values ($1)', [cc.id]);
check('dois gostos', (await livro()).likes_count === 2, await livro());
await raises('só um gosto por conta', () => as(ana, 'insert into public.library_likes (download_id) values ($1)', [cc.id]), /duplicate|unique/i);
await as(rui, 'delete from public.library_likes where download_id = $1', [cc.id]);
check('tirar o gosto desconta', (await livro()).likes_count === 1);
await as(ana, 'insert into public.library_ratings (download_id, stars) values ($1, 5)', [cc.id]);
await as(rui, 'insert into public.library_ratings (download_id, stars) values ($1, 2)', [cc.id]);
check('média de 5 e 2', Number((await livro()).rating) === 3.5 && (await livro()).rating_count === 2, await livro());
await as(rui, 'update public.library_ratings set stars = 4 where download_id = $1', [cc.id]);
check('mudar a avaliação muda a média, não a conta', Number((await livro()).rating) === 4.5 && (await livro()).rating_count === 2, await livro());
await raises('seis estrelas não', () => as(eva, 'insert into public.library_ratings (download_id, stars) values ($1, 6)', [cc.id]), /stars|check/i);
await raises('ninguém avalia por outro', () => as(eva, 'insert into public.library_ratings (user_id, download_id, stars) values ($1, $2, 1)', [ana, cc.id]), /row-level|policy/i);
await raises('sem conta não se gosta', () => as(null, 'insert into public.library_likes (download_id) values ($1)', [cc.id]), /permission/i);
check('ninguém vê as avaliações dos outros', (await as(eva, 'select 1 from public.library_ratings')).length === 0);
await as(catalogo, 'update public.downloads set likes_count = 900, rating_sum = 900 where id = $1', [cc.id]);
check('nem a equipa muda os totais à mão', (await livro()).likes_count === 1 && Number((await livro()).rating) === 4.5);
const topo = await as(null, `select slug from public.library_list(p_sort => 'gostos', p_limit => 1)`);
check('os mais gostados primeiro', topo[0].slug === 'caminho-a-cristo', topo);

// --- 2. Comentar --------------------------------------------------------------------------------
await as(eva, `insert into public.community_posts (body, download_id) values ('Li este livro num sábado à tarde.', $1)`, [cc.id]);
check('uma conta nova comenta um livro da Biblioteca', (await as(null, 'select posts from public.library_talk($1)', [[cc.id]]))[0]?.posts == 1);
await raises('mas criar outra publicação continua a ser dos Leitores',
  () => as(eva, `insert into public.community_posts (body) values ('Olá a todos os leitores.')`), /Leitores da comunidade/);

// --- 3. Quem descarrega ----------------------------------------------------------------------------
const baixa = (who) => as(who, `select public.start_download($1, 'download') as r`, [cc.id]).then((r) => r[0].r);
const acesso = (who) => as(who, 'select public.library_access() as r').then((r) => r[0].r);
await q(`insert into public.stock_books (id, title, price, stock, active, featured) values
  ('livrodestaque01', 'Em destaque', 5000, 9, true, true), ('livroescolhido1', 'Escolhido', 3000, 9, true, false), ('livronormal0001', 'Normal', 1000, 9, true, false)`);
await q(`update public.site_settings set library_download_books = '{livroescolhido1}'`);
await raises('sem conta não descarrega', () => baixa(null), /é para clientes/);
await raises('com conta mas sem compra também não', () => baixa(ana), /é para clientes/);
check('mas ler lê toda a gente', (await as(null, `select public.start_download($1, 'open') as r`, [cc.id]))[0].r.url.includes('CC(SC)'));
const a0 = await acesso(ana);
check('a página sabe que livros dão acesso: primeiro o escolhido, depois os em destaque',
  !a0.allowed && a0.rule === 'compra' && a0.books[0] === 'livroescolhido1' && a0.books.includes('livrodestaque01') && !a0.books.includes('livronormal0001'), a0);
const svc = (sql, params = [], actor = null) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', 'service_role', true), set_config('request.jwt.claim.sub', '', true),
                         set_config('request.headers', $1, true)`, [JSON.stringify(actor ? { 'x-actor-id': actor } : {})]);
  await tx.exec('set local role service_role');
  return (await tx.query(sql, params)).rows;
});
const caixa = await user('caixa@loja.ao', 'manager', { manage_orders: true, confirm_payments: true });
await q(`insert into public.payment_methods (name, code, type, enabled) values ('Transferência Bancária', 'transferencia', 'transfer', true)`);
let seq = 0;
const encomenda = async (quem, livroId, pagar = false) => {
  seq += 1;
  const [{ email }] = await q('select email from auth.users where id = $1', [quem]);
  const [{ o }] = await svc('select public.place_order($1::jsonb, $2::jsonb, $3::jsonb) as o', [
    JSON.stringify({ order_number: `ENC-B${seq}`, customer_email: email, customer_name: 'Cliente', customer_id: quem, phone: '923000000',
      payment_method_code: 'transferencia', payment_method_name: 'Transferência Bancária', delivery_status: 'received', status: 'pending', shipping_method: 'pickup' }),
    JSON.stringify([{ book_id: livroId, quantity: 1 }]), JSON.stringify({ method: 'pickup', free_threshold: 20000, cost: 1500, express_cost: 0 })]);
  if (pagar) await paga(o);
  return o;
};
const paga = (o) => svc('select public.order_payment_record($1, $2::numeric) as r', [o.id, o.total], caixa);
const e1 = await encomenda(ana, 'livrodestaque01');
await raises('encomenda por pagar não chega', () => baixa(ana), /é para clientes/);
await paga(e1);
check('paga: descarrega', (await baixa(ana)).url.includes('CC(SC)') && (await acesso(ana)).allowed);
await q(`update public.stock_books set featured = false where id = 'livrodestaque01'`);
check('o livro sai do destaque e o direito fica', (await acesso(ana)).allowed);
await encomenda(rui, 'livronormal0001', true);
await raises('um livro que não está em destaque não dá', () => baixa(rui), /é para clientes/);
await q(`update public.site_settings set library_download_rule = 'clientes'`);
check('com a regra «clientes», qualquer compra paga dá', (await baixa(rui)).url !== '');
await q(`update public.site_settings set library_download_rule = 'conta'`);
check('com a regra «conta», basta entrar', (await baixa(eva)).url !== '');
await raises('e sem conta não', () => baixa(null), /é para clientes/);
await q(`update public.site_settings set library_download_rule = 'todos'`);
check('com a regra «todos», toda a gente', (await baixa(null)).url !== '');
await raises('uma regra inventada não entra', () => q(`update public.site_settings set library_download_rule = 'xpto'`), /check/i);
await q(`update public.site_settings set library_download_rule = 'compra'`);
const [excerto] = await as(catalogo, `insert into public.downloads (title, file_path, file_name, book_id, published) values ('Excerto', 'files/e.pdf', 'e.pdf', 'livronormal0001', true) returning id`);
check('o excerto de um produto descarrega sempre', (await as(null, `select public.start_download($1, 'download') as r`, [excerto.id]))[0].r.path === 'files/e.pdf');

// --- 4. Novidades --------------------------------------------------------------------------------
const junta = (fonte, itens, papel = 'service_role', erro = '') => as('', 'select public.library_add($1, $2::jsonb, $3) as n', [fonte, JSON.stringify(itens), erro], papel).then((r) => r[0].n);
const item = { title: 'Um estudo novo sobre a graça', author: 'Autor Novo', area: 'salvacao', language: 'pt', year: 2026, url: 'https://revistas.unasp.edu.br/kerygma/article/download/9999/9999', license: 'cc-by', edition: 'v. 21 n. 1' };
await raises('o público não junta livros', () => junta('kerygma', [item], 'authenticated'), /permission|permissão/i);
check('um título novo entra', await junta('kerygma', [item]) === 1);
check('o mesmo não entra duas vezes', await junta('kerygma', [item, { ...item, url: 'https://revistas.unasp.edu.br/kerygma/article/download/9999/10000' }]) === 0);
const [ent] = await as(null, `select title, collection, source, kind, license, total from public.library_list(p_query => 'estudo novo graca')`);
check('fica publicado, com estante, casa e licença', ent?.collection === 'Kerygma' && ent.source === 'UNASP' && ent.kind === 'estudo' && ent.license === 'cc-by', ent);
check('e aparece primeiro nas novidades', (await as(null, `select title from public.library_list(p_sort => 'novos', p_limit => 1)`))[0].title === item.title);
check('o que vem da pesquisa geral espera pela equipa', await junta('internet-archive', [{ title: 'An old book', author: 'Someone', area: 'historia', language: 'en', year: 1900, url: 'https://archive.org/download/oldbook/oldbook.pdf', license: '' }]) === 1
  && (await as(null, `select 1 from public.library_list(p_query => 'an old book someone')`)).length === 0);
await junta('praxis-teologica', [], 'service_role', 'A revista não respondeu (503).');
const fontes = await as(catalogo, 'select id, last_new, total_new, last_error, last_ok from public.library_sources order by sort_order');
check('o painel vê o que entrou e o que falhou', fontes.length === 7 && fontes[0].total_new === 1 && fontes.find((f) => f.id === 'praxis-teologica').last_error.includes('503')
  && fontes.find((f) => f.id === 'praxis-teologica').last_ok === null, fontes);
check('um cliente não vê as fontes', (await as(ana, 'select 1 from public.library_sources')).length === 0);
await as(catalogo, `update public.library_sources set enabled = false where id = 'berit-olam'`);
check('a equipa desliga uma fonte', (await q(`select enabled from public.library_sources where id = 'berit-olam'`))[0].enabled === false);
await raises('mas não lhe muda o endereço', () => as(catalogo, `update public.library_sources set url = 'https://mau.org/x' where id = 'berit-olam'`), /permission/i);

// --- 5. Cópias -----------------------------------------------------------------------------------
const copiar = (id = null, n = 5) => as('', 'select * from public.library_copy_next($1, $2)', [id, n], 'service_role');
const c5 = await copiar();
check('o que se copia tem licença e vem das casas certas', c5.length === 5 && c5.every((r) => /aplib|unasp|emnuvens|uap|upeu/.test(r.external_url)) && Number(c5[0].room_bytes) === 500 * 1048576, c5);
check('Ellen White lê-se na casa oficial: nunca se copia', (await copiar(cc.id)).length === 0);
await q(`update public.downloads set file_path = 'files/copia.pdf', copied_at = now(), file_size = 499 * 1048576::bigint where id = $1`, [c5[0].id]);
check('o espaço desconta', Number((await copiar())[0].room_bytes) === 1048576);
await q('update public.site_settings set library_copy_mb = 0');
check('com o limite a zero não se copia nada', (await copiar()).length === 0);
await raises('só o servidor pede cópias', () => as(ana, 'select * from public.library_copy_next()'), /permission/i);

console.log(`${ok} verificações passaram, ${fail} falharam`);
process.exit(fail ? 1 : 0);
