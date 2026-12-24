// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * O leitor da Biblioteca: as contas do modo «Texto» (juntar as linhas de um PDF em parágrafos), a pesquisa dentro do livro,
 * a transferência com progresso e as cópias para ler sem internet. O desenho está em components/leitor.
 */

// ── De um PDF para parágrafos ────────────────────────────────────────────────────

const mediana = (l) => { const o = [...l].sort((a, b) => a - b); return o.length ? o[Math.floor(o.length / 2)] : 0; };
/** O valor mais comum, arredondado: a margem esquerda do texto, o tamanho da letra. */
function maisComum(l, passo = 1) {
  const c = new Map();
  for (const v of l) { const k = Math.round(v / passo) * passo; c.set(k, (c.get(k) || 0) + 1); }
  return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
}

/**
 * As linhas de uma página, de cima para baixo. `items` é o `getTextContent().items` do PDF.js; `largura` e `altura`, as da
 * página em pontos. Fora: cabeçalhos correntes, números de página e as referências da edição impressa na margem («[10]»).
 */
export function linhasDaPagina(items, { largura, altura }) {
  const bocados = [];
  for (const i of items || []) {
    if (!i?.str || !i.transform) continue;
    const h = i.height || Math.hypot(i.transform[2], i.transform[3]) || 10;
    // Texto rodado (marcas de água, legendas ao alto) não é leitura.
    if (Math.abs(i.transform[1]) > 0.1 * Math.abs(i.transform[0] || 1)) continue;
    bocados.push({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width || 0, h });
  }
  const linhas = [];
  for (const b of bocados) {
    if (!b.s.trim()) { const u = linhas[linhas.length - 1]; if (u && Math.abs(u.y - b.y) < 3) u.espaco = true; continue; }
    const l = linhas.find((x) => Math.abs(x.y - b.y) < Math.min(x.h, b.h) * 0.45 && Math.abs(b.x - x.fim) < 60);
    if (l) { l.b.push(b); l.fim = Math.max(l.fim, b.x + b.w); l.x = Math.min(l.x, b.x); l.h = Math.max(l.h, b.h); } else linhas.push({ y: b.y, x: b.x, fim: b.x + b.w, h: b.h, b: [b] });
  }
  const prontas = linhas.map((l) => {
    let t = '';
    let fim = null;
    for (const b of l.b.sort((a, c) => a.x - c.x)) {
      if (fim !== null && b.x - fim > b.h * 0.14 && !/\s$/.test(t) && !/^\s/.test(b.s)) t += ' ';
      t += b.s;
      fim = b.x + b.w;
    }
    // Os pontinhos de um índice («Capítulo 1 . . . . 10») passam a um só sinal.
    const pontinhos = /(?:\s?\.){5,}/.test(t);
    return { x: l.x, fim: l.fim, y: l.y, h: l.h, pontinhos, t: t.replace(/(?:\s?\.){5,}/g, ' · ').replace(/\s+/g, ' ').trim() };
  }).filter((l) => l.t);
  const corpo = maisComum(prontas.map((l) => l.x), 2);
  return prontas.filter((l) => {
    const numero = /^[[(]?\s*(\d{1,4}|[ivxlc]{1,7})\s*[\])]?$/i.test(l.t);
    if (numero && (l.y > altura * 0.9 || l.y < altura * 0.1 || l.x < corpo - 14 || l.x > largura * 0.82)) return false;
    // Cabeçalho corrente: uma linha curta lá em cima, com o título e o número da página.
    if (l.y > altura * 0.915 && l.t.length < 90) return false;
    if (l.y < altura * 0.06 && l.t.length < 90) return false;
    return true;
  }).sort((a, b) => (Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x));
}

/** Os pronomes que se escrevem com hífen: «entregai-/vos» não perde o hífen ao juntar a linha. */
const ENCLITICOS = /^(me|te|se|nos|vos|lhes?|l?[oa]s?|n[oa]s?|mo|to|ia|iam|ei|emos|á|ão)\b/i;
export function juntarLinhas(a, b) {
  if (/[\p{L}]-$/u.test(a) && /^\p{Ll}/u.test(b)) return ENCLITICOS.test(b) ? a + b : a.slice(0, -1) + b;
  if (/[\u00ad]$/.test(a)) return a.slice(0, -1) + b;
  return `${a} ${b}`;
}

/**
 * Os parágrafos de uma página: `[{ tipo: 'titulo'|'texto'|'citacao'|'centrado', texto, continua }]`. `continua`: o parágrafo começou na
 * página anterior (não leva espaço nem recuo).
 */
export function paragrafosDaPagina(items, medidas) {
  const linhas = linhasDaPagina(items, medidas);
  if (!linhas.length) return [];
  const letra = maisComum(linhas.flatMap((l) => Array(Math.max(Math.round(l.t.length / 20), 1)).fill(l.h)), 0.5);
  const esquerda = maisComum(linhas.filter((l) => Math.abs(l.h - letra) < 1.5).map((l) => l.x), 2);
  const saltos = linhas.slice(1).map((l, i) => linhas[i].y - l.y).filter((d) => d > 0 && d < letra * 3);
  const entrelinha = mediana(saltos) || letra * 1.4;
  const saida = [];
  let ultima = null;
  for (const l of linhas) {
    // Um título é maior do que o corpo e não enche a linha; num PDF digitalizado a altura das letras oscila.
    const titulo = l.t.length < 160 && (l.h > letra * 1.4 || (l.h > letra * 1.14 && l.fim < medidas.largura * 0.84 && /^[\p{Lu}\d«“"]/u.test(l.t)));
    const recuo = l.x - esquerda;
    const citacao = !titulo && recuo > letra * 3.2 && (l.fim < medidas.largura * 0.86);
    // Uma linha curta a meio da página («Resumo», o ano da edição) não é uma citação.
    const centrado = citacao && l.fim - l.x < medidas.largura * 0.45 && Math.abs((l.x + l.fim) / 2 - medidas.largura / 2) < medidas.largura * 0.02;
    const tipo = titulo ? 'titulo' : centrado ? 'centrado' : citacao ? 'citacao' : 'texto';
    const salto = ultima ? ultima.y - l.y : 0;
    const atual = saida[saida.length - 1];
    const novo = !atual || atual.tipo !== tipo || ultima.pontinhos || salto > entrelinha * (tipo === 'titulo' ? 2.1 : 1.55) || salto < 0
      || (tipo === 'texto' && recuo > letra * 0.7 && Math.abs(ultima.x - l.x) > letra * 0.7);
    if (novo) saida.push({ tipo, texto: l.t, continua: !atual && tipo === 'texto' && recuo < letra * 0.7 && /^[\p{Ll},;:)»”]/u.test(l.t) });
    else atual.texto = juntarLinhas(atual.texto, l.t);
    ultima = l;
  }
  return saida.filter((p) => p.texto.length > 1);
}

/** Um PDF digitalizado sem camada de texto não dá para o modo «Texto»: vê-se pelas primeiras páginas. */
export const temTexto = (amostras) => amostras.length > 0 && amostras.filter((n) => n > 200).length >= Math.ceil(amostras.length * 0.4);

// ── Procurar no livro ─────────────────────────────────────────────────────────────

export const semAcentos = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Onde aparece a frase numa página: `[{ antes, achado, depois }]`, até `max`. */
export function procurarNaPagina(texto, frase, max = 5) {
  const alvo = semAcentos(frase).trim();
  if (alvo.length < 2) return [];
  // Sem acentos, mas com a mesma posição: compara-se letra a letra.
  const letras = [...String(texto || '')];
  const liso = letras.map((c) => semAcentos(c)[0] || ' ').join('');
  const r = [];
  for (let i = liso.indexOf(alvo); i >= 0 && r.length < max; i = liso.indexOf(alvo, i + alvo.length)) {
    r.push({ antes: letras.slice(Math.max(0, i - 45), i).join('').trimStart(), achado: letras.slice(i, i + alvo.length).join(''), depois: letras.slice(i + alvo.length, i + alvo.length + 60).join('').trimEnd() });
  }
  return r;
}

// ── Buscar o ficheiro ─────────────────────────────────────────────────────────────

export const MAX_BYTES = 90 * 1024 * 1024;
/** Recebe o PDF com progresso (`onProgresso(recebidos, total)`). */
export async function buscarPdf(url, { onProgresso, sinal } = {}) {
  const res = await fetch(url, { signal: sinal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error(`A fonte respondeu ${res.status}.`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (total > MAX_BYTES) throw new Error('Este PDF é grande de mais para abrir aqui.');
  if (!res.body?.getReader) return new Uint8Array(await res.arrayBuffer());
  const leitor = res.body.getReader();
  const partes = [];
  let n = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    partes.push(value);
    n += value.length;
    if (n > MAX_BYTES) { leitor.cancel(); throw new Error('Este PDF é grande de mais para abrir aqui.'); }
    onProgresso?.(n, total);
  }
  const tudo = new Uint8Array(n);
  let p = 0;
  for (const x of partes) { tudo.set(x, p); p += x.length; }
  if (String.fromCharCode(...tudo.slice(0, 5)) !== '%PDF-' && !new TextDecoder('latin1').decode(tudo.slice(0, 1024)).includes('%PDF-')) throw new Error('A fonte não devolveu o livro.');
  return tudo;
}

// Os livros gratuitos abertos há pouco ficam neste aparelho e lêem-se sem internet. Os comprados não: o acesso confirma-se
// sempre no servidor. Mesmo nome na lista do public/sw.js (que apaga as caches que não conhece).
export const CACHE_DOS_LIVROS = 'livraria-livros-v1';
const MAX_GUARDADOS = 12;
const enderecoLocal = (chave) => `/__livros/${encodeURIComponent(chave)}.pdf`;
export async function livroGuardado(chave) {
  try {
    const c = await caches.open(CACHE_DOS_LIVROS);
    const r = await c.match(enderecoLocal(chave));
    return r ? new Uint8Array(await r.arrayBuffer()) : null;
  } catch { return null; }
}
export async function guardarLivro(chave, bytes) {
  try {
    const c = await caches.open(CACHE_DOS_LIVROS);
    // Um `put` novo passa para o fim da lista: o primeiro é o que se abriu há mais tempo.
    await c.delete(enderecoLocal(chave));
    const antigos = await c.keys();
    for (const k of antigos.slice(0, Math.max(0, antigos.length - MAX_GUARDADOS + 1))) await c.delete(k);
    await c.put(enderecoLocal(chave), new Response(bytes, { headers: { 'Content-Type': 'application/pdf' } }));
  } catch { /* sem espaço: lê-se na mesma */ }
}

// ── Preferências ──────────────────────────────────────────────────────────────────

const CHAVE_PREFS = 'livraria:leitor';
export const TEMAS = [{ id: 'claro', nome: 'Claro' }, { id: 'sepia', nome: 'Sépia' }, { id: 'escuro', nome: 'Escuro' }];
export const PREFS_INICIAIS = { tema: 'claro', letra: 19, modo: '', zoom: 1 };
export function lerPreferencias() {
  try {
    const p = JSON.parse(localStorage.getItem(CHAVE_PREFS) || '{}');
    return {
      tema: TEMAS.some((t) => t.id === p.tema) ? p.tema : 'claro', letra: Math.min(30, Math.max(14, Number(p.letra) || 19)),
      modo: ['texto', 'pagina'].includes(p.modo) ? p.modo : '', zoom: Math.min(3, Math.max(0.6, Number(p.zoom) || 1)),
    };
  } catch { return { ...PREFS_INICIAIS }; }
}
export function guardarPreferencias(p) { try { localStorage.setItem(CHAVE_PREFS, JSON.stringify(p)); } catch { /* sem armazenamento */ } }
