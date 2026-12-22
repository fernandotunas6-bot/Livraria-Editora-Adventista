// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * O balcão do colportor (migração 20261222100000): vender em mão, os clientes, o que eles encomendam e o que se pede à
 * livraria. O telemóvel guarda a última cópia do balcão e uma fila do que ainda não seguiu, para vender sem Internet: os
 * identificadores nascem aqui, e o servidor não regista a mesma venda duas vezes. As contas são puras, com testes.
 */
import { supabase } from '@/lib/supabaseClient';
import { colporteurError } from '@/lib/colporteurApi';
import { weekStart } from '@/lib/colporteurReports';
import { erroDeRede } from '@/lib/trabalhoColportor';

export const METODOS = [
  { id: 'numerario', label: 'Dinheiro' },
  { id: 'multicaixa', label: 'Multicaixa' },
  { id: 'transferencia', label: 'Transferência' },
];
export const nomeDoMetodo = (id) => METODOS.find((m) => m.id === id)?.label || 'Dinheiro';

const arredonda = (v) => Math.round((Number(v) || 0) * 100) / 100;

/** Um uuid (o servidor só aceita uuid). Sem `crypto.randomUUID` (http antigo), monta-se um com o que houver. */
export function novoId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
}
/** «V-0007»; uma venda que ainda não seguiu não tem número. */
export const numeroDaVenda = (n) => (n ? `V-${String(n).padStart(4, '0')}` : 'Por enviar');

// --- O carrinho ----------------------------------------------------------------------------------------------------

/** A chave de uma linha: o mesmo livro pode vir da consignação e dos próprios. */
export const chaveDaLinha = (l) => `${l.source || 'consignacao'}:${l.book_id}`;

/** Muda a quantidade de um livro no carrinho (0 tira-o). À consignação nunca passa do que há para vender. */
export function mudarQuantidade(carrinho, livro, qty) {
  const chave = chaveDaLinha(livro);
  const limite = livro.source === 'proprio' ? 1000 : Math.max(0, Number(livro.disponivel) || 0);
  const n = Math.max(0, Math.min(limite, Math.trunc(Number(qty) || 0)));
  const existe = carrinho.some((l) => chaveDaLinha(l) === chave);
  if (n === 0) return carrinho.filter((l) => chaveDaLinha(l) !== chave);
  if (existe) return carrinho.map((l) => (chaveDaLinha(l) === chave ? { ...l, qty: n } : l));
  const { book_id, title, book_code, cover = '', unit_price, source = 'consignacao', disponivel } = livro;
  return [...carrinho, { book_id, title, book_code, cover, unit_price: Number(unit_price) || 0, source, disponivel, qty: n }];
}
export const totalDasLinhas = (linhas) => arredonda((linhas || []).reduce((t, l) => t + (Number(l.qty) || 0) * (Number(l.unit_price) || 0), 0));
export const livrosDasLinhas = (linhas) => (linhas || []).reduce((t, l) => t + (Number(l.qty) || 0), 0);

/**
 * O que uma encomenda (ou várias) ainda precisa: { pronta, linhas: [{ ...linha, tem, falta }] }, com o que há para vender
 * à consignação e nos próprios.
 */
export function prontidao(linhas, livros) {
  const tem = new Map();
  for (const l of livros || []) tem.set(l.book_id, (tem.get(l.book_id) || 0) + (Number(l.disponivel) || 0));
  const out = (linhas || []).map((l) => {
    const n = Math.min(Number(l.qty) || 0, tem.get(l.book_id) || 0);
    return { ...l, tem: n, falta: (Number(l.qty) || 0) - n };
  });
  return { pronta: out.length > 0 && out.every((l) => l.falta === 0), linhas: out };
}

/** O que falta para todas as encomendas abertas, somado por livro: é o que há a pedir à livraria. */
export function faltasDasEncomendas(encomendas, livros) {
  const pedido = new Map();
  for (const e of (encomendas || []).filter((x) => x.estado === 'aberta')) {
    for (const l of e.linhas || []) {
      const soma = pedido.get(l.book_id) || { ...l, qty: 0 };
      pedido.set(l.book_id, { ...soma, qty: soma.qty + (Number(l.qty) || 0) });
    }
  }
  return prontidao([...pedido.values()], livros).linhas.filter((l) => l.falta > 0);
}

/**
 * As linhas de uma encomenda como carrinho, para a entregar: primeiro da consignação, o resto dos próprios. O que não há
 * fica de fora (`falta`): entrega-se o que houver e a encomenda fecha, ou espera-se pelos livros.
 */
export function carrinhoDaEncomenda(linhas, livros) {
  const carrinho = [];
  let falta = 0;
  for (const l of linhas || []) {
    let resta = Number(l.qty) || 0;
    for (const source of ['consignacao', 'proprio']) {
      const livro = (livros || []).find((b) => b.book_id === l.book_id && b.source === source);
      const n = Math.min(resta, Number(livro?.disponivel) || 0);
      if (n > 0) { carrinho.push(...mudarQuantidade([], livro, n)); resta -= n; }
    }
    falta += resta;
  }
  return { carrinho, falta };
}

// --- As vendas e o relatório da semana -------------------------------------------------------------------------------

/** As vendas registadas que entram no relatório de uma semana, somadas por livro e origem. */
export function vendasDaSemana(vendas, semana) {
  const soma = new Map();
  for (const v of (vendas || []).filter((x) => x.estado === 'feita' && x.semana === semana)) {
    for (const l of v.linhas || []) {
      const chave = chaveDaLinha(l);
      soma.set(chave, { book_id: l.book_id, source: l.source || 'consignacao', qty: (soma.get(chave)?.qty || 0) + (Number(l.qty) || 0) });
    }
  }
  return [...soma.values()];
}

/**
 * As vendas do relatório com as registadas no balcão. Uma venda registada nunca fica por relatar, e o que o colportor
 * escreveu a mais (vendas que não registou na hora) mantém-se. `antes`: as registadas da última vez; se uma venda foi
 * anulada, desce só essa parte. Devolve a mesma lista se não houver nada a mudar, para não mexer no rascunho sem razão.
 */
export function comVendasRegistadas(sales, registadas, antes = []) {
  let mudou = false;
  const de = (lista, chave) => (lista || []).find((x) => chaveDaLinha(x) === chave)?.qty || 0;
  const out = [...(sales || [])];
  const chaves = new Set([...(registadas || []), ...(antes || [])].map(chaveDaLinha));
  for (const chave of chaves) {
    const agora = de(registadas, chave);
    const i = out.findIndex((s) => chaveDaLinha(s) === chave);
    const tinha = i < 0 ? 0 : Number(out[i].qty) || 0;
    const qty = Math.max(agora, tinha - Math.max(0, de(antes, chave) - agora));
    if (qty === tinha) continue;
    mudou = true;
    if (i >= 0) out[i] = { ...out[i], qty };
    else {
      const l = registadas.find((x) => chaveDaLinha(x) === chave);
      out.push({ book_id: l.book_id, source: l.source, qty });
    }
  }
  return mudou ? out.filter((s) => Number(s.qty) !== 0) : sales || [];
}

/**
 * O formulário do relatório com as vendas do balcão dessa semana. `fresco`: a lista veio agora do servidor; só então uma
 * venda que falta é uma venda anulada (e não uma cópia antiga do telemóvel). O mesmo objecto se não mudou nada.
 */
export function juntarAoRelatorio(form, vendas, fresco = false) {
  const novas = vendasDaSemana(vendas, form.week_start);
  const antes = form.registadas?.semana === form.week_start ? form.registadas.linhas : [];
  if (!fresco && antes.length) {
    for (const a of antes) {
      const n = novas.find((x) => chaveDaLinha(x) === chaveDaLinha(a));
      if (!n) novas.push(a);
      else n.qty = Math.max(n.qty, a.qty);
    }
  }
  const sales = comVendasRegistadas(form.sales, novas, antes);
  const iguais = novas.length === antes.length && novas.every((n) => antes.some((a) => chaveDaLinha(a) === chaveDaLinha(n) && a.qty === n.qty));
  if (sales === form.sales && iguais) return form;
  return { ...form, sales, registadas: { semana: form.week_start, linhas: novas } };
}

/** A semana em cujo relatório entra uma venda feita agora: a de hoje, ou a primeira a seguir ainda por enviar (como no servidor). */
export function semanaDaVenda(instante, reports = []) {
  let semana = weekStart(diaDe(instante));
  while (reports.some((r) => r.week_start === semana && ['enviado', 'validado'].includes(r.status))) {
    semana = new Date(Date.parse(`${semana}T00:00:00Z`) + 7 * 24 * HORA).toISOString().slice(0, 10);
  }
  return semana;
}

const HORA = 3600000;
/** O dia de Angola (AAAA-MM-DD) de um instante. */
export const diaDe = (t) => new Date(new Date(t).getTime() + HORA).toISOString().slice(0, 10);

/** As vendas por dia, da mais recente para a mais antiga: [{ dia, total, vendas }]. As anuladas aparecem, mas não somam. */
export function vendasPorDia(vendas) {
  const dias = new Map();
  for (const v of [...(vendas || [])].sort((a, b) => String(b.vendida_em).localeCompare(String(a.vendida_em)))) {
    const dia = diaDe(v.vendida_em);
    const g = dias.get(dia) || { dia, total: 0, vendas: [] };
    g.vendas.push(v);
    if (v.estado === 'feita') g.total = arredonda(g.total + Number(v.total || 0));
    dias.set(dia, g);
  }
  return [...dias.values()];
}
/** «Hoje», «Ontem» ou «sexta-feira, 18/12». */
export function nomeDoDia(dia, agora = Date.now()) {
  if (dia === diaDe(agora)) return 'Hoje';
  if (dia === diaDe(agora - 24 * HORA)) return 'Ontem';
  const d = new Date(`${dia}T12:00:00Z`);
  const semana = d.toLocaleDateString('pt-PT', { weekday: 'long', timeZone: 'UTC' });
  return `${semana.charAt(0).toUpperCase()}${semana.slice(1)}, ${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
}

// --- O recibo --------------------------------------------------------------------------------------------------------

export const ligacaoDoRecibo = (codigo, origem = globalThis.location?.origin || '') => (codigo ? `${origem}/recibo/${codigo}` : '');
const kzTexto = (v) => `${Number(v || 0).toLocaleString('pt-AO', { maximumFractionDigits: 2 })} Kz`;

/** O recibo em texto, para o WhatsApp: os livros, o total, o que falta pagar e a ligação para o ver e avaliar. */
export function textoDoRecibo(venda, me, origem) {
  const linhas = (venda.linhas || []).map((l) => `• ${l.qty} × ${l.title} — ${kzTexto(l.qty * l.unit_price)}`);
  const deve = arredonda(Number(venda.total) - Number(venda.pago));
  const link = ligacaoDoRecibo(venda.recibo, origem);
  return [
    `Obrigado pela sua compra! Recibo ${numeroDaVenda(venda.numero)}`, ...linhas, `Total: ${kzTexto(venda.total)}`,
    deve > 0 ? `Pago: ${kzTexto(venda.pago)} · Falta: ${kzTexto(deve)}` : '',
    `${me?.full_name || 'Colportor'}${me?.code ? ` (${me.code})` : ''}, Livraria Adventista`,
    link ? `Veja o recibo e avalie o atendimento: ${link}` : '',
  ].filter(Boolean).join('\n');
}
/** O WhatsApp de um número de Angola (9 algarismos) ou com indicativo; sem número, a pessoa escolhe o contacto. */
export function whatsapp(telefone, texto) {
  const n = String(telefone || '').replace(/\D/g, '');
  const destino = /^9\d{8}$/.test(n) ? `244${n}` : n.length >= 11 ? n : '';
  return `https://wa.me/${destino}?text=${encodeURIComponent(texto)}`;
}

// --- No telemóvel ----------------------------------------------------------------------------------------------------

const PREFIXO = 'livraria_colportor_balcao_';
const chaveCopia = (id) => `${PREFIXO}copia_${id}`;
const chaveFila = (id) => `${PREFIXO}fila_${id}`;
const ler = (k, padrao) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? padrao; } catch { return padrao; } };
const gravar = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } };

export const lerCopia = (id) => ler(chaveCopia(id), null);
export const gravarCopia = (id, balcao) => gravar(chaveCopia(id), balcao);
export const lerFilaDoBalcao = (id) => { const f = ler(chaveFila(id), []); return Array.isArray(f) ? f : []; };
export const gravarFilaDoBalcao = (id, fila) => gravar(chaveFila(id), fila.length ? fila : null);

/** Ao sair da conta: a cópia tem os clientes do colportor. A fila fica (são vendas que ainda não seguiram). */
export function esquecerCopias() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(`${PREFIXO}copia_`)) localStorage.removeItem(k);
  } catch { /* sem armazenamento */ }
}

/** Junta à fila (ou troca o que lá estava com o mesmo id e tipo): { tipo: venda | cliente | encomenda, corpo }. */
export function porNaFilaDoBalcao(fila, tipo, corpo, agora = Date.now()) {
  const i = fila.findIndex((x) => x.tipo === tipo && x.corpo.id === corpo.id);
  const novo = { tipo, corpo, em: fila[i]?.em || agora, erro: '' };
  return i < 0 ? [...fila, novo] : fila.map((x, j) => (j === i ? novo : x));
}

/**
 * Envia a fila por ordem e diz o que aconteceu a cada item: { tratados: [{ item, resposta } | { item, erro }], semRede }.
 * O que o servidor recusa não trava os seguintes; sem rede, pára. Quem chama aplica o resultado à fila de agora
 * (`aplicarEnvio`), porque entretanto pode ter entrado mais uma venda.
 */
export async function enviarFilaDoBalcao(fila, enviar) {
  const tratados = [];
  for (const item of fila) {
    try {
      tratados.push({ item, resposta: await enviar(item.tipo, item.corpo) });
    } catch (err) {
      if (erroDeRede(err)) return { tratados, semRede: true };
      tratados.push({ item, erro: String(err?.message || err) });
    }
  }
  return { tratados, semRede: false };
}

/** A fila depois de enviar: sai o que passou, e o recusado fica com a razão. O que entrou entretanto fica como está. */
export const aplicarEnvio = (fila, tratados) => fila.flatMap((x) => {
  const t = tratados.find((y) => y.item === x);
  if (!t) return [x];
  return t.erro ? [{ ...x, erro: t.erro }] : [];
});

const VAZIO = { livros: [], clientes: [], vendas: [], encomendas: [], pedidos: [], resumo: {} };

/**
 * O balcão como o colportor o deve ver, com o que ainda não seguiu: os livros vendidos já não estão para vender, o cliente
 * novo já aparece, a encomenda entregue sai da lista.
 */
export function comFila(balcao, fila, agora = Date.now()) {
  const b = { ...VAZIO, ...(balcao || {}) };
  if (!fila?.length) return b;
  let { livros, clientes, vendas, encomendas } = b;
  const resumo = { ...b.resumo };
  const juntarCliente = (c) => {
    if (!c?.nome) return;
    const antes = clientes.find((x) => x.id === c.id);
    const novo = { compras: 0, total: 0, deve: 0, ultima: null, telefone: '', bairro: '', notas: '', ...antes, ...c };
    clientes = [...clientes.filter((x) => x.id !== c.id), novo].sort((x, y) => x.nome.localeCompare(y.nome, 'pt'));
  };
  for (const { tipo, corpo, erro } of fila) {
    if (tipo === 'cliente') { juntarCliente(corpo); continue; }
    if (corpo.cliente) juntarCliente(corpo.cliente);
    const clienteId = corpo.cliente?.id || corpo.cliente_id || null;
    const cliente = clientes.find((c) => c.id === clienteId);
    const comum = { id: corpo.id, cliente_id: clienteId, cliente: cliente?.nome || null, telefone: cliente?.telefone || '', linhas: corpo.linhas, notas: corpo.notas || '', porEnviar: true, erro: erro || '' };
    const total = totalDasLinhas(corpo.linhas);
    if (tipo === 'encomenda') {
      encomendas = [{ ...comum, bairro: cliente?.bairro || '', total, para: corpo.para || null, estado: 'aberta', created: new Date(agora).toISOString() },
        ...encomendas.filter((e) => e.id !== corpo.id)];
      continue;
    }
    if (tipo !== 'venda' || vendas.some((v) => v.id === corpo.id)) continue;
    const pago = Math.min(total, corpo.pago ?? total);
    vendas = [{ ...comum, numero: null, vendida_em: corpo.vendida_em, semana: corpo.semana, total, pago, recebimentos: [], estado: 'feita', recibo: '', encomenda_id: corpo.encomenda_id || null }, ...vendas];
    livros = livros.map((l) => {
      const v = corpo.linhas.find((x) => chaveDaLinha(x) === chaveDaLinha(l));
      return v ? { ...l, por_relatar: (l.por_relatar || 0) + v.qty, disponivel: Math.max(0, l.disponivel - v.qty) } : l;
    });
    if (corpo.encomenda_id) encomendas = encomendas.map((e) => (e.id === corpo.encomenda_id ? { ...e, estado: 'entregue' } : e));
    if (cliente) {
      clientes = clientes.map((c) => (c.id === cliente.id
        ? { ...c, compras: c.compras + 1, total: arredonda(Number(c.total) + total), deve: arredonda(Number(c.deve) + total - pago), ultima: corpo.vendida_em } : c));
    }
    if (diaDe(corpo.vendida_em) === diaDe(agora)) {
      resumo.hoje = arredonda(Number(resumo.hoje || 0) + total);
      resumo.hoje_vendas = Number(resumo.hoje_vendas || 0) + 1;
    }
    resumo.por_receber = arredonda(Number(resumo.por_receber || 0) + total - pago);
  }
  return { ...b, livros, clientes, vendas, encomendas, resumo };
}

// --- O servidor ------------------------------------------------------------------------------------------------------

const MIGRACAO = 'O balcão ainda não está disponível: a livraria está a actualizar o sistema. Tente mais tarde.';

async function rpc(fn, args) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    const emFalta = error.code === 'PGRST202' || /could not find the function/i.test(error.message || '');
    const e = new Error(emFalta ? MIGRACAO : colporteurError(error));
    e.emFalta = emFalta;
    throw e;
  }
  return data;
}

export const carregarBalcao = () => rpc('colporteur_balcao');
const FUNCAO = { venda: 'colporteur_venda_registar', cliente: 'colporteur_cliente_gravar', encomenda: 'colporteur_encomenda_gravar' };
/** Envia um item da fila. As linhas vão só com o que o servidor precisa (o título e a capa são dele). */
export function enviarDaFila(tipo, corpo) {
  const { semana, linhas, ...resto } = corpo;
  return rpc(FUNCAO[tipo], {
    p: linhas ? { ...resto, linhas: linhas.map(({ book_id, qty, source, unit_price }) => ({ book_id, qty, ...(tipo === 'venda' ? { source, unit_price } : {}) })) } : resto,
  });
}
export const receberDaVenda = (id, valor, metodo) => rpc('colporteur_venda_receber', { p_id: id, p_valor: Number(valor), p_metodo: metodo });
export const anularVenda = (id, motivo = '') => rpc('colporteur_venda_anular', { p_id: id, p_motivo: motivo });
export const apagarCliente = (id) => rpc('colporteur_cliente_apagar', { p_id: id });
export const cancelarEncomenda = (id, motivo = '') => rpc('colporteur_encomenda_cancelar', { p_id: id, p_motivo: motivo });
export const pedirLivros = ({ id = novoId(), tipo, linhas, notas = '' }) =>
  rpc('colporteur_pedido_enviar', { p: { id, tipo, notas, linhas: linhas.map(({ book_id, qty }) => ({ book_id, qty })) } });
export const cancelarPedido = (id) => rpc('colporteur_pedido_cancelar', { p_id: id });

export const lerRecibo = (codigo) => rpc('colporteur_recibo', { p_recibo: String(codigo || '') });
export const avaliarRecibo = (codigo, estrelas, comentario = '') =>
  rpc('colporteur_recibo_avaliar', { p_recibo: String(codigo || ''), p_estrelas: Number(estrelas), p_comentario: comentario });

// --- A equipa --------------------------------------------------------------------------------------------------------

export async function carregarPedidos() {
  const { data, error } = await supabase.from('colporteur_pedidos').select('*').order('created', { ascending: false }).limit(300);
  if (error) {
    if (error.code === 'PGRST205' || /could not find/i.test(error.message || '')) return [];
    throw new Error(colporteurError(error));
  }
  return data || [];
}
export const atenderPedido = (id, linhas, notas = '') =>
  rpc('colporteur_pedido_atender', { p_id: id, p_linhas: linhas.map(({ book_id, qty }) => ({ book_id, qty })), p_notas: notas });
export const recusarPedido = (id, resposta) => rpc('colporteur_pedido_recusar', { p_id: id, p_resposta: resposta });
export const ocultarAvaliacaoDirecta = (id, oculta) => rpc('colporteur_venda_avaliacao_ocultar', { p_id: id, p_oculta: !!oculta });
/** As vendas directas dos últimos `dias` por colportor (Map id → totais), sem os clientes. Sem a migração, um Map vazio. */
export async function resumoDasVendas(dias = 30) {
  try {
    return new Map(((await rpc('colporteur_vendas_resumo', { p_dias: dias })) || []).map((r) => [r.colporteur_id, r]));
  } catch (err) {
    if (err.emFalta) return new Map();
    throw err;
  }
}
