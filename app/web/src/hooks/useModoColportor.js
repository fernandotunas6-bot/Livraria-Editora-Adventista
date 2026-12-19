// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
import { useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useColporteurMe } from '@/hooks/useColporteurMe';
import { eAppNativa } from '@/lib/nativeApp';
import { lembrarModo, modoColportor, modoLembrado } from '@/lib/portaDaApp';

const NATIVA = eAppNativa();

/**
 * O modo colportor da app (lib/portaDaApp.js, `modoColportor`): `true` para o colportor activo, fora da equipa, dentro da
 * app Android ou iOS. No navegador é sempre `false`. Usa a mesma ficha em cache que os menus (useColporteurMe).
 */
export function useModoColportor({ nativa = NATIVA } = {}) {
  const { user } = useAuth() || {};
  const userId = user?.id || null;
  const role = user?.role || '';
  const equipa = role === 'admin' || role === 'manager';
  const ficha = useColporteurMe(userId, { enabled: nativa && !!userId && !equipa });
  const sim = modoColportor({ nativa, userId, role, ficha, lembrado: modoLembrado(userId) });

  // Só se lembra o que a ficha disse (não o que já vinha lembrado): sem rede, fica como estava.
  useEffect(() => {
    if (nativa && userId && !equipa && ficha) lembrarModo(userId, ficha.status === 'activo');
  }, [nativa, userId, equipa, ficha]);

  return sim;
}

export default useModoColportor;
