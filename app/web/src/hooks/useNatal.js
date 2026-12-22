// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useSiteSettings } from '@/hooks/useSiteSettings';
import { epocaDeNatal } from '../../../../packages/marca/natal.mjs';

/** A época de Natal em curso (`{ saudacao, epoca }`), ou `null`: o painel desliga-a ou muda as datas. */
export function useNatal() {
  const { settings = {} } = useSiteSettings() || {};
  return epocaDeNatal(settings.natal);
}
