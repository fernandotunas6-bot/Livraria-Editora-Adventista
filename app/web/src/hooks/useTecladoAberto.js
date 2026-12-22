// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useState } from 'react';

/** Mais do que a barra de endereço, que também aparece e desaparece (~60 px), e menos do que qualquer teclado. */
const TECLADO_MINIMO = 140;

/**
 * O teclado do telemóvel está aberto? Mede o que se vê do ecrã (`visualViewport`) contra o maior que já se viu nesta
 * largura: no navegador o teclado tapa a página e na aplicação encolhe-a, e nos dois casos o que se vê fica mais baixo.
 * Só conta com `activo`; no computador e sem `visualViewport` é sempre falso.
 */
export function useTecladoAberto(activo = true) {
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    const vista = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!activo || !vista) { setAberto(false); return undefined; }
    let largura = 0;
    let maior = 0;
    const medir = () => {
      if (vista.scale > 1.01) return; // ampliado com os dedos, não é o teclado
      const agora = Math.round(vista.width);
      if (agora !== largura) { largura = agora; maior = Math.max(vista.height, window.innerHeight || 0); } // virou o telemóvel
      maior = Math.max(maior, vista.height);
      setAberto(maior - vista.height > TECLADO_MINIMO);
    };
    medir();
    vista.addEventListener('resize', medir);
    return () => vista.removeEventListener('resize', medir);
  }, [activo]);
  return aberto;
}
