// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useMemo, useState } from 'react';
import { getPaymentMethods, getPhysicalStores } from '@/api/PlatformApi';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { contextoDaLoja } from '@/lib/informacaoDaLoja';

// As lojas e os métodos de pagamento pedem-se uma vez por visita (as páginas de ajuda e o checkout partilham-nos).
let pedido = null;
function carregar() {
  if (!pedido) {
    pedido = Promise.all([
      getPhysicalStores().catch(() => []),
      getPaymentMethods().then((r) => r?.methods || []).catch(() => []),
    ]).then(([lojas, metodos]) => ({ lojas: lojas || [], metodos }));
    // uma falha não fica guardada: a próxima página volta a pedir
    pedido.then((r) => { if (!r.lojas.length && !r.metodos.length) pedido = null; });
  }
  return pedido;
}

/** Para os testes. */
export function esquecerContextoDaLoja() { pedido = null; }

/**
 * O contexto dos textos de ajuda (lib/informacaoDaLoja.js): os prazos das Configurações, as cidades com loja e os
 * métodos de pagamento ligados. Enquanto as lojas e os métodos não chegam, os textos dizem «nas cidades com loja» e
 * «os que aparecem no checkout».
 */
export function useContextoDaLoja() {
  const { settings } = useSiteSettings();
  const [dados, setDados] = useState({ lojas: [], metodos: [] });
  useEffect(() => {
    let vivo = true;
    carregar().then((d) => { if (vivo) setDados(d); });
    return () => { vivo = false; };
  }, []);
  return useMemo(() => contextoDaLoja(settings, dados.lojas, dados.metodos), [settings, dados]);
}
