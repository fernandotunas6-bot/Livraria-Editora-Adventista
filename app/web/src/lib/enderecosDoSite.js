// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// À parte de lib/imageUrl.js porque o pós-build (scripts/seo-catalogo.mjs) também o usa, sem o Vite.

// Endereços onde o próprio site já foi ou vai ser servido: os dois projectos do Cloudflare
// Pages (e as pré-visualizações por ramo, `<ramo>.livraria-adventista.pages.dev`) — o novo
// serve-se em `livraria-editora-adventista-ben.pages.dev`, com o sufixo que o Cloudflare lhe
// acrescentou — e os domínios próprios, o `.ao` (oficial desde 2026-11-07) e o `.com` (antigo,
// a redireccionar para o `.ao`). Uma imagem guardada com um destes endereços é um ficheiro do site, e tem
// de ficar como caminho relativo: com o endereço completo, a mudança de projecto ou de
// domínio tornava-a um pedido a outra origem, que o CSP (`img-src 'self'`) bloqueia — e
// desligar o projecto antigo apagava-a de vez.
const OWN_SITE_HOST = /^(?:[a-z0-9-]+\.)?livraria-(?:editora-)?adventista(?:-ben)?\.pages\.dev$|^(?:www\.)?livrariaadventista\.(?:com|ao)$/i;

/** `https://livraria-adventista.pages.dev/images/x.webp` → `/images/x.webp`; o resto fica igual. */
export function toSiteRelativeUrl(url) {
  if (!url || typeof url !== 'string' || !/^https?:\/\//i.test(url)) return url || '';
  try {
    const u = new URL(url);
    return OWN_SITE_HOST.test(u.hostname) ? `${u.pathname}${u.search}${u.hash}` : url;
  } catch {
    return url;
  }
}

const LARGURAS = [960, 1280];

/**
 * `srcset` de um slide do próprio site: as variantes de 960 e 1280 px para os telemóveis e o
 * original de 1920 px para os ecrãs grandes. Vazio para o resto (imagens carregadas no painel,
 * Drive, Supabase), que ficam só com o `src`. `comVariantes`: os caminhos que as têm (slideVariants.json).
 */
export function srcSetDoSite(url, comVariantes) {
  const path = toSiteRelativeUrl(url || '').split(/[?#]/)[0];
  if (!comVariantes.has(path)) return '';
  const reduzidas = LARGURAS.map((w) => `${path.replace(/^\/images\/site\//, `/images/site/${w}/`)} ${w}w`);
  return [...reduzidas, `${path} 1920w`].join(', ');
}
