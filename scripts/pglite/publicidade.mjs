// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Cenários das migrações 20261130150000_publicidade_da_livraria e 20261224090000_publicidade_nos_espacos_vazios:
//   PGLITE_MODULE=… node scripts/pglite/publicidade.mjs supabase/migrations
// Instruções em base.mjs e em docs/PUBLICIDADE.md.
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
const publicos = async () => (await anon(`select public.anuncios_publicos() as a`))[0].a;
const ids = async () => (await publicos()).map((a) => a.id);

const marketing = await user('marketing@loja.ao', 'manager', { manage_marketing: true });
const catalogo = await user('catalogo@loja.ao', 'manager', { manage_catalog: true });
const cliente = await user('cliente@exemplo.ao');
const contaA = await user('ana@colportor.ao');

// Um livro à venda e uma colportora com fotografia.
await q(`insert into public.stock_books (id, title, author, price, sale_price, cover, active) values
  ('livro-1', 'O Desejado de Todas as Nações', 'Ellen G. White', 12000, 9600, '/images/capas/desejado.webp', true)`);
const [colp] = await q(`insert into public.colporteurs (code, full_name, phone, status, profile_id, start_date, photo, photo_ads)
  values ('CPT-0201', 'Ana Maria Colportora', '923200001', 'activo', $1, '2026-02-01',
          'https://abc.supabase.co/storage/v1/object/public/media/colporteurs/x/foto.jpg', false) returning id`, [contaA.id]);

const novo = (u, campos) => as(u, `insert into public.anuncios (nome, modelo, estilo, conteudo, posicoes, prioridade, inicio, fim, activo)
  values ($1, $2, $3, $4::jsonb, $5::text[], $6, $7, $8, $9) returning id`,
  [campos.nome, campos.modelo, campos.estilo || 'noite', JSON.stringify(campos.conteudo || {}), campos.posicoes || ['inicio-meio'],
   campos.prioridade || 0, campos.inicio || null, campos.fim || null, campos.activo ?? true]);

// 1. Quem gere ---------------------------------------------------------------------------------------------------
const [livro] = await novo(marketing, { nome: 'Livro do mês', modelo: 'livro', conteudo: { produto_id: 'livro-1', etiqueta: 'Promoção' }, prioridade: 5 });
check('quem tem «Marketing» cria anúncios', !!livro?.id);
await raises('a equipa do catálogo não cria anúncios', () => novo(catalogo, { nome: 'x', modelo: 'faixa' }), /row-level security|permission/);
await raises('um cliente também não', () => novo(cliente, { nome: 'x', modelo: 'faixa' }), /row-level security|permission/);
check('a equipa do catálogo não os lê na tabela', (await as(catalogo, `select id from public.anuncios`)).length === 0);
await raises('um anónimo não lê a tabela', () => anon(`select id from public.anuncios`), /permission/);

// 2. As regras dos campos ----------------------------------------------------------------------------------------
await raises('um modelo que não existe', () => novo(marketing, { nome: 'x', modelo: 'video' }), /anuncios_modelo_check|check/);
await raises('um estilo que não existe', () => novo(marketing, { nome: 'x', modelo: 'faixa', estilo: 'neon' }), /anuncios_estilo_check|check/);
await raises('uma posição que não existe', () => novo(marketing, { nome: 'x', modelo: 'faixa', posicoes: ['rodape'] }), /anuncios_posicoes_check|check/);
await raises('o fim antes do início', () => novo(marketing, { nome: 'x', modelo: 'faixa', inicio: '2026-12-10', fim: '2026-12-01' }), /anuncios_datas_check/);

// 3. O que o site vê ----------------------------------------------------------------------------------------------
let pub = await publicos();
const l = pub.find((a) => a.id === livro.id);
check('o site vê o anúncio do livro', !!l, pub);
check('com o livro de agora: o título, a capa, o preço e a promoção', l?.conteudo?.livro?.title === 'O Desejado de Todas as Nações'
  && l.conteudo.livro.sale_price === 9600 && l.conteudo.livro.cover === '/images/capas/desejado.webp', l);
check('e o conteúdo que se troca', l?.conteudo?.etiqueta === 'Promoção' && l?.posicoes?.[0] === 'inicio-meio', l);

const [faixa] = await novo(marketing, { nome: 'Feira', modelo: 'faixa', conteudo: { titulo: 'Feira do livro' }, posicoes: ['inicio-topo'] });
const [futuro] = await novo(marketing, { nome: 'Natal', modelo: 'campanha', inicio: '2099-12-01' });
const [passado] = await novo(marketing, { nome: 'Páscoa', modelo: 'campanha', inicio: '2020-03-01', fim: '2020-04-30' });
const [desligado] = await novo(marketing, { nome: 'Rascunho', modelo: 'campanha', activo: false });
const [semPosicoes] = await novo(marketing, { nome: 'Sem sítio', modelo: 'campanha', posicoes: [] });
let vis = await ids();
check('os de mais prioridade primeiro', vis[0] === livro.id && vis.includes(faixa.id), vis);
check('um anúncio por começar não aparece', !vis.includes(futuro.id));
check('nem um que já acabou', !vis.includes(passado.id));
check('nem um desligado', !vis.includes(desligado.id));
check('nem um sem posições', !vis.includes(semPosicoes.id));

// o livro que deixa de estar à venda tira o anúncio
await q(`update public.stock_books set active = false where id = 'livro-1'`);
check('um livro fora de venda tira o anúncio', !(await ids()).includes(livro.id));
await q(`update public.stock_books set active = true where id = 'livro-1'`);
check('e volta quando volta à venda', (await ids()).includes(livro.id));

// 4. O rosto de um colportor, só com a autorização ----------------------------------------------------------------
const [rosto] = await novo(marketing, { nome: 'Seja colportor', modelo: 'rosto', conteudo: { colportor_id: colp.id, titulo: 'Leve a esperança' }, posicoes: ['inicio-fim'] });
check('sem a autorização do colportor, o anúncio não aparece', !(await ids()).includes(rosto.id));
await q(`update public.colporteurs set photo_ads = true where id = $1`, [colp.id]);
pub = await publicos();
const r = pub.find((a) => a.id === rosto.id);
check('com a autorização, aparece com a fotografia e o primeiro nome', r?.conteudo?.colportor?.nome === 'Ana'
  && /colporteurs\/x\/foto\.jpg$/.test(r.conteudo.colportor.foto || ''), r);
check('e nunca o telefone nem o nome completo', !JSON.stringify(r).includes('923200001') && !JSON.stringify(r).includes('Maria Colportora'), r);
await q(`update public.colporteurs set status = 'suspenso' where id = $1`, [colp.id]).catch(async () => {
  // a guarda da ficha só deixa mudar o estado pela função própria; aqui basta o service_role
  await como('service_role', '', '', `update public.colporteurs set status = 'suspenso' where id = $1`, [colp.id]);
});
check('um colportor suspenso sai da publicidade', !(await ids()).includes(rosto.id));

// 5. Os cliques ----------------------------------------------------------------------------------------------------
const [{ actualizado: antes }] = await q(`select actualizado from public.anuncios where id = $1`, [faixa.id]);
await anon(`select public.anuncio_clique($1)`, [faixa.id]);
await anon(`select public.anuncio_clique($1)`, [faixa.id]);
const [depois] = await q(`select cliques, actualizado from public.anuncios where id = $1`, [faixa.id]);
check('cada clique conta', depois.cliques === 2, depois);
check('e não mexe no «actualizado» (a ordem fica)', String(depois.actualizado) === String(antes));
await anon(`select public.anuncio_clique($1)`, [desligado.id]);
check('um desligado não conta cliques', (await q(`select cliques from public.anuncios where id = $1`, [desligado.id]))[0].cliques === 0);
await raises('ninguém muda os cliques à mão (só a equipa edita, e não lhe serve de nada)', () => anon(`update public.anuncios set cliques = 999`), /permission/);

// 6. As imagens ----------------------------------------------------------------------------------------------------
const [balde] = await q(`select count(*)::int as n from storage.buckets where id = 'media'`);
if (!balde.n) await q(`insert into storage.buckets (id, name, public) values ('media', 'media', true)`);
const envia = (u, nome) => as(u, `insert into storage.objects (bucket_id, name) values ('media', $1) returning name`, [nome]);
check('quem gere a publicidade carrega as imagens', (await envia(marketing, `anuncios/${faixa.id}/fundo.jpg`)).length === 1);
await raises('um cliente não', () => envia(cliente, `anuncios/${faixa.id}/x.jpg`), /row-level security|permission/);
await raises('a equipa do catálogo também não', () => envia(catalogo, `anuncios/${faixa.id}/y.jpg`), /row-level security|permission/);
check('a pasta dos colportores continua com a regra deles', (await envia(contaA, `colporteurs/${colp.id}/eu.jpg`)).length === 1);

// 7. Os espaços novos e as sugestões automáticas (migração 20261224090000) --------------------------------------------
const [naColuna] = await novo(marketing, { nome: 'Na coluna', modelo: 'faixa', posicoes: ['inicio-descoberta', 'loja-meio', 'biblioteca', 'coluna'] });
check('os espaços novos aceitam-se', !!naColuna?.id);
await q(`insert into public.stock_books (id, title, author, price, sale_price, stock, cover, active) values
  ('promo-1', 'Metade do preço', 'Autora', 2000, 1000, 5, '/images/capas/p1.webp', true),
  ('promo-2', 'Desconto pequeno', 'Autor', 1000, 900, 5, '/images/capas/p2.webp', true),
  ('sem-stock', 'Esgotado', 'Autor', 1000, 100, 0, '/images/capas/p3.webp', true),
  ('sem-capa', 'Sem capa', 'Autor', 1000, 100, 5, '', true),
  ('mais-caro', 'Promoção mais cara do que o preço', 'Autor', 1000, 1500, 5, '/images/capas/p4.webp', true),
  ('guardado', 'Fora de venda', 'Autor', 1000, 100, 5, '/images/capas/p5.webp', false),
  ('acabou', 'Promoção que acabou', 'Autor', 1000, 100, 5, '/images/capas/p6.webp', true),
  ('por-vir', 'Promoção por começar', 'Autor', 1000, 100, 5, '/images/capas/p7.webp', true)`);
await q(`update public.stock_books set sale_ends_at = now() - interval '1 hour' where id = 'acabou'`);
await q(`update public.stock_books set sale_starts_at = now() + interval '1 day' where id = 'por-vir'`);
const automaticas = async () => (await publicos()).filter((a) => a.automatico);
let auto = await automaticas();
check('as promoções verdadeiras saem como sugestões, a de maior desconto primeiro',
  JSON.stringify(auto.filter((a) => /promo-\d$/.test(a.id)).map((a) => a.id)) === JSON.stringify(['promocao-promo-1', 'promocao-promo-2']), auto.map((a) => a.id));
check('sem os esgotados, os sem capa, os que saíram de venda, as «promoções» mais caras nem as fora das datas',
  !auto.some((a) => /sem-stock|sem-capa|mais-caro|guardado|acabou|por-vir/.test(a.id)), auto.map((a) => a.id));
check('só nos espaços novos, e sempre atrás dos anúncios da equipa', auto.every((a) => a.prioridade < -100
  && a.posicoes.every((p) => ['inicio-descoberta', 'loja-meio', 'biblioteca', 'coluna'].includes(p))));
await q(`update public.stock_books set sale_ends_at = now() - interval '1 hour' where id = 'livro-1'`);
check('o anúncio de um livro perde o preço promocional quando a promoção acaba',
  (await publicos()).find((a) => a.id === livro.id)?.conteudo?.livro?.sale_price === null);
await q(`update public.stock_books set sale_ends_at = null where id = 'livro-1'`);
const todos = await publicos();
check('os da equipa vêm primeiro', todos.findIndex((a) => a.automatico) > todos.findIndex((a) => a.id === naColuna.id));
await raises('um cliente não mexe nas sugestões', () => as(cliente, `select public.publicidade_sugestoes(false)`), /Marketing/);
await raises('um anónimo também não', () => anon(`select public.publicidade_sugestoes(false)`), /permission/);
const [{ n: nSettings }] = await q(`select count(*)::int as n from public.site_settings`);
if (!nSettings) await q(`insert into public.site_settings (site_name) values ('Livraria')`);
check('a equipa do marketing lê o estado', (await as(marketing, `select public.publicidade_sugestoes() as v`))[0].v === true);
check('e desliga-as', (await as(marketing, `select public.publicidade_sugestoes(false) as v`))[0].v === false);
check('desligadas, só ficam os anúncios da equipa', (await automaticas()).length === 0 && (await ids()).includes(naColuna.id));
check('e volta a ligá-las', (await as(marketing, `select public.publicidade_sugestoes(true) as v`))[0].v === true && (await automaticas()).length >= 2);

console.log(`publicidade: ${ok} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
