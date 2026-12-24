// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { useLocation } from 'react-router-dom';
import { useAnuncioDoEspaco, useMarcarNaPagina } from '@/hooks/useAnuncios';
import { POSICOES } from '@/lib/anuncios';
import Anuncio from './Anuncio';

/**
 * Um espaço da publicidade numa página (docs/PUBLICIDADE.md): o anúncio da livraria para esta `posicao`, no contentor
 * da página e no formato do espaço. Sem anúncio da equipa, os espaços das colunas e das grelhas mostram uma promoção ou um
 * serviço da livraria; os outros não ocupam nada.
 */
export default function EspacoAnuncio({ posicao, semLivro, className = 'container-custom py-6 md:py-10' }) {
  const { pathname } = useLocation();
  const anuncio = useAnuncioDoEspaco(posicao, [], semLivro, pathname);
  useMarcarNaPagina(anuncio?.id);
  if (!anuncio) return null;
  return (
    <div className={className} data-espaco-anuncio={posicao} data-automatico={anuncio.automatico ? '' : undefined}>
      <Anuncio anuncio={anuncio} formato={POSICOES[posicao]?.formato || 'bloco'} />
    </div>
  );
}
