// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * A parte nativa da aplicação Android (o APK). O que é do site actualiza-se sozinho dentro da aplicação
 * (AppUpdateNotice): a aplicação abre o site publicado. Só o que é nativo (permissões e plugins novos) pede um APK
 * novo. O deploy publica, ao lado do APK, /downloads/livraria-adventista.json com o número da versão
 * (deploy-cloudflare.yml); a aplicação compara-o com o seu e oferece «Actualizar», que descarrega o APK novo. O
 * Android instala-o por cima do antigo, sem perder os dados, porque a chave de assinatura é a mesma.
 */
import { eAppNativa, pluginApp, plataformaNativa } from '@/lib/nativeApp';

export const ENDERECO_DA_VERSAO = '/downloads/livraria-adventista.json';
export const ENDERECO_DO_APK = '/downloads/livraria-adventista.apk';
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

/** A versão publicada no site, ou null (sem APK publicado, ou sem rede). */
export async function versaoPublicada(fetcher = globalThis.fetch) {
  try {
    const r = await fetcher(`${ENDERECO_DA_VERSAO}?t=${Date.now()}`, { cache: 'no-store' });
    if (!r?.ok) return null;
    const j = await r.json();
    const build = Number.parseInt(j?.build, 10);
    if (!Number.isFinite(build) || build <= 0) return null;
    const url = typeof j?.url === 'string' && /^\/downloads\/[A-Za-z0-9._-]+\.apk$/.test(j.url) ? j.url : ENDERECO_DO_APK;
    return { version: String(j?.version || ''), build, url };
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
