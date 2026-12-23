// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';

/** O módulo dos atalhos, carregado uma vez por página e só para quem é da equipa. */
let modulo = null;

/**
 * Os atalhos do painel que esta pessoa pode abrir, pela ordem de uso (lib/atalhosDaEquipa.js). Vazio para um cliente e
 * enquanto o código não chega; se não chegar, fica a ligação «Painel da equipa», que não depende dele.
 */
export function useAtalhosDaEquipa(limite = Infinity) {
  const { canAccessAdmin, isAdmin, hasPermission } = useAuth();
  const [m, setM] = useState(modulo);
  useEffect(() => {
    if (!canAccessAdmin || m) return undefined;
    let viva = true;
    import('@/lib/atalhosDaEquipa').then((novo) => { modulo = novo; if (viva) setM(novo); }, () => {});
    return () => { viva = false; };
  }, [canAccessAdmin, m]);
  return useMemo(
    () => (canAccessAdmin && m ? m.staffShortcuts(m.adminPermissions({ isAdmin, hasPermission }), limite) : []),
    [canAccessAdmin, m, isAdmin, hasPermission, limite],
  );
}
