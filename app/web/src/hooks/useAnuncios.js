// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { anuncioDoEspaco } from '@/lib/anuncios';
import { anunciosJaLidos, anunciosPublicos } from '@/lib/anunciosPublicos';
import { ESPACOS_COM_SUGESTOES, sugestoesDeServicos } from '@/lib/sugestoesDaLivraria';
import { useSiteSettings } from '@/hooks/useSiteSettings';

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

// Os anúncios que estão agora nos espaços da página (o id e quantas vezes), para o cartão flutuante não os repetir.
const naPagina = new Map();
const ouvintes = new Set();
let idsNaPagina = '';
function mudou(id, quantos) {
  const n = (naPagina.get(id) || 0) + quantos;
  if (n > 0) naPagina.set(id, n);
  else naPagina.delete(id);
  idsNaPagina = [...naPagina.keys()].sort().join(',');
  ouvintes.forEach((aviso) => aviso());
}
const ouvir = (aviso) => { ouvintes.add(aviso); return () => ouvintes.delete(aviso); };

/** Diz que este anúncio está num espaço da página, enquanto o espaço existir. */
export function useMarcarNaPagina(id) {
  useEffect(() => {
    if (!id) return undefined;
    mudou(id, 1);
    return () => mudou(id, -1);
  }, [id]);
}

/** Os ids dos anúncios que já estão nos espaços da página. */
export function useAnunciosNaPagina() {
  const ids = useSyncExternalStore(ouvir, () => idsNaPagina, () => '');
  return useMemo(() => (ids ? ids.split(',') : []), [ids]);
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
 * que já estão na página (a lateral direita não repete a esquerda); `semLivro`: o livro da página, que não se anuncia a si
 * próprio; `pagina`: o endereço, para as sugestões automáticas não proporem a própria página e variarem entre elas.
 */
export function useAnuncioDoEspaco(posicao, excluir = [], semLivro = '', pagina = '') {
  const lista = useAnuncios();
  const comSugestoes = useSiteSettings()?.settings?.ads_suggestions !== false && ESPACOS_COM_SUGESTOES.includes(posicao);
  const [semente] = useState(() => sementeDaVisita());
  const chaveExcluir = excluir.join(',');
  return useMemo(() => {
    if (!lista) return null;
    const todos = comSugestoes ? [...lista, ...sugestoesDeServicos(pagina)] : lista.filter((a) => !a?.automatico);
    return anuncioDoEspaco(todos, posicao, { semente, excluir: chaveExcluir ? chaveExcluir.split(',') : [], semLivro, pagina });
  }, [lista, comSugestoes, posicao, semente, chaveExcluir, semLivro, pagina]);
}
