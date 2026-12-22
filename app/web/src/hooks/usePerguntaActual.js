// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useCallback, useRef } from 'react';

/**
 * Para quem pede dados que dependem de um filtro (o período, a loja, a pesquisa): com a rede lenta, a resposta ao filtro
 * anterior pode chegar depois da do actual, e o ecrã ficava com os números de uma coisa por baixo do nome de outra.
 *
 *   const perguntar = usePerguntaActual(`${de}|${ate}`);
 *   const vale = perguntar();          // antes de pedir
 *   const r = await pedir(de, ate);
 *   if (!vale()) return;               // entretanto mudou-se o filtro: esta resposta já não serve
 *
 * Vale enquanto a pergunta for a mesma: uma recarga em segundo plano não anula a que já ia a caminho.
 */
export function usePerguntaActual(pergunta) {
  const agora = useRef(pergunta);
  agora.current = pergunta;
  return useCallback(() => {
    const feita = agora.current;
    return () => agora.current === feita;
  }, []);
}
