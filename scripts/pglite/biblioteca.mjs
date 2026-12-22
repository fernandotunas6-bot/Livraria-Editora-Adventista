// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Cenários da biblioteca livre (migração biblioteca_livre), com as migrações reais:
//   PGLITE_MODULE=… node scripts/pglite/biblioteca.mjs supabase/migrations
// Instruções em base.mjs.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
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
const catalogo = await user('catalogo@loja.ao', 'manager', { manage_catalog: true });
const encomendas = await user('encomendas@loja.ao', 'manager', { manage_orders: true });
const maria = await user('maria@exemplo.ao');

// --- 1. Os livros -----------------------------------------------------------------------------
check('a lista antiga (materiais da loja) não traz a biblioteca', (await as(null, 'select 1 from public.downloads_list()')).length === 0);
const todos = await q(`select *, private.can_download(id) as can_download from public.downloads
  where sort_order between 1000 and 2999 and external_url <> '' order by sort_order`);
const egw = todos.filter((r) => r.author === 'Ellen G. White' && r.sort_order >= 1000 && r.sort_order < 1800);
check('a biblioteca tem os livros de Ellen G. White em português', egw.length === 97, egw.length);
check('e os de outros autores adventistas', todos.length - egw.length === 25, todos.length - egw.length);
check('todos abrem a quem não tem conta', todos.every((r) => r.can_download && r.access === 'free' && r.kind === 'livro'));
check('todos têm estante, autor, fonte, descrição, tamanho e endereço de leitura',
  todos.every((r) => r.collection && r.author && r.source && r.description && Number(r.file_size) > 0 && r.slug));
check('os endereços são das duas casas oficiais', todos.every((r) =>
  /^https:\/\/(media[24]\.egwwritings\.org\/pdf\/pt_|cdn\.centrowhite\.org\.br\/home\/uploads\/|centrowhite\.org\.br\/wp-content\/uploads\/)[^ ]+\.pdf$/.test(r.external_url)),
todos.map((r) => r.external_url).filter((u) => !/egwwritings|centrowhite/.test(u)));
check('sem livros nem endereços repetidos', new Set(todos.map((r) => r.slug)).size === todos.length
  && new Set(todos.map((r) => r.external_url)).size === todos.length);
check('vêm por estantes, na ordem', todos.every((r, i) => i === 0 || r.sort_order > todos[i - 1].sort_order));
const estantes = [...new Set(todos.map((r) => r.collection))];
check('dez estantes, cada uma seguida', estantes.length === 10
  && estantes.every((c) => { const p = todos.map((r, i) => (r.collection === c ? i : -1)).filter((i) => i >= 0); return p[p.length - 1] - p[0] === p.length - 1; }), estantes);

// O catálogo inteiro: mais de cinco mil livros, e os estudos das universidades.
const lista = async (who, campos = {}) => {
  const c = { area: null, language: null, kind: null, query: null, sort: null, offset: 0, limit: 24, shelf: null, ...campos };
  return as(who, 'select * from public.library_list($1,$2,$3,$4,$5,$6,$7,$8)', [c.area, c.language, c.kind, c.query, c.sort, c.offset, c.limit, c.shelf]);
};
const areas = await as(null, 'select * from public.library_areas()');
const soma = (campo, f = () => true) => areas.filter(f).reduce((n, a) => n + Number(a[campo]), 0);
check('mais de cinco mil livros', soma('books') > 5000, soma('books'));
check('e mais de mil estudos das universidades adventistas', soma('studies') > 1000, soma('studies'));
check('catorze áreas, todas com livros', new Set(areas.map((a) => a.area)).size === 14 && soma('books', (a) => a.area === 'saude') > 20);
check('mais de setecentos em português', soma('books', (a) => a.language === 'pt') + soma('studies', (a) => a.language === 'pt') > 700);
const [mau] = await q(`select count(*)::int as n from public.downloads where external_url <> '' and external_url !~
  '^https://(media[24]\.egwwritings\.org|cdn\.centrowhite\.org\.br|centrowhite\.org\.br|www\.aplib\.org|archive\.org/download|digitalcommons\.andrews\.edu/cgi|revistas\.unasp\.edu\.br|adventista\.emnuvens\.com\.br|publicaciones\.uap\.edu\.ar|revistas\.upeu\.edu\.pe|core\.ac\.uk|docs\.adventistarchives\.org)/'`);
check('só casas conhecidas', mau.n === 0, mau);
check('todos com área, título, fonte e endereço de leitura', (await q(`select count(*)::int as n from public.downloads
  where external_url <> '' and (area = '' or title = '' or source = '' or slug is null or search_text = '')`))[0].n === 0);
const p1 = await lista(null);
check('a primeira página: 24, o total certo, português primeiro', p1.length === 24 && Number(p1[0].total) === soma('books') + soma('studies')
  && p1.every((r) => r.language === 'pt' && r.can_download), p1[0]);
const p2 = await lista(null, { offset: 24 });
check('a segunda página não repete a primeira', p2.length === 24 && !p2.some((r) => p1.some((x) => x.id === r.id)));
const sab = await lista(null, { area: 'sabado', language: 'pt', kind: 'livro' });
check('por área, língua e tipo', sab.length > 1 && sab.every((r) => r.area === 'sabado' && r.language === 'pt' && r.kind === 'livro'), sab.map((r) => r.title));
check('pesquisa sem acentos, por título e autor', (await lista(null, { query: 'historia sabado andrews' }))[0]?.title === 'História do Sábado',
  (await lista(null, { query: 'historia sabado andrews' })).map((r) => r.title));
check('pesquisa com sinais não parte nada', (await lista(null, { query: "100% _ ' -- ;" })).length >= 0);
check('nunca mais de 60 de uma vez', (await lista(null, { limit: 5000 })).length === 60);
check('por título e por ano', (await lista(null, { sort: 'ano', language: 'en' }))[0].year >= 2020);

// --- 2. Abrir um livro pelo endereço ------------------------------------------------------------
const [cc] = await as(null, `select * from public.downloads_list(null, 'caminho-a-cristo')`);
check('um só livro, pelo slug', cc?.title === 'Caminho a Cristo' && cc.external_url.endsWith('/pt_CC(SC).pdf'), cc);
check('e pelo id', (await as(null, 'select slug from public.downloads_list(null, $1)', [cc.id]))[0]?.slug === 'caminho-a-cristo');
check('o que não existe não devolve nada', (await as(null, `select 1 from public.downloads_list(null, 'nao-existe')`)).length === 0);

const abre = async (who, id, mode = 'open', ip = '') => (await as(who, 'select public.start_download($1, $2) as r', [id, mode], ip))[0].r;
const r1 = await abre(null, cc.id, 'open', '10.0.0.1');
check('start_download devolve o endereço oficial e nenhum caminho', r1.url === cc.external_url && r1.path === '' && r1.mode === 'open', r1);
check('conta uma leitura', (await q('select download_count from public.downloads where id = $1', [cc.id]))[0].download_count === 1);
for (let i = 0; i < 34; i++) await abre(null, cc.id, 'open', '10.0.0.1');
check('muitas aberturas seguidas: abre sempre, só deixa de contar',
  (await q('select download_count from public.downloads where id = $1', [cc.id]))[0].download_count === 30,
  await q('select download_count from public.downloads where id = $1', [cc.id]));

// --- 3. As regras -------------------------------------------------------------------------------
const novo = (campos, who = catalogo) => {
  const k = Object.keys(campos);
  return as(who, `insert into public.downloads (${k.join(', ')}) values (${k.map((_, i) => `$${i + 1}`).join(', ')}) returning *`, Object.values(campos));
};
const [n1] = await novo({ title: 'Manual da Igreja', external_url: ' https://exemplo.org/manual.pdf ', published: true });
check('a equipa junta um livro por endereço, e o slug sai do título', n1.slug === 'manual-da-igreja' && n1.external_url === 'https://exemplo.org/manual.pdf', n1);
const [n2] = await novo({ title: 'Manual da Igreja', external_url: 'https://exemplo.org/manual-2.pdf', published: true });
check('título repetido: o segundo fica com -2', n2.slug === 'manual-da-igreja-2', n2.slug);
const [n3] = await as(catalogo, `update public.downloads set title = 'Manual da Igreja 2026' where id = $1 returning slug`, [n1.id]);
check('mudar o título não parte a ligação já partilhada', n3.slug === 'manual-da-igreja', n3);
for (const mau of ['http://exemplo.org/a.pdf', 'javascript:alert(1)', 'https://a@exemplo.org/a.pdf', 'https://exemplo.org:8443/a.pdf',
  'https://exemplo.org/a b.pdf', 'https://exemplo.org/"onload=', 'https://localhost/a.pdf', '//exemplo.org/a.pdf', 'https://exemplo.org']) {
  await raises(`endereço recusado: ${mau}`, () => novo({ title: 'X', external_url: mau }), /downloads_external_https/);
}
await raises('pago por endereço: recusado', () => novo({ title: 'X', external_url: 'https://exemplo.org/a.pdf', access: 'paid', book_id: null }), /sempre gratuito/);
await raises('publicar sem PDF nem endereço: recusado', () => novo({ title: 'X', published: true }), /Carregue o PDF ou indique/);
await raises('quem não gere o catálogo não junta livros', () => novo({ title: 'X', external_url: 'https://exemplo.org/a.pdf' }, encomendas), /row-level security/);
await raises('um cliente também não', () => novo({ title: 'X', external_url: 'https://exemplo.org/a.pdf' }, maria), /row-level security/);
check('nem muda o endereço de um livro', (await as(maria, `update public.downloads set external_url = 'https://mau.org/x.pdf' where id = $1 returning id`, [cc.id])).length === 0);

// Trocar o endereço fica no registo de segurança.
await as(catalogo, `update public.downloads set external_url = 'https://exemplo.org/outro.pdf' where id = $1`, [cc.id]);
const registo = await q(`select * from public.security_audit_log where table_name = 'downloads' and row_id = $1`, [cc.id]);
check('mudar o endereço de um livro fica registado', registo.length === 1 && JSON.stringify(registo).includes('outro.pdf'), registo);

// Com autorização, a loja carrega o seu PDF: passa a servir esse; o endereço de fora fica para o crédito.
await as(catalogo, `update public.downloads set file_path = 'files/proprio.pdf', file_name = 'caminho.pdf' where id = $1`, [cc.id]);
const [proprio] = await as(null, `select external_url, stored, can_download from public.downloads_list(null, 'caminho-a-cristo')`);
const r2 = await abre(null, cc.id, 'open', '10.0.0.2');
check('o ficheiro próprio tem prioridade', proprio.stored && r2.path === 'files/proprio.pdf' && r2.url === '', { proprio, r2 });
await as(catalogo, 'update public.downloads set published = false where id = $1', [cc.id]);
check('despublicado: sai da lista', (await as(null, `select 1 from public.downloads_list(null, 'caminho-a-cristo')`)).length === 0);
await raises('e não abre', () => abre(null, cc.id), /já não está disponível/);

// --- As capas (20261222190000) ---------------------------------------------------------------------
const capa = async (onde, p = []) => (await q(`select title, cover from public.downloads where ${onde} order by sort_order`, p));
const classicos = await capa(`external_url ~ '^https://archive\\.org/download/([A-Za-z0-9._-]+)/\\1\\.pdf$'`);
check('os clássicos do Internet Archive levam a página de rosto', classicos.length > 3900 && classicos.every((r) => /^https:\/\/archive\.org\/download\/[\w.-]+\/page\/title_w200\.jpg$/.test(r.cover)), classicos.find((r) => !r.cover));
check('as outras editoras não: ficam com o ícone de PDF', (await capa(`external_url like '%aplib.org%' and cover <> ''`)).length === 0);
await q(`insert into public.stock_books (id, title, author, price, stock, active, cover) values
  ('capa00000000001', 'Testemunhos para a Igreja Vol. 1', 'Ellen G. White', 1000, 1, true, 'https://loja.ao/t1.webp'),
  ('capa00000000002', 'Santificação', 'Outro Autor', 1000, 1, true, 'https://loja.ao/outro.webp'),
  ('capa00000000003', 'Parábolas de Jesus', 'Ellen G. White', 1000, 1, false, 'https://loja.ao/escondido.webp')`);
await q(`update public.downloads set cover = '' where title = 'Testemunhos para a Igreja 1'`);
await q(`update public.downloads set cover = 'https://loja.ao/posta-a-mao.webp' where slug = 'maranata-o-senhor-vem'`);
await q('select private.library_covers()');
check('um livro que a loja vende leva a capa dela, mesmo escrito de outra maneira', (await capa(`title = 'Testemunhos para a Igreja 1'`))[0]?.cover === 'https://loja.ao/t1.webp');
check('outro autor com o mesmo título, ou um produto escondido, não', (await capa(`title in ('Santificação', 'Parábolas de Jesus') and language = 'pt'`)).every((r) => !r.cover.includes('loja.ao')));
check('a capa posta à mão fica', (await capa(`slug = 'maranata-o-senhor-vem'`))[0]?.cover === 'https://loja.ao/posta-a-mao.webp');

// Os títulos compridos repetidos têm endereços como «…-2»: gravar um deles (uma estrela, uma capa) não lho pode cortar.
const compridos = await q(`select id, slug from public.downloads where char_length(slug) > 80`);
await q(`update public.downloads set description = description where char_length(slug) > 80`);
const depois = new Map((await q('select id, slug from public.downloads')).map((r) => [r.id, r.slug]));
check('gravar um livro não lhe muda o endereço', compridos.length > 0 && compridos.every((r) => depois.get(r.id) === r.slug), compridos.length);

// --- 4. Correr a migração outra vez não repete nem desfaz ------------------------------------------
const antes = (await q('select count(*)::int as n from public.downloads'))[0].n;
const ficheiro = readdirSync(dir).find((f) => f.endsWith('_biblioteca_livre.sql'));
await db.exec(readFileSync(join(dir, ficheiro), 'utf8'));
check('outra vez: nenhum livro repetido', (await q('select count(*)::int as n from public.downloads'))[0].n === antes);
check('e o que a loja mudou fica', (await q(`select file_path, published from public.downloads where slug = 'caminho-a-cristo'`))[0].file_path === 'files/proprio.pdf');

console.log(`${ok} verificações passaram, ${fail} falharam`);
process.exit(fail ? 1 : 0);
