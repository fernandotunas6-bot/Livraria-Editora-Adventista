// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { Suspense, lazy, useState } from 'react';

const QuickViewConteudo = lazy(() => import('@/components/QuickViewConteudo.jsx'));

/**
 * A pré-visualização de um livro. O conteúdo (a janela e a limpeza do HTML da sinopse, 15 KB) só se carrega quando alguém a
 * abre pela primeira vez: os cartões de livro estão em quase todas as páginas, e traziam-no sempre.
 */
export default function QuickViewModal(props) {
  const [usado, setUsado] = useState(!!props.open);
  if (props.open && !usado) setUsado(true);
  if (!usado) return null;
  return <Suspense fallback={null}><QuickViewConteudo {...props} /></Suspense>;
}
