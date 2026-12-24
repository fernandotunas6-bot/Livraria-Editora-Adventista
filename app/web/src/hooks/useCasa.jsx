// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useAuthDialog } from '@/hooks/useAuthDialog';
import { useToast } from '@/hooks/use-toast';
import { casaMinha } from '@/lib/casa';

// O que a conta tem na casa, uma leitura para a página inteira: a ficha do livro, o carrinho e a conta dizem todos o mesmo.
// `undefined` enquanto chega; `null` sem o serviço (a base de dados ainda sem a migração), e então nada disto se mostra.
let dono = null;
let valor;
const ouvintes = new Set();
const guardar = (v) => { valor = v; ouvintes.forEach((f) => f()); };
const ouvir = (f) => { ouvintes.add(f); return () => ouvintes.delete(f); };

/** Para os testes: esquece o que se leu. */
export function esquecerCasa() { dono = null; guardar(undefined); }

const ler = (conta) => casaMinha().then((v) => { if (dono === conta) guardar(v || null); }).catch(() => { if (dono === conta && valor === undefined) guardar(null); });

/**
 * A casa de quem tem sessão. `fazer(acção, { titulo, texto })` corre uma mudança, volta a ler e diz o que correu mal; sem
 * sessão, abre a entrada e devolve false.
 */
export function useCasa({ activo = true } = {}) {
  const { isAuthed, user } = useAuth();
  const { openAuth } = useAuthDialog();
  const { toast } = useToast();
  const lida = useSyncExternalStore(ouvir, () => valor);
  const [aFazer, setAFazer] = useState(false);
  const conta = isAuthed ? user?.id || '' : '';
  useEffect(() => {
    if (!conta || !activo || dono === conta) return;
    dono = conta;
    guardar(undefined);
    ler(conta);
  }, [conta, activo]);

  const fazer = useCallback(async (accao, feito) => {
    if (!conta) { openAuth({ mode: 'login', reason: 'casa' }); return false; }
    setAFazer(true);
    try {
      await accao();
      await ler(conta);
      if (feito) toast({ title: feito.titulo, description: feito.texto });
      return true;
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível', description: e.message });
      return false;
    } finally {
      setAFazer(false);
    }
  }, [conta, openAuth, toast]);

  return { casa: conta && dono === conta ? lida : conta ? undefined : null, comConta: !!conta, aFazer, fazer };
}
