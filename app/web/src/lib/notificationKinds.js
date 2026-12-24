// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os avisos da conta (customer_notifications), arrumados para o sino e para o separador «Notificações»: o tipo de
// cada aviso (com o nome, a cor e o filtro onde cai), os filtros e os grupos por dia, em hora de Luanda.
//
// Os tipos são os da base (o check de customer_notifications.kind): order, payment, delivery, colportagem,
// community, support, reposicao, leitura e casa. Um tipo novo, que o site ainda não conheça, cai em «Outros» e nunca some.

export const NOTIFICATION_KINDS = {
  order: { label: 'Encomenda', filter: 'encomendas', tone: 'petroleo' },
  payment: { label: 'Pagamento', filter: 'encomendas', tone: 'verde' },
  delivery: { label: 'Entrega', filter: 'entregas', tone: 'ambar' },
  colportagem: { label: 'Colportagem', filter: 'colportagem', tone: 'ouro' },
  community: { label: 'Comunidade', filter: 'comunidade', tone: 'violeta' },
  support: { label: 'Atendimento', filter: 'atendimento', tone: 'tinta' },
  reposicao: { label: 'De volta ao stock', filter: 'encomendas', tone: 'verde' },
  leitura: { label: 'Leitura', filter: 'leitura', tone: 'petroleo' },
  casa: { label: 'Cliente da casa', filter: 'casa', tone: 'ouro' },
};

const OUTRO = { label: 'Aviso', filter: 'outros', tone: 'tinta' };

/** O tipo de um aviso, com um valor seguro para os tipos que o site ainda não conhece. */
export function kindOf(n) {
  return NOTIFICATION_KINDS[n?.kind] || OUTRO;
}

/** Os filtros, pela ordem em que aparecem. «Todos» e «Por ler» sempre; os outros só quando há avisos desse filtro. */
export const NOTIFICATION_FILTERS = [
  { id: 'todos', label: 'Todos' },
  { id: 'por-ler', label: 'Por ler' },
  { id: 'encomendas', label: 'Encomendas' },
  { id: 'entregas', label: 'Entregas' },
  { id: 'colportagem', label: 'Colportagem' },
  { id: 'comunidade', label: 'Comunidade' },
  { id: 'leitura', label: 'Leitura' },
  { id: 'casa', label: 'Cliente da casa' },
  { id: 'atendimento', label: 'Atendimento' },
  { id: 'outros', label: 'Outros' },
];

/** Os avisos que um filtro mostra. */
export function filterNotifications(items, filter) {
  const list = Array.isArray(items) ? items : [];
  if (!filter || filter === 'todos') return list;
  if (filter === 'por-ler') return list.filter((n) => !n.read_at);
  return list.filter((n) => kindOf(n).filter === filter);
}

/**
 * Os filtros a mostrar, com quantos avisos (e quantos por ler) tem cada um. «Todos» e «Por ler» ficam sempre; um filtro
 * de tipo sem avisos não aparece, para a fila de botões não encher o telemóvel de opções vazias.
 */
export function filterCounts(items) {
  const list = Array.isArray(items) ? items : [];
  return NOTIFICATION_FILTERS.map((f) => {
    const these = filterNotifications(list, f.id);
    return { ...f, total: these.length, unread: these.filter((n) => !n.read_at).length };
  }).filter((f) => f.id === 'todos' || f.id === 'por-ler' || f.total > 0);
}

/** O assunto de um aviso: a encomenda, o pedido de atendimento, a conversa, a publicação ou a semana de que fala. */
function chaveDoAssunto(n) {
  if (n.order_id) return `encomenda:${n.order_id}`;
  if (n.thread_id) return `atendimento:${n.thread_id}`;
  const href = String(n.href || '');
  const encomenda = /[?&]encomenda=([\w-]+)/.exec(href);
  if (encomenda) return `encomenda:${encomenda[1]}`;
  return /[?&](conversa|semana)=[\w-]+/.test(href) || /^\/comunidade\/(p|mensagens)\/[\w-]+/.test(href) ? href : `aviso:${n.id}`;
}

// Os avisos que esperam que a pessoa faça alguma coisa, pelo título que a base de dados lhes dá.
const PEDEM_RESPOSTA = [
  /^Entrega para si — /, /^Faltam \d+ min para aceitar/, /^Não entregue — /, /^Relatório da semana de .* devolvido$/,
  /^Pagamento não confirmado$/, /^Pagamento recebido em parte$/, /^Resposta da equipa$/, /^O seu pedido vai ser fechado$/,
];

/** Por ler e à espera de uma resposta da pessoa (aceitar uma entrega, corrigir um relatório, completar um pagamento). */
export function pedeResposta(n) {
  return !n?.read_at && PEDEM_RESPOSTA.some((r) => r.test(String(n?.title || '')));
}

/**
 * Os avisos juntos por assunto, do mais recente para o mais antigo: os quatro avisos de uma encomenda são uma linha só, com
 * o último à vista. Cada assunto: { id, ultimo, anteriores, porLer: [ids], pede, created_at }. Só o último aviso diz se
 * o assunto ainda pede resposta: uma oferta que já passou a outro deixou de pedir.
 */
export function juntarPorAssunto(items) {
  const lista = (Array.isArray(items) ? [...items] : []).sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));
  const assuntos = new Map();
  for (const n of lista) {
    const id = chaveDoAssunto(n);
    const a = assuntos.get(id) || { id, ultimo: n, anteriores: [], porLer: [], pede: pedeResposta(n), created_at: n.created_at };
    if (a.ultimo !== n) a.anteriores.push(n);
    if (!n.read_at) a.porLer.push(n.id);
    assuntos.set(id, a);
  }
  return [...assuntos.values()];
}

/** Os assuntos que um filtro mostra: basta um aviso do assunto ser desse filtro. */
export function filtrarAssuntos(assuntos, filter) {
  return assuntos.filter((a) => filterNotifications([a.ultimo, ...a.anteriores], filter).length > 0);
}

/** As partes da lista: «À espera de si» primeiro, depois os outros por dia. */
export function partesDaLista(assuntos, now = Date.now()) {
  const pedem = assuntos.filter((a) => a.pede);
  const dias = groupByDay(assuntos.filter((a) => !a.pede), now);
  return pedem.length ? [{ id: 'pedem', label: 'À espera de si', items: pedem }, ...dias] : dias;
}

const LUANDA = 'Africa/Luanda';
const dayKey = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: LUANDA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);

/**
 * Os avisos por dia, em hora de Luanda: «Hoje», «Ontem», «Esta semana» (os 7 dias antes de ontem) e «Mais antigos».
 * Mantém a ordem que recebe (a mais recente primeiro) e só devolve os grupos com avisos.
 */
export function groupByDay(items, now = Date.now()) {
  const list = Array.isArray(items) ? items : [];
  const hoje = dayKey(now);
  const ontem = dayKey(now - 86400000);
  const semana = dayKey(now - 7 * 86400000);
  const groups = [
    { id: 'hoje', label: 'Hoje', items: [] },
    { id: 'ontem', label: 'Ontem', items: [] },
    { id: 'semana', label: 'Esta semana', items: [] },
    { id: 'antigos', label: 'Mais antigos', items: [] },
  ];
  for (const n of list) {
    const t = new Date(n.created_at).getTime();
    if (!Number.isFinite(t)) { groups[3].items.push(n); continue; }
    const k = dayKey(t);
    if (k === hoje || k > hoje) groups[0].items.push(n);
    else if (k === ontem) groups[1].items.push(n);
    else if (k >= semana) groups[2].items.push(n);
    else groups[3].items.push(n);
  }
  return groups.filter((g) => g.items.length > 0);
}

/** A frase do estado vazio de cada filtro. */
export function emptyText(filter) {
  switch (filter) {
    case 'por-ler': return { title: 'Está tudo lido', body: 'Quando chegar um aviso novo, aparece aqui na hora.' };
    case 'encomendas': return { title: 'Sem avisos de encomendas', body: 'O pagamento, a preparação e a expedição de cada encomenda aparecem aqui.' };
    case 'entregas': return { title: 'Sem avisos de entregas', body: 'Quando uma encomenda sair para entrega, acompanha-a aqui.' };
    case 'colportagem': return { title: 'Sem avisos da colportagem', body: 'Ofertas de entrega, guias, relatórios e conversas aparecem aqui.' };
    case 'comunidade': return { title: 'Sem avisos da comunidade', body: 'Respostas e gostos nas suas publicações, e as mensagens dos leitores, aparecem aqui.' };
    case 'atendimento': return { title: 'Sem avisos do atendimento', body: 'As respostas da Livraria às suas mensagens aparecem aqui.' };
    default: return { title: 'Sem avisos por agora', body: 'Encomendas, entregas e respostas da Livraria aparecem aqui, na hora.' };
  }
}
