// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Os diapositivos do topo da página inicial da última visita, guardados no aparelho.
 *
 * A telemetria com a causa (29/11) mostrou que o LCP da página inicial é a imagem do topo, e que a maior parte do tempo
 * era «até pedir o ficheiro» (912 ms): o topo começava com os diapositivos de reserva e só pedia a imagem verdadeira
 * depois de o Supabase responder (de Angola, um a dois segundos). Com a cópia da última visita, o topo desenha logo a
 * imagem certa, e a resposta do Supabase só a confirma (ou troca, se mudou).
 *
 * A cópia vale 7 dias e volta a filtrar pelas datas de cada diapositivo: uma promoção que acabou não aparece.
 */
export const CHAVE = 'inicio:diapositivos';
const VALIDADE_MS = 7 * 24 * 60 * 60 * 1000;
const MAXIMO = 8;

const noAr = (s, agora) => (!s.starts_at || new Date(s.starts_at).getTime() <= agora) && (!s.ends_at || new Date(s.ends_at).getTime() > agora);
const temImagem = (s) => !!s && typeof s === 'object' && (typeof s.image === 'string' && s.image !== '' || typeof s.video_url === 'string' && s.video_url !== '');

/** Os diapositivos com imagem que estão no ar agora, ou null se não ficar nenhum. */
export function soOsDoAr(slides, agora = Date.now()) {
  const bons = slides.filter((s) => temImagem(s) && noAr(s, agora));
  return bons.length ? bons : null;
}

/** Guarda os diapositivos (já ordenados), sem passar de 8. */
export function guardarDiapositivos(slides, { agora = Date.now(), storage = globalThis.localStorage } = {}) {
  try {
    if (!Array.isArray(slides) || !slides.length) { storage?.removeItem(CHAVE); return; }
    storage?.setItem(CHAVE, JSON.stringify({ guardado: agora, slides: slides.slice(0, MAXIMO) }));
  } catch {
    // sem localStorage (ou cheio): a próxima visita começa pelos de reserva, como antes
  }
}

/** Os diapositivos guardados que ainda valem e estão no ar, ou null. */
export function lerDiapositivos({ agora = Date.now(), storage = globalThis.localStorage } = {}) {
  try {
    const v = JSON.parse(storage?.getItem(CHAVE) || 'null');
    if (!v || !Array.isArray(v.slides) || !Number.isFinite(v.guardado) || agora - v.guardado > VALIDADE_MS || v.guardado > agora) return null;
    return soOsDoAr(v.slides, agora);
  } catch {
    return null;
  }
}

export function esquecerDiapositivos(storage = globalThis.localStorage) {
  try { storage?.removeItem(CHAVE); } catch { /* nada a fazer */ }
}
