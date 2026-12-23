// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Numa fila que desliza de lado, põe o item aberto (`aria-current="page"`) a meio. O `scrollIntoView` com `nearest` parava
 * com ele encostado à borda, meio cortado, e o que vem a seguir não se via; além disso, podia mexer na própria página.
 */
export function centrarNaFila(fila) {
  const item = fila?.querySelector?.('[aria-current="page"]');
  if (!item || !fila.scrollTo || fila.scrollWidth <= fila.clientWidth) return;
  const f = fila.getBoundingClientRect();
  const i = item.getBoundingClientRect();
  fila.scrollTo({ left: fila.scrollLeft + (i.left - f.left) - (f.width - i.width) / 2, behavior: 'instant' });
}
