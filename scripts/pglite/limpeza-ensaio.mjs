// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// A limpeza dos dados de ensaio do KanGest do MacBook (migração 20261201110000_limpar_dados_de_ensaio_do_macbook), com as
// migrações reais:
//   PGLITE_MODULE=… node scripts/pglite/limpeza-ensaio.mjs supabase/migrations
// A migração corre sobre uma base vazia; aqui criam-se os dados como os da produção e volta a correr-se o ficheiro.
// O que se confere: saem as 5 vendas de ensaio, as linhas, os movimentos delas e o Z de ensaio; ficam os importados do
// KIGEST, a abertura do stock, uma venda de outro dia e as de outro posto; tudo fica guardado para se repor; e as
// cópias voltam a não se alterar nem apagar.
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
const recusa = async (nome, fn) => {
  try { await fn(); fail++; console.log('FALHOU (devia recusar):', nome); } catch { ok++; }
};

const db = await freshDb(dir);
const q = async (s, p = []) => (await db.query(s, p)).rows;
const P = '3b1e9a56-fc4a-4572-9590-5e9347a1f0cf';
const OUTRO = '00000000-0000-4000-8000-00000000abcd';
await q(`insert into public.kangest_postos (id, nome) values ($1, 'Loja do Huambo'), ($2, 'Outro posto')`, [P, OUTRO]);

let n = 0;
const doc = async (posto, numeroDoc, dia, importado = false) => {
  n += 1;
  const [d] = await q(`insert into public.kangest_documentos (posto_id, documento_id, tipo_codigo, serie, numero, numero_doc, data_emissao, data_hora, total, importado)
                       values ($1::uuid, $2::bigint, 'FR', 'N2026', $3::integer, $4, $5::date, $6, 100000, $7::boolean) returning id`,
  [posto, n, n, numeroDoc, dia, `${dia}T10:00:00`, importado]);
  await q(`insert into public.kangest_documento_linhas (documento, linha, referencia, quantidade, total) values ($1, 1, 'LIV-1', 1, 100000), ($1, 2, 'LIV-2', 2, 0)`, [d.id]);
  return d.id;
};
const mov = async (posto, tipo, documento) => {
  n += 1;
  await q(`insert into public.stock_movimentos (posto_id, referencia, tipo, quantidade, origem, chave, momento, documento)
           values ($1::uuid, 'LIV-1', $2, -1, $3, $4, now(), $5)`, [posto, tipo, `kangest:${posto}`, `k${n}`, documento]);
};

const ensaio = [];
for (let i = 1; i <= 5; i += 1) {
  ensaio.push(await doc(P, `FR N2026/${i}`, '2026-11-30'));
  await mov(P, 'venda', `FR N2026/${i}`);
}
const importado = await doc(P, 'FR K2025/9', '2025-12-17', true);
const outroDia = await doc(P, 'FR N2026/6', '2026-12-01');
const outroPosto = await doc(OUTRO, 'FR N2026/1', '2026-11-30');
await mov(P, 'abertura', 'abertura');
await mov(OUTRO, 'venda', 'FR N2026/1');
await q(`insert into public.kangest_fechos (posto_id, fecho_id, numero_z, posto, fechada_em, total_vendido) values ($1, 1, 1, 'Posto#1', '2026-11-30T16:23:46', 0), ($1, 2, 2, 'Posto#1', '2026-12-01T18:00:00', 5000)`, [P]);

await db.exec(migrationSql(readFileSync(join(dir, '20261201110000_limpar_dados_de_ensaio_do_macbook.sql'), 'utf8')));

const ids = async (sql, p = []) => (await q(sql, p)).map((r) => Number(r.id));
const docs = await ids('select id from public.kangest_documentos order by id');
check('saem as 5 vendas de ensaio', ensaio.every((id) => !docs.includes(Number(id))), docs);
check('fica o histórico importado do KIGEST', docs.includes(Number(importado)));
check('fica uma venda de outro dia', docs.includes(Number(outroDia)));
check('ficam as do outro posto, mesmo com o mesmo número', docs.includes(Number(outroPosto)));
const linhas = await q('select documento from public.kangest_documento_linhas');
check('saem as linhas das vendas de ensaio (e ficam as outras 6)', linhas.length === 6 && linhas.every((l) => !ensaio.map(Number).includes(Number(l.documento))), linhas);
const movs = await q('select posto_id, tipo, documento from public.stock_movimentos order by id');
check('saem os movimentos das vendas de ensaio; ficam a abertura e os do outro posto',
  movs.length === 2 && movs.some((m) => m.tipo === 'abertura') && movs.some((m) => m.posto_id === OUTRO), movs);
const fechos = await q('select numero_z from public.kangest_fechos');
check('sai o Z de ensaio de 30/11; fica o do dia seguinte', fechos.length === 1 && Number(fechos[0].numero_z) === 2, fechos);
const guardado = await q('select tabela, count(*)::int as n from private.dados_de_ensaio_apagados group by 1 order by 1');
check('tudo o que saiu ficou guardado para se repor',
  JSON.stringify(guardado) === JSON.stringify([{ tabela: 'kangest_documento_linhas', n: 10 }, { tabela: 'kangest_documentos', n: 5 }, { tabela: 'kangest_fechos', n: 1 }, { tabela: 'stock_movimentos', n: 5 }]), guardado);
// as cópias voltam a não se alterar nem apagar
await recusa('a cópia de um documento continua a não se alterar', () => q(`update public.kangest_documentos set total = 1 where id = $1`, [importado]));
await recusa('nem a apagar', () => q(`delete from public.kangest_documentos where id = $1`, [importado]));
await recusa('um movimento de stock também não', () => q(`delete from public.stock_movimentos where tipo = 'abertura'`));
await recusa('nem um fecho', () => q('delete from public.kangest_fechos'));
check('ninguém fora da base lê o que se guardou', (await q(`select has_table_privilege('authenticated', 'private.dados_de_ensaio_apagados', 'select') as p`))[0].p === false);

console.log(`limpeza dos dados de ensaio: ${ok} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
