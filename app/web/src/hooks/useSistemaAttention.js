// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchMessagingStatus } from '@/lib/messaging';
import { getStaffMfaStatus } from '@/lib/mfa';
import { ADIADO, sistemaAttention } from '@/lib/sistemaAttention';

const lerAdiado = () => { try { return Number(localStorage.getItem(ADIADO)) || 0; } catch { return 0; } };

/** O que falta ligar no sistema (o email da loja, o segundo passo do administrador), para o Início. Lê-se uma vez, ao entrar. */
export function useSistemaAttention({ podeConfigurar = false, isAdmin = false, enabled = true } = {}) {
  const [mensagens, setMensagens] = useState(null);
  const [mfa, setMfa] = useState(null);
  const [adiadoEm, setAdiadoEm] = useState(lerAdiado);
  useEffect(() => {
    if (!enabled || !podeConfigurar) return undefined;
    let vivo = true;
    fetchMessagingStatus().then((s) => { if (vivo) setMensagens(s); }).catch(() => {});
    return () => { vivo = false; };
  }, [enabled, podeConfigurar]);
  useEffect(() => {
    if (!enabled || !isAdmin) return undefined;
    let vivo = true;
    getStaffMfaStatus().then((s) => { if (vivo) setMfa(s); }).catch(() => {});
    return () => { vivo = false; };
  }, [enabled, isAdmin]);
  const adiar = useCallback(() => {
    const agora = Date.now();
    try { localStorage.setItem(ADIADO, String(agora)); } catch { /* fica só nesta visita */ }
    setAdiadoEm(agora);
  }, []);
  const items = useMemo(
    () => sistemaAttention({ podeConfigurar, isAdmin, mensagens, mfa, adiadoEm }),
    [podeConfigurar, isAdmin, mensagens, mfa, adiadoEm],
  );
  return { items, adiar };
}
