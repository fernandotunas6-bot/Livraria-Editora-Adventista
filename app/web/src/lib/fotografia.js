// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * As fotografias tipo passe (os colportores, a 30/11): antes de carregar, corta-se ao meio na proporção 3:4 e
 * reduz-se a um JPEG de no máximo 900 px de altura. Uma fotografia do telemóvel tem 3 a 8 MB; assim fica com cerca de
 * 100 a 200 KB, carrega depressa nas lojas com Internet fraca e sai nítida no cartão (85,6 × 54 mm).
 *
 * As contas (o recorte e as medidas) são funções puras, com testes; o desenho usa o canvas do navegador.
 */

/** O maior ficheiro que se aceita (antes de reduzir). */
export const MAXIMO_BYTES = 15 * 1024 * 1024;

/** Recusa o que não é uma imagem, ou é grande de mais. Devolve a mensagem, ou '' quando serve. */
export function problemaDoFicheiro(ficheiro) {
  if (!ficheiro) return 'Escolha uma fotografia.';
  if (!/^image\//.test(ficheiro.type || '')) return 'Escolha uma fotografia (JPG, PNG ou HEIC).';
  if (ficheiro.size > MAXIMO_BYTES) return 'A fotografia é grande de mais (no máximo 15 MB).';
  return '';
}

/** O recorte ao meio de uma imagem `largura` × `altura` na `proporcao` (largura ÷ altura): { sx, sy, sw, sh }. */
export function recorteCentral(largura, altura, proporcao = 3 / 4) {
  const w = Math.max(1, Math.round(Number(largura) || 0));
  const h = Math.max(1, Math.round(Number(altura) || 0));
  if (w / h > proporcao) {
    // mais larga do que a moldura: corta-se dos lados
    const sw = Math.round(h * proporcao);
    return { sx: Math.round((w - sw) / 2), sy: 0, sw, sh: h };
  }
  // mais alta: corta-se em cima e em baixo, um pouco mais em baixo (o rosto costuma estar no terço de cima)
  const sh = Math.round(w / proporcao);
  return { sx: 0, sy: Math.round((h - sh) * 0.4), sw: w, sh };
}

/** As medidas finais do recorte `sw` × `sh`, sem passar de `maxAltura` e sem aumentar uma imagem pequena. */
export function medidasFinais(sw, sh, maxAltura = 900) {
  const escala = Math.min(1, maxAltura / Math.max(1, sh));
  return { w: Math.max(1, Math.round(sw * escala)), h: Math.max(1, Math.round(sh * escala)) };
}

/** As medidas de uma imagem reduzida sem cortar, com o lado maior até `maxLado` (sem aumentar uma pequena). */
export function medidasSemCortar(largura, altura, maxLado = 1600) {
  const w = Math.max(1, Math.round(Number(largura) || 0));
  const h = Math.max(1, Math.round(Number(altura) || 0));
  const escala = Math.min(1, maxLado / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * escala)), h: Math.max(1, Math.round(h * escala)) };
}

/** O nome do ficheiro no Storage: único, só com letras, algarismos e hífenes. */
export function nomeDaFotografia(agora = Date.now(), acaso = Math.random()) {
  return `foto-${Math.floor(agora).toString(36)}-${Math.floor(acaso * 1e6).toString(36)}.jpg`;
}

async function abrirImagem(ficheiro) {
  // createImageBitmap respeita a rotação EXIF das fotografias do telemóvel; os navegadores antigos vão pela <img>
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(ficheiro, { imageOrientation: 'from-image' });
    } catch {
      // HEIC num navegador que não o abre, ou um ficheiro estragado: tenta-se pela <img>
    }
  }
  const url = URL.createObjectURL(ficheiro);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Desenha a imagem num canvas (`sx…sh` do original para `w` × `h`) e devolve o JPEG. */
async function desenharJpeg(imagem, { sx, sy, sw, sh }, { w, h }, qualidade) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Este navegador não consegue preparar a imagem.');
  // fundo branco: uma PNG com transparência não fica preta no JPEG
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(imagem, sx, sy, sw, sh, 0, 0, w, h);
  if (typeof imagem.close === 'function') imagem.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', qualidade));
  if (!blob) throw new Error('Não foi possível preparar a imagem.');
  return blob;
}

async function abrirOuExplicar(ficheiro) {
  const problema = problemaDoFicheiro(ficheiro);
  if (problema) throw new Error(problema);
  try {
    return await abrirImagem(ficheiro);
  } catch {
    throw new Error('Não foi possível abrir esta imagem. Escolha outra, em JPG ou PNG.');
  }
}

/** Uma imagem reduzida sem cortar, em JPEG, com o lado maior até `maxLado`, e as medidas finais: { blob, largura, altura }. */
export async function reduzirImagemComMedidas(ficheiro, { maxLado = 1600, qualidade = 0.86 } = {}) {
  const imagem = await abrirOuExplicar(ficheiro);
  const largura = imagem.width || imagem.naturalWidth;
  const altura = imagem.height || imagem.naturalHeight;
  const medidas = medidasSemCortar(largura, altura, maxLado);
  const blob = await desenharJpeg(imagem, { sx: 0, sy: 0, sw: largura, sh: altura }, medidas, qualidade);
  return { blob, largura: medidas.w, altura: medidas.h };
}

/** Uma imagem reduzida sem cortar (as campanhas da publicidade), em JPEG, com o lado maior até `maxLado`. */
export async function reduzirImagem(ficheiro, opcoes = {}) {
  return (await reduzirImagemComMedidas(ficheiro, opcoes)).blob;
}

/**
 * A fotografia cortada em 3:4 e reduzida, em JPEG. Lança um erro em português quando o navegador não a consegue abrir
 * (por exemplo, uma HEIC no Chrome do Windows).
 */
export async function reduzirFotografia(ficheiro, { proporcao = 3 / 4, maxAltura = 900, qualidade = 0.86 } = {}) {
  const imagem = await abrirOuExplicar(ficheiro);
  const largura = imagem.width || imagem.naturalWidth;
  const altura = imagem.height || imagem.naturalHeight;
  const recorte = recorteCentral(largura, altura, proporcao);
  return desenharJpeg(imagem, recorte, medidasFinais(recorte.sw, recorte.sh, maxAltura), qualidade);
}
