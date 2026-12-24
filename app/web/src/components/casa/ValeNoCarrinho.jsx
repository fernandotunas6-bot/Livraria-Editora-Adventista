// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { Gift } from '@/icones';
import { formatCurrency } from '@/api/EcommerceApi';
import { descontoDoVale, valesQueServem } from '@/lib/vales';

/**
 * O vale da casa nas contas do carrinho: propõe o que mais desconta, e a pessoa decide. Com vales que ainda não chegam ao
 * mínimo, diz quanto falta. Sem vales, não ocupa nada.
 */
export default function ValeNoCarrinho({ vales, linhas, escolhido, onEscolher }) {
  if (!vales?.length) return null;
  if (escolhido) {
    return (
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1 text-muted-foreground">
          <Gift className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" /> Vale da casa
          <button type="button" onClick={() => onEscolher(null)} className="ml-1 rounded px-1 py-1 text-xs font-medium text-primary underline-offset-2 hover:underline">Tirar</button>
        </span>
        <span className="font-medium text-green-700">−{formatCurrency(descontoDoVale(linhas, escolhido.valor) * 100)}</span>
      </div>
    );
  }
  const [melhor] = valesQueServem(vales, linhas);
  if (melhor) {
    return (
      <button type="button" onClick={() => onEscolher(melhor)} className="-mx-2 flex w-[calc(100%+1rem)] items-center justify-between gap-2 rounded-lg bg-primary/5 px-2 py-2 text-left hover:bg-primary/10">
        <span className="flex min-w-0 items-center gap-1.5"><Gift className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> <span className="truncate">Tem um vale de <strong>{formatCurrency(melhor.valor * 100)}</strong></span></span>
        <span className="shrink-0 text-sm font-semibold text-primary">Usar o vale</span>
      </button>
    );
  }
  const subtotal = linhas.reduce((s, l) => s + Math.round(l.price * 100) * l.quantity, 0);
  const perto = vales.filter((v) => new Date(v.valido_ate) > new Date() && v.minimo * 100 > subtotal).sort((a, b) => a.minimo - b.minimo)[0];
  if (!perto || !linhas.length) return null;
  return <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Gift className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Faltam {formatCurrency(perto.minimo * 100 - subtotal)} para usar o seu vale de {formatCurrency(perto.valor * 100)}.</p>;
}
