import { useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useColporteurMe } from '@/hooks/useColporteurMe';
import { loadMyDeliveries, setMyLocation } from '@/lib/colporteurApi';
import { localizacaoAutorizada, melhorLeitura } from '@/lib/melhorLeitura';
import { marcarTentativa, podeTentar, precisaDeLocalizacao } from '@/lib/localizacaoDoColportor';

/**
 * Em qualquer página do site e da app (App.jsx, com os outros avisos globais): o colportor que aceita entregas fica com
 * a localização em dia sem carregar em nada (lib/localizacaoDoColportor.js). Não mostra nada e nunca pede a permissão:
 * sem ela, a área do colportor tem «Registar a minha localização». Na área do colportor não corre: lá, o separador
 * Entregas já o faz.
 */
export default function LocalizacaoEmDia() {
  const { user, isAuthed } = useAuth() || {};
  const { pathname } = useLocation();
  const uid = isAuthed ? user?.id || null : null;
  const naArea = pathname === '/colportor';
  // decide-se uma vez por conta e por página de entrada: marcar a tentativa não pode cancelar a que está a correr
  const tentar = useMemo(() => !!uid && !naArea && podeTentar(uid), [uid, naArea]);
  const me = useColporteurMe(uid, { enabled: tentar });

  useEffect(() => {
    if (!tentar || me === undefined) return undefined;
    marcarTentativa(uid, !!me);
    if (!me || me.status !== 'activo') return undefined;
    let vivo = true;
    (async () => {
      try {
        const r = await loadMyDeliveries();
        if (!vivo || !precisaDeLocalizacao(r) || !(await localizacaoAutorizada())) return;
        const fix = await melhorLeitura();
        if (vivo) await setMyLocation(fix.lat, fix.lng);
      } catch {
        // sem rede ou sem GPS: tenta-se outra vez daqui a umas horas
      }
    })();
    return () => { vivo = false; };
  }, [tentar, me, uid]);

  return null;
}
