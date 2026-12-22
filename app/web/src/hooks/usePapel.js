// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useCallback, useRef, useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { descarregarFicheiro, enviaFicheiros, enviarFicheiro } from '@/lib/enviarFicheiro';
import { eAppNativa } from '@/lib/nativeApp';

/** O nome do ficheiro, sem o que os telemóveis e o Windows recusam. */
export const nomeDoFicheiro = (papel) => `${String(papel.ficheiro || papel.titulo || 'Documento').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)}.pdf`;

/**
 * Abre o PDF de um papel (lib/colporteurPrint.js, lib/colporteurLevantamentos.js):
 * - no telemóvel e na aplicação, a folha de partilha: guardar, imprimir, WhatsApp, email;
 * - no computador, um separador com o documento, de onde se imprime ou guarda; se o navegador o bloquear, descarrega-se.
 * Devolve 'enviado', 'cancelado', 'aberto', 'guardado' ou 'sem-ficheiro' (a aplicação Android antiga).
 */
export async function abrirPapel(papel) {
  const { papelPdf } = await import('../../../../packages/pdf/papel.js');
  const ficheiro = { bytes: papelPdf(papel), nome: nomeDoFicheiro(papel), tipo: 'application/pdf' };
  if (enviaFicheiros() || eAppNativa()) return enviarFicheiro(ficheiro);
  const url = URL.createObjectURL(new Blob([ficheiro.bytes], { type: ficheiro.tipo }));
  setTimeout(() => URL.revokeObjectURL(url), 300_000); // o tempo de o ler e de o imprimir
  if (window.open(url, '_blank')) return 'aberto';
  descarregarFicheiro(ficheiro);
  return 'guardado';
}

/**
 * `const { abrir, aAbrir } = usePapel()`: `abrir(papel)` ou, quando há que o ir buscar, `abrir(async () => papel)`. Diz a quem
 * carregou no botão o que aconteceu, quando não se vê. Um toque de cada vez.
 */
export function usePapel() {
  const { toast } = useToast();
  const [aAbrir, setAAbrir] = useState(false);
  const ocupado = useRef(false);
  const abrir = useCallback(async (papel) => {
    if (ocupado.current) return null;
    ocupado.current = true;
    setAAbrir(true);
    try {
      const estado = await abrirPapel(typeof papel === 'function' ? await papel() : papel);
      if (estado === 'guardado') toast({ title: 'Documento guardado em PDF', description: 'Está nas transferências.' });
      if (estado === 'sem-ficheiro') toast({ title: 'Não foi possível abrir o PDF', description: 'Esta versão da aplicação ainda não abre documentos. Actualize-a, ou use o site no navegador.', variant: 'destructive' });
      return estado;
    } catch (err) {
      console.error('Papel em PDF:', err);
      toast({ title: 'Não foi possível criar o documento', description: err?.message || 'Tente outra vez.', variant: 'destructive' });
      return null;
    } finally {
      ocupado.current = false;
      setAAbrir(false);
    }
  }, [toast]);
  return { abrir, aAbrir };
}
