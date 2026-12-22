// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { carregarEstante, levarParaAConta } from '@/lib/leitura';

/** A estante de quem lê (na conta, ou neste navegador sem sessão): `{ estante, recarregar }`; `null` enquanto carrega. */
export function useEstante() {
  const { user, isAuthed, ready } = useAuth();
  const userId = isAuthed ? user?.id : null;
  const [estante, setEstante] = useState(null);
  const recarregar = useCallback(async () => {
    if (!ready) return;
    // O que se leu antes de entrar passa para a conta.
    if (userId) await levarParaAConta(userId).catch(() => {});
    try { setEstante(await carregarEstante(userId)); } catch { setEstante([]); }
  }, [userId, ready]);
  useEffect(() => { recarregar(); }, [recarregar]);
  return { estante, recarregar, userId };
}
