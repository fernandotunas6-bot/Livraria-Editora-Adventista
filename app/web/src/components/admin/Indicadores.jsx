// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';

import { cn } from '@/lib/utils';

/**
 * Os números de uma secção, que também filtram a lista por baixo. No computador, cartões lado a lado; no telemóvel, uma linha
 * só que se empurra com o dedo: a lista é o que se veio ver, e tem de aparecer no primeiro ecrã.
 *
 * `itens`: { chave, rotulo, valor, icone, aviso?, activo?, onEscolher? } — sem `onEscolher` é só um número.
 */
export default function Indicadores({ rotulo, itens, className }) {
  return (
    <div
      role="group"
      aria-label={rotulo}
      className={cn('-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:px-0 lg:grid-cols-5', className)}
    >
      {itens.map(({ chave, rotulo: nome, valor, icone: Icone, aviso = false, activo = false, onEscolher }) => {
        const classe = cn(
          'flex shrink-0 items-baseline gap-1.5 rounded-xl border bg-card px-3 py-2 text-left sm:block sm:p-4',
          activo && 'border-primary ring-1 ring-primary',
        );
        const corpo = (
          <>
            <Icone className={cn('mb-2 hidden h-4 w-4 sm:block', aviso ? 'text-amber-600' : 'text-muted-foreground')} aria-hidden="true" />
            <span className={cn('font-bold tabular-nums sm:block sm:text-2xl', aviso && 'max-sm:text-amber-700 dark:max-sm:text-amber-400')}>{valor}</span>
            <span className="whitespace-nowrap text-xs text-muted-foreground sm:block sm:whitespace-normal">{nome}</span>
          </>
        );
        return onEscolher ? (
          <button
            key={chave}
            type="button"
            onClick={onEscolher}
            aria-pressed={activo}
            className={cn(classe, 'min-h-11 transition-colors hover:border-primary/60 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring')}
          >
            {corpo}
          </button>
        ) : <div key={chave} className={classe}>{corpo}</div>;
      })}
    </div>
  );
}
