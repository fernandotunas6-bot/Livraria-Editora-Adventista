// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O balcão do colportor (migração 20261222100000): clientes, vendas directas, encomendas dos clientes, pedidos de livros à
// livraria e o recibo público com a avaliação. O que mais importa: nada disto mexe no dinheiro nem no stock antes de a
// livraria validar o relatório, nenhuma venda fica por relatar, e ninguém lê os clientes de outro.
//   PGLITE_MODULE=… node scripts/pglite/colportor-vendas.mjs supabase/migrations
// Instruções em base.mjs.
import { randomUUID } from 'node:crypto';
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
const comPapel = (papel, sub, sql, params = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', $2, true), set_config('request.jwt.claim.sub', $1, true),
                         set_config('request.headers', '{}', true)`, [sub, papel]);
  await tx.exec(`set local role ${papel}`);
  return (await tx.query(sql, params)).rows;
});
const as = (sub, sql, params) => comPapel('authenticated', sub, sql, params);
const anon = async (sql, params) => Object.values((await comPapel('anon', '', sql, params))[0])[0];
const one = async (sub, sql, params = []) => Object.values((await as(sub, sql, params))[0])[0];
const user = async (email, role = 'member', permissions = null) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  if (role !== 'member') await q(`update public.profiles set role = $2 where id = $1`, [u.id, role]);
  if (permissions) await q(`update public.profiles set permissions = $2::jsonb where id = $1`, [u.id, JSON.stringify(permissions)]);
  return u.id;
};

const gestor = await user('colportagem@loja.ao', 'manager', { manage_colporteurs: true });
const outroGestor = await user('catalogo@loja.ao', 'manager', { manage_catalog: true });
const cliente = await user('cliente@exemplo.ao');
const contaA = await user('ana@colportor.ao');
const contaB = await user('bento@colportor.ao');
const contaC = await user('carla@colportor.ao');
const colportor = async (code, nome, conta, status = 'activo') => {
  const [c] = await q(`insert into public.colporteurs (code, full_name, phone, status, profile_id, start_date)
    values ($1, $2, $3, $5, $4, '2026-02-01') returning id`, [code, nome, `92330000${code.slice(-1)}`, conta, status]);
  return c.id;
};
const A = await colportor('CPT-0001', 'Ana Colportora', contaA);
const B = await colportor('CPT-0002', 'Bento Colportor', contaB);
await colportor('CPT-0003', 'Carla Suspensa', contaC, 'suspenso');
await q(`update public.colporteur_settings set base_pct = 30 where id = 1`);
const livro = async (t, p, s = 100) => (await q(`insert into public.stock_books (title, price, stock) values ($1, $2, $3) returning id`, [t, p, s]))[0].id;
const l1 = await livro('O Grande Conflito', 5000);
const l2 = await livro('Daniel', 3000);
const l3 = await livro('Caminho a Cristo', 2000, 3);
await as(gestor, `select public.colporteur_issue_document($1, 'entrega', $2::jsonb)`, [A, JSON.stringify([{ book_id: l1, qty: 5 }])]);
await as(gestor, `select public.colporteur_issue_document($1, 'compra', $2::jsonb)`, [A, JSON.stringify([{ book_id: l2, qty: 4 }])]);

const vender = (p, conta = contaA) => one(conta, `select public.colporteur_venda_registar($1::jsonb)`, [JSON.stringify(p)]);
const balcao = (conta = contaA) => one(conta, `select public.colporteur_balcao()`);
const doLivro = (b, id, source) => b.livros.find((x) => x.book_id === id && x.source === source);
const semanaDe = (dias = 0) => {
  const h = new Date(Date.now() + 3600000 - dias * 86400000);
  return new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth(), h.getUTCDate() - ((h.getUTCDay() + 6) % 7))).toISOString().slice(0, 10);
};
const saldo = async () => Number((await q(`select coalesce(sum(amount), 0) as s from public.colporteur_ledger where colporteur_id = $1`, [A]))[0].s);

// ── A venda ──────────────────────────────────────────────────────────────────────────────────────────────────────
let b = await balcao();
check('o balcão traz os livros à consignação e os próprios, com o que há para vender', b.livros.length === 2
  && doLivro(b, l1, 'consignacao').disponivel === 5 && doLivro(b, l2, 'proprio').disponivel === 4, b.livros);
const saldoAntes = await saldo();
const id1 = randomUUID();
const joana = randomUUID();
const v1 = await vender({ id: id1, linhas: [{ book_id: l1, qty: 2, source: 'consignacao' }, { book_id: l2, qty: 1, source: 'proprio' }],
  cliente: { id: joana, nome: '  Joana   Mateus ', telefone: '+244 923 111 222', bairro: 'Académico' }, metodo: 'multicaixa' });
check('a venda soma os livros ao preço de capa, fica paga e na semana de hoje', Number(v1.total) === 13000 && Number(v1.pago) === 13000 && v1.numero === 1
  && v1.semana === semanaDe() && /^[0-9a-f]{32}$/.test(v1.recibo), v1);
const rep = await vender({ id: id1, linhas: [{ book_id: l1, qty: 5, source: 'consignacao' }] });
check('a mesma venda outra vez (a fila do telemóvel) não se duplica nem muda', rep.repetida === true && rep.numero === 1 && Number(rep.total) === 13000, rep);
b = await balcao();
check('o que vendeu já não está para vender, e o resto continua em mão', doLivro(b, l1, 'consignacao').disponivel === 3
  && doLivro(b, l1, 'consignacao').em_mao === 5 && doLivro(b, l1, 'consignacao').por_relatar === 2 && doLivro(b, l2, 'proprio').disponivel === 3, b.livros);
check('a conta corrente não mexe antes de a livraria validar', (await saldo()) === saldoAntes);
check('o cliente ficou no cadastro, com o nome e o telefone limpos', b.clientes.length === 1 && b.clientes[0].id === joana && b.clientes[0].nome === 'Joana Mateus'
  && b.clientes[0].telefone === '923111222' && Number(b.clientes[0].total) === 13000 && Number(b.clientes[0].deve) === 0, b.clientes);
check('o resumo do dia', Number(b.resumo.hoje) === 13000 && b.resumo.hoje_vendas === 1 && Number(b.resumo.por_receber) === 0, b.resumo);
await raises('não vende à consignação mais do que tem', () => vender({ linhas: [{ book_id: l1, qty: 4, source: 'consignacao' }] }), /só tem 3 por vender/);
await raises('sem livros não há venda', () => vender({ linhas: [] }), /pelo menos um livro/);
await raises('quantidade inválida', () => vender({ linhas: [{ book_id: l1, qty: -1 }] }), /Quantidade inválida/);
await raises('um livro que não existe', () => vender({ linhas: [{ book_id: 'nada', qty: 1 }] }), /já não está no catálogo/);
await raises('uma venda no futuro', () => vender({ vendida_em: new Date(Date.now() + 86400000).toISOString(), linhas: [{ book_id: l1, qty: 1 }] }), /ainda não chegou/);
await raises('a prazo só com cliente', () => vender({ pago: 1000, linhas: [{ book_id: l1, qty: 1 }] }), /escolha o cliente/);
const dono = await vender({ linhas: [{ book_id: l1, qty: 1, unit_price: 1 }, { book_id: l2, qty: 1, source: 'proprio', unit_price: 3500 }] });
check('à consignação o preço é o de capa; nos próprios, o do colportor', Number(dono.total) === 8500, dono);

// ── A prazo ──────────────────────────────────────────────────────────────────────────────────────────────────────
const v3 = await vender({ linhas: [{ book_id: l2, qty: 1, source: 'proprio' }], pago: 1000, cliente_id: joana });
b = await balcao();
check('a prazo: o cliente deve o resto', Number(v3.pago) === 1000 && Number(b.clientes[0].deve) === 2000 && Number(b.resumo.por_receber) === 2000, b.clientes);
await raises('um cliente que deve não se apaga', () => as(contaA, `select public.colporteur_cliente_apagar($1)`, [joana]), /ainda lhe deve/);
await raises('não recebe mais do que falta', () => as(contaA, `select public.colporteur_venda_receber($1, 5000)`, [v3.id]), /Só faltam/);
await as(contaA, `select public.colporteur_venda_receber($1, 2000, 'transferencia')`, [v3.id]);
b = await balcao();
check('recebido o resto, já não deve', Number(b.clientes[0].deve) === 0 && b.vendas.find((v) => v.id === v3.id).recebimentos.length === 2, b.clientes);
await raises('uma venda paga não recebe mais', () => as(contaA, `select public.colporteur_venda_receber($1, 1)`, [v3.id]), /já está paga/);

// ── O relatório ──────────────────────────────────────────────────────────────────────────────────────────────────
const semana = semanaDe();
const relatorio = (sales, submeter = true) => one(contaA, `select public.colporteur_report_save($1::jsonb, $2)`, [JSON.stringify({ week_start: semana, hours: 8, sales }), submeter]);
const r1 = await relatorio([{ book_id: l1, qty: 3, source: 'consignacao' }, { book_id: l2, qty: 3, source: 'proprio' }]);
b = await balcao();
check('o relatório enviado com as mesmas vendas não as desconta outra vez', doLivro(b, l1, 'consignacao').disponivel === 2 && doLivro(b, l2, 'proprio').disponivel === 1, b.livros);
await raises('uma venda já relatada não se anula', () => as(contaA, `select public.colporteur_venda_anular($1, '')`, [id1]), /já foi no relatório/);
const v4 = await vender({ linhas: [{ book_id: l1, qty: 1 }] });
const seguinte = new Date(Date.parse(`${semana}T00:00:00Z`) + 7 * 86400000).toISOString().slice(0, 10);
check('vender depois de enviar o relatório: a venda vai no da semana seguinte', v4.semana === seguinte, v4);
await as(gestor, `select public.colporteur_report_validate($1)`, [r1]);
b = await balcao();
check('validado: saiu da consignação, e só a venda nova fica por relatar', doLivro(b, l1, 'consignacao').em_mao === 2 && doLivro(b, l1, 'consignacao').por_relatar === 1
  && doLivro(b, l1, 'consignacao').disponivel === 1 && doLivro(b, l2, 'proprio').em_mao === 1, b.livros);
check('só a validação mexeu na conta (a comissão de 30%)', (await saldo()) === saldoAntes - 4500, { antes: saldoAntes, depois: await saldo() });
await as(contaA, `select public.colporteur_venda_anular($1, 'engano')`, [v4.id]);
b = await balcao();
check('anulada, o livro volta a estar para vender', doLivro(b, l1, 'consignacao').disponivel === 2 && b.vendas.find((v) => v.id === v4.id).estado === 'anulada', b.livros);
await raises('não se anula duas vezes', () => as(contaA, `select public.colporteur_venda_anular($1, '')`, [v4.id]), /já estava anulada/);

// ── Encomendas dos clientes ──────────────────────────────────────────────────────────────────────────────────────
const enc = randomUUID();
const gravar = (p, conta = contaA) => one(conta, `select public.colporteur_encomenda_gravar($1::jsonb)`, [JSON.stringify(p)]);
await raises('uma encomenda precisa do cliente', () => gravar({ linhas: [{ book_id: l1, qty: 1 }] }), /Escolha o cliente/);
await gravar({ id: enc, linhas: [{ book_id: l1, qty: 1 }], cliente_id: joana, para: '2027-01-15' });
await gravar({ id: enc, linhas: [{ book_id: l1, qty: 2 }], cliente_id: joana, para: '2027-01-15', notas: 'Entregar à tarde' });
b = await balcao();
check('a encomenda grava-se e muda-se enquanto está aberta', b.encomendas.length === 1 && Number(b.encomendas[0].total) === 10000 && b.encomendas[0].cliente === 'Joana Mateus', b.encomendas);
await raises('um cliente com uma encomenda por entregar não se apaga', () => as(contaA, `select public.colporteur_cliente_apagar($1)`, [joana]), /por entregar/);
const v5 = await vender({ encomenda_id: enc, linhas: [{ book_id: l1, qty: 2 }], pago: 0 });
b = await balcao();
check('entregar a encomenda é uma venda do mesmo cliente', b.encomendas[0].estado === 'entregue' && b.vendas.find((v) => v.id === v5.id).cliente_id === joana, b.vendas[0]);
await raises('não se entrega duas vezes', () => vender({ encomenda_id: enc, linhas: [{ book_id: l2, qty: 1, source: 'proprio' }] }), /já não está aberta/);
await raises('entregue, já não se muda', () => gravar({ id: enc, linhas: [{ book_id: l1, qty: 1 }], cliente_id: joana }), /já não se pode mudar/);
await as(contaA, `select public.colporteur_venda_anular($1, '')`, [v5.id]);
check('anular a venda reabre a encomenda', (await balcao()).encomendas[0].estado === 'aberta');
await as(contaA, `select public.colporteur_encomenda_cancelar($1, 'Desistiu')`, [enc]);
check('cancelada', (await balcao()).encomendas[0].estado === 'cancelada');

// ── Pedidos à livraria ───────────────────────────────────────────────────────────────────────────────────────────
const pedir = (p, conta = contaA) => one(conta, `select public.colporteur_pedido_enviar($1::jsonb)`, [JSON.stringify(p)]);
const avisosEquipa = async (id) => (await q(`select title, body from public.staff_notifications where staff_id = $1 and kind = 'colporteur_pedido'`, [id]));
const p1 = await pedir({ tipo: 'entrega', linhas: [{ book_id: l1, qty: 3 }, { book_id: l3, qty: 2 }], notas: 'Passo na sexta' });
check('o pedido tem número e avisa a equipa da colportagem', /^PED-\d{6}$/.test(p1.numero) && (await avisosEquipa(gestor)).length === 1
  && /pede 5 livros à consignação/.test((await avisosEquipa(gestor))[0].body) && (await avisosEquipa(outroGestor)).length === 0, await avisosEquipa(gestor));
await raises('o colportor não atende o seu pedido', () => as(contaA, `select public.colporteur_pedido_atender($1)`, [p1.id]), /Sem permissão/);
const g1 = await one(gestor, `select public.colporteur_pedido_atender($1, $2::jsonb)`, [p1.id, JSON.stringify([{ book_id: l1, qty: 3 }, { book_id: l3, qty: 1 }])]);
b = await balcao();
check('atendido: saiu a guia com o que a equipa confirmou, e os livros estão com o colportor', b.pedidos[0].estado === 'atendido' && b.pedidos[0].guia === g1.number
  && doLivro(b, l3, 'consignacao').disponivel === 1 && doLivro(b, l1, 'consignacao').em_mao === 5, b.pedidos);
await raises('não se atende duas vezes', () => as(gestor, `select public.colporteur_pedido_atender($1)`, [p1.id]), /já foi tratado/);
const p2 = await pedir({ tipo: 'compra', linhas: [{ book_id: l2, qty: 2 }] });
const p3 = await pedir({ tipo: 'entrega', linhas: [{ book_id: l2, qty: 2 }] });
await as(gestor, `select public.colporteur_issue_document($1, 'entrega', $2::jsonb)`, [A, JSON.stringify([{ book_id: l2, qty: 1 }])]);
check('uma guia que não chega para o pedido não o fecha', (await balcao()).pedidos.find((x) => x.id === p3.id).estado === 'enviado');
await as(gestor, `select public.colporteur_issue_document($1, 'entrega', $2::jsonb)`, [A, JSON.stringify([{ book_id: l2, qty: 2 }])]);
b = await balcao();
check('uma guia igual, emitida noutro sítio, fecha o pedido do mesmo tipo (e só esse)', b.pedidos.find((x) => x.id === p3.id).estado === 'atendido'
  && b.pedidos.find((x) => x.id === p2.id).estado === 'enviado', b.pedidos);
await raises('recusar pede a razão', () => as(gestor, `select public.colporteur_pedido_recusar($1, '')`, [p2.id]), /porquê/);
await as(gestor, `select public.colporteur_pedido_recusar($1, 'Sem stock até Janeiro')`, [p2.id]);
const [aviso] = await q(`select title, body, href from public.customer_notifications where customer_id = $1 and title like 'Pedido PED%'`, [contaA]);
check('recusado: o colportor recebe a razão', (await balcao()).pedidos.find((x) => x.id === p2.id).resposta === 'Sem stock até Janeiro' && aviso?.href === '/colportor?tab=pedir', aviso);
const p4 = await pedir({ tipo: 'entrega', linhas: [{ book_id: l1, qty: 1 }] });
await as(contaA, `select public.colporteur_pedido_cancelar($1)`, [p4.id]);
await raises('cancelado, a equipa já não o atende', () => as(gestor, `select public.colporteur_pedido_atender($1)`, [p4.id]), /já foi tratado/);
for (let i = 0; i < 5; i += 1) await pedir({ tipo: 'entrega', linhas: [{ book_id: l1, qty: 1 }] });
await raises('no máximo 5 pedidos à espera', () => pedir({ tipo: 'entrega', linhas: [{ book_id: l1, qty: 1 }] }), /5 pedidos à espera/);
check('a equipa lê os pedidos na tabela; quem gere só o catálogo não', (await as(gestor, `select id from public.colporteur_pedidos`)).length === 9
  && (await as(outroGestor, `select id from public.colporteur_pedidos`)).length === 0 && (await as(contaB, `select id from public.colporteur_pedidos`)).length === 0);

// ── O recibo público e a avaliação ───────────────────────────────────────────────────────────────────────────────
let rec = await anon(`select public.colporteur_recibo($1)`, [v1.recibo]);
check('o recibo abre-se sem conta, com os livros e só o primeiro nome do cliente', rec.found && Number(rec.total) === 13000 && rec.linhas.length === 2 && rec.cliente === 'Joana'
  && rec.colportor.code === 'CPT-0001' && !JSON.stringify(rec).includes('923111222') && rec.pode_avaliar === true, rec);
check('um código errado não diz nada', (await anon(`select public.colporteur_recibo($1)`, ['0'.repeat(32)])).found === false && (await anon(`select public.colporteur_recibo('x')`)).found === false);
await raises('de 1 a 5 estrelas', () => anon(`select public.colporteur_recibo_avaliar($1, 6)`, [v1.recibo]), /1 a 5/);
await anon(`select public.colporteur_recibo_avaliar($1, 5, 'Muito atenciosa')`, [v1.recibo]);
await anon(`select public.colporteur_recibo_avaliar($1, 4, 'Muito atenciosa.')`, [v1.recibo]);
rec = await anon(`select public.colporteur_recibo($1)`, [v1.recibo]);
const avisosEstrelas = await q(`select id from public.customer_notifications where customer_id = $1 and title like 'Nova avaliação%'`, [contaA]);
check('o cliente avalia e pode mudar; o colportor é avisado uma vez', rec.estrelas === 4 && avisosEstrelas.length === 1, { rec, avisosEstrelas });
let av = await one(contaA, `select public.colporteur_reviews_list()`);
check('as avaliações das vendas directas vêm à parte da média do site', av.count === 0 && av.directas.count === 1 && Number(av.directas.avg) === 4 && av.directas.items[0].comment === 'Muito atenciosa.', av);
await raises('um colportor não oculta avaliações', () => as(contaA, `select public.colporteur_venda_avaliacao_ocultar($1, true)`, [id1]), /Sem permissão/);
await as(gestor, `select public.colporteur_venda_avaliacao_ocultar($1, true)`, [id1]);
av = await one(contaA, `select public.colporteur_reviews_list()`);
check('oculta pela equipa, não conta nem se vê', av.directas.count === 0 && av.directas.items.length === 0
  && (await one(gestor, `select public.colporteur_reviews_list($1)`, [A])).directas.items.length === 1, av.directas);
await raises('uma venda anulada não se avalia', () => anon(`select public.colporteur_recibo_avaliar($1, 5)`, [v4.recibo]), /foi anulada/);

// ── Quem vê o quê ────────────────────────────────────────────────────────────────────────────────────────────────
for (const t of ['colporteur_clientes', 'colporteur_vendas', 'colporteur_encomendas']) {
  await raises(`ninguém lê ${t} pela API, nem a equipa`, () => as(gestor, `select 1 from public.${t}`), /permission denied/);
}
b = await balcao(contaB);
check('o Bento não vê nada da Ana', b.clientes.length === 0 && b.vendas.length === 0 && b.pedidos.length === 0 && b.livros.length === 0, b);
await raises('nem usa os clientes dela', () => gravar({ linhas: [{ book_id: l1, qty: 1 }], cliente_id: joana }, contaB), /Cliente não encontrado/);
await raises('nem os muda', () => one(contaB, `select public.colporteur_cliente_gravar($1::jsonb)`, [JSON.stringify({ id: joana, nome: 'Outro nome' })]), /não é seu/);
await raises('nem recebe pagamentos dela', () => as(contaB, `select public.colporteur_venda_receber($1, 1)`, [v3.id]), /não encontrada/);
await raises('nem reutiliza o identificador de uma venda dela', () => vender({ id: id1, linhas: [{ book_id: l1, qty: 1 }] }, contaB), /Identificador inválido/);
await raises('um colportor suspenso não vende', () => vender({ linhas: [{ book_id: l2, qty: 1, source: 'proprio' }] }, contaC), /colportor activo/);
check('mas vê o que tinha', (await balcao(contaC)).vendas.length === 0);
await raises('um cliente do site não tem balcão', () => balcao(cliente), /não é de um colportor/);
await raises('sem sessão, só o recibo', () => anon(`select public.colporteur_balcao()`), /permission denied/);
const resumo = await one(gestor, `select public.colporteur_vendas_resumo(30)`);
check('a equipa vê os totais por colportor, sem clientes', resumo.length === 1 && resumo[0].colporteur_id === A && resumo[0].vendas === 3 && Number(resumo[0].livros) === 6
  && !JSON.stringify(resumo).includes('Joana'), resumo);
await raises('os totais são só da colportagem', () => as(contaA, `select public.colporteur_vendas_resumo(30)`), /Sem permissão/);

// ── Apagar um cliente ────────────────────────────────────────────────────────────────────────────────────────────
await as(contaA, `select public.colporteur_cliente_apagar($1)`, [joana]);
b = await balcao();
check('apagado o cliente, as vendas ficam sem o nome', b.clientes.length === 0 && b.vendas.find((v) => v.id === id1).cliente === null, b.vendas.length);

console.log(`colportor-vendas: ${ok} certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
