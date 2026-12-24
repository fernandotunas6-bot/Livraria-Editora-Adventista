// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * A capa de um artigo sem fotografia (pedido do dono a 27/11: «colocar ícones em todos os livros»). A mesma do site
 * (app/web/src/lib/capaGerada.js), para os dois lados mostrarem o mesmo livro da mesma maneira. Em vez do rectângulo
 * cinzento com «No Image», uma capa desenhada como as de uma colecção: a cor do tema, o desenho do tipo de produto, o título
 * e o autor. É um SVG em data URL, por isso não depende da rede nem do Storage, e é sempre igual para o mesmo livro.
 */

// Por tema: a cor de cima, a de baixo e a dos pormenores. Todas escuras o bastante para o branco passar o contraste AA.
const TEMAS: [RegExp, [string, string, string]][] = [
  [/b[ií]blia|hin[aá]rio/, ['#6a2130', '#3a0f1a', '#ecc98a']], // vinho
  [/desbravador|aventureiro|jovem/, ['#22573c', '#0f2f20', '#ecc98a']], // floresta
  [/sa[uú]de|bem-estar|culin/, ['#12635f', '#083634', '#a9e2d3']], // turquesa
  [/fam[ií]lia|relacion|casament/, ['#8a3f27', '#4f1f10', '#f6cfae']], // terracota
  [/infantil|juvenil|crian/, ['#86510f', '#4c2c05', '#ffdf9e']], // mel
  [/f[eé] |doutrina|profecia|teolog/, ['#43356b', '#231a3d', '#d9cbf3']], // ameixa
  [/crist[aã]|devocion|espiritual|hist[oó]ria/, ['#33437f', '#1a2349', '#c0ccf7']], // anil
  [/material|igreja|ceia|papelaria|did[aá]c/, ['#12526f', '#072a3d', '#9bd6ea']], // petróleo, a cor da casa
];

// O desenho do tipo de produto, a traço, numa caixa de 64 (`product_type`, ou o tema quando ele não diz).
const LIVRO = 'M4 12c9-4 19-4 28 2c9-6 19-6 28-2v42c-9-4-19-4-28 2c-9-6-19-6-28-2zM32 14v42';
const DESENHOS: [RegExp, string][] = [
  [/b[ií]blia|hin[aá]rio/, 'M14 6h36a4 4 0 0 1 4 4v40H16a6 6 0 0 0-6 6V10a4 4 0 0 1 4-4zM10 56a4 4 0 0 0 4 4h40V50M32 15v24M24 23h16'],
  [/desbravador|aventureiro/, 'M32 12L6 56h52zM32 12V4M32 4l10 4l-10 4M32 32L20 56h24z'],
  [/vestu[aá]rio|uniforme/, 'M22 6L4 16l6 14l8-4v32h28V26l8 4l6-14L42 6c-2 8-18 8-20 0z'],
  [/m[uú]sica/, 'M22 48V12l32-6v36M22 48a8 7 0 1 1-16 0a8 7 0 1 1 16 0M54 42a8 7 0 1 1-16 0a8 7 0 1 1 16 0'],
  [/revista|papelaria|did[aá]tico|material/, 'M14 4h26l12 12v44H14zM40 4v12h12M22 28h22M22 38h22M22 48h14'],
];

/** Um número estável a partir de um texto (o mesmo género dá sempre a mesma cor). */
function resumo(texto: unknown): number {
  let h = 2166136261;
  for (const c of String(texto || '')) h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 16777619) >>> 0;
  return h;
}

const escapar = (t: unknown) => String(t || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/** O texto partido em linhas de até `largura` caracteres, sem cortar palavras (no máximo `max` linhas, com «…»). */
export function linhas(texto: unknown, largura = 16, max = 5): string[] {
  const palavras = String(texto || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const out: string[] = [];
  let actual = '';
  for (const p of palavras) {
    const tentativa = actual ? `${actual} ${p}` : p;
    if (tentativa.length <= largura || !actual) actual = tentativa;
    else {
      out.push(actual);
      actual = p;
    }
  }
  if (actual) out.push(actual);
  if (out.length > max) {
    const cortadas = out.slice(0, max);
    cortadas[max - 1] = `${cortadas[max - 1].slice(0, largura - 1)}…`;
    return cortadas;
  }
  return out.map((l) => (l.length > largura + 4 ? `${l.slice(0, largura + 3)}…` : l));
}

export type ProdutoCapa = { title?: string; titulo?: string; descricao?: string; author?: string; autor?: string; genre?: string; genero?: string; familia?: string; tipo?: string };

/** A capa desenhada de um produto (`title`, `author`, `genre`), em data URL SVG (300 × 450). */
export function capaGerada(produto: ProdutoCapa = {}): string {
  const titulo = produto.title || produto.titulo || produto.descricao || 'Livro';
  const autor = produto.author || produto.autor || '';
  const genero = String(produto.genre || produto.genero || produto.familia || '');
  const tipo = String(produto.tipo || '');
  const achar = <T,>(lista: [RegExp, T][], texto: string): T | undefined => lista.find(([re]) => re.test(texto.toLowerCase()))?.[1];
  const [cima, baixo, detalhe] = achar(TEMAS, `${genero} `) || achar(TEMAS, `${tipo} `) || TEMAS[resumo(genero || titulo) % TEMAS.length][1];
  const desenho = achar(DESENHOS, tipo === 'livro' ? '' : tipo) || (tipo ? null : achar(DESENHOS, genero)) || LIVRO;

  const ls = linhas(titulo, 12, 6);
  // a palavra mais comprida manda no tamanho da letra: nenhuma sai da capa
  const tamanho = Math.floor(Math.min(33 - Math.max(0, ls.length - 4) * 3, 400 / Math.max(...ls.map((l) => l.length), 1)));
  const passo = Math.round(tamanho * 1.18);
  const topo = 88 + tamanho;
  const texto = (l: string, y: number, extra: string) => `<text x="38" y="${y}" ${extra}>${escapar(l)}</text>`;
  const fim = topo + (ls.length - 1) * passo;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450" viewBox="0 0 300 450">`
    + `<defs><linearGradient id="g" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="${cima}"/><stop offset="1" stop-color="${baixo}"/></linearGradient></defs>`
    + '<rect width="300" height="450" fill="url(#g)"/>'
    // a lombada, à esquerda, e o desenho grande ao fundo
    + '<path d="M0 0h13v450H0z" fill="#000" fill-opacity=".18"/><path d="M13.5 0v450" stroke="#fff" stroke-opacity=".16"/>'
    + `<path d="${desenho}" transform="translate(172 296) scale(2.1)" fill="none" stroke="${detalhe}" stroke-opacity=".34" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<path d="M38 64h44" stroke="${detalhe}" stroke-width="4" stroke-linecap="round"/>`
    + `<g fill="#fff" font-family="Georgia, 'Source Serif 4', 'Noto Serif', serif" font-weight="700" font-size="${tamanho}">${ls.map((l, i) => texto(l, topo + i * passo, '')).join('')}</g>`
    + `<g font-family="Inter, system-ui, sans-serif" fill="${detalhe}">`
    + (autor ? texto(linhas(autor, 24, 1)[0], fim + 32, 'font-size="17"') : '')
    + `${texto('Livraria Adventista', 418, 'font-size="13" letter-spacing=".6"')}</g></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export default capaGerada;

/** O autor guardado nos dados do ramo de um artigo (`atributos`, em texto JSON ou já objecto). */
function autorDoArtigo(atributos: unknown): string {
  try {
    const a = typeof atributos === "string" ? JSON.parse(atributos) : atributos;
    return a && typeof a === "object" && typeof (a as Record<string, unknown>).autor === "string" ? String((a as Record<string, unknown>).autor) : "";
  } catch {
    return "";
  }
}

/** A capa de um artigo do KanGest sem fotografia: a descrição, o autor dos dados do ramo e a cor da família. Só produtos. */
export function capaDoArtigo(a: { descricao: string; tipo?: string; atributos?: unknown; familia_id?: number | null }): string | null {
  if (a.tipo === "S") return null;
  return capaGerada({ titulo: a.descricao, autor: autorDoArtigo(a.atributos), familia: String(a.familia_id ?? "") });
}
