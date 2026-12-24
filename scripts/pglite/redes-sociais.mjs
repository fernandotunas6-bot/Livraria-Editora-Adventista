// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Ponte com o WhatsApp e o Facebook (migração 20261224123000):
//   PGLITE_MODULE=… node scripts/pglite/redes-sociais.mjs supabase/migrations
// O que se confere: uma mensagem repetida pela Meta entra uma vez; a conta liga-se pelo telefone; a passagem à equipa e o sino
// sem repetir; os comentários só aparecem no site depois de aprovados, com o primeiro nome; e quem pode ver o quê.
import { freshDb } from './base.mjs';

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
const db = await freshDb(process.argv[2]);
const q = async (s, p = []) => (await db.query(s, p)).rows;
const papel = (role, sub, sql, params = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [role, sub || '']);
  await tx.exec(`set local role ${role}`);
  return (await tx.query(sql, params)).rows;
});
const como = (sub, sql, params) => papel('authenticated', sub, sql, params);
const servidor = (sql, params) => papel('service_role', '', sql, params);
const pessoa = async (email, nome, role = 'member', permissions = null, phone = '') => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ($1, now(), '{}') returning id`, [email]);
  await q(`update public.profiles set name = $2, role = $3, permissions = coalesce($4::jsonb, permissions), phone = $5 where id = $1`, [u.id, nome, role, permissions ? JSON.stringify(permissions) : null, phone]);
  return u.id;
};
const admin = await pessoa('admin@loja.ao', 'Admin', 'admin');
const atende = await pessoa('atende@loja.ao', 'Atende', 'manager', { manage_orders: true });
const mkt = await pessoa('mkt@loja.ao', 'Marketing', 'manager', { manage_marketing: true });
const stock = await pessoa('stock@loja.ao', 'Stock', 'manager', { manage_catalog: true });
const maria = await pessoa('maria@exemplo.ao', 'Maria', 'member', null, '923 111 222');
const [{ id: livro }] = await q(`insert into public.stock_books (title, price, stock, active) values ('O Desejado', 5000, 5, true) returning id`);
const sino = async (quem) => (await q(`select title, body from public.staff_notifications where staff_id = $1 and kind = 'redes_sociais' order by id`, [quem]));

const receber = (externo, texto, contacto = '244923111222', nome = 'Maria João') => servidor(`select public.redes_receber('whatsapp', $1, $2, $3, $4) r`, [contacto, nome, externo, texto]).then((r) => r[0].r);
const c1 = await receber('wamid.1', 'Bom dia');
check('a conversa abre com o assistente e liga-se à conta do telefone', c1.estado === 'assistente' && c1.customer_id === maria && c1.por_ler === 1, c1);
check('a Meta repete: não entra outra vez', (await receber('wamid.1', 'Bom dia')) === null && Number((await q('select count(*) n from public.redes_mensagens'))[0].n) === 1);
const c2 = await receber('wamid.2', 'Têm «O Desejado»?');
check('a segunda vai para a mesma conversa', c2.id === c1.id && c2.por_ler === 2);
check('com o assistente, a equipa não é incomodada', (await sino(atende)).length === 0);
await servidor(`select public.redes_passar_a_equipa($1, 'Pediu para falar com uma pessoa.')`, [c1.id]);
await servidor(`select public.redes_passar_a_equipa($1, 'Outra vez.')`, [c1.id]);
check('ao passar à equipa, um aviso a quem atende', (await sino(atende)).length === 1 && (await sino(admin)).length === 1 && (await sino(mkt)).length === 0, await sino(atende));
await receber('wamid.3', 'Estou à espera'); await receber('wamid.4', 'Está aí alguém?');
check('duas mensagens seguidas não fazem dois avisos por ler', (await sino(atende)).length === 2, await sino(atende));
await receber('wamid.9', 'Olá', '27821234567', 'Sipho');
check('um número sem conta fica sem conta', (await q(`select customer_id from public.redes_conversas where contacto = '27821234567'`))[0].customer_id === null);
const casal = await pessoa('casal@exemplo.ao', 'João', 'member', null, '+244 923 111 222');
await q(`insert into public.mensagens_preferencias (customer_id, whatsapp) values ($1, true)`, [maria]);
check('SAIR desliga o WhatsApp em todas as contas com aquele telefone', (await servidor(`select public.redes_sair('244923111222') r`))[0].r === 2
  && (await q(`select count(*)::int n from public.mensagens_preferencias where customer_id = any($1) and not whatsapp`, [[maria, casal]]))[0].n === 2);
check('SAIR de um número sem conta não toca em ninguém', (await servidor(`select public.redes_sair('27821234567') r`))[0].r === 0);
await recusa('um cliente não chama a função de sair', () => como(maria, `select public.redes_sair('244923111222')`), /permission denied/);

check('quem atende vê as conversas', (await como(atende, 'select * from public.redes_conversas')).length === 2 && (await como(atende, 'select * from public.redes_mensagens')).length === 5);
check('quem só trata do catálogo não vê', (await como(stock, 'select * from public.redes_conversas')).length === 0);
check('nem o cliente, nem a divulgação', (await como(maria, 'select * from public.redes_mensagens')).length === 0 && (await como(mkt, 'select * from public.redes_mensagens')).length === 0);
await recusa('um cliente não escreve nas conversas', () => como(maria, `insert into public.redes_mensagens (conversa_id, autor, texto) values ($1, 'equipa', 'x')`, [c1.id]), /permission denied/);
await recusa('nem finge uma mensagem da Meta', () => como(maria, `select public.redes_receber('whatsapp', '244923111222', 'x', 'y', 'z')`), /permission denied/);
await recusa('nem fecha conversas', () => como(maria, `select public.redes_conversa_marcar($1, 'fechada')`, [c1.id]), /Sem permissão/);
await como(atende, `select public.redes_conversa_marcar($1, 'fechada')`, [c1.id]);
const c5 = await receber('wamid.5', 'Boa tarde');
check('uma conversa fechada que recomeça volta ao assistente, com uma por ler', c5.estado === 'assistente' && c5.por_ler === 1, c5);

const comentar = (id, texto, verbo = 'add', book = livro) => servidor(`select public.redes_comentario_recebido($1, '100_200', 'Ana Paula Silva', $2, $3, $4, 'https://www.facebook.com/100_200')`, [id, texto, verbo, book]);
await comentar('200_1', 'Li e recomendo.'); await comentar('200_1', 'Li e recomendo.');
check('o comentário entra uma vez, por ver', (await q('select estado from public.redes_comentarios')).map((r) => r.estado).join() === 'novo');
check('a equipa sabe, com o livro', (await sino(atende)).some((s) => /«O Desejado»: Li e recomendo/.test(s.body)));
const publico = (id = livro) => papel('anon', '', 'select public.livro_no_facebook($1) r', [id]).then((r) => r[0].r);
check('no site, por aprovar não aparece; a publicação sim', (await publico()).comentarios.length === 0 && (await publico()).endereco === 'https://www.facebook.com/100_200');
await q(`update public.redes_comentarios set estado = 'aprovado', resposta = 'Obrigado, Ana.' where id = '200_1'`);
const p = await publico();
check('aprovado, aparece com o primeiro nome e a resposta', p.comentarios.length === 1 && p.comentarios[0].nome === 'Ana' && p.comentarios[0].resposta === 'Obrigado, Ana.', p);
await comentar('200_1', 'Texto mudado', 'edited');
check('se o texto muda, volta a esperar pela equipa', (await publico()).comentarios.length === 0);
await comentar('200_1', '', 'remove');
check('apagado no Facebook, sai daqui', (await q('select * from public.redes_comentarios')).length === 0);
check('a divulgação vê as publicações', (await como(mkt, 'select * from public.redes_publicacoes')).length === 1 && (await como(maria, 'select * from public.redes_publicacoes')).length === 0);
await recusa('um visitante não lê a tabela', () => papel('anon', '', 'select * from public.redes_comentarios'), /permission denied/);

await q(`update public.redes_conversas set ultima = now() - interval '13 months' where contacto = '27821234567'`);
check('ao fim de um ano a conversa sai', Number((await q('select private.redes_limpar() n'))[0].n) === 1 && (await q(`select 1 from public.redes_conversas`)).length === 1);
await q('delete from auth.users where id = $1', [maria]);
check('apagada a conta, saem as conversas dela', (await q('select 1 from public.redes_mensagens')).length === 0);

console.log(`redes sociais: ${ok} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
