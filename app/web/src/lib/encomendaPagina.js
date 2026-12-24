// A página da encomenda no painel (pedido do dono a 2/12): o próximo passo, a linha do tempo de quem mexeu e as acções
// com motivo (passar para outra loja ou equipa, anotar). As regras que decidem estão na base de dados (migração
// 20261202190000_pagina_da_encomenda.sql); aqui só se mostra e se pergunta.
import { supabase } from '@/lib/supabaseClient';

/** Como se mostra cada tipo de linha da história (a cor da bolinha e o nome curto). */
export const TIPOS_HISTORICO = {
  criada: { rotulo: 'Criada', tom: 'primary' },
  estado: { rotulo: 'Estado', tom: 'primary' },
  entrega: { rotulo: 'Entrega', tom: 'primary' },
  pagamento: { rotulo: 'Pagamento', tom: 'ok' },
  cancelada: { rotulo: 'Cancelada', tom: 'danger' },
  loja: { rotulo: 'Loja', tom: 'accent' },
  equipa: { rotulo: 'Equipa', tom: 'accent' },
  assumida: { rotulo: 'Assumida', tom: 'ok' },
  colportor: { rotulo: 'Colportor', tom: 'accent' },
  dados: { rotulo: 'Dados', tom: 'neutral' },
  artigos: { rotulo: 'Artigos', tom: 'neutral' },
  envio: { rotulo: 'Envio', tom: 'neutral' },
  nota: { rotulo: 'Nota', tom: 'neutral' },
  cliente: { rotulo: 'Cliente', tom: 'accent' },
  alerta: { rotulo: 'Alerta', tom: 'warn' },
  aviso: { rotulo: 'Aviso', tom: 'warn' },
  atendimento: { rotulo: 'Atendimento', tom: 'accent' },
  transferencia: { rotulo: 'Transferência', tom: 'neutral' },
  kangest: { rotulo: 'KanGest', tom: 'neutral' },
};
export const tipoHistorico = (tipo) => TIPOS_HISTORICO[tipo] || { rotulo: tipo || 'Outro', tom: 'neutral' };

/** Os filtros da linha do tempo: tudo, o que pessoas fizeram (equipa e cliente) ou os avisos e alertas. */
export const FILTROS_HISTORICO = [
  { id: 'tudo', rotulo: 'Tudo' },
  { id: 'pessoas', rotulo: 'Quem mexeu' },
  { id: 'avisos', rotulo: 'Avisos e alertas' },
];
export function filtrarHistorico(linhas, filtro) {
  if (filtro === 'pessoas') return linhas.filter((l) => l.quem_tipo === 'equipa' || l.quem_tipo === 'cliente');
  if (filtro === 'avisos') return linhas.filter((l) => l.origem === 'avisos' || l.origem === 'alertas');
  return linhas;
}

/** Quem foi avisado e ainda não viu (as linhas «Aviso … a Ana (por ver), João (visto)»): «quem não mexe». */
export function porVer(linhas) {
  const nomes = new Set();
  for (const l of linhas || []) {
    if (l.origem !== 'avisos') continue;
    for (const m of String(l.resumo || '').matchAll(/([^,»]+?) \(por ver\)/g)) nomes.add(m[1].replace(/^.* a /, '').trim());
  }
  return [...nomes].filter(Boolean);
}

const DIA = 86_400_000;
/** As linhas por dia, da mais recente para a mais antiga: «Hoje», «Ontem» ou a data. */
export function agruparPorDia(linhas, agora = new Date()) {
  const inicio = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const hoje = inicio(agora);
  const grupos = [];
  for (const l of linhas || []) {
    const d = new Date(l.at);
    if (Number.isNaN(d.getTime())) continue;
    const dia = inicio(d);
    const rotulo = dia === hoje ? 'Hoje' : dia === hoje - DIA ? 'Ontem'
      : d.toLocaleDateString('pt-AO', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.dia === dia) ultimo.linhas.push(l);
    else grupos.push({ dia, rotulo, linhas: [l] });
  }
  return grupos;
}

const SAIU = ['shipped', 'in_transit', 'out_for_delivery', 'delivered', 'cancelled'];
/** Se ainda se pode mudar a loja (a mesma regra de public.encomenda_passar_loja, menos a NE e as transferências). */
export function motivoSemMudarLoja(o) {
  if (!o) return 'Encomenda não encontrada.';
  if (o.status === 'cancelled' || o.status === 'delivered' || SAIU.includes(String(o.delivery_status || 'received'))) {
    return 'A encomenda já saiu ou terminou: já não muda de loja.';
  }
  return null;
}

/**
 * O que falta fazer agora, numa frase, com a acção que resolve: a primeira coisa que trava a encomenda.
 * `extras`: { assumida, temKanGest } (temKanGest null = ainda não se sabe).
 */
export function proximoPasso(o, { assumida = false, temKanGest = null, lojaNome = '' } = {}) {
  if (!o) return null;
  const entrega = String(o.delivery_status || 'received');
  const pagamento = String(o.payment_status || 'pending');
  if (o.status === 'cancelled' || entrega === 'cancelled') {
    return { tom: 'neutral', titulo: 'Encomenda cancelada', texto: 'O stock já voltou à loja. Nada mais a fazer aqui.', accao: null };
  }
  if (o.status === 'delivered' || entrega === 'delivered') {
    return o.customer_feedback?.outcome === 'problem' && !o.customer_feedback?.resolved_at
      ? { tom: 'danger', titulo: 'O cliente reportou um problema', texto: o.customer_feedback.message || 'Veja o que o cliente escreveu e resolva.', accao: 'acompanhamento' }
      : { tom: 'ok', titulo: 'Entregue', texto: 'A encomenda está concluída.', accao: null };
  }
  if (!o.store_id) {
    return { tom: 'warn', titulo: 'Sem loja', texto: 'Esta encomenda não está em nenhuma loja, por isso nenhum KanGest a recebe. Passe-a para a loja que a vai preparar.', accao: 'loja' };
  }
  if (temKanGest === false) {
    return { tom: 'warn', titulo: `A ${lojaNome || 'loja'} ainda não tem KanGest`, texto: 'Nenhum KanGest recebe esta encomenda. Passe-a para uma loja com KanGest, ou trate-a aqui no painel.', accao: 'loja' };
  }
  if (!assumida) {
    return { tom: 'warn', titulo: 'Ninguém assumiu esta encomenda', texto: 'Assuma-a para a equipa saber que alguém está a tratar dela (e o alerta parar).', accao: 'assumir' };
  }
  if (pagamento === 'awaiting_confirmation') {
    return { tom: 'warn', titulo: 'Pagamento por confirmar', texto: 'O cliente indicou um pagamento: confirme-o (ou rejeite-o) em Pagamento.', accao: 'pagamento' };
  }
  if (entrega === 'received' || entrega === 'confirmed') {
    return { tom: 'primary', titulo: 'Preparar', texto: 'Separe os livros e passe a entrega para «A preparar».', accao: 'andamento' };
  }
  if (entrega === 'preparing') {
    return o.shipping_method === 'pickup'
      ? { tom: 'primary', titulo: 'Avisar que está pronta', texto: 'Quando estiver separada, marque «Pronta a levantar» e avise o cliente.', accao: 'andamento' }
      : { tom: 'primary', titulo: 'Enviar', texto: 'Escolha quem entrega (a equipa ou um colportor) e marque «Enviada».', accao: 'andamento' };
  }
  if (o.shipping_method === 'pickup') {
    return { tom: 'primary', titulo: 'À espera do cliente', texto: 'Está pronta a levantar. Quando o cliente a vier buscar, marque «Levantada».', accao: 'andamento' };
  }
  return { tom: 'primary', titulo: 'A caminho', texto: 'Acompanhe a entrega até o cliente confirmar.', accao: null };
}

// ---------------------------------------------------------------------------
// Chamadas (as funções da migração; as permissões são verificadas lá)
// ---------------------------------------------------------------------------
const erro = (e, recurso) => {
  if (e) throw new Error(e.message || recurso);
};

export async function historicoDaEncomenda(orderId) {
  const { data, error } = await supabase.rpc('encomenda_historico', { p_order_id: orderId });
  erro(error, 'Não foi possível ler o histórico.');
  return data || [];
}

export async function passarParaLoja(orderId, storeId, motivo, clienteAvisado = false) {
  const { error } = await supabase.rpc('encomenda_passar_loja', {
    p_order_id: orderId, p_store_id: storeId, p_motivo: motivo, p_cliente_avisado: !!clienteAvisado,
  });
  erro(error, 'Não foi possível mudar a loja.');
}

export async function passarParaEquipa(orderId, teamId, motivo) {
  const { error } = await supabase.rpc('encomenda_passar_equipa', { p_order_id: orderId, p_team_id: teamId || null, p_motivo: motivo });
  erro(error, 'Não foi possível mudar a equipa.');
}

export async function anotarEncomenda(orderId, texto) {
  const { error } = await supabase.rpc('encomenda_anotar', { p_order_id: orderId, p_texto: texto });
  erro(error, 'Não foi possível guardar a nota.');
}

/**
 * O que a página precisa e a lista não traz: a equipa escolhida e quem assumiu. A equipa (orders.team_id) é da migração
 * desta página: se o site chegar antes dela, lê-se sem a equipa em vez de falhar.
 */
export async function extrasDaEncomenda(orderId) {
  const campos = 'id, store_id, acknowledged_at, acknowledged_by';
  let r = await supabase.from('orders').select(`${campos}, team_id`).eq('id', orderId).maybeSingle();
  if (r.error && /team_id/.test(r.error.message || '')) r = await supabase.from('orders').select(campos).eq('id', orderId).maybeSingle();
  erro(r.error, 'Não foi possível ler a encomenda.');
  const extras = r.data || {};
  if (extras.acknowledged_by) {
    const { data } = await supabase.from('profiles').select('id, name, email').eq('id', extras.acknowledged_by).maybeSingle();
    extras.assumida_por = data?.name || data?.email || '';
  }
  return extras;
}

/** As lojas activas e as equipas activas, para os diálogos de passar. */
export async function lojasEEquipas() {
  const [lojas, equipas] = await Promise.all([
    supabase.from('physical_stores').select('id, name, active').eq('active', true).order('sort_order').order('name'),
    supabase.from('staff_teams').select('id, name, store_id, active').eq('active', true).order('name'),
  ]);
  return { lojas: lojas.data || [], equipas: equipas.data || [] };
}

/** Os pedidos de ajuda (atendimento) ligados a esta encomenda. */
export async function pedidosDeAjuda(orderId) {
  const { data } = await supabase.from('support_threads')
    .select('id, ticket_number, subject, status, last_message_at, created_at, priority')
    .eq('order_id', orderId).order('created_at', { ascending: false });
  return data || [];
}
