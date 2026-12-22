// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os anúncios em vigor, à parte de lib/anunciosApi.js (que também grava, no painel): o arranque pede-os antes de montar.
import { supabase } from '@/lib/supabaseClient';

const VALE_MS = 5 * 60 * 1000;
let cache = { ate: 0, pedido: null, lista: [] };

/** Os anúncios em vigor, com o livro e o colportor de agora. Nunca lança: sem rede, sem anúncios. */
export function anunciosPublicos() {
  if (cache.pedido) return cache.pedido;
  if (Date.now() < cache.ate) return Promise.resolve(cache.lista);
  cache.pedido = Promise.resolve()
    .then(() => supabase.rpc('anuncios_publicos'))
    .then(({ data, error }) => (error || !Array.isArray(data) ? [] : data))
    .catch(() => [])
    .then((lista) => {
      cache = { ate: Date.now() + VALE_MS, pedido: null, lista };
      return lista;
    });
  return cache.pedido;
}

/** Os anúncios já lidos e ainda bons, ou `null`: a página monta-se com eles, em vez de saltar quando chegam. */
export const anunciosJaLidos = () => (Date.now() < cache.ate ? cache.lista : null);

/** Para os testes, e depois de gravar no painel: a próxima leitura vai à base. */
export function esquecerAnuncios() {
  cache = { ate: 0, pedido: null, lista: [] };
}
