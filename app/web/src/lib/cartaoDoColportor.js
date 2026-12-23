// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O cartão do colportor com as suas imagens: o logótipo da livraria e a fotografia, cortada à medida do lugar dela.

import { cardVerifyLink } from '@/lib/colporteurApi';
import { FOTO_DO_CARTAO, cartaoPapel } from '@/lib/colporteurPrint';
import { lerImagem } from '../../../../packages/pdf/pdf.js';

/** Uma imagem da Internet ou do site, em JPEG, a encher `largura` × `altura` (como `object-fit: cover`). Null se não abrir. */
async function imagemCortada(url, largura, altura) {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous'; // sem isto o navegador não deixa ler os pontos de uma imagem de outro endereço
    img.src = url;
    await img.decode();
    const tela = document.createElement('canvas');
    tela.width = largura;
    tela.height = altura;
    const k = Math.max(largura / img.naturalWidth, altura / img.naturalHeight);
    const ctx = tela.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, largura, altura);
    ctx.drawImage(img, (largura - img.naturalWidth * k) / 2, (altura - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
    return await lerImagem(tela.toDataURL('image/jpeg', 0.9));
  } catch {
    return null;
  }
}

async function logotipo() {
  try {
    const r = await fetch('/logo.png');
    return r.ok ? await lerImagem(new Uint8Array(await r.arrayBuffer())) : null;
  } catch {
    return null;
  }
}

/** O papel do cartão, pronto a abrir (hooks/usePapel.js). Sem a fotografia, ou se ela não abrir, fica o lugar para a colar. */
export async function cartaoComImagens(card) {
  const px = 24; // por milímetro: 600 pontos por polegada, para sair nítido na impressora
  const [logo, foto] = await Promise.all([logotipo(), card.photo ? imagemCortada(card.photo, FOTO_DO_CARTAO.largura * px, FOTO_DO_CARTAO.altura * px) : null]);
  return cartaoPapel(card, { verifyUrl: cardVerifyLink(card), logo, foto });
}
