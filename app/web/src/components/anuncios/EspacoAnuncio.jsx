// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { useAnuncioDoEspaco } from '@/hooks/useAnuncios';
import { cn } from '@/lib/utils';
import Anuncio from './Anuncio';

/**
 * Um espaço da publicidade numa página (docs/PUBLICIDADE.md): o anúncio da livraria para esta `posicao`, no contentor
 * da página. Sem anúncio para o espaço, não ocupa nada.
 */
export default function EspacoAnuncio({ posicao, className = 'container-custom py-8 md:py-12' }) {
  const anuncio = useAnuncioDoEspaco(posicao);
  if (!anuncio) return null;
  return (
    <div className={cn(className)} data-espaco-anuncio={posicao}>
      <Anuncio anuncio={anuncio} formato="bloco" />
    </div>
  );
}
