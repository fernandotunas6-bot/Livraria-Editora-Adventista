// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { PackageCheck, ShoppingCart, Store } from '@/icones';
import { cn } from '@/lib/utils';

const PASSOS = [
  { icone: ShoppingCart, titulo: 'Encomende no site', texto: 'No checkout, escolha «Levantar na loja» e esta loja.' },
  { icone: PackageCheck, titulo: 'Espere pelo aviso', texto: 'Avisamos quando a encomenda estiver pronta.' },
  { icone: Store, titulo: 'Levante, sem portes', texto: 'Leve o número da encomenda ao balcão.' },
];

/** Como se levanta uma encomenda nesta loja (só nas que o fazem). */
export default function ComoLevantar({ className }) {
  return (
    <section className={className} aria-labelledby="como-levantar">
      <h2 id="como-levantar" className="text-lg font-semibold">Levantar aqui a sua encomenda</h2>
      <ol className="mt-4 grid gap-4 sm:grid-cols-3 sm:gap-6">
        {PASSOS.map(({ icone: Icone, titulo, texto }, i) => (
          <li key={titulo} className="flex gap-3 sm:block">
            <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary')}><Icone className="h-5 w-5" aria-hidden="true" /></span>
            <span className="block sm:mt-3">
              <span className="block text-sm font-semibold"><span className="sr-only">{i + 1}. </span>{titulo}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{texto}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
