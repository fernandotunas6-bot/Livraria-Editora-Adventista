// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { Suspense, lazy } from 'react';

const EspacoAnuncio = lazy(() => import('./EspacoAnuncio'));

/**
 * O espaço da publicidade, carregado à parte: as páginas não ficam mais pesadas, e o código dos anúncios (o desenho e
 * a leitura) só vem quando a página já está à vista. Sem anúncio, não ocupa nada.
 */
export default function EspacoAnuncioLazy(props) {
  return (
    <Suspense fallback={null}>
      <EspacoAnuncio {...props} />
    </Suspense>
  );
}
