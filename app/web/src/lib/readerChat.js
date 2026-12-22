// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * As conversas da comunidade (migração 20261222200000_conversas_da_comunidade): a sala dos leitores e as privadas entre
 * dois leitores. Só o que é puro. O ecrã é o módulo de chat da app (components/colportagem/ConversasColportagem.jsx).
 */

/** A sala dos leitores: a mesma conversa para todos. */
export const ROOM_ID = 'sala';

/** O endereço das mensagens, ou de uma conversa. */
export const chatPath = (id = '') => `/comunidade/mensagens${id ? `/${encodeURIComponent(id)}` : ''}`;

/** É uma conversa da comunidade? Os ids são «sala» e «leitor-…» (os da colportagem são uuid). */
export const isReaderChat = (id) => id === ROOM_ID || /^leitor-/.test(String(id || ''));

/**
 * Um texto como se procura: sem acentos nem maiúsculas, e com cada letra na mesma posição (para se realçar no original). A
 * base de dados faz o mesmo em private.sem_acentos.
 */
export const semAcentos = (texto) => Array.from(String(texto || ''), (c) => (c.length > 1 ? c : c.normalize('NFD')[0].toLowerCase())).join('');

/** Porque é que não se pode escrever (`barreira` da conversa), em palavras. */
export const BARRIERS = {
  bloqueou: 'Bloqueou esta pessoa. Enquanto não a desbloquear, não trocam mensagens.',
  desligadas: 'Tem as mensagens privadas desligadas. Ligue-as para escrever.',
  indisponivel: 'Esta pessoa não está a receber mensagens.',
  espera: 'Já enviou três mensagens. Espere pela resposta desta pessoa para continuar.',
  'sem-acesso': 'Esta conversa já não está disponível.',
};
