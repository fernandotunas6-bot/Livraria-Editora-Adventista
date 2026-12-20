// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// «Avise-me quando chegar» (migração 20261129120000_avise_me_quando_chegar):
//   PGLITE_MODULE=… node scripts/pglite/avisos-de-reposicao.mjs supabase/migrations
// O que se confere: só quem tem conta pede; um pedido à espera por pessoa e produto; um produto à venda não precisa;
// quando o stock volta, cada pedido vira um aviso no sino (tipo 'reposicao'), uma vez só; cancelar; cada pessoa vê só
// os seus; a equipa vê quantas pessoas esperam; ninguém de fora.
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
                         set_config('request.headers', '{}', true)`, [sub]);
  await tx.exec('set local role authenticated');
  return (await tx.query(sql, params)).rows;
});
const anonimo = (sql, params = []) => db.transaction(async (tx) => {
  await tx.exec('set local role anon');
  return (await tx.query(sql, params)).rows;
});
const pessoa = async (email, role = 'member', permissions = null) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  if (role !== 'member') await q(`update public.profiles set role = $2, permissions = coalesce($3::jsonb, permissions) where id = $1`, [u.id, role, permissions ? JSON.stringify(permissions) : null]);
  return u.id;
};

const maria = await pessoa('maria@exemplo.ao');
const joao = await pessoa('joao@exemplo.ao');
const catalogo = await pessoa('catalogo@loja.ao', 'manager', { manage_catalog: true });
const vendas = await pessoa('vendas@loja.ao', 'manager', { manage_orders: true });
const livro = async (title, stock) => (await q(`insert into public.stock_books (title, price, stock, active) values ($1, 5000, $2, true) returning id`, [title, stock]))[0].id;
const gc = await livro('O Grande Conflito', 0);
const dtn = await livro('O Desejado de Todas as Nações', 3);
const pedir = (quem, id) => como(quem, `select public.aviso_de_reposicao_pedir($1) r`, [id]).then((r) => r[0].r);
const avisosNoSino = async (quem) => (await q(`select title, body, href, kind from public.customer_notifications where customer_id = $1 and kind = 'reposicao'`, [quem]));

// --- pedir ------------------------------------------------------------------------------------------
await recusa('sem conta não se pede', () => anonimo(`select public.aviso_de_reposicao_pedir($1)`, [gc]), /permission denied/);
check('a Maria pede o aviso de um esgotado', (await pedir(maria, gc)) === 'pedido');
check('pedir outra vez não repete', (await pedir(maria, gc)) === 'pedido'
  && Number((await q(`select count(*) n from public.avisos_de_reposicao where customer_id = $1`, [maria]))[0].n) === 1);
check('um produto à venda não precisa de aviso', (await pedir(maria, dtn)) === 'disponivel');
await recusa('um produto que não existe', () => pedir(maria, 'nao-existe'), /Produto desconhecido/);
await q(`update public.stock_books set active = false where id = $1`, [dtn]);
await recusa('nem um produto oculto', () => pedir(maria, dtn), /Produto desconhecido/);
await q(`update public.stock_books set active = true where id = $1`, [dtn]);
check('o João também pede', (await pedir(joao, gc)) === 'pedido');

// --- quem vê ------------------------------------------------------------------------------------------
check('cada pessoa vê só os seus pedidos', (await como(maria, `select count(*)::int n from public.avisos_de_reposicao`))[0].n === 1);
await recusa('o anónimo não lê os pedidos', () => anonimo(`select * from public.avisos_de_reposicao`), /permission denied/);
await recusa('ninguém escreve directamente', () => como(maria, `insert into public.avisos_de_reposicao (book_id, customer_id) values ($1, $2)`, [gc, maria]), /permission denied/);
const resumo = await como(catalogo, `select * from public.avisos_de_reposicao_resumo()`);
check('quem gere o catálogo vê 2 pessoas à espera de «O Grande Conflito»', resumo.length === 1 && resumo[0].book_id === gc && Number(resumo[0].pessoas) === 2, resumo);
await recusa('quem só gere encomendas não vê o resumo', () => como(vendas, `select * from public.avisos_de_reposicao_resumo()`), /Sem permissão/);
await recusa('um cliente também não', () => como(maria, `select * from public.avisos_de_reposicao_resumo()`), /Sem permissão/);

// --- cancelar -----------------------------------------------------------------------------------------
check('o João cancela', (await como(joao, `select public.aviso_de_reposicao_cancelar($1) n`, [gc]))[0].n === 1);
check('cancelar o que não há dá 0', (await como(joao, `select public.aviso_de_reposicao_cancelar($1) n`, [gc]))[0].n === 0);

// --- chegou -------------------------------------------------------------------------------------------
await q(`update public.stock_books set stock = 0 where id = $1`, [gc]);
check('o stock continua a 0: ainda ninguém é avisado', (await avisosNoSino(maria)).length === 0);
await q(`update public.stock_books set stock = 12 where id = $1`, [gc]);
const sino = await avisosNoSino(maria);
check('chegou: a Maria tem o aviso no sino, com a ligação ao livro', sino.length === 1 && sino[0].title === 'Chegou: O Grande Conflito'
  && sino[0].href === `/product/${gc}` && sino[0].body.includes('«O Grande Conflito» já está à venda'), sino);
check('o João, que cancelou, não', (await avisosNoSino(joao)).length === 0);
check('o pedido fica avisado', (await q(`select avisado_em is not null a from public.avisos_de_reposicao where customer_id = $1`, [maria]))[0].a === true);
await q(`update public.stock_books set stock = 0 where id = $1`, [gc]);
await q(`update public.stock_books set stock = 5 where id = $1`, [gc]);
check('volta a esgotar e a chegar: não avisa outra vez o mesmo pedido', (await avisosNoSino(maria)).length === 1);
check('depois de avisada, a Maria pode pedir outra vez', (await q(`update public.stock_books set stock = 0 where id = $1 returning id`, [gc])).length === 1
  && (await pedir(maria, gc)) === 'pedido');
// um produto oculto que volta à vista com stock também avisa
await q(`update public.stock_books set active = false, stock = 4 where id = $1`, [gc]);
check('oculto com stock: ainda não', (await avisosNoSino(maria)).length === 1);
await q(`update public.stock_books set active = true where id = $1`, [gc]);
check('volta à vista com stock: avisa', (await avisosNoSino(maria)).length === 2);
check('o resumo já não conta os avisados', (await como(catalogo, `select * from public.avisos_de_reposicao_resumo()`)).length === 0);

// --- o limite ---------------------------------------------------------------------------------------
const varios = await Promise.all(Array.from({ length: 50 }, (_, i) => livro(`Livro ${i}`, 0)));
for (const id of varios) await pedir(joao, id);
const mais = await livro('Mais um', 0);
await recusa('no máximo 50 à espera por pessoa', () => pedir(joao, mais), /50 avisos/);
check('pedir de novo um dos 50 continua a dar', (await pedir(joao, varios[0])) === 'pedido');

// --- um produto apagado leva os pedidos ---------------------------------------------------------
await q(`delete from public.stock_books where id = $1`, [varios[1]]);
check('apagado o produto, o pedido vai com ele', Number((await q(`select count(*) n from public.avisos_de_reposicao where book_id = $1`, [varios[1]]))[0].n) === 0);

console.log(`avisos-de-reposicao: ${ok} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
