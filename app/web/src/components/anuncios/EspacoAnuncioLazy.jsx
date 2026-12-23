// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { Suspense } from 'react';
import { paginaPreguicosa } from '@/lib/paginaPreguicosa';

const EspacoAnuncio = paginaPreguicosa(() => import('./EspacoAnuncio'));

/** O código dos anúncios, já: o arranque traz-o quando há anúncios para mostrar, e o espaço monta-se com a página. */
export const trazerEspacoAnuncio = EspacoAnuncio.trazer;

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
