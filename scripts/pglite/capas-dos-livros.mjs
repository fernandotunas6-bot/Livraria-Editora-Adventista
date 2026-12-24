// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// As capas dos livros no domínio oficial, para o POS do KanGest as trazer (migração
// 20261201100000_capas_dos_livros_no_dominio_ao), com as migrações reais:
//   PGLITE_MODULE=… node scripts/pglite/capas-dos-livros.mjs supabase/migrations
// A migração corre sobre uma base vazia; aqui criam-se livros como os da produção e volta a correr-se o ficheiro dela.
// O que se confere: o domínio antigo e o caminho relativo passam ao .ao; os outros endereços ficam; os duplicados
// ocultos recebem a capa do livro à venda; um oculto que já tem capa, ou um livro à venda, não muda; e o `updated` sobe
// (é por ele que o KanGest recebe o livro outra vez).
import { readFileSync, readdirSync } from 'node:fs';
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
const livro = async (titulo, ref, cover, active = true) =>
  (await q(`insert into public.stock_books (title, price, stock, active, kigest_ref, cover) values ($1, 1000, 1, $2, $3, $4) returning id, updated`, [titulo, active, ref, cover]))[0];
// o updated como texto da base (com os microssegundos): um Date perde-os
const capa = async (id) => (await q('select cover, updated::text as updated from public.stock_books where id = $1', [id]))[0];

// as migrações já semeiam o catálogo real (com os livros à venda dos pares): os de ensaio levam referências T-…
const com = await livro('Mente, Carácter e Personalidade', 'T-1', 'https://livrariaadventista.com/images/capas/kigest/mente.webp');
const www = await livro('Mensagens aos Jovens', 'T-2', 'http://www.LivrariaAdventista.com/images/capas/kigest/jovens.webp');
const relativo = await livro('Colecção', 'T-3', '/images/capas/COL-001.jpg');
const ao = await livro('Guiados por Deus', 'T-4', 'https://livrariaadventista.ao/images/capas/kigest/guiados.webp');
const storage = await livro('Supabase', 'T-5', 'https://exemplo.supabase.co/storage/v1/object/public/media/stock_books/x/c.jpg');
const drive = await livro('Drive', 'T-6', '//cdn.exemplo.com/c.jpg');
const sem = await livro('Sem capa à venda', 'T-7', null);
// os pares: o livro à venda (semeado; um volta ao domínio antigo) e o duplicado oculto, sem capa
const [aVenda] = await q(`update public.stock_books set cover = 'https://livrariaadventista.com/images/capas/kigest/profetas-e-reis.webp'
                           where kigest_ref = '14878' returning id`);
check('o livro à venda do par vem da semente', !!aVenda);
// o outro par tinha a capa provisória, que a 20261224125000 tirou: repõe-se, como estava nesse dia
await q(`update public.stock_books set cover = 'https://livrariaadventista.ao/images/capas/kigest/cordeirinho.webp' where title = 'Cordeirinho' and active`);
const oculto = await livro('PROFETAS E REIS', '00010', null, false);
const ocultoComCapa = await livro('O LAR ADVENTISTA', '000201', 'https://livrariaadventista.ao/images/capas/outra.webp', false);
const typo = await livro('CORDERINHO', '555999', '', false);
const antes = new Map((await q('select id, updated::text as updated from public.stock_books')).map((r) => [r.id, r.updated]));

await new Promise((r) => setTimeout(r, 15));
const ficheiro = join(dir, '20261201100000_capas_dos_livros_no_dominio_ao.sql');
await db.exec(migrationSql(readFileSync(ficheiro, 'utf8')));

check('o domínio antigo passa ao .ao', (await capa(com.id)).cover === 'https://livrariaadventista.ao/images/capas/kigest/mente.webp', await capa(com.id));
check('também com www, http e maiúsculas', (await capa(www.id)).cover === 'https://livrariaadventista.ao/images/capas/kigest/jovens.webp', await capa(www.id));
check('o caminho relativo passa ao endereço completo', (await capa(relativo.id)).cover === 'https://livrariaadventista.ao/images/capas/COL-001.jpg');
check('o .ao fica como está', (await capa(ao.id)).cover === 'https://livrariaadventista.ao/images/capas/kigest/guiados.webp');
check('o Supabase fica como está', (await capa(storage.id)).cover.startsWith('https://exemplo.supabase.co/'));
check('um endereço sem protocolo (//) não se toca', (await capa(drive.id)).cover === '//cdn.exemplo.com/c.jpg');
check('um livro sem capa continua sem capa', !(await capa(sem.id)).cover);
check('o duplicado oculto recebe a capa do livro à venda, já no .ao',
  (await capa(oculto.id)).cover === 'https://livrariaadventista.ao/images/capas/kigest/profetas-e-reis.webp', await capa(oculto.id));
check('o oculto com um erro de escrita também, pelo par', (await capa(typo.id)).cover === 'https://livrariaadventista.ao/images/capas/kigest/cordeirinho.webp', await capa(typo.id));
check('um oculto que já tem capa fica com a dele', (await capa(ocultoComCapa.id)).cover === 'https://livrariaadventista.ao/images/capas/outra.webp');
check('o livro à venda fica com a sua', (await capa(aVenda.id)).cover === 'https://livrariaadventista.ao/images/capas/kigest/profetas-e-reis.webp');
const mudou = async (l) => (await capa(l.id)).updated !== antes.get(l.id);
check('o updated sobe nos que mudaram (o KanGest recebe-os outra vez)', (await mudou(com)) && (await mudou(relativo)) && (await mudou(oculto)));
check('e não nos que ficaram', !(await mudou(ao)) && !(await mudou(sem)) && !(await mudou(ocultoComCapa)));

// correr outra vez não muda nada
const depois = new Map((await q('select id, cover from public.stock_books')).map((r) => [r.id, r.cover]));
await db.exec(migrationSql(readFileSync(ficheiro, 'utf8')));
const outraVez = new Map((await q('select id, cover from public.stock_books')).map((r) => [r.id, r.cover]));
check('correr outra vez não muda nada', [...depois].every(([id, c]) => outraVez.get(id) === c));

// 20261224125000: quem só tinha a capa provisória fica sem capa; as verdadeiras, na mesma pasta, ficam
await livro('Relativo', 'T-8', '/images/capas/kigest/guia-do-diacono.webp');
await db.exec(migrationSql(readFileSync(join(dir, '20261224125000_capas_provisorias.sql'), 'utf8')));
check('a capa provisória sai, com o endereço completo ou relativo', !(await capa(typo.id)).cover && !(await q(`select cover from public.stock_books where kigest_ref = 'T-8'`))[0].cover);
check('as capas verdadeiras ficam', (await capa(aVenda.id)).cover.endsWith('/profetas-e-reis.webp') && (await capa(com.id)).cover.endsWith('/mente.webp') && (await capa(storage.id)).cover.startsWith('https://exemplo'));
const ficheiros = new Set(readdirSync(join(dir, '../../app/web/public/images/capas/kigest')));
const partidas = (await q(`select title, cover from public.stock_books where kigest_ref not like 'T-%' and cover like '%/images/capas/kigest/%'`)).filter((r) => !ficheiros.has(r.cover.split('/').pop()));
check('nenhum produto da semente aponta para um ficheiro que já não existe', partidas.length === 0, partidas.slice(0, 5));

console.log(`capas dos livros: ${ok} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
