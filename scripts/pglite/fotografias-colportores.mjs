// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Cenários da migração 20261130140000_fotografias_dos_colportores, com as migrações reais:
//   PGLITE_MODULE=… node scripts/pglite/fotografias-colportores.mjs supabase/migrations
// Instruções em base.mjs e em docs/COLPORTAGEM.md («As fotografias dos colportores»).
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
const como = (role, sub, email, sql, params = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', $1, true), set_config('request.jwt.claim.sub', $2, true),
                         set_config('request.jwt.claim.email', $3, true), set_config('request.headers', '{}', true)`, [role, sub || '', email || '']);
  await tx.exec(`set local role ${role}`);
  return (await tx.query(sql, params)).rows;
});
const anon = (sql, params) => como('anon', '', '', sql, params);
const user = async (email, role = 'member', permissions = {}) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  await q(`update public.profiles set role = $2, permissions = $3::jsonb where id = $1`, [u.id, role, JSON.stringify(permissions)]);
  return { id: u.id, email };
};
const as = (u, sql, params) => como('authenticated', u.id, u.email, sql, params);

// Pessoas: a equipa da colportagem, a do catálogo, um cliente e dois colportores com conta.
const gestor = await user('gestor@loja.ao', 'manager', { manage_colporteurs: true });
const catalogo = await user('catalogo@loja.ao', 'manager', { manage_catalog: true });
const cliente = await user('cliente@exemplo.ao');
const contaA = await user('ana@colportor.ao');
const contaB = await user('bento@colportor.ao');

const colportor = async (code, nome, telefone, conta) => {
  const [c] = await q(`insert into public.colporteurs (code, full_name, phone, status, profile_id, start_date)
    values ($1, $2, $3, 'activo', $4, '2026-02-01') returning id`, [code, nome, telefone, conta.id]);
  return c.id;
};
const A = await colportor('CPT-0101', 'Ana Colportora', '923100001', contaA);
const B = await colportor('CPT-0102', 'Bento Colportor', '923100002', contaB);
const SITE = 'https://abc.supabase.co/storage/v1/object/public/media';
const foto = (id, f = 'foto.jpg') => `${SITE}/colporteurs/${id}/${f}`;
const eventos = async (id) => q(`select detail from public.colporteur_events where colporteur_id = $1 and kind = 'fotografia' order by id`, [id]);

// 1. As colunas ----------------------------------------------------------------------------------------------------
const [antes] = await q(`select photo, photo_ads from public.colporteurs where id = $1`, [A]);
check('sem fotografia por omissão, e sem autorização para a publicidade', antes.photo === '' && antes.photo_ads === false, antes);
await raises('a fotografia é um endereço https', () => q(`update public.colporteurs set photo = 'http://x.ao/f.jpg' where id = $1`, [A]), /colporteurs_photo_check/);

// 2. O Storage: a pasta de cada colportor -------------------------------------------------------------------------
const [balde] = await q(`select count(*)::int as n from storage.buckets where id = 'media'`);
if (!balde.n) await q(`insert into storage.buckets (id, name, public) values ('media', 'media', true)`);
const envia = (u, nome) => as(u, `insert into storage.objects (bucket_id, name) values ('media', $1) returning name`, [nome]);
check('a equipa da colportagem carrega na pasta de qualquer colportor', (await envia(gestor, `colporteurs/${A}/equipa.jpg`)).length === 1);
check('o colportor carrega na sua pasta', (await envia(contaA, `colporteurs/${A}/eu.jpg`)).length === 1);
await raises('o colportor não carrega na pasta de outro', () => envia(contaA, `colporteurs/${B}/intruso.jpg`), /row-level security|permission/);
await raises('um cliente não carrega fotografias de colportores', () => envia(cliente, `colporteurs/${A}/x.jpg`), /row-level security|permission/);
await raises('a equipa do catálogo também não', () => envia(catalogo, `colporteurs/${A}/y.jpg`), /row-level security|permission/);
check('as outras pastas continuam como estavam (o catálogo nas capas)', (await envia(catalogo, `stock_books/l1/capa.jpg`)).length === 1);

// 3. A equipa grava a fotografia e a autorização na ficha -----------------------------------------------------------
await as(gestor, `update public.colporteurs set photo = $2, photo_ads = true where id = $1`, [A, foto(A)]);
const [gravada] = await q(`select photo, photo_ads from public.colporteurs where id = $1`, [A]);
check('a equipa grava a fotografia', gravada.photo === foto(A), gravada);
check('e a autorização para a publicidade', gravada.photo_ads === true);
const ev1 = await eventos(A);
check('o histórico regista a fotografia carregada pela equipa', ev1.some((e) => e.detail.accao === 'carregada' && e.detail.pelo === 'equipa'), ev1);
check('e a autorização para a publicidade', ev1.some((e) => e.detail.publicidade === true), ev1);

// 4. O cartão e a verificação -------------------------------------------------------------------------------------
const [{ c: cartao }] = await as(gestor, `select public.colporteur_card($1::uuid) as c`, [A]);
check('o cartão leva a fotografia', cartao.photo === foto(A), cartao);
const [{ v: verif }] = await anon(`select public.colporteur_verify($1, $2) as v`, ['CPT-0101', cartao.card_check]);
check('a verificação pública mostra a fotografia', verif.found === true && verif.photo === foto(A), verif);
const [{ v: errada }] = await anon(`select public.colporteur_verify($1, $2) as v`, ['CPT-0101', 'ERRADO00']);
check('sem os dois códigos certos, nada (nem a fotografia)', errada.found === false && errada.photo === undefined, errada);

// 5. O próprio colportor troca a sua ------------------------------------------------------------------------------
const [{ r }] = await as(contaB, `select public.colporteur_my_photo($1) as r`, [foto(B, 'eu-1.jpg')]);
check('o colportor grava a sua fotografia', r.photo === foto(B, 'eu-1.jpg'), r);
const evB = await eventos(B);
check('o histórico diz que foi o colportor', evB.some((e) => e.detail.accao === 'carregada' && e.detail.pelo === 'colportor'), evB);
await raises('só da sua pasta no Storage do site', () => as(contaB, `select public.colporteur_my_photo($1)`, [foto(A, 'roubada.jpg')]), /Carregue a fotografia/);
await raises('um endereço de fora não serve', () => as(contaB, `select public.colporteur_my_photo($1)`, ['https://exemplo.com/b.jpg']), /Carregue a fotografia/);
await raises('um cliente não tem fotografia de colportor', () => as(cliente, `select public.colporteur_my_photo($1)`, ['']), /não é de um colportor/);
await raises('um anónimo também não', () => anon(`select public.colporteur_my_photo('')`), /permission|denied|não é de um colportor/);
// a autorização para a publicidade fica com a equipa: o colportor não muda a ficha (o RLS não lhe deixa linhas)
await as(contaB, `update public.colporteurs set photo_ads = true where id = $1`, [B]);
check('o colportor não se autoriza a si próprio na publicidade', (await q(`select photo_ads from public.colporteurs where id = $1`, [B]))[0].photo_ads === false);
await as(contaB, `select public.colporteur_my_photo($1)`, [foto(B, 'eu-2.jpg')]);
await as(contaB, `select public.colporteur_my_photo('')`);
const evB2 = (await eventos(B)).map((e) => e.detail.accao);
check('trocada e retirada ficam no histórico', evB2.join(',') === 'carregada,trocada,retirada', evB2);
check('retirada, a ficha fica sem fotografia', (await q(`select photo from public.colporteurs where id = $1`, [B]))[0].photo === '');

console.log(`fotografias dos colportores: ${ok} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
