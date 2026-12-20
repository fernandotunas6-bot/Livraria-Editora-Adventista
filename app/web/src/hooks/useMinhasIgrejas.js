import { useEffect, useState } from 'react';

// As igrejas de que a conta cuida (ou []), para os menus mostrarem «A minha igreja» só a quem cuida de alguma. Uma ida à
// rede por conta e por visita, partilhada por quem pergunta; sem a migração, ou sem rede, vale []: o atalho não aparece.

const cache = new Map(); // id da conta → Promise<igrejas>

function carregar(userId) {
  if (!cache.has(userId)) {
    cache.set(userId, import('@/lib/igrejaApi')
      .then(({ minhasIgrejas }) => minhasIgrejas())
      .then((l) => (Array.isArray(l) ? l : []))
      .catch(() => []));
  }
  return cache.get(userId);
}

/** Esquece a resposta (depois de aceitar um link de acesso, por exemplo). */
export function esquecerMinhasIgrejas(userId) {
  if (userId) cache.delete(userId);
  else cache.clear();
}

/** `undefined` enquanto não se sabe; depois, a lista (vazia para quem não cuida de nenhuma igreja). */
export function useMinhasIgrejas(userId, { enabled = true } = {}) {
  const [estado, setEstado] = useState({ userId: null, igrejas: undefined });
  useEffect(() => {
    if (!enabled || !userId) return undefined;
    let vivo = true;
    carregar(userId).then((igrejas) => { if (vivo) setEstado({ userId, igrejas }); });
    return () => { vivo = false; };
  }, [userId, enabled]);
  return estado.userId === userId ? estado.igrejas : undefined;
}
