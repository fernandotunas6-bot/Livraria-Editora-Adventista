// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Um PDF escrito à mão, sem pacotes: texto em Helvetica, linhas, rectângulos, imagens e ligações. Chega para um recibo
// ou uma factura e serve igual no site, no KanGest e na Edge Function (que tem uma cópia em supabase/functions/app/pdf;
// o pdf.test.mjs confirma que são iguais — ao mudar aqui: `cp packages/pdf/*.js supabase/functions/app/pdf/`).
//
// As medidas são em pontos (72 por polegada) e contam-se do canto de cima à esquerda, como num ecrã. As letras são as do
// próprio leitor de PDF (Helvetica, codificação WinAnsi: todos os acentos do português), por isso o ficheiro fica com
// poucos KB, que é o que interessa a quem o recebe com dados móveis.

import { bytesDoEndereco } from './base64.js';

export const A4 = { largura: 595.28, altura: 841.89 };
export const A5 = { largura: 419.53, altura: 595.28 };

// A largura de cada letra, do carácter 32 ao 255 (WinAnsi), em milésimos do tamanho.
const NORMAL = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833,
  722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556,
  556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334,
  260, 334, 584, 350, 556, 350, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 350, 611, 350, 350, 222,
  222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 350, 500, 667, 278, 333, 556, 556, 556, 556, 260, 556,
  333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834,
  611, 667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778,
  778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278,
  278, 278, 278, 556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500,
];
const NEGRITO = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833,
  722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611,
  556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389,
  280, 389, 584, 350, 556, 350, 278, 556, 500, 1000, 556, 556, 333, 1000, 667, 333, 1000, 350, 611, 350, 350, 278,
  278, 500, 500, 350, 556, 1000, 333, 1000, 556, 333, 944, 350, 500, 667, 278, 333, 556, 556, 556, 556, 280, 556,
  333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 611, 556, 278, 333, 333, 365, 556, 834, 834, 834,
  611, 722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778,
  778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278,
  278, 278, 278, 611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556,
];

/** Os caracteres que o WinAnsi põe entre 0x80 e 0x9F. */
const ESPECIAIS = {
  '€': 0x80, '‚': 0x82, ƒ: 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, ˆ: 0x88, '‰': 0x89, Š: 0x8a, '‹': 0x8b, Œ: 0x8c,
  Ž: 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, š: 0x9a,
  '›': 0x9b, œ: 0x9c, ž: 0x9e, Ÿ: 0x9f, '−': 0x96, '→': 0x3e, '★': 0x2a, '✓': 0x2d, '\u2011': 0x2d, '\u2010': 0x2d,
};
/** O que se vê mas não ocupa lugar: selectores de variação, junções e marcas de direcção (vêm agarrados aos emojis). */
const INVISIVEL = /[\u200b-\u200f\u202a-\u202e\u2060-\u206f\u20e3\ufe00-\ufe0f\ufeff]/;
const EMOJI = /[\u{1f000}-\u{1faff}\u{2600}-\u{27bf}\u{e0000}-\u{e007f}]/u;

/** O texto nos números do WinAnsi. O que a letra não tem perde o acento; o que nem assim existe fica «?». */
export function codificar(texto) {
  const r = [];
  for (const c of String(texto ?? '').normalize('NFC')) {
    const n = c.codePointAt(0);
    if (c in ESPECIAIS) r.push(ESPECIAIS[c]);
    else if (/\s/.test(c) || n < 32) r.push(n === 0xa0 ? 0xa0 : 32);
    else if ((n >= 32 && n < 127) || (n >= 0xa1 && n <= 0xff && n !== 0xad)) r.push(n);
    else if (INVISIVEL.test(c) || EMOJI.test(c) || n === 0xad || (n >= 0x7f && n < 0xa0)) continue;
    else {
      const simples = c.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
      r.push(...(simples && simples !== c && /^[\x20-\x7e]+$/.test(simples) ? [...simples].map((x) => x.charCodeAt(0)) : [63]));
    }
  }
  return r;
}

/** A largura do texto, em pontos. */
export function larguraDoTexto(texto, tamanho, negrito = false) {
  const tabela = negrito ? NEGRITO : NORMAL;
  return (codificar(texto).reduce((s, n) => s + (tabela[n - 32] || 0), 0) * tamanho) / 1000;
}

/** Parte o texto em linhas que cabem na largura: pelos espaços e, se uma palavra não couber sozinha, a meio dela. */
export function partirTexto(texto, largura, tamanho, negrito = false) {
  const cabe = (t) => larguraDoTexto(t, tamanho, negrito) <= largura + 0.01;
  const linhas = [];
  for (const paragrafo of String(texto ?? '').split(/\r?\n/)) {
    let linha = '';
    for (let palavra of paragrafo.split(/[ \t]+/).filter(Boolean)) {
      if (linha && cabe(`${linha} ${palavra}`)) { linha = `${linha} ${palavra}`; continue; }
      if (linha) linhas.push(linha);
      while (palavra.length > 1 && !cabe(palavra)) {
        let n = palavra.length - 1;
        while (n > 1 && !cabe(palavra.slice(0, n))) n -= 1;
        linhas.push(palavra.slice(0, n));
        palavra = palavra.slice(n);
      }
      linha = palavra;
    }
    linhas.push(linha);
  }
  return linhas;
}

const num = (v) => String(Math.round(Number(v) * 100) / 100);
/** «#013766» ou «#123» em três números de 0 a 1. */
function rgb(cor) {
  const h = String(cor || '#000').replace('#', '');
  const c = h.length === 3 ? [...h].map((x) => x + x).join('') : h;
  return [0, 2, 4].map((i) => num((parseInt(c.slice(i, i + 2), 16) || 0) / 255)).join(' ');
}
const hex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
/** Texto dos dados do ficheiro (título, autor) e das ligações: UTF-16, que leva qualquer letra. */
const textoDosDados = (t) => {
  const r = [0xfe, 0xff];
  for (let i = 0; i < t.length; i += 1) r.push(t.charCodeAt(i) >> 8, t.charCodeAt(i) & 255);
  return `<${hex(r)}>`;
};
const latin1 = (texto) => Uint8Array.from(texto, (c) => c.charCodeAt(0) & 255);

/** O desenho de um caminho SVG com M, L, C e Z absolutos, em operações do PDF. */
function caminhoEmPdf(desenho) {
  let r = '';
  for (const [, letra, resto] of String(desenho).matchAll(/([MLCZ])([^MLCZ]*)/g)) {
    const n = (resto.match(/-?\d*\.?\d+/g) || []).map(num);
    if (letra === 'Z') { r += 'h '; continue; }
    const passo = letra === 'C' ? 6 : 2;
    const op = { M: 'm', L: 'l', C: 'c' }[letra];
    for (let i = 0; i + passo <= n.length; i += passo) r += `${n.slice(i, i + passo).join(' ')} ${op} `;
  }
  return r;
}

/**
 * Um documento novo. `formato`: A4 ou A5. `data`: a do ficheiro (por omissão, agora). `escala`: desenha-se num papel maior
 * que sai reduzido (0,7 numa A5 dá as medidas de uma A4); `formato` devolve o papel em que se desenha.
 * Desenha-se na página aberta (`pagina`); `novaPagina()` abre outra; `irParaPagina(i)` volta a uma (rodapés com «1 de 3»);
 * `bytes()` devolve o ficheiro.
 */
export function criarPdf({ formato: papel = A4, titulo = '', autor = '', data = new Date(), escala = 1 } = {}) {
  const formato = { largura: papel.largura / escala, altura: papel.altura / escala };
  const paginas = [];
  const imagens = [];
  let pagina = null;
  const Y = (y) => num(formato.altura - y);
  const por = (...ops) => pagina.ops.push(ops.join(' '));
  const doc = {
    formato,
    get paginas() { return paginas.length; },
    novaPagina() { pagina = { ops: [], ligacoes: [], imagens: new Set() }; paginas.push(pagina); return doc; },
    irParaPagina(i) { pagina = paginas[i]; return doc; },

    /** Para medir antes de desenhar, sem importar mais nada. */
    largura: larguraDoTexto,
    partir: partirTexto,

    /** Uma linha de texto com a base em `y`. `alinhar`: esquerda, direita (acaba em x) ou centro (à volta de x). */
    texto(x, y, texto, { tamanho = 10, negrito = false, cor = '#1a1a1a', alinhar = 'esquerda' } = {}) {
      const l = larguraDoTexto(texto, tamanho, negrito);
      const inicio = alinhar === 'direita' ? x - l : alinhar === 'centro' ? x - l / 2 : x;
      por('BT', rgb(cor), 'rg', negrito ? '/F2' : '/F1', num(tamanho), 'Tf', num(inicio), Y(y), 'Td', `<${hex(codificar(texto))}>`, 'Tj ET');
      return l;
    },
    linha(x1, y1, x2, y2, { cor = '#d1d5db', espessura = 0.6, tracejado = null } = {}) {
      por('q', rgb(cor), 'RG', num(espessura), 'w', tracejado ? `[${tracejado.map(num).join(' ')}] 0 d` : '', num(x1), Y(y1), 'm', num(x2), Y(y2), 'l S Q');
    },
    /** `y` é o lado de cima. `cor`: o fundo; `contorno`: a linha à volta; `raio`: os cantos. */
    rectangulo(x, y, l, a, { cor = null, contorno = null, espessura = 0.6, raio = 0 } = {}) {
      const r = Math.min(raio, l / 2, a / 2);
      const k = r * 0.5523;
      const forma = !r ? `${num(x)} ${Y(y + a)} ${num(l)} ${num(a)} re`
        : [
          num(x + r), Y(y), 'm', num(x + l - r), Y(y), 'l', num(x + l - r + k), Y(y), num(x + l), Y(y + r - k), num(x + l), Y(y + r), 'c',
          num(x + l), Y(y + a - r), 'l', num(x + l), Y(y + a - r + k), num(x + l - r + k), Y(y + a), num(x + l - r), Y(y + a), 'c',
          num(x + r), Y(y + a), 'l', num(x + r - k), Y(y + a), num(x), Y(y + a - r + k), num(x), Y(y + a - r), 'c',
          num(x), Y(y + r), 'l', num(x), Y(y + r - k), num(x + r - k), Y(y), num(x + r), Y(y), 'c h',
        ].join(' ');
      por('q', cor ? `${rgb(cor)} rg` : '', contorno ? `${rgb(contorno)} RG ${num(espessura)} w` : '', forma, cor && contorno ? 'B' : cor ? 'f' : 'S', 'Q');
    },
    /** Um desenho SVG (só M, L, C e Z) com o canto de cima em x, y. */
    caminho(desenho, x, y, escala, cor = '#000') {
      por('q', escala.toFixed(5), '0 0', (-escala).toFixed(5), num(x), Y(y), 'cm', rgb(cor), 'rg', caminhoEmPdf(desenho), 'f Q');
    },
    /** Uma imagem lida por `lerImagem`. */
    imagem(img, x, y, l, a) {
      let i = imagens.indexOf(img);
      if (i < 0) { imagens.push(img); i = imagens.length - 1; }
      pagina.imagens.add(i);
      por('q', num(l), '0 0', num(a), num(x), Y(y + a), 'cm', `/Im${i} Do Q`);
    },
    /** Uma zona em que se toca para abrir um endereço. */
    ligacao(x, y, l, a, url) {
      if (/^https?:\/\//i.test(url || '')) pagina.ligacoes.push({ caixa: [x, formato.altura - y - a, x + l, formato.altura - y].map((v) => num(v * escala)), url: new URL(url).href });
    },

    bytes() {
      const objectos = [];
      const novo = (corpo) => { objectos.push(corpo); return objectos.length; };
      const comConteudo = (dic, conteudo) => [`<< ${dic} /Length ${conteudo.length} >>\nstream\n`, conteudo, '\nendstream'];
      const catalogo = novo('');
      const lista = novo('');
      const fonte = (nome) => novo(`<< /Type /Font /Subtype /Type1 /BaseFont /${nome} /Encoding /WinAnsiEncoding >>`);
      const f1 = fonte('Helvetica');
      const f2 = fonte('Helvetica-Bold');
      const ims = imagens.map((im) => {
        const base = `/Type /XObject /Subtype /Image /Width ${im.largura} /Height ${im.altura} /BitsPerComponent 8`;
        const mascara = im.alfa ? novo(comConteudo(`${base} /ColorSpace /DeviceGray /Filter /FlateDecode`, im.alfa)) : 0;
        return novo(comConteudo(`${base} /ColorSpace /${im.cinza ? 'DeviceGray' : 'DeviceRGB'} /Filter /${im.filtro}${mascara ? ` /SMask ${mascara} 0 R` : ''}`, im.dados));
      });
      const ids = paginas.map((p) => {
        const conteudo = novo(comConteudo('', latin1(`${escala === 1 ? '' : `${escala.toFixed(5)} 0 0 ${escala.toFixed(5)} 0 0 cm\n`}${p.ops.join('\n')}`)));
        const notas = p.ligacoes.map((g) => novo(`<< /Type /Annot /Subtype /Link /Rect [${g.caixa.join(' ')}] /Border [0 0 0] /A << /S /URI /URI (${g.url.replace(/[\\()]/g, '\\$&')}) >> >>`));
        const xo = p.imagens.size ? ` /XObject << ${[...p.imagens].map((i) => `/Im${i} ${ims[i]} 0 R`).join(' ')} >>` : '';
        return novo(`<< /Type /Page /Parent ${lista} 0 R /MediaBox [0 0 ${num(papel.largura)} ${num(papel.altura)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >>${xo} >> /Contents ${conteudo} 0 R${notas.length ? ` /Annots [${notas.map((n) => `${n} 0 R`).join(' ')}]` : ''} >>`);
      });
      const quando = data.toISOString().replace(/[-:T]/g, '').slice(0, 14);
      const dados = novo(`<< /Title ${textoDosDados(titulo)} /Author ${textoDosDados(autor)} /Producer ${textoDosDados('Livraria Adventista')} /CreationDate (D:${quando}Z) >>`);
      objectos[catalogo - 1] = `<< /Type /Catalog /Pages ${lista} 0 R /Lang (pt-PT) /ViewerPreferences << /DisplayDocTitle true >> >>`;
      objectos[lista - 1] = `<< /Type /Pages /Kids [${ids.map((i) => `${i} 0 R`).join(' ')}] /Count ${ids.length} >>`;

      const partes = [];
      let tamanho = 0;
      const juntar = (p) => { const b = typeof p === 'string' ? latin1(p) : p; partes.push(b); tamanho += b.length; };
      juntar('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
      const onde = objectos.map((corpo, i) => {
        const inicio = tamanho;
        juntar(`${i + 1} 0 obj\n`);
        for (const p of Array.isArray(corpo) ? corpo : [corpo]) juntar(p);
        juntar('\nendobj\n');
        return inicio;
      });
      const tabela = tamanho;
      juntar(`xref\n0 ${objectos.length + 1}\n0000000000 65535 f \n${onde.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
      juntar(`trailer\n<< /Size ${objectos.length + 1} /Root ${catalogo} 0 R /Info ${dados} 0 R >>\nstartxref\n${tabela}\n%%EOF\n`);
      return juntos(partes);
    },
  };
  return doc.novaPagina();
}

// --- Imagens -----------------------------------------------------------------------------------------------------------

function juntos(partes) {
  const r = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of partes) { r.set(p, i); i += p.length; }
  return r;
}
async function passarPor(bytes, fluxo) {
  const saida = new Response(new Response(bytes).body.pipeThrough(fluxo));
  return new Uint8Array(await saida.arrayBuffer());
}

/** As linhas de um PNG sem os filtros com que vêm (RFC 2083, §6). */
function semFiltros(cru, largura, altura, canais) {
  const passo = largura * canais;
  const r = new Uint8Array(passo * altura);
  for (let y = 0; y < altura; y += 1) {
    const filtro = cru[y * (passo + 1)];
    for (let x = 0; x < passo; x += 1) {
      const v = cru[y * (passo + 1) + 1 + x];
      const a = x >= canais ? r[y * passo + x - canais] : 0;
      const b = y ? r[(y - 1) * passo + x] : 0;
      const c = y && x >= canais ? r[(y - 1) * passo + x - canais] : 0;
      let soma = 0;
      if (filtro === 1) soma = a;
      else if (filtro === 2) soma = b;
      else if (filtro === 3) soma = (a + b) >> 1;
      else if (filtro === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
        soma = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      r[y * passo + x] = (v + soma) & 255;
    }
  }
  return r;
}

async function lerPng(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let largura = 0; let altura = 0; let tipo = 0;
  let paleta = null; let transparencia = null;
  const pedacos = [];
  for (let i = 8; i + 8 <= b.length;) {
    const n = v.getUint32(i);
    const nome = String.fromCharCode(...b.subarray(i + 4, i + 8));
    const corpo = b.subarray(i + 8, i + 8 + n);
    if (nome === 'IHDR') {
      largura = v.getUint32(i + 8); altura = v.getUint32(i + 12); tipo = b[i + 17];
      if (b[i + 16] !== 8 || b[i + 20] !== 0) return null; // só 8 bits por cor e sem entrelaçar
    } else if (nome === 'PLTE') paleta = corpo;
    else if (nome === 'tRNS') transparencia = corpo;
    else if (nome === 'IDAT') pedacos.push(corpo);
    else if (nome === 'IEND') break;
    i += 12 + n;
  }
  const canais = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[tipo];
  if (!canais || !largura || !altura || largura * altura > 25e6 || (tipo === 3 && !paleta)) return null;
  const pontos = semFiltros(await passarPor(juntos(pedacos), new DecompressionStream('deflate')), largura, altura, canais);
  const total = largura * altura;
  const cinza = tipo === 0 || tipo === 4;
  const cor = new Uint8Array(total * (cinza ? 1 : 3));
  const comAlfa = tipo === 4 || tipo === 6 || (tipo === 3 && transparencia);
  const alfa = comAlfa ? new Uint8Array(total).fill(255) : null;
  for (let i = 0; i < total; i += 1) {
    if (tipo === 3) {
      const p = pontos[i];
      cor.set(paleta.subarray(p * 3, p * 3 + 3), i * 3);
      if (alfa && p < transparencia.length) alfa[i] = transparencia[p];
    } else if (cinza) {
      cor[i] = pontos[i * canais];
      if (alfa) alfa[i] = pontos[i * canais + 1];
    } else {
      cor.set(pontos.subarray(i * canais, i * canais + 3), i * 3);
      if (alfa) alfa[i] = pontos[i * canais + 3];
    }
  }
  const apertar = (x) => passarPor(x, new CompressionStream('deflate'));
  return { largura, altura, cinza, filtro: 'FlateDecode', dados: await apertar(cor), alfa: alfa ? await apertar(alfa) : null };
}

function lerJpeg(b) {
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const marca = b[i + 1];
    if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) {
      const canais = b[i + 9];
      if (canais !== 1 && canais !== 3) return null;
      return { altura: (b[i + 5] << 8) | b[i + 6], largura: (b[i + 7] << 8) | b[i + 8], cinza: canais === 1, filtro: 'DCTDecode', dados: b, alfa: null };
    }
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  return null;
}

/**
 * Prepara uma imagem PNG ou JPEG (bytes, ou um `data:` em base64) para `doc.imagem`. Devolve null se não a souber ler: um
 * recibo sai sem o logótipo ou sem a assinatura desenhada, nunca deixa de sair.
 */
export async function lerImagem(origem) {
  try {
    const b = origem instanceof Uint8Array ? origem : bytesDoEndereco(origem);
    if (!b || b.length < 32) return null;
    if (b[0] === 0x89 && b[1] === 0x50) return await lerPng(b);
    if (b[0] === 0xff && b[1] === 0xd8) return lerJpeg(b);
    return null;
  } catch {
    return null;
  }
}
