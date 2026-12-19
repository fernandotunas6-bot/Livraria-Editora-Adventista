// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// A pontuação dos colportores (migração 20261219140000): os pontos de cada categoria, as estrelas do mês e do ano, as
// insígnias de sempre, a classificação (todos vêem; o detalhe só o próprio e a equipa) e as regras da equipa:
//   PGLITE_MODULE=… node scripts/pglite/colportagem-pontuacao.mjs supabase/migrations
// Instruções em base.mjs.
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
const as = (sub, sql, params = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.role', 'authenticated', true), set_config('request.jwt.claim.sub', $1, true),
                         set_config('request.headers', '{}', true)`, [sub]);
  await tx.exec('set local role authenticated');
  return (await tx.query(sql, params)).rows;
});
const one = async (sub, sql, params = []) => Object.values((await as(sub, sql, params))[0])[0];
const user = async (email, role = 'member', permissions = null) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  if (role !== 'member') await q(`update public.profiles set role = $2 where id = $1`, [u.id, role]);
  if (permissions) await q(`update public.profiles set permissions = $2::jsonb where id = $1`, [u.id, JSON.stringify(permissions)]);
  return u.id;
};

const gestor = await user('colportagem@loja.ao', 'manager', { manage_colporteurs: true });
const cliente = await user('cliente@exemplo.ao');
const contas = {};
for (const n of ['ana', 'bento', 'clara']) contas[n] = await user(`${n}@colportor.ao`);
const colportor = async (code, nome, conta, inicio = '2026-02-01') => {
  const [c] = await q(`insert into public.colporteurs (code, full_name, phone, status, profile_id, start_date)
    values ($1, $2, $3, 'activo', $4, $5) returning id`, [code, nome, `92340000${code.slice(-1)}`, conta, inicio]);
  return c.id;
};
const A = await colportor('CPT-0001', 'Ana', contas.ana, '2020-01-15');
const B = await colportor('CPT-0002', 'Bento', contas.bento);
const C = await colportor('CPT-0003', 'Clara', contas.clara);

// Um mês fechado e conhecido: o mês passado. A semana que acaba nele (segunda a domingo).
const [{ ini, fim }] = await q(`select (date_trunc('month', (now() at time zone 'Africa/Luanda')::date) - interval '1 month')::date as ini,
                                       (date_trunc('month', (now() at time zone 'Africa/Luanda')::date) - interval '1 day')::date as fim`);
const dia = (d) => d.toISOString().slice(0, 10);
const iniD = new Date(`${dia(ini)}T12:00:00Z`);
// a primeira segunda-feira do mês passado: a semana acaba no mesmo mês
const seg1 = new Date(iniD.getTime() + ((8 - iniD.getUTCDay()) % 7) * 86400000);
const s1 = dia(seg1);
const s2 = dia(new Date(seg1.getTime() + 7 * 86400000));
const REF = dia(new Date(seg1.getTime() + 2 * 86400000));

// Ana: 2 relatórios validados (um a tempo, outro atrasado), 30 h, 200 000 Kz, 20 visitas, 2 estudos, 1 interessado, 1 baptismo
await q(`insert into public.colporteur_reports (colporteur_id, week_start, hours, visits, bible_studies, interests, baptisms, sales_value, status, submitted_at)
         values ($1, $2, 20, 12, 2, 1, 1, 150000, 'validado', ($2::date + 7)::timestamp at time zone 'Africa/Luanda'),
                ($1, $3, 10, 8, 0, 0, 0, 50000, 'validado', ($3::date + 12)::timestamp at time zone 'Africa/Luanda')`, [A, s1, s2]);
// Ana entregou 10 000 Kz à livraria; fez 2 entregas; tem uma avaliação de 5 e uma de 4 (e uma de 5 escondida)
await q(`insert into public.colporteur_ledger (colporteur_id, entry_date, kind, amount) values ($1, $2, 'pagamento_recebido', -10000)`, [A, REF]);
await q(`insert into public.orders (id, order_number, customer_name, phone, items, total, payment_status, status)
         values ('o1', 'LEA-1', 'C', '923000001', '[]', 1, 'paid', 'delivered'), ('o2', 'LEA-2', 'C', '923000002', '[]', 1, 'paid', 'delivered'),
                ('o3', 'LEA-3', 'C', '923000003', '[]', 1, 'paid', 'delivered')`);
await q(`insert into public.colporteur_deliveries (order_id, colporteur_id, status, expires_at, delivered_at)
         values ('o1', $1, 'delivered', now(), ($2::date)::timestamp at time zone 'Africa/Luanda' + interval '10 hours'),
                ('o2', $1, 'delivered', now(), ($2::date)::timestamp at time zone 'Africa/Luanda' + interval '11 hours')`, [A, REF]);
await q(`insert into public.colporteur_reviews (colporteur_id, order_id, kind, rating, created, hidden)
         values ($1, 'o1', 'entrega', 5, ($2::date)::timestamp at time zone 'Africa/Luanda' + interval '12 hours', false),
                ($1, 'o2', 'entrega', 4, ($2::date)::timestamp at time zone 'Africa/Luanda' + interval '12 hours', false),
                ($1, 'o3', 'venda', 5, ($2::date)::timestamp at time zone 'Africa/Luanda' + interval '12 hours', true)`, [A, REF]);
// Bento: um relatório validado com 5 h; Clara: nada
await q(`insert into public.colporteur_reports (colporteur_id, week_start, hours, sales_value, status, submitted_at)
         values ($1, $2, 5, 0, 'validado', ($2::date + 6)::timestamp at time zone 'Africa/Luanda')`, [B, s1]);

const k = await one(contas.ana, `select public.colportagem_classificacao('mes', $1::date)`, [REF]);
const ana = k.lista.find((x) => x.id === A);
// vendas 200; horas 120; trabalho 20 + 20 + 5 + 50 = 95; disciplina 20 (um a tempo) + 5 (10 000 Kz) + 30 (2 entregas) = 55;
// avaliações 15 + 10 = 25 → 495 pontos
check('os pontos de cada categoria', ana.detalhe.vendas.pontos === 200 && ana.detalhe.horas.pontos === 120 && ana.detalhe.trabalho.pontos === 95
  && ana.detalhe.disciplina.pontos === 55 && ana.detalhe.avaliacoes.pontos === 25, ana.detalhe);
check('o total e as estrelas do mês (300 a 599 = 2)', ana.pontos === 495 && ana.estrelas === 2, ana);
check('só o relatório a tempo conta para a disciplina; a avaliação escondida não conta',
  ana.detalhe.disciplina.a_tempo === 1 && ana.detalhe.avaliacoes.cinco === 1, ana.detalhe);
check('a classificação: a Ana à frente, o Bento a seguir, a Clara com 0', k.lista.map((x) => x.code).join() === 'CPT-0001,CPT-0002,CPT-0003'
  && k.lista[0].posicao === 1 && k.lista[1].pontos === 5 * 4 + 20 && k.lista[2].pontos === 0 && k.lista[2].estrelas === 0, k.lista);
check('«eu» é a Ana', k.eu?.id === A && k.eu.eu === true);
const bentoParaAna = k.lista.find((x) => x.id === B);
check('a Ana vê os pontos, as estrelas e as insígnias do Bento, mas não o detalhe', bentoParaAna.pontos === 40 && 'insignias' in bentoParaAna
  && !('detalhe' in bentoParaAna) && !('vida' in bentoParaAna), bentoParaAna);
check('o período: o mês e os limiares de omissão', k.inicio === dia(ini) && k.fim === dia(fim) && k.limiares.join() === '100,300,600,900,1300', k);

// insígnias de sempre
check('as insígnias da Ana: 1 baptismo e mais de 5 anos', ana.insignias.baptismos === 1 && ana.insignias.anos === 2 && !ana.insignias.horas, ana.insignias);
await q(`insert into public.colporteur_reports (colporteur_id, week_start, hours, bible_studies, sales_value, status)
         values ($1, '2025-06-02', 90, 10, 900000, 'validado')`, [A]);
const k2 = await one(contas.ana, `select public.colportagem_classificacao('mes', $1::date)`, [REF]);
const ana2 = k2.lista.find((x) => x.id === A);
check('um relatório antigo não muda os pontos do mês, mas dá insígnias (100 h, 1 milhão, 10 estudos)', ana2.pontos === 495
  && ana2.insignias.horas === 1 && ana2.insignias.vendas === 1 && ana2.insignias.estudos === 1, ana2);
check('a vida da Ana (para o progresso das insígnias)', Number(ana2.vida.horas) === 120 && Number(ana2.vida.avaliacoes) === 2, ana2.vida);

// o ano: os limiares multiplicam-se pelos meses
const ano = await one(contas.ana, `select public.colportagem_classificacao('ano', $1::date)`, [REF]);
check('no ano os limiares são os do mês vezes os meses passados', ano.meses >= 1 && ano.limiares[0] === 100 * ano.meses, ano);

// as regras da equipa
await as(gestor, `update public.colporteur_settings set pontuacao = $1::jsonb where id = 1`,
  [JSON.stringify({ hora: 10, estrelas: [50, 100, 200, 300, 400], lixo: 5, visita: 'muito' })]);
const k3 = await one(gestor, `select public.colportagem_classificacao('mes', $1::date)`, [REF]);
const ana3 = k3.lista.find((x) => x.id === A);
check('a equipa muda as regras: 10 por hora, outras estrelas; o que não é número fica de fora', k3.regras.hora === 10 && k3.regras.visita === 1
  && !('lixo' in k3.regras) && ana3.detalhe.horas.pontos === 300 && ana3.pontos === 675 && ana3.estrelas === 5, { regras: k3.regras, ana3 });
check('a equipa vê o detalhe de todos', k3.lista.every((x) => 'detalhe' in x) && k3.eu === null);
await raises('um colportor não muda as regras', async () => {
  const r = await as(contas.ana, `update public.colporteur_settings set pontuacao = '{"hora": 100}'::jsonb where id = 1 returning id`);
  if (!r.length) throw new Error('nada mudou');
});
await raises('as regras têm de ser um objecto', () => q(`update public.colporteur_settings set pontuacao = '[1,2]'::jsonb where id = 1`));

// quem vê
await raises('um cliente não vê a classificação', () => as(cliente, `select public.colportagem_classificacao()`), /Só para colportores/);
await raises('período inválido', () => as(contas.ana, `select public.colportagem_classificacao('semana')`), /Período inválido/);
await q(`update public.colporteurs set status = 'suspenso' where id = $1`, [C]);
const k4 = await one(contas.bento, `select public.colportagem_classificacao('mes', $1::date)`, [REF]);
check('um colportor suspenso sai da classificação', !k4.lista.some((x) => x.id === C) && k4.lista.length === 2);
await raises('as funções de apoio não se chamam directamente', () => as(contas.ana, `select private.pontuacao_regras()`), /permission denied/);

console.log(`colportagem-pontuacao: ${ok} certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
