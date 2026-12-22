// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';

/**
 * O ícone oficial de ficheiro PDF, da Adobe (pedido do dono a 22/12). As condições da Adobe: só no próprio site, para assinalar
 * um PDF, sem lhe mudar as cores, a forma ou os elementos, e sozinho, com espaço à volta. Por isso é a imagem tal e qual, sobre
 * branco, e não vai nos emails. O ficheiro veio do Wikimedia Commons (PDF_file_icon.svg, de Adobe Systems).
 */
export default function IconePdf({ className = 'h-8' }) {
  return <img src="/images/icones/pdf.svg" alt="" width="26" height="32" decoding="async" data-icone-pdf className={`w-auto object-contain ${className}`} />;
}
