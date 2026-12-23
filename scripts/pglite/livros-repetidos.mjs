// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os dois produtos repetidos saem da loja (migração 20261223090000_livros_repetidos), com as migrações reais:
//   PGLITE_MODULE=… node scripts/pglite/livros-repetidos.mjs supabase/migrations
// Na base de ensaio os ids da produção não existem: criam-se aqui, tal como a produção os tinha, e correm-se outra vez os
// ficheiros do catálogo e dos repetidos. Confere-se que só muda o `active` do repetido, e que nada se esconde por engano.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { freshDb, migrationSql } from './base.mjs';

const dir = process.argv[2];
let ok = 0;
let fail = 0;
const check = (nome, cond, extra) => {
  if (cond) ok++;
  else { fail++; console.log('FALHOU:', nome, extra === undefined ? '' : JSON.stringify(extra)); }
};

const db = await freshDb(dir);
const q = async (s, p = []) => (await db.query(s, p)).rows;
const sql = (f) => migrationSql(readFileSync(join(dir, f), 'utf8'));
const catalogo = sql('20261222230000_catalogo_completo.sql');
const repetidos = sql('20261223090000_livros_repetidos.sql');

const criar = (id, title, author, price, stock, active = true) => q(
  `insert into public.stock_books (id, title, author, genre, product_type, price, stock, active)
   values ($1, $2, $3, 'Catálogo Geral', 'livro', $4, $5, $6)`, [id, title, author, price, stock, active]);
const ler = async (id) => (await q('select * from public.stock_books where id = $1', [id]))[0];
const limpar = () => q("delete from public.stock_books where id in ('ve995t0q5qy7jeh', '51lc88fmuouvig7', 'f7zqvi5d6r88deg', 'boz2c56wdxxk3l0')");
const produzir = async () => {
  await limpar();
  await criar('ve995t0q5qy7jeh', 'PATRITRIARCAS E PROFETAS', 'ELLEN WAITH', 28785, 1);
  await criar('51lc88fmuouvig7', 'Patriarcas e Profetas', 'Ellen G. White', 28785, 12);
  await criar('f7zqvi5d6r88deg', 'Kit de Comentários', '', 160000, 2);
  await criar('boz2c56wdxxk3l0', 'Comentário Bíblico Andrews — Colecção completa em 4 volumes', 'Ángel Manuel Rodríguez (org.)', 161100, 2);
};

// Como vai correr na produção: primeiro o catálogo (que lhes acerta o nome), depois os repetidos.
await produzir();
await db.exec(catalogo);
const antes = await ler('ve995t0q5qy7jeh');
await db.exec(repetidos);
const p303 = await ler('ve995t0q5qy7jeh');
check('o «Patriarcas e Profetas» repetido sai da loja', p303.active === false, p303);
check('o que tem capa e ISBN fica à venda', (await ler('51lc88fmuouvig7')).active === true);
check('o «Kit de Comentários» sai da loja', (await ler('f7zqvi5d6r88deg')).active === false);
check('o Comentário Andrews fica à venda', (await ler('boz2c56wdxxk3l0')).active === true);
const mexidos = Object.keys(antes).filter((k) => JSON.stringify(antes[k]) !== JSON.stringify(p303[k]));
check('só muda a publicação (stock, preço e ficha ficam)', mexidos.every((k) => ['active', 'updated', 'search_vector'].includes(k)), mexidos);
check('nada se apagou', (await q("select count(*)::int as n from public.stock_books where id in ('ve995t0q5qy7jeh', 'f7zqvi5d6r88deg')"))[0].n === 2);

// O que fica não está à venda: esconder o outro deixava a loja sem nenhum.
await produzir();
await db.exec(catalogo);
await q("update public.stock_books set active = false where id = '51lc88fmuouvig7'");
await q("delete from public.stock_books where id = 'boz2c56wdxxk3l0'");
await db.exec(repetidos);
check('sem o que fica à venda, o repetido não se esconde', (await ler('ve995t0q5qy7jeh')).active === true);
check('sem o outro na base, não se esconde', (await ler('f7zqvi5d6r88deg')).active === true);

// Alguém lhe mudou o nome no painel: afinal é outro produto.
await produzir();
await q("update public.stock_books set title = 'Patriarcas e Profetas — edição de bolso' where id = 've995t0q5qy7jeh'");
await db.exec(repetidos);
check('com outro nome, fica como a loja o pôs', (await ler('ve995t0q5qy7jeh')).active === true);

console.log(`${ok} verificações passaram, ${fail} falharam`);
process.exit(fail ? 1 : 0);
