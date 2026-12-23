// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useMemo, useState } from 'react';
import { Plus } from '@/icones';
import { Button } from '@/components/ui/button';
import { getProducts } from '@/api/EcommerceApi';
import { capaGerada } from '@/lib/capaGerada';
import { sugestoesDoCarrinho } from '@/lib/sugestoesDoCarrinho';
import { useCart } from '@/hooks/useCart';
import { useToast } from '@/hooks/use-toast';

/**
 * «Leve também», no carrinho: três livros da mesma colecção, autor ou género dos que lá estão. Quando falta pouco para os
 * portes grátis, vêm à frente os que lá chegam, e isso diz-se. Juntar é um toque, sem sair do carrinho.
 */
export default function LeveTambem({ faltaParaPortesGratis = 0 }) {
  const { cartItems, addToCart } = useCart();
  const { toast } = useToast();
  const [catalogo, setCatalogo] = useState([]);

  useEffect(() => {
    let vivo = true;
    getProducts({}).then(({ products }) => { if (vivo) setCatalogo(products || []); }).catch(() => {});
    return () => { vivo = false; };
  }, []);

  const lista = useMemo(
    () => sugestoesDoCarrinho(cartItems, catalogo, { falta: faltaParaPortesGratis }),
    [cartItems, catalogo, faltaParaPortesGratis],
  );
  if (!lista.length) return null;

  const juntar = async (produto) => {
    const v = produto.variants[0];
    try {
      await addToCart(produto, v, 1, v.inventory_quantity, { silent: true });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível juntar', description: e.message });
    }
  };

  return (
    <section aria-labelledby="leve-tambem" className="pt-2">
      <h3 id="leve-tambem" className="mb-1 text-sm font-semibold">Leve também</h3>
      <ul className="divide-y divide-border">
        {lista.map(({ produto, portesGratis }) => {
          const v = produto.variants[0];
          return (
            <li key={produto.id} className="flex items-center gap-3 py-2.5">
              <img
                src={produto.image || capaGerada(produto)}
                alt=""
                loading="lazy"
                className="h-14 w-10 shrink-0 rounded-md bg-muted object-cover"
                onError={(e) => { e.target.onerror = null; e.target.src = capaGerada(produto); }}
              />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm leading-snug">{produto.title}</p>
                <p className="text-xs">
                  <span className="font-semibold tabular-nums text-primary">{v.sale_price_formatted || v.price_formatted}</span>
                  {portesGratis && <span className="ml-1.5 text-emerald-700 dark:text-emerald-400">e os portes ficam grátis</span>}
                </p>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={() => juntar(produto)} className="h-10 shrink-0 sm:h-8" aria-label={`Juntar ${produto.title}`}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Juntar
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
