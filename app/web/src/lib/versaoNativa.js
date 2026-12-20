// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * A parte nativa da aplicação Android (o APK). O que é do site actualiza-se sozinho dentro da aplicação
 * (AppUpdateNotice): a aplicação abre o site publicado. Só o que é nativo (permissões e plugins novos) pede um APK
 * novo. A app Android é só para os colportores e para a equipa: o APK e a versão vivem no balde privado «apps», e a
 * Edge Function dá-os a essas contas (lib/appAndroid.js). A aplicação compara a versão publicada com a sua e oferece
 * «Actualizar», que descarrega o APK novo por uma ligação assinada. O Android instala-o por cima do antigo, sem perder
 * os dados, porque a chave de assinatura é a mesma.
 */
import { pedirAppAndroid } from '@/lib/appAndroid';
import { eAppNativa, pluginApp, plataformaNativa } from '@/lib/nativeApp';

const CHAVE_ADIADO = 'livraria_app_actualizar_adiado';
const CHAVE_ABRIR_COLPORTOR = 'livraria_app_abrir_colportor';
const DIAS_ADIADO = 3;

/** A versão instalada (Android): { version: '1.0.0', build: 45 }, ou null fora da aplicação Android. */
export async function versaoInstalada() {
  if (!eAppNativa() || plataformaNativa() !== 'android') return null;
  try {
    const app = await pluginApp();
    const info = app ? await app.getInfo() : null;
    const build = Number.parseInt(info?.build, 10);
    return Number.isFinite(build) ? { version: String(info?.version || ''), build } : null;
  } catch {
    return null;
  }
}

/**
 * A versão publicada, com a ligação assinada para a descarregar: { version, build, url }. `null` sem sessão, para quem
 * não é da equipa nem colportor activo, sem APK publicado, ou sem rede. A ligação vale 15 minutos: o «Actualizar»
 * pede outra na hora (AppDoColportor).
 */
export async function versaoPublicada(pedir = pedirAppAndroid) {
  try {
    const r = await pedir();
    return r?.estado === 'pronta' ? { version: r.version, build: r.build, url: r.url } : null;
  } catch {
    return null;
  }
}
/** Há uma versão nativa mais nova do que a instalada? */
export const haVersaoNova = (instalada, publicada) => !!instalada && !!publicada && publicada.build > instalada.build;

/** «Mais tarde» adia o aviso por 3 dias (para a mesma versão). */
export function adiado(publicada, agora = Date.now(), armazem = globalThis.localStorage) {
  try {
    const v = JSON.parse(armazem?.getItem(CHAVE_ADIADO) || 'null');
    return !!v && v.build === publicada?.build && agora - v.em < DIAS_ADIADO * 86400000;
  } catch {
    return false;
  }
}
export function adiar(publicada, agora = Date.now(), armazem = globalThis.localStorage) {
  try { armazem?.setItem(CHAVE_ADIADO, JSON.stringify({ build: publicada?.build, em: agora })); } catch { /* sem armazenamento */ }
}

/** A aplicação abre na área do colportor (por omissão, sim; o colportor desliga-o no Trabalho). */
export function abrirNoColportor(armazem = globalThis.localStorage) {
  try { return armazem?.getItem(CHAVE_ABRIR_COLPORTOR) !== 'nao'; } catch { return true; }
}
export function definirAbrirNoColportor(sim, armazem = globalThis.localStorage) {
  try { armazem?.setItem(CHAVE_ABRIR_COLPORTOR, sim ? 'sim' : 'nao'); } catch { /* sem armazenamento */ }
}
