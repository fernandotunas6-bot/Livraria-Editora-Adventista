// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Cliente da casa (migrações 20261224120000 a 20261224122000):
//   PGLITE_MODULE=… node scripts/pglite/cliente-da-casa.mjs supabase/migrations
// O que se confere: as regras nascem desligadas; o vale entra no preço dos livros, usa-se uma vez e volta se a encomenda for
// cancelada; as regras de compras e do amigo; a compra contínua (com edição nova e esgotado); autores seguidos, desejos em
// promoção e livros procurados; o carrinho guardado; as mensagens de relação (uma por semana, só a quem as quer); e quem pode o quê.
import { freshDb } from './base.mjs';
import { readFileSync } from 'node:fs';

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
  await tx.query(`select set_config('request.jwt.claim.role', 'authenticated', true), set_config('request.jwt.claim.sub', $1, true), set_config('request.headers', '{}', true)`, [sub]);
  await tx.exec('set local role authenticated');
  return (await tx.query(sql, params)).rows;
});
const anonimo = (sql, params = []) => db.transaction(async (tx) => { await tx.exec('set local role anon'); return (await tx.query(sql, params)).rows; });
const pessoa = async (email, nome = '', role = 'member', permissions = null) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ($1, now(), $2) returning id`, [email, JSON.stringify({ name: nome })]);
  await q(`update public.profiles set name = $2, role = $3, permissions = coalesce($4::jsonb, permissions) where id = $1`, [u.id, nome, role, permissions ? JSON.stringify(permissions) : null]);
  return u.id;
};
const livro = async (title, price, extra = {}) => (await q(
  `insert into public.stock_books (title, price, stock, active, author, genre, sale_price) values ($1, $2, $3, $4, $5, $6, $7) returning id`,
  [title, price, extra.stock ?? 50, extra.active ?? true, extra.author ?? '', extra.genre ?? '', extra.sale ?? null]))[0].id;
const avisos = (quem, momento) => q(`select title, body, href from public.customer_notifications where customer_id = $1 and kind = 'casa' and momento = $2 order by id`, [quem, momento]);
const vales = (quem) => q(`select * from public.vales where customer_id = $1 order by criado, id`, [quem]);
const casa = (quem) => como(quem, `select public.casa_minha() r`).then((r) => r[0].r);
const encomendar = async (quem, itens, vale = null, extra = {}) => (await q(`select public.place_order($1::jsonb, $2::jsonb, $3::jsonb) r`, [
  JSON.stringify({ customer_id: quem, order_number: `T-${Math.random().toString(36).slice(2, 9)}`, customer_name: 'Cliente', phone: '923000000', customer_email: '', status: 'pending', delivery_status: 'received', payment_status: 'pending', ...(vale ? { vale_id: vale } : {}) }),
  JSON.stringify(itens), JSON.stringify({ method: 'pickup', free_threshold: 20000, cost: 1500, ...extra })]))[0].r;
const svc = (sql, params, actor) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', 'service_role', true), set_config('request.jwt.claim.sub', '', true), set_config('request.headers', $1, true),
                         set_config('request.jwt.claims', '{"role":"service_role"}', true)`, [JSON.stringify({ 'x-actor-id': actor })]);
  await tx.exec('set local role service_role');
  return (await tx.query(sql, params)).rows;
});
const pagar = (o) => svc('select public.order_payment_record($1, $2::numeric) as r', [o.id, o.total], admin);

const admin = await pessoa('admin@loja.ao', 'Admin', 'admin');
const marketing = await pessoa('mkt@loja.ao', 'Marketing', 'manager', { manage_marketing: true });
const atende = await pessoa('atende@loja.ao', 'Atende', 'manager', { manage_orders: true });
const maria = await pessoa('maria@exemplo.ao', 'Maria João');
const pedro = await pessoa('pedro@exemplo.ao', 'Pedro');
const semNome = await pessoa('sn@exemplo.ao');
const A = await livro('Caminho a Cristo', 3000, { author: 'Ellen G. White', genre: 'Vida Cristã' });
const B = await livro('O Desejado', 5000, { author: 'Ellen G. White' });
const C = await livro('Guia de estudo', 700);

// --- regras desligadas à nascença --------------------------------------------------------------------
check('as regras nascem desligadas', JSON.stringify((await anonimo('select public.casa_regras_ligadas() r'))[0].r) === '{}');
let o = await encomendar(maria, [{ book_id: A, quantity: 1 }]);
await pagar(o);
check('sem regras, uma compra paga não dá vale', (await vales(maria)).length === 0);
check('sem a regra do amigo não há convite', (await como(maria, 'select public.casa_convite() r'))[0].r === null);

// --- a repartição do vale: a mesma tabela que o carrinho usa (app/web/src/lib/vales.casos.json) ------------------
const casos = JSON.parse(readFileSync(new URL('../../app/web/src/lib/vales.casos.json', import.meta.url), 'utf8'));
for (const caso of casos) {
  const [{ r }] = await q(`select private.vale_nos_itens($1::jsonb, $2) r`, [JSON.stringify(caso.itens.map(([price, quantity]) => ({ price, quantity }))), caso.valor]);
  const un = r.map((i) => i.vale ?? 0);
  const desconto = r.reduce((s, i) => s + (i.vale ?? 0) * i.quantity, 0);
  check(`vale repartido: ${caso.nome}`, JSON.stringify(un) === JSON.stringify(caso.por_unidade) && desconto === caso.desconto, { un, desconto });
}

// --- oferecer, usar, cancelar ---------------------------------------------------------------------------
await recusa('um cliente não oferece vales', () => como(maria, `select public.vale_oferecer('maria@exemplo.ao', 1000, 0, 30, 'para mim')`), /Sem permissão/);
await recusa('quem trata encomendas também não', () => como(atende, `select public.vale_oferecer('maria@exemplo.ao', 1000, 0, 30, 'atraso')`), /Sem permissão/);
await recusa('um vale leva o motivo', () => como(marketing, `select public.vale_oferecer('maria@exemplo.ao', 1000, 0, 30, '')`), /porque recebe/);
await recusa('conta que não existe', () => como(marketing, `select public.vale_oferecer('ninguem@exemplo.ao', 1000, 0, 30, 'atraso')`), /Não encontrámos/);
const [{ r: dado }] = await como(marketing, `select public.vale_oferecer('MARIA@exemplo.ao', 1000, 4000, 30, 'Pelo atraso da última entrega.') r`);
check('o vale foi para a Maria', dado.nome === 'Maria João');
const [avisoVale] = await avisos(maria, 'vale');
check('a Maria recebe o aviso do vale, com o nome e o valor', /1 000 Kz/.test(avisoVale.title) && /^Olá, Maria\. Pelo atraso/.test(avisoVale.body), avisoVale);
check('o vale aparece na conta dela e não na do Pedro', (await casa(maria)).vales.length === 1 && (await casa(pedro)).vales.length === 0);
check('o Pedro não lê os vales da Maria', (await como(pedro, 'select * from public.vales')).length === 0);
await recusa('ninguém escreve vales pela API', () => como(maria, `insert into public.vales (customer_id, valor, origem, valido_ate) values ($1, 9999, 'oferta', now() + interval '1 day')`, [maria]), /permission denied/);
await recusa('o vale da Maria não serve ao Pedro', () => encomendar(pedro, [{ book_id: B, quantity: 1 }], dado.id), /Vale desconhecido/);
await recusa('nem abaixo do mínimo', () => encomendar(maria, [{ book_id: A, quantity: 1 }], dado.id), /compras a partir de 4 000 Kz/);
await recusa('nem um vale inventado', () => encomendar(maria, [{ book_id: B, quantity: 1 }], 'abc'), /Vale desconhecido/);
o = await encomendar(maria, [{ book_id: A, quantity: 1 }, { book_id: B, quantity: 1 }], dado.id, { expected_total: 7000 });
check('o total sai com o vale descontado, e é a soma dos preços', Number(o.total) === 7000 && o.items.reduce((s, i) => s + i.price * i.quantity, 0) === 7000, o.total);
check('a encomenda guarda o vale', o.vale_id === dado.id && Number(o.vale_valor) === 1000);
check('o preço antes do vale continua lá', o.items.every((i) => i.price + i.vale === i.list_price), o.items);
await recusa('um vale usa-se uma vez', () => encomendar(maria, [{ book_id: B, quantity: 1 }], dado.id), /já foi usado/);
await q(`update public.orders set status = 'cancelled' where id = $1`, [o.id]);
let [v] = await vales(maria);
check('cancelada a encomenda, o vale volta', v.estado === 'activo' && v.order_id === null, v);
await recusa('o total mostrado sem o vale pára a compra', () => encomendar(maria, [{ book_id: B, quantity: 1 }], dado.id, { expected_total: 5000 }), /O total desta compra/);
[v] = await vales(maria);
check('uma compra parada não gasta o vale', v.estado === 'activo');
o = await encomendar(maria, [{ book_id: C, quantity: 30 }], dado.id, { method: 'delivery' });
check('um vale não faz perder os portes grátis', Number(o.shipping_cost) === 0 && Number(o.total) === 21000 - Number(o.vale_valor), o);
await q(`update public.vales set valido_ate = now() - interval '1 hour', estado = 'activo', order_id = null where id = $1`, [dado.id]);
await recusa('um vale passado do prazo não serve', () => encomendar(maria, [{ book_id: B, quantity: 1 }], dado.id), /acabou a/);
await recusa('sem conta não há vale', () => encomendar(null, [{ book_id: B, quantity: 1 }], dado.id), /Entre na sua conta/);

// --- a regra das compras -----------------------------------------------------------------------------------
await recusa('um cliente não mexe nas regras', () => como(maria, `select public.casa_regras_gravar('{"compras":{"ligado":true,"valor":500}}')`), /Sem permissão/);
let [{ r: regras }] = await como(marketing, `select public.casa_regras_gravar('{"compras":{"ligado":true,"cada":2,"valor":"800","minimo":0,"dias":30},"amigo":{"ligado":true}}') r`);
check('uma regra sem valor não liga', regras.compras.ligado === true && regras.amigo.ligado === false, regras);
check('a página pública só mostra a que está ligada', Object.keys((await anonimo('select public.casa_regras_ligadas() r'))[0].r).join() === 'compras');
check('a mudança das regras fica no registo de segurança', Number((await q(`select count(*) n from public.security_audit_log where summary = 'Regras dos vales alteradas'`))[0].n) === 1);
o = await encomendar(pedro, [{ book_id: A, quantity: 1 }]); await pagar(o);
check('à 1.ª compra ainda não', (await vales(pedro)).length === 0);
const o2 = await encomendar(pedro, [{ book_id: A, quantity: 1 }]); await pagar(o2);
let vp = await vales(pedro);
check('à 2.ª compra paga, o vale', vp.length === 1 && Number(vp[0].valor) === 800 && vp[0].origem === 'compras', vp);
await q(`update public.orders set status = 'cancelled' where id = $1`, [o2.id]);
vp = await vales(pedro);
check('cancelada a compra que o deu, o vale por usar deixa de valer', vp[0].estado === 'anulado');

// --- trazer um amigo ----------------------------------------------------------------------------------------
await como(marketing, `select public.casa_regras_gravar('{"compras":{"ligado":false,"valor":800},"amigo":{"ligado":true,"valor":1000,"valor_amigo":500,"minimo":2000,"dias":60}}')`);
const [{ r: codigo }] = await como(maria, 'select public.casa_convite() r');
check('o convite tem 6 letras e é sempre o mesmo', /^[A-HJ-NP-Z2-9]{6}$/.test(codigo) && (await como(maria, 'select public.casa_convite() r'))[0].r === codigo, codigo);
const rita = await pessoa('rita@exemplo.ao', 'Rita');
const usar = (quem, c) => como(quem, 'select public.casa_convite_usar($1) r', [c]).then((r) => Number(r[0].r));
check('o próprio convite não conta', (await usar(maria, codigo)) === 0);
check('quem já comprou não é novo', (await usar(pedro, codigo)) === 0);
check('a Rita entra pelo convite e recebe o dela', (await usar(rita, codigo.toLowerCase())) === 500 && Number((await vales(rita))[0].valor) === 500);
check('só uma vez', (await usar(rita, codigo)) === 0 && (await vales(rita)).length === 1);
const antes = (await vales(maria)).length;
o = await encomendar(rita, [{ book_id: B, quantity: 1 }]);
check('encomendar ainda não chega', (await vales(maria)).length === antes);
await pagar(o);
const daMaria = (await vales(maria)).filter((x) => x.origem === 'amigo');
check('com a 1.ª compra paga da Rita, a Maria recebe o seu', daMaria.length === 1 && Number(daMaria[0].valor) === 1000);
o = await encomendar(rita, [{ book_id: B, quantity: 1 }]); await pagar(o);
check('a 2.ª compra já não dá outro', (await vales(maria)).filter((x) => x.origem === 'amigo').length === 1);
check('a conta dela diz quantos vieram', JSON.stringify((await casa(maria)).amigos) === '{"vieram":1,"compraram":1}', (await casa(maria)).amigos);
await como(marketing, `select public.casa_regras_gravar('{"amigo":{"ligado":false}}')`);

// --- compra contínua ------------------------------------------------------------------------------------------
const continua = (quem, id, meses, dia = null, qtd = 1) => como(quem, 'select public.compra_continua_gravar($1, null, $2, $3, $4) r', [id, qtd, meses, dia]).then((r) => r[0].r);
await recusa('de quanto em quanto tempo', () => continua(maria, C, 5), /quanto em quanto/);
await recusa('uma data passada', () => continua(maria, C, 3, '2020-01-01'), /a partir de amanhã/);
await recusa('sem conta', () => anonimo(`select public.compra_continua_gravar($1, null, 1, 3, null)`, [C]), /permission denied/);
await continua(maria, C, 3, null, 4);
await continua(maria, C, 3, null, 5);
let cc = (await casa(maria)).continuas;
check('gravar outra vez muda a mesma', cc.length === 1 && cc[0].quantidade === 5 && cc[0].meses === 3, cc);
const diario = (quando = 'now()') => q(`select private.casa_diario(${quando}) r`).then((r) => r[0].r);
await diario();
check('antes do dia, nada', (await avisos(maria, 'continua')).length === 0);
await q(`update public.compras_continuas set proxima = current_date where customer_id = $1`, [maria]);
await diario(); await diario();
let ac = await avisos(maria, 'continua');
check('no dia, um aviso só, com o carrinho pronto', ac.length === 1 && ac[0].href === `/repor?livros=${C}:5`, ac);
check('e a próxima fica marcada para daí a 3 meses', new Date((await casa(maria)).continuas[0].proxima) > new Date(Date.now() + 80 * 86400000));
const C2 = await livro('Guia de estudo, 2.º trimestre', 750);
await recusa('um cliente não define edições', () => como(maria, `select public.edicao_seguinte_definir($1, $2)`, [C, C2]), /Sem permissão/);
await como(marketing, `select public.edicao_seguinte_definir($1, $2)`, [C, C2]);
await recusa('duas edições não apontam uma para a outra', () => como(marketing, `select public.edicao_seguinte_definir($1, $2)`, [C2, C]), /já aponta/);
await q(`update public.compras_continuas set proxima = current_date - 1 where customer_id = $1`, [maria]);
await diario();
ac = await avisos(maria, 'continua');
check('a compra contínua passa para a edição nova', ac.length === 2 && ac[1].href === `/repor?livros=${C2}:5` && (await casa(maria)).continuas[0].livro === C2, ac);
await q(`update public.stock_books set stock = 0 where id = $1`, [C2]);
await q(`update public.compras_continuas set proxima = current_date - 2 where customer_id = $1`, [maria]);
await diario();
ac = await avisos(maria, 'continua');
check('esgotado: diz-se, e fica o pedido de aviso', ac.length === 3 && /está esgotado/.test(ac[2].title)
  && Number((await q(`select count(*) n from public.avisos_de_reposicao where customer_id = $1 and book_id = $2 and avisado_em is null`, [maria, C2]))[0].n) === 1, ac[2]);
await recusa('ninguém pára a dos outros', async () => { const [r] = await como(pedro, `select public.compra_continua_parar($1) r`, [(await casa(maria)).continuas[0].id]); if (!r.r) throw new Error('não era dele'); }, /não era dele/);
check('parar', (await como(maria, `select public.compra_continua_parar($1) r`, [(await casa(maria)).continuas[0].id]))[0].r === true && (await casa(maria)).continuas.length === 0);

// --- seguir, desejos, procurar -----------------------------------------------------------------------------------
await recusa('só se segue o que há no catálogo', () => como(pedro, `select public.seguir('autor', 'Autor Que Não Há', true)`), /Não encontrámos/);
await como(pedro, `select public.seguir('autor', 'ellen g. white', true)`);
check('com a escrita do catálogo', (await casa(pedro)).seguidos[0].valor === 'Ellen G. White');
await diario();
check('os livros que já cá estavam não são novidade', (await avisos(pedro, 'seguidos')).length === 0);
const D = await livro('Profetas e Reis', 4000, { author: 'Ellen G. White' });
await livro('Oculto', 4000, { author: 'Ellen G. White', active: false });
await diario(); await diario();
let as = await avisos(pedro, 'seguidos');
check('um livro novo do autor: um aviso', as.length === 1 && as[0].href === `/product/${D}` && /Ellen G\. White/.test(as[0].body), as);
await como(pedro, `select public.seguir('autor', 'Ellen G. White', false)`);
check('deixar de seguir', (await casa(pedro)).seguidos.length === 0);

await como(pedro, `insert into public.wishlists (book_id) values ($1), ($2)`, [A, B]);
await diario();
check('sem promoção, nada', (await avisos(pedro, 'desejos')).length === 0);
await q(`update public.stock_books set sale_price = 2500 where id = $1`, [A]);
await q(`update public.stock_books set sale_price = 4000, sale_starts_at = now() + interval '3 days' where id = $1`, [B]);
await diario(); await diario();
let ad = await avisos(pedro, 'desejos');
check('só o que está em promoção hoje, uma vez', ad.length === 1 && /2 500 Kz/.test(ad[0].body) && ad[0].href === `/product/${A}`, ad);

const [{ r: pedido }] = await como(pedro, `select public.livro_procurar('Parábolas de Jesus', 'Ellen G. White', 'capa dura, se houver') r`);
check('a equipa que trata encomendas fica a saber', Number((await q(`select count(*) n from public.staff_notifications where kind = 'livro_procurado' and staff_id = any($1)`, [[admin, atende]]))[0].n) === 2);
await recusa('sem título, não', () => como(pedro, `select public.livro_procurar(' ')`), /título/);
await recusa('um cliente não vê a lista da equipa', () => como(pedro, `select * from public.livros_procurados_lista()`), /Sem permissão/);
check('a equipa vê o pedido, com o contacto', (await como(atende, `select * from public.livros_procurados_lista()`))[0].email === 'pedro@exemplo.ao');
await como(atende, `select public.livro_procurado_responder($1, 'encontrado', $2)`, [pedido, D]);
const apr = await avisos(pedro, 'procurado');
check('a resposta chega ao cliente, com o livro', apr.length === 1 && /Encontrámos «Parábolas/.test(apr[0].body) && apr[0].href === `/product/${D}`, apr);
check('e fica na conta dele', (await casa(pedro)).procurados[0].estado === 'encontrado');

// --- o carrinho guardado e as mensagens de relação ---------------------------------------------------------------------
await como(rita, `select public.carrinho_guardar($1::jsonb)`, [JSON.stringify([{ livro: A, qtd: '2' }, { livro: 'nao-existe', qtd: 1 }, { livro: B, qtd: 999, variante: 'x' }])]);
const [{ itens }] = await como(rita, `select itens from public.carrinhos`);
check('guarda-se só o que existe, com quantidades certas', JSON.stringify(itens) === JSON.stringify([{ qtd: 2, livro: A }, { qtd: 1, livro: B }]), itens);
check('ninguém vê o carrinho dos outros', (await como(pedro, `select * from public.carrinhos`)).length === 0);
await recusa('um carrinho que não é uma lista', () => como(rita, `select public.carrinho_guardar('{"a":1}')`), /Carrinho inválido/);
await diario();
check('no próprio dia, nada', (await avisos(rita, 'carrinho')).length === 0);
await diario(`now() + interval '26 hours'`); await diario(`now() + interval '27 hours'`);
let acr = await avisos(rita, 'carrinho');
check('no dia seguinte, um lembrete só', acr.length === 1 && acr[0].href === '/repor?carrinho=guardado' && /Caminho a Cristo/.test(acr[0].body), acr);
o = await encomendar(rita, [{ book_id: B, quantity: 1 }]);
check('comprou: o carrinho guardado some-se', (await como(rita, `select * from public.carrinhos`)).length === 0);

await q(`update public.orders set delivery_status = 'delivered', delivery_confirmed_at = now() where id = $1`, [o.id]);
await diario(`now() + interval '7 days 1 hour'`);
check('uma semana depois do lembrete já pode sair outra', (await avisos(rita, 'entregue')).length === 0);
await diario(`now() + interval '9 days'`); await diario(`now() + interval '10 days'`);
let ae = await avisos(rita, 'entregue');
check('depois da entrega, a opinião, uma vez', ae.length === 1 && ae[0].href === `/product/${B}?tab=avaliacoes`, ae);

const joao = await pessoa('joao@exemplo.ao', 'João');
await como(joao, `select public.casa_preferencias_gravar('{"relacao":false,"sms":true}')`);
check('as preferências gravam-se', JSON.stringify((await casa(joao)).preferencias) === JSON.stringify({ sms: true, email: true, relacao: false, whatsapp: false }), (await casa(joao)).preferencias);
await como(joao, `select public.carrinho_guardar($1::jsonb)`, [JSON.stringify([{ livro: A, qtd: 1 }])]);
await diario(`now() + interval '26 hours'`);
check('quem não quer mensagens de relação não as recebe', (await avisos(joao, 'carrinho')).length === 0);

o = await encomendar(semNome, [{ book_id: A, quantity: 1 }]);
await diario(`now() + interval '80 days'`);
check('antes dos 90 dias, nada', (await avisos(semNome, 'regresso')).length === 0);
await como(marketing, `select public.casa_regras_gravar('{"regresso":{"ligado":true,"valor":600,"dias":20}}')`);
await diario(`now() + interval '92 days'`); await diario(`now() + interval '100 days'`);
let ar = await avisos(semNome, 'regresso');
check('quem não volta recebe uma mensagem só, com o vale', ar.length === 1 && /600 Kz/.test(ar[0].body) && (await vales(semNome)).length === 1, ar);
check('sem nome na ficha, «Olá.»', /^Olá\. /.test(ar[0].body), ar[0]?.body);
check('sem marcas por preencher', !/[{}]/.test(ar[0].body + ar[0].title));
const antigo = await pessoa('antigo@exemplo.ao', 'Antigo');
o = await encomendar(antigo, [{ book_id: A, quantity: 1 }]);
await q(`update public.orders set created = now() - interval '300 days' where id = $1`, [o.id]);
await diario();
check('publicar não manda mensagens de coisas antigas', (await avisos(antigo, 'regresso')).length === 0);
await pagar(o);
await q(`update public.orders set created = now() - interval '2 years' where id = $1`, [o.id]);
await diario(); await diario();
const an = await avisos(antigo, 'aniversario');
check('no dia certo, 2 anos connosco', an.length === 1 && /2 anos/.test(an[0].body), an);

// --- vale a acabar, painel ----------------------------------------------------------------------------------------------
await como(marketing, `select public.vale_oferecer('joao@exemplo.ao', 700, 0, 12, 'Bem-vindo.')`);
await diario(`now() + interval '2 days'`);
check('com 10 dias, ainda não', (await avisos(joao, 'vale-caduca')).length === 0);
await diario(`now() + interval '6 days'`); await diario(`now() + interval '7 days'`);
check('a uma semana do fim, um lembrete', (await avisos(joao, 'vale-caduca')).length === 1);
await recusa('o painel é da equipa', () => como(maria, 'select public.casa_painel()'), /Sem permissão/);
const [{ r: painel }] = await como(marketing, 'select public.casa_painel() r');
check('o painel traz as regras, os 10 momentos e as contas', painel.momentos.length === 10 && painel.regras.regresso.ligado && painel.vales.activos > 0, painel.vales);
await recusa('texto comprido demais', () => como(marketing, `select public.casa_momento_gravar('carrinho', $1::jsonb)`, [JSON.stringify({ texto: 'x'.repeat(401) })]), /400/);
await como(marketing, `select public.casa_momento_gravar('aniversario', '{"ligado":false,"titulo":"Parabéns, {nome}"}')`);
const [{ r: painel2 }] = await como(marketing, 'select public.casa_painel() r');
const aniv = painel2.momentos.find((m) => m.id === 'aniversario');
check('um momento desliga-se e muda de texto', aniv.ligado === false && aniv.titulo === 'Parabéns, {nome}' && aniv.email === true, aniv);
const activo = (await como(marketing, `select * from public.vales_da_casa()`))[0];
check('anular um vale', (await como(marketing, `select public.vale_anular($1) r`, [activo.id]))[0].r === true && (await como(marketing, `select public.vale_anular($1) r`, [activo.id]))[0].r === false);

// --- trocar um livro numa encomenda com vale -----------------------------------------------------------------------------
{
  const troca = await pessoa('troca@exemplo.ao', 'Teresa');
  const [T1, T2, T3] = [await livro('Trocas I', 6000, { genre: 'Trocas' }), await livro('Trocas II', 8000, { genre: 'Trocas' }), await livro('Trocas III', 900, { genre: 'Trocas' })];
  await como(marketing, `select public.vale_oferecer('troca@exemplo.ao', 1000, 5000, 30, 'Obrigado.')`);
  const [vt] = await vales(troca);
  const enc = await encomendar(troca, [{ book_id: T1, quantity: 2 }], vt.id);
  const ler = async () => (await q('select items, total, vale_valor from public.orders where id = $1', [enc.id]))[0];
  let e = await ler();
  check('duas unidades, 500 Kz de vale em cada', Number(e.total) === 11000 && Number(e.items[0].vale) === 500 && Number(e.vale_valor) === 1000, e);
  const sug = await como(troca, 'select * from public.encomenda_sugestoes_troca($1, $2)', [enc.id, T1]);
  check('a diferença mostrada é a dos preços, com o vale dos dois lados', Number(sug.find((s) => s.id === T2)?.diferenca) === 4000, sug);
  check('não se sugere um livro que deixe a compra abaixo do mínimo do vale', !sug.some((s) => s.id === T3), sug);
  const [{ r: feito }] = await como(troca, 'select public.encomenda_cliente_trocar($1, $2, $3) r', [enc.id, T1, T2]);
  e = await ler();
  check('na troca o vale fica: paga-se só a diferença que se viu', Number(feito.diferenca) === 4000 && Number(e.total) === 15000 && Number(e.items[0].price) === 7500 && Number(e.items[0].vale) === 500 && Number(e.vale_valor) === 1000, e);
  await recusa('trocar por um que fique abaixo do mínimo, não', () => como(troca, 'select public.encomenda_cliente_trocar($1, $2, $3)', [enc.id, T2, T3]), /a partir de 5 000 Kz/);
  // um livro barato não aguenta o desconto todo: o vale encolhe na encomenda e na conta
  const T4 = await livro('Trocas IV', 301, { genre: 'Miúdos' });
  const T5 = await livro('Trocas V', 3000, { genre: 'Miúdos' });
  await como(marketing, `select public.vale_oferecer('troca@exemplo.ao', 1000, 0, 30, 'Outro.')`);
  const v2 = (await vales(troca)).find((x) => x.estado === 'activo');
  const enc2 = await encomendar(troca, [{ book_id: T5, quantity: 1 }], v2.id);
  await como(troca, 'select public.encomenda_cliente_trocar($1, $2, $3)', [enc2.id, T5, T4]);
  const [e2] = await q('select items, total, vale_valor from public.orders where id = $1', [enc2.id]);
  const usado = (await vales(troca)).find((x) => x.id === v2.id);
  check('um livro barato fica a 1 Kz e o vale conta só o que descontou', Number(e2.total) === 1 && Number(e2.vale_valor) === 300 && Number(usado.usado_valor) === 300, { e2, usado });
}

console.log(`cliente da casa: ${ok} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
