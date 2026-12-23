// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useAuthDialog } from '@/hooks/useAuthDialog';
import { useToast } from '@/hooks/use-toast';
import { avisosPendentes, cancelarAviso, pedirAviso } from '@/lib/avisoDeReposicao';

// Os avisos pedidos por quem tem sessão, uma leitura para a página inteira: há avisos na ficha, na barra do fundo e em cada
// cartão esgotado da loja, e todos têm de dizer o mesmo. `undefined` enquanto chegam; `null` sem a migração.
let dono = null;
let pedidos;
const ouvintes = new Set();
const guardar = (v) => { pedidos = v; ouvintes.forEach((f) => f()); };
const ouvir = (f) => { ouvintes.add(f); return () => ouvintes.delete(f); };

/** Para os testes: esquece o que se leu. */
export function esquecerAvisos() { dono = null; guardar(undefined); }

/** A lista dos produtos à espera de aviso, da conta com sessão. */
export function useAvisosPedidos() {
  const { isAuthed, user } = useAuth();
  const lista = useSyncExternalStore(ouvir, () => pedidos);
  const conta = isAuthed ? user?.id || '' : '';
  useEffect(() => {
    if (!conta || dono === conta) return;
    dono = conta;
    guardar(undefined);
    avisosPendentes().then((l) => { if (dono === conta) guardar(l); });
  }, [conta]);
  if (!conta) return [];
  return dono === conta ? lista : undefined;
}

/**
 * O aviso de um produto esgotado: `inscrito` (undefined a carregar; null sem a migração, e então não se mostra nada), `pedir`
 * e `cancelar`. Sem conta, pedir abre a entrada: o aviso chega à conta.
 */
export function useAvisoDeReposicao(bookId, title) {
  const { isAuthed } = useAuth();
  const { openAuth } = useAuthDialog();
  const { toast } = useToast();
  const lista = useAvisosPedidos();
  const [aFazer, setAFazer] = useState(false);
  const inscrito = lista ? lista.includes(bookId) : lista;

  const pedir = useCallback(async () => {
    if (!isAuthed) { openAuth({ mode: 'login', reason: 'aviso' }); return; }
    setAFazer(true);
    try {
      const r = await pedirAviso(bookId);
      if (r === 'disponivel') {
        toast({ title: 'Já está à venda', description: 'Actualize a página para o encomendar.' });
      } else {
        guardar([...(pedidos || []).filter((x) => x !== bookId), bookId]);
        toast({ title: 'Vamos avisá-lo', description: `Quando «${title || 'este livro'}» chegar, avisamos na sua conta.` });
      }
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível pedir o aviso', description: e.message });
    } finally {
      setAFazer(false);
    }
  }, [bookId, isAuthed, openAuth, title, toast]);

  const cancelar = useCallback(async () => {
    setAFazer(true);
    try {
      await cancelarAviso(bookId);
      guardar((pedidos || []).filter((x) => x !== bookId));
      toast({ title: 'Aviso cancelado' });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível cancelar', description: e.message });
    } finally {
      setAFazer(false);
    }
  }, [bookId, toast]);

  return { isAuthed, inscrito, aFazer, pedir, cancelar };
}
