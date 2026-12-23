// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { BellRing, Check } from '@/icones';
import { Button } from '@/components/ui/button';
import { useAvisoDeReposicao } from '@/hooks/useAvisoDeReposicao';

/** Só o papel e sem tamanhos por escolher: o aviso segue o stock do produto. */
export const podePedirAviso = (p) => !!p && !p.purchasable && !p.has_digital && !p.digital_fora_da_app && (p.variants?.length || 0) <= 1;

/**
 * «Avise-me quando chegar», na página de um produto esgotado. Com conta, pede (ou cancela) o aviso; sem conta, abre a
 * entrada, porque o aviso vai para a conta. Sem a migração aplicada, não aparece.
 */
export default function AviseMeQuandoChegar({ bookId, title }) {
  const { isAuthed, inscrito, aFazer, pedir, cancelar } = useAvisoDeReposicao(bookId, title);
  if (inscrito === null) return null;

  if (inscrito) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-emerald-600/25 bg-emerald-50 px-3 py-3 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100" role="status">
        <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">Vamos avisá-lo na sua conta quando chegar.</span>
        <button type="button" onClick={cancelar} disabled={aFazer} className="text-xs font-semibold underline-offset-2 hover:underline disabled:opacity-60">
          Cancelar o aviso
        </button>
      </div>
    );
  }

  return (
    <div>
      <Button type="button" size="lg" onClick={pedir} disabled={aFazer || inscrito === undefined} className="btn-primary min-h-12 w-full text-base">
        <BellRing className="h-5 w-5" aria-hidden="true" />
        Avise-me quando chegar
      </Button>
      <p className="mt-1.5 text-xs text-muted-foreground">
        {isAuthed ? 'Um aviso só, quando voltar a estar à venda. Pode cancelar a qualquer altura.' : 'O aviso chega à sua conta: entre ou crie uma, é só um passo.'}
      </p>
    </div>
  );
}

/** O mesmo pedido num cartão da loja: um botão pequeno que passa a «Vamos avisar». */
export function BotaoDoAviso({ bookId, title, className = '' }) {
  const { inscrito, aFazer, pedir, cancelar } = useAvisoDeReposicao(bookId, title);
  if (inscrito === null) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={inscrito ? cancelar : pedir}
      disabled={aFazer || inscrito === undefined}
      aria-pressed={!!inscrito}
      aria-label={inscrito ? `Cancelar o aviso de ${title}` : `Avise-me quando ${title} chegar`}
      className={`${inscrito ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'border-primary/30 hover:bg-primary/10 hover:text-primary'} ${className}`}
    >
      {inscrito ? <Check className="h-4 w-4" aria-hidden="true" /> : <BellRing className="h-4 w-4" aria-hidden="true" />}
      {inscrito ? 'Vamos avisar' : 'Avise-me'}
    </Button>
  );
}
