// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O catálogo mais completo (migração 20261222230000_catalogo_completo), com as migrações reais:
//   PGLITE_MODULE=… node scripts/pglite/catalogo-completo.mjs supabase/migrations
// A migração vai pelo id de cada produto, e na base de ensaio esses ids não existem: aqui criam-se
// produtos com os ids e os dados que a produção tinha e volta a correr-se o ficheiro dela.
// O que se confere: o que faltava fica preenchido; o que alguém já corrigiu no painel fica como está;
// um ISBN que outro produto tem não se repete; preço, stock e código não mudam; e à segunda vez nada muda.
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
const ficheiro = migrationSql(readFileSync(join(dir, '20261222230000_catalogo_completo.sql'), 'utf8'));

// Os ids que a migração conhece, lidos do próprio ficheiro.
const blocos = [...ficheiro.matchAll(/with dados\([^)]*\) as \(values\n([\s\S]*?)\n\)\nupdate/g)].map((m) => m[1]);
check('a migração tem quatro listas', blocos.length === 4, blocos.length);
const linhas = (b) => [...b.matchAll(/^ {2}\('((?:[^']|'')*)', '((?:[^']|'')*)', (?:'((?:[^']|'')*)'|(\d+))(?:, '((?:[^']|'')*)')?\)/gm)]
  .map((m) => ({ id: m[1], a: m[2].replaceAll("''", "'"), b: (m[3] ?? m[4]).replaceAll("''", "'"), c: m[5] }));
const [generos, nomes, autores, fichas] = blocos.map(linhas);
for (const [nome, lista, bloco] of [['géneros', generos, blocos[0]], ['nomes', nomes, blocos[1]], ['autores', autores, blocos[2]], ['fichas', fichas, blocos[3]]]) {
  check(`${nome}: todas as linhas se lêem`, lista.length === bloco.split('\n').length, [lista.length, bloco.split('\n').length]);
  check(`${nome}: nenhum produto repetido`, new Set(lista.map((l) => l.id)).size === lista.length);
  check(`${nome}: ids de 15 letras`, lista.every((l) => /^[a-z0-9]{15}$/.test(l.id)));
}
const comIsbn = fichas.filter((f) => f.a);
const digito = (i) => (10 - ([...i.slice(0, 12)].reduce((s, d, k) => s + Number(d) * (k % 2 ? 3 : 1), 0) % 10)) % 10;
check('os ISBN têm o dígito de controlo certo', comIsbn.every((f) => /^97[89]\d{10}$/.test(f.a) && digito(f.a) === Number(f.a[12])));
check('nenhum ISBN repetido na lista', new Set(comIsbn.map((f) => f.a)).size === comIsbn.length);
check('nada muda para o mesmo', [...generos, ...nomes, ...autores].every((l) => l.a !== l.b));

const criar = (p) => q(
  `insert into public.stock_books (id, title, author, genre, isbn, pages, publisher, product_type, price, stock, active)
   values ($1, $2, $3, $4, $5, $6, $7, $8, 5000, 7, true)`,
  [p.id, p.title ?? 'Livro de ensaio', p.author ?? '', p.genre ?? '', p.isbn ?? '', p.pages ?? 0, p.publisher ?? 'Livraria Adventista', p.product_type ?? 'livro'],
);
const ler = async (id) => (await q('select *, updated::text as mexido from public.stock_books where id = $1', [id]))[0];

// Um produto em cada lista: um como estava, e outro que alguém já corrigiu no painel.
const [g1, g2] = generos;
const [n1, n2] = nomes.filter((n) => !generos.some((g) => g.id === n.id) || true).slice(0, 2);
const usados = new Set([g1.id, g2.id, n1.id, n2.id]);
const [a1, a2] = autores.filter((a) => !usados.has(a.id));
[a1, a2].forEach((a) => usados.add(a.id));
const [f1, f2, f3] = comIsbn.filter((f) => !usados.has(f.id) && Number(f.b) > 0);
await criar({ id: g1.id, genre: g1.a });
await criar({ id: g2.id, genre: 'Colportagem' });
await criar({ id: n1.id, title: n1.a });
await criar({ id: n2.id, title: 'O nome que a loja escolheu' });
await criar({ id: a1.id, author: a1.a });
await criar({ id: a2.id, author: 'Autor corrigido no painel' });
await criar({ id: f1.id, title: 'Vazio' });
await criar({ id: f2.id, title: 'Já com dados', isbn: '9780000000002', pages: 99, publisher: 'Editora da loja' });
await criar({ id: f3.id, title: 'O ISBN já é de outro' });
await criar({ id: 'ensaiocatalogo', title: 'O outro', isbn: f3.a });
const antes = await ler(f1.id);

await db.exec(ficheiro);
check('género que faltava', (await ler(g1.id)).genre === g1.b);
check('género que a loja mudou fica', (await ler(g2.id)).genre === 'Colportagem');
check('nome corrigido', (await ler(n1.id)).title === n1.b);
check('nome que a loja mudou fica', (await ler(n2.id)).title === 'O nome que a loja escolheu');
check('autor preenchido ou corrigido', (await ler(a1.id)).author === a1.b);
check('autor que a loja mudou fica', (await ler(a2.id)).author === 'Autor corrigido no painel');
const cheio = await ler(f1.id);
check('ISBN e páginas preenchidos', cheio.isbn === f1.a && cheio.pages === Number(f1.b), cheio);
check('preço, stock e código não mudam', cheio.price === antes.price && cheio.stock === antes.stock && cheio.book_code === antes.book_code);
check('o KanGest dá pela mudança (o updated sobe)', cheio.mexido > antes.mexido);
const tinha = await ler(f2.id);
check('ISBN, páginas e editora que já lá estavam ficam', tinha.isbn === '9780000000002' && tinha.pages === 99 && tinha.publisher === 'Editora da loja', tinha);
const repetido = await ler(f3.id);
check('um ISBN de outro produto não se repete', repetido.isbn === '' && repetido.pages === Number(f3.b), repetido);

const marcas = await q('select id, updated::text as u from public.stock_books order by id');
await db.exec(ficheiro);
const outra = await q('select id, updated::text as u from public.stock_books order by id');
check('à segunda vez não muda nada', JSON.stringify(marcas) === JSON.stringify(outra));

console.log(`${ok} verificações passaram, ${fail} falharam`);
process.exit(fail ? 1 : 0);
