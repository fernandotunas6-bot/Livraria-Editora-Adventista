// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useCallback, useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { acessoADescarga, ehOferta, segueARegra } from '@/lib/biblioteca';
import { getDownloadUrl } from '@/lib/downloadsApi';
import { abrirNoNavegadorDoApp } from '@/lib/nativeApp';

/**
 * Descarregar um livro. Se a regra da loja não deixa (só clientes), devolve em `falta` o que é preciso, para o diálogo
 * `DescargaDialog` mostrar os livros que dão o acesso. `aBaixar`: enquanto prepara.
 */
export function useDescarga() {
  const { toast } = useToast();
  const [aBaixar, setABaixar] = useState(false);
  const [falta, setFalta] = useState(null);
  const descarregar = useCallback(async (livro) => {
    setABaixar(true);
    try {
      // A lição da Escola Sabatina não está no nosso catálogo: descarrega-se da fonte.
      if (!livro.id) { if (!(await abrirNoNavegadorDoApp(livro.external_url))) window.open(livro.external_url, '_blank', 'noopener'); return; }
      if (segueARegra(livro)) {
        const acesso = await acessoADescarga();
        if (!acesso.allowed && !(await ehOferta(livro.id))) { setFalta(acesso); return; }
      }
      const url = await getDownloadUrl(livro);
      if (await abrirNoNavegadorDoApp(url)) return;
      // De outra casa abre noutro separador (o navegador pode mostrar o PDF em vez de o guardar); o nosso descarrega logo.
      if (new URL(url).origin !== window.location.origin && url === livro.external_url) window.open(url, '_blank', 'noopener');
      else window.location.assign(url);
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível descarregar', description: e.message });
    } finally {
      setABaixar(false);
    }
  }, [toast]);
  return { descarregar, aBaixar, falta, fechar: () => setFalta(null) };
}
