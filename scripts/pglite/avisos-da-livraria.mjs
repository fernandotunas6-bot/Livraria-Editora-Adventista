// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os avisos dos pedidos à livraria abrem a conversa no módulo de chat (migração 20261222220000_melhorias_das_conversas): a
// resposta da equipa, o aviso de que o pedido vai fechar e o de que fechou.
//   PGLITE_MODULE=… node scripts/pglite/avisos-da-livraria.mjs supabase/migrations
// Instruções em base.mjs.
import { freshDb } from './base.mjs';

let ok = 0;
let fail = 0;
const check = (name, cond, extra) => {
  if (cond) ok++;
  else { fail++; console.log('FALHOU:', name, extra === undefined ? '' : JSON.stringify(extra)); }
};

const db = await freshDb(process.argv[2]);
const q = async (s, p = []) => (await db.query(s, p)).rows;
const as = (sub, sql, params = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', 'authenticated', true), set_config('request.jwt.claim.sub', $1, true),
                         set_config('request.headers', '{}', true)`, [sub]);
  await tx.exec('set local role authenticated');
  return (await tx.query(sql, params)).rows;
});
await q('create schema if not exists realtime');
await q(`create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
         returns void language sql as $f$ select $f$`);

const conta = async (email, nome, role = 'member', permissions = null) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  await q(`update public.profiles set name = $2, role = $3, permissions = $4 where id = $1`, [u.id, nome, role, permissions]);
  return u.id;
};
const ana = await conta('ana@exemplo.ao', 'Ana Paula');
const caixa = await conta('caixa@loja.ao', 'Caixa', 'manager', { manage_orders: true });
const avisos = () => q(`select title, href from public.customer_notifications where customer_id = $1 order by id`, [ana]);

const pedido = (await as(ana, `select public.support_create_thread('Entrega', 'Quando chega?') as id`))[0].id;
const destino = `/comunidade/mensagens/livraria-${pedido}`;
await as(caixa, `insert into public.support_messages (thread_id, body) values ($1, 'Chega amanhã.')`, [pedido]);
let a = await avisos();
check('a resposta da equipa abre a conversa com a livraria', a.length === 1 && a[0].title === 'Resposta da equipa' && a[0].href === destino, a);
const [t] = await q('select status, ticket_number, first_response_at, assigned_to from public.support_threads where id = $1', [pedido]);
check('e o resto do atendimento fica como estava', t.status === 'pending' && t.ticket_number > 0 && !!t.first_response_at && t.assigned_to === caixa, t);

await q('update public.staff_ops_settings set auto_close_days = 5 where id = 1');
await q(`update public.support_threads set last_message_at = now() - interval '4 days' where id = $1`, [pedido]);
await q('select private.run_support_auto_close()');
await q(`update public.support_threads set auto_close_warned_at = now() - interval '3 days' where id = $1`, [pedido]);
await q('select private.run_support_auto_close()');
a = await avisos();
check('o aviso de que vai fechar e o de que fechou também', a.map((x) => x.title).join('|') === 'Resposta da equipa|O seu pedido vai ser fechado|Pedido fechado'
  && a.every((x) => x.href === destino), a);
check('nenhum aviso fica no endereço antigo', (await q(`select 1 from public.customer_notifications where href = '/?atendimento=1'`)).length === 0);

console.log(`avisos-da-livraria: ${ok} certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
