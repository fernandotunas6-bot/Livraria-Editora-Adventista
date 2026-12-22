// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useColporteurMe } from '@/hooks/useColporteurMe';
import { useSignal } from '@/hooks/useSignal';
import { FONTES, contarPorLer } from '@/lib/fontesDasConversas';
import { accountTopic } from '@/lib/realtimeSignals';

/**
 * Quantas mensagens a conta tem por ler no módulo de chat (o número no botão «Mensagens»): as privadas da comunidade, as
 * respostas da livraria e, a um colportor, as da colportagem. A sala dos leitores não conta. Actualiza-se com o sinal e ao
 * voltar à página; não anda a perguntar.
 */
export function useMensagensPorLer() {
  const { user, isAuthed, canAccessAdmin } = useAuth();
  const conta = isAuthed ? user?.id : null;
  const colportor = useColporteurMe(conta)?.status === 'activo';
  const [estado, setEstado] = useState({ conta: null, n: 0 });
  const contar = useCallback(() => {
    if (!conta || document.visibilityState === 'hidden') return;
    const fontes = ['comunidade', ...(canAccessAdmin ? [] : ['livraria']), ...(colportor ? ['colportagem'] : [])];
    contarPorLer(fontes, conta).then((n) => setEstado({ conta, n }));
  }, [conta, canAccessAdmin, colportor]);
  useEffect(() => {
    contar();
    document.addEventListener('visibilitychange', contar);
    return () => document.removeEventListener('visibilitychange', contar);
  }, [contar]);
  useSignal(accountTopic(conta), Object.values(FONTES).map((f) => f.sinal), contar, { enabled: !!conta });
  return estado.conta === conta ? estado.n : 0;
}
