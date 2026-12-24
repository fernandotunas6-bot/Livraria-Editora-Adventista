// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Os tipos de letra do sistema, num sítio só.
 *
 * O site usa dois, servidos pela própria loja (@fontsource-variable, importados em main.jsx):
 *   - Inter: o texto, os números, os botões e as tabelas;
 *   - Source Serif 4: os títulos. Uma serifa sóbria, de pouco contraste, que acompanha o texto
 *     sem chamar a atenção (a anterior, mais decorativa, está proibida em fontes.test.js).
 * Mais nenhum. As mesmas pilhas estão em index.css (@theme: --font-sans e --font-serif, que dão as
 * classes font-sans e font-serif do Tailwind) e em painel-vendas/painel.css (--font e --serif).
 *
 * Fora das páginas (canvas dos vídeos e das imagens) a fonte não vem sozinha: o canvas desenha com a de recurso se a
 * Inter ainda não carregou. Para isso há carregarFontes(). Os PDF usam a Helvetica do leitor (packages/pdf/pdf.js).
 */

/** Os nomes das famílias nas @font-face do @fontsource-variable. */
export const FAMILIA_TEXTO = 'Inter Variable';
export const FAMILIA_TITULOS = 'Source Serif 4 Variable';

export const FONTE_TEXTO = `'${FAMILIA_TEXTO}', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;
export const FONTE_TITULOS = `'${FAMILIA_TITULOS}', 'Source Serif 4', Georgia, serif`;

/** A propriedade `font` do canvas, com as fontes do sistema. `titulo` usa a dos títulos. */
export const fonteCanvas = (peso, px, { titulo = false } = {}) => `${peso} ${px}px ${titulo ? FONTE_TITULOS : FONTE_TEXTO}`;

const PESOS_TEXTO = [400, 500, 600, 700, 800];
const PESOS_TITULOS = [600, 700];

/**
 * Espera que as fontes do sistema estejam prontas (para o canvas). Nunca falha nem fica à espera
 * mais de `limite` ms: sem elas o desenho sai com a fonte de recurso, mas sai.
 */
export async function carregarFontes(limite = 2500) {
  if (typeof document === 'undefined' || !document.fonts || typeof document.fonts.load !== 'function') return false;
  const pedidos = [
    ...PESOS_TEXTO.map((p) => document.fonts.load(`${p} 16px '${FAMILIA_TEXTO}'`)),
    ...PESOS_TITULOS.map((p) => document.fonts.load(`${p} 16px '${FAMILIA_TITULOS}'`)),
  ];
  const tempo = new Promise((ok) => { setTimeout(() => ok(false), limite); });
  try {
    return await Promise.race([Promise.all(pedidos).then(() => true), tempo]);
  } catch {
    return false;
  }
}
