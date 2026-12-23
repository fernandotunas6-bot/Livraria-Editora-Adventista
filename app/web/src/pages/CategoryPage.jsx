// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useState } from 'react';
import EspacoAnuncio, { trazerEspacoAnuncio } from '@/components/anuncios/EspacoAnuncioLazy';
import { Helmet } from 'react-helmet';
import { useParams, Link, useLocation } from 'react-router-dom';
import { ChevronRight } from '@/icones';
import { Button } from '@/components/ui/button';
import { useProductFilters } from '@/hooks/useProductFilters.jsx';
import CatalogToolbar from '@/components/catalog/CatalogToolbar.jsx';
import FiltrosActivos, { filtrosActivos } from '@/components/catalog/FiltrosActivos.jsx';
import ProductsList from '@/components/ProductsList.jsx';
import CatalogInfiniteTail from '@/components/CatalogInfiniteTail';
import { useCatalogWindow } from '@/hooks/useCatalogWindow';
import FilterPanel from '@/components/FilterPanel.jsx';
import MobileFilterDrawer from '@/components/catalog/MobileFilterDrawer.jsx';
import Header from '@/components/Header.jsx';
import { pageTitle } from '@/lib/brand';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import PageBannerSlider from '@/components/PageBannerSlider';

const CategoryPage = () => {
  const { category } = useParams();
  
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);
  const closeMobileFilters = useCallback(() => setIsMobileFilterOpen(false), []);

  const {
    availableFilters,
    sortedProducts,
    sortBy,
    setSortBy,
    activeFilters,
    updateFilter,
    updateOptionFilter,
    clearFilters,
    filterCount,
    isLoading
  } = useProductFilters(category);


  // O endereço traz a categoria como slug ("catalogo-geral"): mostra-se com espaços e
  // maiúscula inicial. A página vinha do modelo inicial em inglês; ficou em português.
  const categoryName = category
    ? decodeURIComponent(category).replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase())
    : 'Livros';

  // A ordem vem do `useProductFilters` (lib/productSort.js), a mesma da loja. Antes esta
  // página tinha a sua: três critérios em vez de oito, e um "Novidades" que ordenava ao
  // contrário do da loja — `(a.order) - (b.order)`, ou seja os livros mais antigos à frente,
  // com o mesmo nome no ecrã.
  const location = useLocation();
  const catalog = useCatalogWindow({
    items: sortedProducts,
    ready: !isLoading,
    resetKey: `${category}|${location.search}|${sortBy}`,
  });

  const escolhidos = filtrosActivos(activeFilters, { updateFilter, updateOptionFilter, disponiveis: availableFilters, fixa: category || null });

  return (
    <>
      <Helmet>
        <title>{pageTitle(categoryName)}</title>
        <meta name="description" content={`Livros de ${categoryName} na Livraria Adventista: preços em kwanzas, entrega em Angola.`} />
      </Helmet>

      <Header onCartOpen={() => setIsCartOpen(true)} />
      <ShoppingCart isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} />

      <PageBannerSlider contentClassName="text-left">
        <nav aria-label="Caminho" className="mb-2 flex items-center gap-2 text-sm text-white/75">
          <Link to="/" className="-my-1.5 inline-block py-1.5 transition-colors hover:text-white">Início</Link>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
          <Link to="/shop" className="-my-1.5 inline-block py-1.5 transition-colors hover:text-white">Loja</Link>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
          <span className="text-white" aria-current="page">{categoryName}</span>
        </nav>
        <h1 className="mb-2 text-3xl font-bold leading-tight md:text-4xl/tight">{categoryName}</h1>
        <p className="max-w-xl text-base text-white/85">Os livros desta categoria, com filtros e ordenação</p>
      </PageBannerSlider>

      <main className="container-custom py-12 min-h-screen">
        {escolhidos.length === 0 && <EspacoAnuncio posicao="loja-topo" className="mb-8" />}
        <div className="flex flex-col lg:flex-row gap-8">
          <aside className="hidden lg:block w-64 shrink-0">
            <div className="sticky top-24 bg-card border border-border rounded-xl p-6">
              <FilterPanel 
                availableFilters={availableFilters}
                activeFilters={activeFilters}
                updateFilter={updateFilter}
                updateOptionFilter={updateOptionFilter}
                clearFilters={clearFilters}
                filterCount={filterCount}
              />
            </div>
          </aside>

          {/* `min-w-0`: sem isto uma coluna flexível não encolhe abaixo do conteúdo mais
              largo que tem dentro, e qualquer fila que deslize na horizontal (os filtros
              escolhidos, um título comprido) alargava a página toda no telemóvel. */}
          <div className="flex-1 min-w-0">
            <CatalogToolbar
              className="mb-6"
              total={sortedProducts.length}
              shownFrom={1}
              shownTo={catalog.isMobile ? catalog.visible.length : sortedProducts.length}
              shownCount={catalog.isMobile ? catalog.visible.length : sortedProducts.length}
              sortBy={sortBy}
              onSortChange={setSortBy}
              filterCount={filterCount}
              onOpenFilters={() => setIsMobileFilterOpen(true)}
            />

            <FiltrosActivos lista={escolhidos} onLimpar={clearFilters} className="mb-5" />

            {!isLoading && sortedProducts.length === 0 ? (
              <div className="rounded-2xl border border-border bg-card px-5 py-14 text-center">
                <h2 className="mb-1 text-lg font-semibold">Nenhum livro com estes filtros</h2>
                <p className="mb-5 text-sm text-muted-foreground">Retire um dos filtros ou veja o catálogo inteiro.</p>
                <div className="flex flex-wrap justify-center gap-2">
                  {escolhidos.length > 0 && <Button onClick={clearFilters} variant="outline" className="h-11">Limpar os filtros</Button>}
                  <Button asChild className="btn-primary h-11"><Link to="/shop">Ver toda a loja</Link></Button>
                </div>
              </div>
            ) : (
              catalog.isMobile ? (
                <>
                  <ProductsList products={catalog.visible} isLoading={isLoading} />
                  {!isLoading && (
                    <CatalogInfiniteTail
                      sentinelRef={catalog.infinite.sentinelRef}
                      hasMore={catalog.infinite.hasMore}
                      loadMore={catalog.infinite.loadMore}
                      shown={catalog.visible.length}
                      total={sortedProducts.length}
                      onClearFilters={filterCount > 0 ? clearFilters : undefined}
                    />
                  )}
                </>
              ) : (
                <ProductsList products={sortedProducts} isLoading={isLoading} />
              )
            )}
          </div>
        </div>

        {/* Filtros do telemóvel: "Ver N livros" preso ao fundo (components/catalog/MobileFilterDrawer). */}
        <MobileFilterDrawer
          open={isMobileFilterOpen}
          onClose={closeMobileFilters}
          titleId="titulo-filtros-categoria"
          count={sortedProducts.length}
          filterCount={filterCount}
          onClear={clearFilters}
        >
          <FilterPanel
            availableFilters={availableFilters}
            activeFilters={activeFilters}
            updateFilter={updateFilter}
            updateOptionFilter={updateOptionFilter}
            clearFilters={clearFilters}
            filterCount={filterCount}
          />
        </MobileFilterDrawer>
      </main>

      {/* No telemóvel o rodapé curto, no computador o completo (ver components/Footer.jsx). */}
      <Footer />
    </>
  );
};

export default CategoryPage;

/** O que falta trazer antes de montar esta página, se ela for a primeira (main.jsx). */
export const antesDeMontar = trazerEspacoAnuncio;
