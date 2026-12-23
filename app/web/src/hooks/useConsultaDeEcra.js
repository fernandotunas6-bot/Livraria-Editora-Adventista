// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useCallback, useSyncExternalStore } from 'react';

/** O `lg` e o `xl` do Tailwind. No `xl` a grelha da loja passa às colunas da densidade escolhida (lib/productGrid.js). */
export const ECRA_MEDIO = '(min-width: 1024px)';
export const ECRA_LARGO = '(min-width: 1280px)';

/** Verdadeiro enquanto o ecrã cumpre a consulta (`(min-width: 1280px)`), e muda com a janela. */
export function useConsultaDeEcra(consulta) {
  const subscrever = useCallback((aviso) => {
    const mql = window.matchMedia?.(consulta);
    mql?.addEventListener?.('change', aviso);
    return () => mql?.removeEventListener?.('change', aviso);
  }, [consulta]);
  return useSyncExternalStore(subscrever, () => !!window.matchMedia?.(consulta)?.matches, () => false);
}
