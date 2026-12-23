// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Normaliza URLs de imagem — inclui links partilhados do Google Drive.
 */
import SLIDE_VARIANTS from './slideVariants.json';
import { srcSetDoSite, toSiteRelativeUrl } from './enderecosDoSite.js';

export { toSiteRelativeUrl };

export function extractDriveFileId(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]+)/,
    /[?&]id=([a-zA-Z0-9_-]+)/,
    /\/d\/([a-zA-Z0-9_-]+)/,
  ];
  for (const re of patterns) {
    const m = trimmed.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

/** Caminho do próprio site (`/images/…`), não um URL sem protocolo (`//outro.site/…`). */
const isSitePath = (s) => s.startsWith('/') && !s.startsWith('//');

export function normalizeImageUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('blob:')) return trimmed;

  const driveId = extractDriveFileId(trimmed);
  if (driveId) {
    return `https://drive.google.com/uc?export=view&id=${driveId}`;
  }

  if (/^https?:\/\//i.test(trimmed)) return toSiteRelativeUrl(trimmed);
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return trimmed;
}

export function isPersistableImageUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const n = normalizeImageUrl(url);
  return (/^https?:\/\//i.test(n) || isSitePath(n)) && !n.startsWith('blob:');
}

/** URL pronta para guardar na base de dados (sem blob:). */
export function sanitizeImageUrlForSave(url) {
  if (!url || typeof url !== 'string') return '';
  if (url.startsWith('blob:')) return '';
  const normalized = normalizeImageUrl(url);
  return isPersistableImageUrl(normalized) ? normalized : '';
}

export function withCacheBust(url, version) {
  if (!url || !version) return url || '';
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}v=${encodeURIComponent(version)}`;
}

// Slides com variantes de 960 e 1280 px (geradas por scripts/imagens/variantes.py, que escreve a
// lista; as larguras são as mesmas do script).
const SLIDES_REDUZIDOS = new Set(SLIDE_VARIANTS);

/** `srcset` de um slide do próprio site (lib/enderecosDoSite.js). Vazio para as imagens sem variantes. */
export const siteSrcSet = (url) => srcSetDoSite(url, SLIDES_REDUZIDOS);
