// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useState } from 'react';

/**
 * Uma barra presa ao fundo (enviar, guardar) diz a altura que ocupa, em `--barra-enviar`, para o assistente e o «voltar ao topo»
 * subirem por cima dela em vez de lhe taparem o botão (index.css, `.float-above-bar`). Devolve a `ref` da barra.
 */
export function useAlturaDaBarra(folga = 0) {
  const [barra, setBarra] = useState(null);
  useEffect(() => {
    if (!barra) return undefined;
    const raiz = document.documentElement;
    const medir = () => raiz.style.setProperty('--barra-enviar', `${barra.offsetHeight ? barra.offsetHeight + folga : 0}px`);
    medir();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(medir) : null;
    ro?.observe(barra);
    return () => {
      ro?.disconnect();
      raiz.style.setProperty('--barra-enviar', '0px');
    };
  }, [barra, folga]);
  return setBarra;
}
