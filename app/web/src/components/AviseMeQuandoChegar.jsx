// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { BellRing, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useAuthDialog } from '@/hooks/useAuthDialog';
import { useToast } from '@/hooks/use-toast';
import { cancelarAviso, estouInscrito, pedirAviso } from '@/lib/avisoDeReposicao';

/**
 * «Avise-me quando chegar», na página de um produto esgotado. Com conta, pede (ou cancela) o aviso; sem conta, abre a
 * entrada, porque o aviso vai para o sino e para o email da conta. Sem a migração aplicada, não aparece.
 */
export default function AviseMeQuandoChegar({ bookId, title }) {
  const { isAuthed, user } = useAuth();
  const { openAuth } = useAuthDialog();
  const { toast } = useToast();
  const [inscrito, setInscrito] = useState(isAuthed ? undefined : false);
  const [aFazer, setAFazer] = useState(false);

  useEffect(() => {
    let vivo = true;
    if (!isAuthed || !bookId) { setInscrito(false); return undefined; }
    setInscrito(undefined);
    estouInscrito(bookId).then((v) => { if (vivo) setInscrito(v); });
    return () => { vivo = false; };
  }, [isAuthed, user?.id, bookId]);

  if (inscrito === null) return null; // sem a migração: nada a mostrar

  const pedir = async () => {
    if (!isAuthed) { openAuth({ mode: 'login', reason: 'aviso' }); return; }
    setAFazer(true);
    try {
      const r = await pedirAviso(bookId);
      if (r === 'disponivel') {
        toast({ title: 'Já está à venda', description: 'Actualize a página para o encomendar.' });
      } else {
        setInscrito(true);
        toast({ title: 'Vamos avisá-lo', description: `Quando «${title || 'este livro'}» chegar, avisamos no sino da sua conta e por email.` });
      }
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível pedir o aviso', description: e.message });
    } finally {
      setAFazer(false);
    }
  };

  const cancelar = async () => {
    setAFazer(true);
    try {
      await cancelarAviso(bookId);
      setInscrito(false);
      toast({ title: 'Aviso cancelado' });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível cancelar', description: e.message });
    } finally {
      setAFazer(false);
    }
  };

  if (inscrito) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-emerald-600/25 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100" role="status">
        <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">Vamos avisá-lo quando chegar, no sino da sua conta e por email.</span>
        <button type="button" onClick={cancelar} disabled={aFazer} className="text-xs font-semibold underline-offset-2 hover:underline disabled:opacity-60">
          Cancelar o aviso
        </button>
      </div>
    );
  }

  return (
    <div className="mt-3">
      <Button type="button" variant="outline" onClick={pedir} disabled={aFazer || inscrito === undefined} className="w-full sm:w-auto">
        <BellRing className="mr-2 h-4 w-4" aria-hidden="true" />
        {isAuthed ? 'Avise-me quando chegar' : 'Entrar para ser avisado quando chegar'}
      </Button>
      <p className="mt-1 text-xs text-muted-foreground">Um aviso só, quando voltar a estar à venda. Pode cancelar a qualquer altura.</p>
    </div>
  );
}
