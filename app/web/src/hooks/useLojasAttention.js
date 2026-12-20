// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAutoRefresh } from '@/hooks/useAutoRefresh';
import { lojasAttention } from '@/lib/lojasAttention';
import { kangestInicioLojas } from '@/api/PlatformApi';

const VAZIO = Object.freeze([]);

/**
 * O que precisa de atenção nas lojas (os postos do KanGest, os fechos, as dívidas), para o Início. Só para quem gere as
 * configurações, vê os relatórios ou é gerente de uma loja; volta a ler de 5 em 5 minutos.
 */
export function useLojasAttention(perms, { enabled = true } = {}) {
  const on = enabled && !!(perms?.settings || perms?.salesReports || perms?.storeDashboard);
  const [dados, setDados] = useState(null);
  const carregar = useCallback(async () => {
    setDados(await kangestInicioLojas());
  }, []);
  useEffect(() => {
    if (!on) { setDados(null); return; }
    carregar().catch(() => { /* sem a rota, ou sem rede: o Início fica como estava */ });
  }, [on, carregar]);
  useAutoRefresh(() => carregar().catch(() => {}), { intervalMs: 5 * 60_000, enabled: on });
  return useMemo(() => (on && dados ? lojasAttention(dados) : VAZIO), [on, dados]);
}
