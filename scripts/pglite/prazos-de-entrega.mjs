// Os prazos de entrega e das devoluções na configuração (migração 20261203010000): a base só aceita prazos que fazem
// sentido, porque deles saem o texto e as datas de chegada que o site promete ao cliente.
//   PGLITE_MODULE=… node scripts/pglite/prazos-de-entrega.mjs supabase/migrations
// Instruções em base.mjs.
import { freshDb } from './base.mjs';

const db = await freshDb(process.argv[2]);
let ok = 0;
let fail = 0;
const check = (nome, cond) => { if (cond) ok++; else { fail++; console.log('FALHOU:', nome); } };
const aceita = async (coluna, valor) => {
  try { await db.query(`update public.site_settings set ${coluna} = $1`, [valor]); return true; } catch { return false; }
};

if (!(await db.query('select 1 from public.site_settings')).rows.length) {
  await db.query(`insert into public.site_settings (site_name) values ('Livraria Adventista')`);
}

check('vazio vale (os de sempre)', await aceita('shipping_days', null));
check('os três prazos', await aceita('shipping_days', '{"local":[1,3],"outras":[5,10],"expressa":[1,2]}'));
check('só um prazo (os outros os de sempre)', await aceita('shipping_days', '{"local":[0,1]}'));
check('mínimo maior do que o máximo é recusado', !(await aceita('shipping_days', '{"local":[3,1]}')));
check('meio dia é recusado', !(await aceita('shipping_days', '{"local":[1.5,3]}')));
check('mais de 90 dias é recusado', !(await aceita('shipping_days', '{"local":[1,91]}')));
check('máximo 0 é recusado', !(await aceita('shipping_days', '{"expressa":[0,0]}')));
check('um nome que não existe (luanda) é recusado', !(await aceita('shipping_days', '{"luanda":[1,2]}')));
check('texto em vez de números é recusado', !(await aceita('shipping_days', '{"local":"1 a 3"}')));
check('uma lista solta é recusada', !(await aceita('shipping_days', '[1,2]')));
check('devoluções: 14 dias', await aceita('returns_days', 14));
check('devoluções: vazio', await aceita('returns_days', null));
check('devoluções: 0 é recusado', !(await aceita('returns_days', 0)));
check('devoluções: mais de um ano é recusado', !(await aceita('returns_days', 366)));

console.log(`prazos-de-entrega: ${ok} certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
