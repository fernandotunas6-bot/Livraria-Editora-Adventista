// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useCallback, useRef } from 'react';

/**
 * Uma gravação de cada vez. Com a rede lenta, tocar duas vezes em «Registar» gravava dois pagamentos. A segunda não corre e
 * diz porquê; assim que a primeira acaba (bem ou mal), já se pode outra vez.
 *
 *   const umaDeCadaVez = useUmaDeCadaVez();
 *   const out = await umaDeCadaVez(() => registarPagamento(…));
 */
export function useUmaDeCadaVez() {
  const aGravar = useRef(false);
  return useCallback(async (fn) => {
    if (aGravar.current) throw new Error('Ainda se está a gravar a acção anterior. Espere um momento.');
    aGravar.current = true;
    try { return await fn(); } finally { aGravar.current = false; }
  }, []);
}
