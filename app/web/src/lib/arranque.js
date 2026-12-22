// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O que o HTML já trouxe desenhado (arranque/topos.js, posto pelo scripts/seo-catalogo.mjs), visto do lado do React: a página
// começa com os mesmos dados e sem as animações de entrada, para a troca do HTML pelo React não se notar.
import { paginaDoEndereco } from '@/lib/paginasRapidas';

let desenhado = false;
let dados = null;
const medidas = new Map();

/**
 * Antes de montar: diz que página é (ou null, para montar já) e fica com o que o HTML trouxe. Um topo de outra página — sem
 * rede, o service worker serve o Início em qualquer endereço — sai logo, para não se ver o topo errado.
 */
export function iniciarArranque({ doc = document, caminho = window.location.pathname, busca = window.location.search, emGestao = false } = {}) {
  const pagina = emGestao ? null : paginaDoEndereco(caminho);
  const raiz = doc.getElementById('root');
  const bloco = doc.getElementById('arranque-dados');
  const topo = raiz?.dataset.topo || '';
  desenhado = !!topo && topo === pagina;
  dados = null;
  if (topo && !desenhado) raiz.textContent = '';
  // Com filtros no endereço, a parte do topo que é só da página inteira (a primeira fila da Biblioteca) sai.
  if (desenhado && busca.length > 1) doc.querySelector('#root [data-so-sem-filtros]')?.remove();
  if (bloco) {
    try { if (desenhado) dados = JSON.parse(bloco.textContent); } catch { dados = null; }
    bloco.remove();
  }
  return pagina;
}

/** Mesmo antes de o React tomar conta da página: as medidas das fotografias que o HTML já mostrou. */
export function guardarMedidas(doc = document) {
  if (!desenhado) return;
  for (const foto of doc.querySelectorAll('#root img[fetchpriority="high"]')) {
    if (foto.naturalWidth && foto.naturalHeight) medidas.set(foto.getAttribute('src'), foto.naturalWidth / foto.naturalHeight);
  }
}

/** A proporção (largura a dividir por altura) de uma fotografia já vista no HTML, ou null. */
export const proporcaoJaVista = (endereco) => medidas.get(endereco) ?? null;

/** `true` enquanto se monta a primeira página, se o HTML já a trazia desenhada: as entradas não se animam. */
export const veioDoHtml = () => desenhado;

/** Os dados que vieram no HTML com este nome (os diapositivos do Início, um livro da Biblioteca), só para a primeira página. */
export const dadosDoHtml = (nome) => dados?.[nome] ?? null;

/** As configurações públicas de quando o site foi publicado, escritas no HTML: a primeira visita começa já com as cores e os textos da loja. */
export function definicoesDoHtml(doc = typeof document === 'undefined' ? null : document) {
  try { return JSON.parse(doc?.getElementById('definicoes-do-site')?.textContent || 'null'); } catch { return null; }
}

/** Depois de montar: as páginas seguintes abrem-se como sempre, com as suas animações. */
export function terminarArranque() {
  desenhado = false;
  dados = null;
}
