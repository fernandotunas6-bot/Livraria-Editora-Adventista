// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * De onde vêm as conversas do módulo de chat (components/colportagem/ConversasColportagem.jsx). O módulo é um só, na app e
 * no site (pedido do dono a 22/12: «para todas as comunicações»); cada fonte sabe listar, ler, enviar e procurar, sempre
 * com os mesmos campos, os da colportagem:
 *
 * - colportagem: a equipa, os grupos e os colegas (os ids são uuid);
 * - comunidade: a sala dos leitores («sala») e as privadas («leitor-…»);
 * - livraria: os pedidos do cliente à equipa da loja («livraria-…»), os mesmos do Atendimento (docs/ATENDIMENTO.md).
 */
import {
  carregarConversas, carregarFotografiaDaConversa, enviarMensagem, lerMensagens, procurarMensagens, totalNaoLidas,
} from '@/lib/colportagemComunidade';
import { carregarImagem } from '@/lib/fotografiasDasConversas';
import { ROOM_ID, isReaderChat, semAcentos } from '@/lib/readerChat';
import { loadChatUnread, loadChats, readChat, searchChats, sendMessage } from '@/lib/readerChatApi';
import {
  createSupportThread, getSupportThread, listSupportMessages, listSupportThreads, markSupportThreadRead, markThreadNotificationsRead,
  sendSupportMessage,
} from '@/lib/supportApi';

const PREFIXO_LIVRARIA = 'livraria-';
/** Uma conversa com a livraria ainda por começar: o pedido só se cria com a primeira mensagem. */
export const LIVRARIA_NOVA = `${PREFIXO_LIVRARIA}nova`;
/** O pedido do Atendimento de uma conversa com a livraria. */
export const pedidoDe = (id) => String(id || '').slice(PREFIXO_LIVRARIA.length);
/** Um pedido resolvido fica na lista durante um mês. */
const RESOLVIDO_MS = 30 * 86400000;
const ESTADO_DO_PEDIDO = { open: 'à espera da equipa', pending: 'a equipa respondeu', closed: 'resolvido' };

/** Um pedido do Atendimento como conversa da lista. */
export function conversaDoPedido(t, conta) {
  const porLer = t.last_sender_id !== conta && Date.parse(t.last_message_at) > Date.parse(t.customer_last_read_at || 0);
  return {
    id: `${PREFIXO_LIVRARIA}${t.id}`, tipo: 'livraria', titulo: t.subject, created: t.created_at, ultima_em: t.last_message_at, ultima: null,
    resumo: `${t.ticket_number ? `Pedido n.º ${t.ticket_number} · ` : ''}${ESTADO_DO_PEDIDO[t.status] || ''}`,
    nao_lidas: porLer ? 1 : 0, barreira: t.status === 'closed' ? 'resolvido' : '', imagens: true,
    // Um pedido resolvido avalia-se uma vez.
    avaliar: t.status === 'closed' && !!t.ticket_number && t.csat_score === null,
  };
}

/** O texto de uma mensagem do Atendimento que é só uma imagem (a tabela não aceita texto vazio). */
const SO_IMAGEM = 'Fotografia';
const AUTOR_DO_PEDIDO = { staff: 'Equipa', assistant: 'Assistente', system: 'Aviso' };

/** Uma mensagem do Atendimento no formato do módulo. */
export function mensagemDoPedido(m, t, conta) {
  const minha = m.author_kind ? m.author_kind === 'customer' : m.sender_id === conta;
  const lida = (em) => !!em && Date.parse(em) >= Date.parse(m.created_at);
  return {
    id: m.id, minha, corpo: m.anexo && m.body === SO_IMAGEM ? '' : m.body, created: m.created_at, anexo: m.anexo || null, responde: null, autor_lado: 'livraria',
    autor_nome: AUTOR_DO_PEDIDO[m.author_kind] || 'Equipa',
    // Ao criar o pedido, a base grava a leitura da equipa com a mesma hora da primeira mensagem: isso ainda não é ser vista.
    vistas: minha ? Number(Date.parse(t?.staff_last_read_at) > Date.parse(m.created_at)) : null,
    nova: !minha && !lida(t?.customer_last_read_at),
  };
}

/** O assunto de um pedido novo: o começo da primeira mensagem, sem cortar palavras. */
export function assuntoDoPedido(corpo) {
  const linha = String(corpo || '').replace(/\s+/g, ' ').trim();
  if (linha.length <= 70) return linha;
  return `${linha.slice(0, 70).replace(/\s+\S*$/, '')}…`;
}

async function listarPedidos({ conta, aberta = null }) {
  if (!conta) return [];
  const pedidos = await listSupportThreads({ staff: false, customerId: conta });
  return pedidos
    // As conversas só com o assistente ficam no chat dele.
    .filter((t) => t.status !== 'bot' && (t.status !== 'closed' || Date.now() - Date.parse(t.last_message_at) < RESOLVIDO_MS || pedidoDe(aberta) === t.id))
    .map((t) => conversaDoPedido(t, conta));
}

async function lerPedido(id, conta) {
  if (id === LIVRARIA_NOVA) return [];
  const pedido = pedidoDe(id);
  const [t, mensagens] = await Promise.all([getSupportThread(pedido, { staff: false }), listSupportMessages(pedido)]);
  if (!t) throw Object.assign(new Error('Este pedido já não está disponível.'), { status: 'missing' });
  return mensagens.map((m) => mensagemDoPedido(m, t, conta));
}

/** Viram-se as mensagens novas de um pedido: ele e os seus avisos ficam lidos. */
async function marcarPedido(id) {
  const pedido = pedidoDe(id);
  await Promise.allSettled([markSupportThreadRead(pedido), markThreadNotificationsRead(pedido)]);
}

async function enviarPedido(id, corpo, { anexo = null } = {}) {
  if (id !== LIVRARIA_NOVA) return sendSupportMessage(pedidoDe(id), corpo || SO_IMAGEM, anexo);
  const novo = await createSupportThread({ subject: assuntoDoPedido(corpo), body: corpo });
  return { conversa: `${PREFIXO_LIVRARIA}${novo}` };
}

/** Só dentro de um pedido: a lista dos pedidos é curta e lê-se pelo assunto. */
async function procurarNoPedido(texto, id) {
  if (!id || id === LIVRARIA_NOVA) return [];
  const t = semAcentos(texto);
  return (await lerPedido(id)).filter((m) => semAcentos(m.corpo).includes(t)).map((m) => ({ ...m, conversa_id: id })).reverse();
}

/**
 * As fontes. `pagina`: quantas mensagens vêm de cada vez (0: vêm todas); `anexos`, `rapidas` e `respostas`: o que se pode
 * juntar a uma mensagem; `carregarFoto`: carrega uma imagem para a conversa (`eu`: { conta, chave }); `sinal`: o evento em tempo real que diz que há novidades; `contar`: as por ler, sem pedir a lista;
 * `marcar`: marca como lidas as que se acabaram de ver (nas outras fontes, ler já as marca).
 */
export const FONTES = {
  colportagem: {
    id: 'colportagem', nome: 'Colportagem', sinal: 'colportagem', pagina: 60, anexos: true, rapidas: true, respostas: true,
    listar: () => carregarConversas(),
    ler: (id, conta, antes = null) => (antes ? lerMensagens(id, antes) : lerMensagens(id)),
    enviar: (id, corpo, extras) => enviarMensagem(id, corpo, extras),
    procurar: (texto, id = null) => procurarMensagens(texto, id),
    carregarFoto: (id, { conta }, ficheiro) => carregarFotografiaDaConversa(id, conta, ficheiro),
  },
  comunidade: {
    id: 'comunidade', nome: 'Comunidade', sinal: 'conversas', pagina: 60, anexos: true, respostas: true,
    listar: ({ aberta } = {}) => loadChats(isReaderChat(aberta) ? aberta : null),
    ler: (id, conta, antes = null) => readChat(id, antes),
    enviar: (id, corpo, { respondeA = null, anexo = null } = {}) => sendMessage(id, corpo, respondeA, anexo),
    procurar: (texto, id = null) => searchChats(texto, id),
    contar: () => loadChatUnread(),
    // A pasta tem a chave pública de leitor, e não a conta: o endereço de uma imagem da sala chega a todos.
    carregarFoto: (id, { chave }, ficheiro) => carregarImagem(`comunidade/${id}/${chave}`, ficheiro),
  },
  livraria: {
    id: 'livraria', nome: 'Livraria', sinal: 'atendimento', pagina: 0, anexos: true,
    listar: listarPedidos, ler: lerPedido, marcar: marcarPedido, enviar: enviarPedido, procurar: procurarNoPedido,
    carregarFoto: (id, { conta }, ficheiro) => carregarImagem(`livraria/${pedidoDe(id)}/${conta}`, ficheiro),
  },
};

/** A fonte de uma conversa, pelo id. */
export const fonteDe = (id) => (isReaderChat(id) ? FONTES.comunidade : String(id || '').startsWith(PREFIXO_LIVRARIA) ? FONTES.livraria : FONTES.colportagem);

/** As mensagens por ler que pedem atenção: a sala é de todos e não conta. */
export const porLer = (conversas) => totalNaoLidas((conversas || []).filter((c) => c.id !== ROOM_ID));

/** As mensagens por ler nestas fontes, para o número de um botão ou de um separador. Uma fonte que falhe conta zero. */
export async function contarPorLer(fontes, conta) {
  const numeros = await Promise.all(fontes.map(async (id) => {
    const f = FONTES[id];
    try { return f.contar ? await f.contar() : porLer(await f.listar({ conta })); } catch { return 0; }
  }));
  return numeros.reduce((s, n) => s + (Number(n) || 0), 0);
}
