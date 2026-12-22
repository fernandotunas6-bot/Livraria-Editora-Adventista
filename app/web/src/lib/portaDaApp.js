// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
/**
 * A porta da app Android e iOS: a app é só para os colportores e para a equipa da livraria (pedido do dono, 3/12).
 * Quem não entrou vê as boas-vindas e entra; quem entrou com outra conta vê porque não pode usar a app. O site no
 * navegador fica como sempre, para toda a gente.
 *
 * A regra é a da Edge Function (supabase/functions/app/appAndroid.ts, `recusaDaApp`), que decide quem descarrega o APK.
 * Aqui só se fecha o ecrã: os dados continuam protegidos pela base de dados, como no site.
 */

/** As páginas que abrem sem sessão dentro da app: entrar, recuperar a palavra-passe, as regras, a candidatura e o recibo de um colportor. */
const SEM_SESSAO = [
  /^\/login(\/|$)/, /^\/forgot-password(\/|$)/, /^\/reset-password(\/|$)/,
  /^\/privacidade(\/|$)/, /^\/privacy(\/|$)/, /^\/politica-de-privacidade(\/|$)/,
  /^\/termos(\/|$)/, /^\/terms(\/|$)/, /^\/termos-e-condicoes(\/|$)/,
  /^\/colportor\/candidatura(\/|$)/, /^\/colportor\/verificar(\/|$)/,
  /^\/recibo\//,
];
export const abreSemSessao = (pathname = '/') => SEM_SESSAO.some((re) => re.test(pathname || '/'));

/**
 * Esta conta pode usar a app? A equipa (admin, gestor) e o colportor com a ficha activa, sim.
 * `ficha`: a de colporteur_me (ou null). Devolve { ok: true } ou { ok: false, codigo }.
 */
export function veredictoDaPorta({ role, ficha } = {}) {
  if (role === 'admin' || role === 'manager') return { ok: true };
  const estado = ficha?.status;
  if (estado === 'activo') return { ok: true };
  if (estado === 'candidatura' || estado === 'em_analise') return { ok: false, codigo: 'candidatura' };
  if (estado === 'suspenso' || estado === 'inactivo') return { ok: false, codigo: 'ficha_parada' };
  return { ok: false, codigo: 'nao_e_colportor' };
}

/** O que a porta diz a quem não passa: título e texto, por razão. */
export const RAZOES_DA_PORTA = {
  candidatura: {
    titulo: 'A sua candidatura está em análise',
    texto: 'A app abre quando a livraria aprovar a sua candidatura a colportor. Receberá um aviso.',
  },
  ficha_parada: {
    titulo: 'A sua ficha de colportor não está activa',
    texto: 'Fale com a livraria ou com o líder da sua missão para a reactivar. Depois, a app abre outra vez.',
  },
  nao_e_colportor: {
    titulo: 'Esta app é para os colportores e para a equipa',
    texto: 'Para comprar livros, use o site da livraria no navegador: a loja, as encomendas e a sua conta estão lá.',
  },
};

// A última resposta «pode» fica neste aparelho durante 30 dias: o colportor trabalha sem Internet, e a porta não o
// pode fechar só por falta de rede. Volta a confirmar-se em cada arranque com rede.
const CHAVE = 'livraria_app_porta';
const VALIDADE = 30 * 86400000;

export function portaLembrada(userId, agora = Date.now(), armazem = globalThis.localStorage) {
  if (!userId) return false;
  try {
    const v = JSON.parse(armazem?.getItem(CHAVE) || 'null');
    return !!v && v.id === userId && agora - Number(v.em) >= 0 && agora - Number(v.em) < VALIDADE;
  } catch {
    return false;
  }
}

export function lembrarPorta(userId, agora = Date.now(), armazem = globalThis.localStorage) {
  try { armazem?.setItem(CHAVE, JSON.stringify({ id: userId, em: agora })); } catch { /* sem armazenamento */ }
}

export function esquecerPorta(armazem = globalThis.localStorage) {
  try { armazem?.removeItem(CHAVE); } catch { /* sem armazenamento */ }
}

/*
 * O modo colportor (pedido do dono, 19/12): na app, o colportor activo que não é da equipa usa só a sua área. Abre no
 * Início, com o cabeçalho da app em vez do da loja, e não há loja, carrinho, assistente nem publicidade. A conta
 * (/profile) fica com os avisos, os dados pessoais e a segurança. A equipa continua a ver tudo.
 */

/** As páginas do modo colportor: a área, a conta, a Biblioteca (ler e estudar) e as que abrem sem sessão (entrar, as regras). */
const DO_COLPORTOR = [/^\/colportor(\/|$)/, /^\/profile(\/|$)/, /^\/perfil(\/|$)/, /^\/(biblioteca|ler|leitura)(\/|$)/];
export const abreNoModoColportor = (pathname = '/') => abreSemSessao(pathname) || DO_COLPORTOR.some((re) => re.test(pathname || '/'));

/**
 * Para onde vai quem está no modo colportor e abriu outra página: o Início da sua área; ou, se era uma conversa da
 * comunidade ou da livraria (o aviso de uma mensagem), as Conversas da área, que são o mesmo módulo de chat. `null` se pode
 * ficar. Os avisos antigos da livraria abriam `/?atendimento=1`.
 */
export function destinoNoModoColportor(pathname = '/', search = '') {
  if (abreNoModoColportor(pathname)) return null;
  if (new URLSearchParams(search).has('atendimento')) return '/colportor?tab=conversas';
  const conversa = /^\/comunidade\/mensagens(?:\/([\w-]+))?\/?$/.exec(pathname || '/');
  if (!conversa) return '/colportor';
  return `/colportor?tab=conversas${conversa[1] ? `&conversa=${conversa[1]}` : ''}`;
}

/** As vistas da conta no modo colportor; abre nos avisos. */
export const CONTA_DO_COLPORTOR = ['notifications', 'settings', 'security'];

/**
 * Esta pessoa está no modo colportor? Só na app, com sessão e fora da equipa. `ficha` é a de colporteur_me: `undefined`
 * enquanto não se sabe e `null` sem rede ou sem ficha. Nesses casos vale o que este aparelho lembra (o colportor trabalha
 * sem Internet, e a app não pode voltar a mostrar a loja só por falta de rede).
 */
export function modoColportor({ nativa = false, userId = null, role = '', ficha, lembrado = false } = {}) {
  if (!nativa || !userId || role === 'admin' || role === 'manager') return false;
  if (ficha) return ficha.status === 'activo';
  return !!lembrado;
}

const CHAVE_MODO = 'livraria_app_modo_colportor';

export function modoLembrado(userId, armazem = globalThis.localStorage) {
  if (!userId) return false;
  try { return armazem?.getItem(CHAVE_MODO) === userId; } catch { return false; }
}

export function lembrarModo(userId, sim, armazem = globalThis.localStorage) {
  try {
    if (sim && userId) armazem?.setItem(CHAVE_MODO, userId);
    else armazem?.removeItem(CHAVE_MODO);
  } catch { /* sem armazenamento */ }
}
