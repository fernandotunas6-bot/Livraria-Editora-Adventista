// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useMemo, useState } from 'react';
import { anuncioDoEspaco } from '@/lib/anuncios';
import { anunciosJaLidos, anunciosPublicos } from '@/lib/anunciosPublicos';

const CHAVE_VISITA = 'livraria_anuncios_visita';

/**
 * A semente que roda os anúncios: o dia e a visita. A mesma pessoa vê o mesmo anúncio durante a visita (não muda a
 * cada página), e outro amanhã ou noutra visita.
 */
export function sementeDaVisita(agora = new Date()) {
  let visita = '';
  try {
    visita = sessionStorage.getItem(CHAVE_VISITA) || '';
    if (!visita) {
      visita = Math.random().toString(36).slice(2, 10);
      sessionStorage.setItem(CHAVE_VISITA, visita);
    }
  } catch {
    // sem armazenamento: roda só com o dia
  }
  return `${agora.toISOString().slice(0, 10)}|${visita}`;
}

/** Os anúncios em vigor (uma só chamada para todos os espaços da página); `null` enquanto chegam. */
export function useAnuncios() {
  const [lista, setLista] = useState(anunciosJaLidos);
  useEffect(() => {
    let vivo = true;
    anunciosPublicos().then((l) => { if (vivo) setLista(l); });
    return () => { vivo = false; };
  }, []);
  return lista;
}

/**
 * O anúncio de um espaço (`posicao`), ou `null`. Não repete o dos espaços de cima da mesma página; `excluir`: outros ids
 * que já estão na página (a lateral direita não repete a esquerda).
 */
export function useAnuncioDoEspaco(posicao, excluir = []) {
  const lista = useAnuncios();
  const [semente] = useState(() => sementeDaVisita());
  const chaveExcluir = excluir.join(',');
  return useMemo(
    () => (lista ? anuncioDoEspaco(lista, posicao, { semente, excluir: chaveExcluir ? chaveExcluir.split(',') : [] }) : null),
    [lista, posicao, semente, chaveExcluir],
  );
}
