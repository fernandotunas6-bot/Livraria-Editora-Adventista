// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// A largura e a altura de uma imagem, lidas do início do ficheiro (WebP, PNG e JPEG), sem a descodificar. O pós-build usa-as para a
// caixa da capa ter já a forma certa no HTML da ficha de cada livro (seo-catalogo.mjs).

/** `{ largura, altura }`, ou null se não for um destes formatos (ou o ficheiro estiver cortado). */
export function medidasDaImagem(b) {
  if (!b || b.length < 30) return null;
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const tipo = b.toString('latin1', 12, 16);
    if (tipo === 'VP8 ') return { largura: b.readUInt16LE(26) & 0x3fff, altura: b.readUInt16LE(28) & 0x3fff };
    if (tipo === 'VP8L') { const n = b.readUInt32LE(21); return { largura: (n & 0x3fff) + 1, altura: ((n >> 14) & 0x3fff) + 1 }; }
    if (tipo === 'VP8X') return { largura: b.readUIntLE(24, 3) + 1, altura: b.readUIntLE(27, 3) + 1 };
    return null;
  }
  if (b.readUInt32BE(0) === 0x89504e47) return { largura: b.readUInt32BE(16), altura: b.readUInt32BE(20) };
  if (b.readUInt16BE(0) !== 0xffd8) return null;
  // JPEG: salta de marca em marca até à que traz as medidas (SOF).
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const marca = b[i + 1];
    if (marca === 0xff) { i += 1; continue; }
    if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) return { largura: b.readUInt16BE(i + 7), altura: b.readUInt16BE(i + 5) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}
