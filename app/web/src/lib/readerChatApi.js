// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * As conversas da comunidade na base de dados (migração 20261222200000_conversas_da_comunidade). Tudo passa pelas funções
 * `community_chat_*`: as tabelas não se lêem pela API.
 */
import { supabase } from '@/lib/supabaseClient';
import { isMissingTable } from '@/lib/communityApi';

/**
 * Os erros das funções estão escritos para quem os lê (42501, 22023 e os `raise` simples, P0001). Os outros são de rede ou
 * técnicos. `status`: 'unavailable' (migração por aplicar), 'missing' (a conversa não é minha ou já não existe) ou 'error'.
 */
function chatError(error) {
  const code = String(error?.code || '');
  const forPeople = code === '42501' || code === '22023' || code === 'P0001';
  const denied = /permission denied/i.test(String(error?.message || ''));
  const e = new Error(isMissingTable(error) ? 'As mensagens abrem em breve.'
    : denied ? 'Entre na sua conta para conversar.'
      : forPeople ? error.message : 'Não foi possível. Verifique a ligação à internet e tente outra vez.');
  e.code = code;
  e.status = isMissingTable(error) ? 'unavailable' : code === '42501' ? 'missing' : 'error';
  return e;
}

async function rpc(fn, args) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw chatError(error);
  return data;
}

/** As minhas conversas, no formato do módulo de chat. `openId`: a que está aberta vem mesmo que ainda não tenha mensagens. */
export const loadChats = async (openId = null) => (await rpc('community_chats_mine', { p_open: openId })) || [];
/** Quantas mensagens privadas tenho por ler. */
export const loadChatUnread = async () => Number(await rpc('community_chat_unread')) || 0;
/** As mensagens de uma conversa: as últimas (e marca-a como lida), ou as anteriores a `before`. */
export const readChat = (id, before = null) => rpc('community_chat_read', { p_chat: id, p_before: before, p_limit: 60 });
/** `image`: `{ caminho, largura, altura }` de uma imagem já carregada (lib/fotografiasDasConversas.js). */
export const sendMessage = (id, body, replyTo = null, image = null) => rpc('community_chat_send', { p_chat: id, p_body: body, p_reply_to: replyTo, p_anexo: image });
/** Procura o texto na sala e nas minhas conversas privadas (ou só numa). */
export const searchChats = (text, id = null) => rpc('community_chat_search', { p_texto: text, p_chat: id });
/** A conversa privada com um leitor (pela chave pública); cria-a se ainda não existir. Devolve o id. */
export const openChat = (readerKey) => rpc('community_chat_open', { p_key: readerKey });
/** Os leitores a quem se pode escrever, por nome. */
export const findReaders = async (query = '') => (await rpc('community_chat_people', { p_query: query })) || [];
export const deleteMessage = (id) => rpc('community_chat_delete', { p_message: id });
export const reportMessage = (id, reason = '') => rpc('community_chat_report', { p_message: id, p_reason: reason });

/** A imagem da sala dos leitores ('' retira-a). Só quem gere a comunidade. */
export const setRoomPhoto = (path) => rpc('community_room_photo', { p_path: path || '' });

// ── Equipa ───────────────────────────────────────────────────────────────

/** As mensagens denunciadas (e as ocultas da sala). De uma conversa privada vem só a que foi denunciada. */
export const loadChatQueue = async () => (await rpc('community_chat_queue')) || [];
/** Retira a fotografia que uma pessoa pôs nas conversas. */
export const removeReaderPhoto = (key) => rpc('community_photo_remove', { p_key: key });
/** `action`: 'mostrar' (e limpar as denúncias), 'ocultar' ou 'apagar'. */
export const moderateMessage = (id, action) => rpc('community_chat_moderate', { p_message: id, p_action: action });
