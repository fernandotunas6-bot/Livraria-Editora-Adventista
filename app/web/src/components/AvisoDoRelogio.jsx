// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect } from 'react';
import { toast } from 'sonner';
import { fetchPublishedVersion } from '@/lib/appVersion';
import { aoMedirODesvio, desvioActual, relogioErrado, textoDoDesvio } from '@/lib/relogio';

const ID = 'hora-do-aparelho';

/**
 * Avisa quando a hora deste aparelho difere da do servidor 2 minutos ou mais (lib/relogio.js): com a hora errada, a
 * sessão cai sem aviso e os dados não carregam. A medição vem com a verificação da versão (ao abrir, ao voltar à app e
 * de 30 em 30 minutos). «Verificar de novo» mede outra vez; certa, o aviso sai.
 */
export default function AvisoDoRelogio() {
  useEffect(() => {
    let avisado = false;
    const mostrar = (ms) => {
      if (!relogioErrado(ms)) {
        if (avisado) {
          toast.dismiss(ID);
          toast.success('A hora deste aparelho já está certa.');
          avisado = false;
        }
        return;
      }
      avisado = true;
      toast.warning(textoDoDesvio(ms), {
        id: ID,
        duration: Infinity,
        description: 'Acerte a data e a hora (de preferência automáticas) nas definições do computador ou do telemóvel. Com a hora errada, a sessão cai sozinha e os dados podem não aparecer.',
        action: { label: 'Verificar de novo', onClick: () => { fetchPublishedVersion(); } },
      });
    };
    const off = aoMedirODesvio(mostrar);
    if (desvioActual() != null) mostrar(desvioActual());
    return off;
  }, []);
  return null;
}
