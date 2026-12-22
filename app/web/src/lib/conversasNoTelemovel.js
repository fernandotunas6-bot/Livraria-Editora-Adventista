// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * As conversas e as fotografias guardadas no próprio telemóvel: a conversa abre logo com o que lá está (mesmo sem
 * Internet) e as fotografias descarregam-se uma só vez (poupa dados). As mensagens vão para o localStorage, por conta
 * (num telemóvel partilhado, cada um vê só as suas); as fotografias para a Cache do navegador, que o Android guarda
 * no armazenamento do telemóvel. Onde não há uma ou outra (navegador antigo, modo privado), funciona como antes.
 */

import { enviarFicheiro } from '@/lib/enviarFicheiro';
import { eAppNativa } from '@/lib/nativeApp';

const PREFIXO = 'colportagem:conversas';
const MAX_MENSAGENS = 80;
const MAX_CONVERSAS = 40;
export const BALDE_DAS_FOTOGRAFIAS = 'colportagem-fotografias-v1';

const armazem = () => {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
};
const chaveDaLista = (conta) => `${PREFIXO}:${conta || 'anonimo'}:lista`;
const chaveDaConversa = (conta, id) => `${PREFIXO}:${conta || 'anonimo'}:c:${id}`;

function ler(chave) {
  try { return JSON.parse(armazem()?.getItem(chave) || 'null'); } catch { return null; }
}
function escrever(chave, valor) {
  try { armazem()?.setItem(chave, JSON.stringify(valor)); return true; } catch { return false; }
}

/** A lista das conversas guardada (ou null). */
export const conversasGuardadas = (conta) => ler(chaveDaLista(conta))?.lista || null;
/** As fontes cuja lista acabou de vir da Internet: ao passar da lista para uma conversa, não se pedem outra vez (poupa dados). */
export const fontesFrescas = (conta, ms = 30000) => Object.entries(ler(chaveDaLista(conta))?.fontes || {})
  .filter(([, em]) => Date.now() >= em && Date.now() - em < ms).map(([id]) => id);

/**
 * Guarda a lista das conversas; esquece as conversas que já não estão nela (para o telemóvel não encher). `fontes`: quando
 * se pediu a lista de cada fonte, { id: ms }, também das que não têm conversas.
 */
export function guardarConversas(conta, lista, fontes = {}) {
  if (!Array.isArray(lista)) return;
  const manter = new Set(lista.slice(0, MAX_CONVERSAS).map((c) => String(c.id)));
  const a = armazem();
  if (a) {
    const prefixo = `${PREFIXO}:${conta || 'anonimo'}:c:`;
    for (let i = a.length - 1; i >= 0; i--) {
      const k = a.key(i);
      if (k?.startsWith(prefixo) && !manter.has(k.slice(prefixo.length))) a.removeItem(k);
    }
  }
  escrever(chaveDaLista(conta), { em: Date.now(), lista: lista.slice(0, MAX_CONVERSAS), fontes });
}

/** As últimas mensagens de uma conversa guardadas (ou null). */
export const mensagensGuardadas = (conta, id) => ler(chaveDaConversa(conta, id))?.lista || null;

/** Guarda as últimas mensagens de uma conversa (sem a marca «nova», que é só da primeira leitura). */
export function guardarMensagens(conta, id, lista) {
  if (!id || !Array.isArray(lista)) return;
  const ultimas = lista.slice(-MAX_MENSAGENS).map(({ nova: _nova, ...m }) => m); // tira-se a marca «nova»
  if (!escrever(chaveDaConversa(conta, id), { em: Date.now(), lista: ultimas })) {
    // cheio: guarda só as 20 últimas
    escrever(chaveDaConversa(conta, id), { em: Date.now(), lista: ultimas.slice(-20) });
  }
}

const chaveDosRascunhos = (conta) => `${PREFIXO}:${conta || 'anonimo'}:rascunhos`;
/** O que ficou escrito e por enviar, por conversa: { id: texto }. */
export const rascunhosGuardados = (conta) => ler(chaveDosRascunhos(conta)) || {};
export function guardarRascunhos(conta, textos) {
  const cheios = Object.fromEntries(Object.entries(textos || {}).filter(([, t]) => String(t || '').trim()));
  if (Object.keys(cheios).length) escrever(chaveDosRascunhos(conta), cheios);
  else try { armazem()?.removeItem(chaveDosRascunhos(conta)); } catch { /* sem armazenamento */ }
}

/** Esquece tudo o que esta conta guardou (ao sair da conta). */
export async function esquecerConversas(conta) {
  const a = armazem();
  if (a) {
    const prefixo = `${PREFIXO}:${conta || 'anonimo'}:`;
    for (let i = a.length - 1; i >= 0; i--) {
      const k = a.key(i);
      if (k?.startsWith(prefixo)) a.removeItem(k);
    }
  }
  try { if (typeof caches !== 'undefined') await caches.delete(BALDE_DAS_FOTOGRAFIAS); } catch { /* sem Cache */ }
}

// ---------------------------------------------------------------------------
// Fotografias
// ---------------------------------------------------------------------------
const emMemoria = new Map(); // caminho → Promise<{ url, blob }>
const chaveDaFotografia = (caminho) => `https://fotografias.colportagem.invalid/${encodeURI(caminho)}`;

async function abrirCache() {
  try { return typeof caches === 'undefined' ? null : await caches.open(BALDE_DAS_FOTOGRAFIAS); } catch { return null; }
}

async function carregar(caminho, assinar) {
  const cache = await abrirCache();
  if (cache) {
    try {
      const guardada = await cache.match(chaveDaFotografia(caminho));
      if (guardada) {
        const blob = await guardada.blob();
        return { url: URL.createObjectURL(blob), blob, doTelemovel: true };
      }
    } catch { /* a cache falhou: vai-se à Internet */ }
  }
  const assinado = await assinar(caminho);
  if (!assinado) throw new Error('Sem acesso a esta fotografia.');
  if (!cache || typeof fetch !== 'function') return { url: assinado, blob: null, doTelemovel: false };
  try {
    const r = await fetch(assinado);
    if (!r.ok) return { url: assinado, blob: null, doTelemovel: false };
    const blob = await r.blob();
    await cache.put(chaveDaFotografia(caminho), new Response(blob, { headers: { 'content-type': blob.type || 'image/jpeg' } }));
    return { url: URL.createObjectURL(blob), blob, doTelemovel: true };
  } catch {
    return { url: assinado, blob: null, doTelemovel: false };
  }
}

/**
 * O endereço para mostrar uma fotografia da conversa: o do telemóvel (já descarregada) ou um temporário da Internet,
 * que fica guardado para a próxima. `assinar(caminho)` dá o endereço temporário do Storage.
 */
export function fotografiaDaConversa(caminho, assinar) {
  if (!emMemoria.has(caminho)) {
    emMemoria.set(caminho, carregar(caminho, assinar).catch((err) => { emMemoria.delete(caminho); throw err; }));
  }
  return emMemoria.get(caminho);
}

/** Guarda uma fotografia que acabou de ser enviada (não se volta a descarregar o que saiu do próprio telemóvel). */
export async function guardarFotografiaEnviada(caminho, blob) {
  if (!caminho || !blob) return;
  emMemoria.set(caminho, Promise.resolve({ url: URL.createObjectURL(blob), blob, doTelemovel: true }));
  const cache = await abrirCache();
  try { await cache?.put(chaveDaFotografia(caminho), new Response(blob, { headers: { 'content-type': blob.type || 'image/jpeg' } })); } catch { /* sem espaço */ }
}

/** O nome do ficheiro ao guardar na galeria: «conversa-2026-12-19-1405.jpg». */
export function nomeParaGuardar(criada = new Date().toISOString()) {
  const t = new Date(Date.parse(criada) + 3600000).toISOString(); // hora de Angola
  return `conversa-${t.slice(0, 10)}-${t.slice(11, 13)}${t.slice(14, 16)}.jpg`;
}

/**
 * Guarda a fotografia no telemóvel: pela folha de partilha com o ficheiro (Android: «Guardar na galeria», WhatsApp…)
 * ou, onde não há, descarregando-a. Devolve 'partilhada', 'descarregada', 'cancelada' ou 'aberta'; ou 'sem-ficheiro', na
 * aplicação Android antiga, que ignora os ficheiros descarregados.
 */
export async function guardarNoTelemovel({ url, blob }, nome) {
  if (blob && eAppNativa()) {
    const estado = await enviarFicheiro({ bytes: new Uint8Array(await blob.arrayBuffer()), nome, tipo: blob.type || 'image/jpeg' });
    return { enviado: 'partilhada', cancelado: 'cancelada', guardado: 'descarregada' }[estado] || estado;
  }
  try {
    if (blob && typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && typeof File === 'function') {
      const ficheiro = new File([blob], nome, { type: blob.type || 'image/jpeg' });
      if (navigator.canShare({ files: [ficheiro] })) {
        try {
          await navigator.share({ files: [ficheiro], title: nome });
          return 'partilhada';
        } catch (err) {
          if (err?.name === 'AbortError') return 'cancelada';
        }
      }
    }
  } catch { /* sem folha de partilha: descarrega-se */ }
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.rel = 'noopener';
  if (!blob) a.target = '_blank';
  document.body.appendChild(a);
  a.click();
  a.remove();
  return blob ? 'descarregada' : 'aberta';
}
