// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/** O que está escrito num PDF feito por packages/pdf (o texto vai em hexadecimal, em WinAnsi), uma linha por texto. */
export function textoDoPdf(conteudo) {
  const t = typeof conteudo === 'string' ? conteudo : Buffer.from(conteudo).toString('latin1');
  return [...t.matchAll(/<([0-9a-f]*)> Tj/g)]
    .map(([, h]) => new TextDecoder('windows-1252').decode(Buffer.from(h, 'hex')).replace(/\u00a0/g, ' ')).join('\n');
}
