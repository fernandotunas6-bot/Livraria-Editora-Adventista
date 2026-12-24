// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { capaGerada } from '@/lib/capaGerada';

/**
 * A capa de um produto: a fotografia (`src`) ou, quando não há ou já não existe no servidor (um endereço guardado há meses no
 * carrinho ou na lista de desejos), a desenhada. `produto`: `title`, `author`, `genre` (ou `type.value`) e `product_type`.
 */
export default function Capa({ src, produto, alt = '', ...props }) {
  return (
    <img
      src={src || capaGerada(produto)} alt={alt} loading="lazy" decoding="async"
      onError={(e) => { if (!e.currentTarget.src.startsWith('data:')) e.currentTarget.src = capaGerada(produto); }}
      {...props}
    />
  );
}
