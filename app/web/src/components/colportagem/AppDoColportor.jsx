// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { useColporteurMe } from '@/hooks/useColporteurMe';
import { pluginBrowser } from '@/lib/nativeApp';
import { abrirNoColportor, adiado, adiar, haVersaoNova, versaoInstalada, versaoPublicada } from '@/lib/versaoNativa';

const VISTO = 'livraria_app_inicio_colportor';
const SEIS_HORAS = 6 * 3600000;

/**
 * Só dentro da aplicação (App.jsx monta-o com NO_APP):
 * - um colportor activo abre a aplicação na sua área (/colportor, o Trabalho do dia), e não na loja. Uma vez por
 *   arranque, só a partir da página inicial, e o colportor pode desligá-lo (Trabalho → «Abrir a aplicação aqui»);
 * - no Android, quando o workflow «App Android» guardou um APK mais novo (a parte nativa) no balde privado, «Actualizar»
 *   descarrega-o; o Android instala-o por cima, sem desinstalar nem perder os dados. O que é do site já se actualiza
 *   sozinho.
 */
export default function AppDoColportor() {
  const { user } = useAuth() || {};
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const me = useColporteurMe(user?.id, { enabled: !!user?.id });

  // abrir na área do colportor
  const feito = useRef(false);
  useEffect(() => {
    if (feito.current || !me || me.status !== 'activo') return;
    feito.current = true;
    let jaFoi = false;
    try { jaFoi = sessionStorage.getItem(VISTO) === '1'; sessionStorage.setItem(VISTO, '1'); } catch { /* sem armazenamento */ }
    if (!jaFoi && pathname === '/' && abrirNoColportor()) navigate('/colportor', { replace: true });
  }, [me, pathname, navigate]);

  // a versão nativa
  // A versão publicada só se dá à equipa e aos colportores activos (lib/appAndroid.js): pergunta-se com sessão, e só
  // na app Android (fora dela não há versão instalada).
  const ultimaVez = useRef(0);
  const comSessao = !!user?.id;
  useEffect(() => {
    if (!comSessao) return undefined;
    const verificar = async () => {
      if (Date.now() - ultimaVez.current < SEIS_HORAS) return;
      ultimaVez.current = Date.now();
      const instalada = await versaoInstalada();
      if (!instalada) return;
      const publicada = await versaoPublicada();
      if (!haVersaoNova(instalada, publicada) || adiado(publicada)) return;
      toast('Há uma versão nova da aplicação', {
        id: 'app-nativa',
        description: `A ${publicada.version || 'nova'} (build ${publicada.build}) instala-se por cima desta, sem perder nada.`,
        duration: Infinity,
        action: {
          label: 'Actualizar',
          onClick: async () => {
            // A ligação assinada vale 15 minutos e o aviso pode ter ficado aberto mais tempo: pede-se outra na hora.
            const agora = await versaoPublicada();
            const endereco = agora?.url || publicada.url;
            const browser = await pluginBrowser();
            if (browser?.open) await browser.open({ url: endereco });
            else window.open(endereco, '_blank', 'noopener');
          },
        },
        cancel: { label: 'Mais tarde', onClick: () => adiar(publicada) },
      });
    };
    verificar();
    const aoVoltar = () => { if (document.visibilityState === 'visible') verificar(); };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => document.removeEventListener('visibilitychange', aoVoltar);
  }, [comSessao]);

  return null;
}
