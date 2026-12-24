// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { m as motion } from 'framer-motion';
import { BookOpen } from '@/icones';
import { ProductGrid } from '@/components/ProductCard';
import { PRODUCT_GRID_CLASS } from '@/lib/productGrid';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * A grelha de livros da loja, das categorias e das sugestões. A pesquisa e os filtros são da página que a usa: a que aqui
 * havia repetia os da loja, só procurava dentro do que já estava no ecrã e não perdoava um acento.
 */
const ProductsList = ({ products = [], isLoading, onCartOpen, viewMode = 'grid', onQuickView, skeletonCount = 8, intercalar = null }) => {
  if (isLoading) {
    // O esqueleto usa a classe `product-grid` e as mesmas colunas da grelha real, e tantos
    // cartões quantos a página vai mostrar. Antes eram 8 fixos, numa grelha com outras
    // colunas: quando os 24 produtos chegavam, a página crescia de repente e empurrava tudo
    // o que estava abaixo. Um esqueleto com a forma errada desloca tanto como não ter nenhum.
    return (
      <div
        className={viewMode === 'list' ? 'product-grid grid grid-cols-1 gap-6' : PRODUCT_GRID_CLASS}
        role="status"
        aria-busy="true"
        aria-label="A carregar livros"
      >
        {Array.from({ length: skeletonCount }, (_, i) => (
          <div key={i} className="space-y-4">
            <Skeleton className="aspect-2/3 w-full rounded-xl" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
          </div>
        ))}
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 py-16 text-center">
        <BookOpen className="mx-auto mb-3 h-10 w-10 text-muted-foreground/40" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">Ainda não há livros aqui.</p>
      </div>
    );
  }

  return (
    <motion.div layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="transition-all duration-base">
      <ProductGrid products={products} isLoading={false} onCartOpen={onCartOpen} viewMode={viewMode} onQuickView={onQuickView} intercalar={intercalar} />
    </motion.div>
  );
};

export default ProductsList;
