// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import EspacoAnuncio, { trazerEspacoAnuncio } from '@/components/anuncios/EspacoAnuncioLazy';
import { Helmet } from 'react-helmet';
import { Link, useLocation, useNavigationType } from 'react-router-dom';
import { m as motion } from 'framer-motion';
import { Sparkles, ChevronRight, ChevronLeft } from '@/icones';
import { Button } from '@/components/ui/button';
import { useProductFilters } from '@/hooks/useProductFilters.jsx';
import CatalogToolbar from '@/components/catalog/CatalogToolbar.jsx';
import PesquisaDaLoja from '@/components/catalog/PesquisaDaLoja.jsx';
import FiltrosActivos, { filtrosActivos } from '@/components/catalog/FiltrosActivos.jsx';
import SemResultados from '@/components/catalog/SemResultados.jsx';
import ProductsList from '@/components/ProductsList.jsx';
import FilterPanel from '@/components/FilterPanel.jsx';
import MobileFilterDrawer from '@/components/catalog/MobileFilterDrawer.jsx';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import ShopHeroBackground from '@/components/ShopHeroBackground';
import { FilterChip } from '@/components/ui/filter-chip';
import QuickViewModal from '@/components/QuickViewModal';
import { getProduct } from '@/api/EcommerceApi';
import { pageTitle } from '@/lib/brand';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { applyShopTheme, shopDefaults } from '@/lib/shopTheme';
import { MOTION } from '@/lib/motion';
import { veioDoHtml } from '@/lib/arranque';
import { useIsMobile } from '@/hooks/use-mobile';
import { useInfiniteList } from '@/hooks/useInfiniteList';
import { readPlace, useScrollMemory } from '@/hooks/useScrollMemory';
import CatalogInfiniteTail from '@/components/CatalogInfiniteTail';
import { porPaginaCompleto, shopDensityClass } from '@/lib/productGrid';
import { ECRA_LARGO, useConsultaDeEcra } from '@/hooks/useConsultaDeEcra';
import { DEFAULT_SORT, canGroupByType, groupByType, normalizeSort } from '@/lib/productSort';

/** A publicidade entre os livros: duas filas de cinco no computador, cinco de duas no telemóvel, e a banda. */
const BANDA_ENTRE_OS_LIVROS = { depois: 10, elemento: <EspacoAnuncio posicao="loja-meio" className="col-span-full" /> };

const ShopPage = () => {
  const { settings } = useSiteSettings();
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [semEntrada] = useState(veioDoHtml);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);
  const closeMobileFilters = useCallback(() => setIsMobileFilterOpen(false), []);
  // Páginas a sério em vez do "carregar mais", que empilhava 24 → 48 → 72 → 102 na mesma
  // página: num telemóvel isso é uma lista interminável onde se perde o lugar.
  const [page, setPage] = useState(1);
  const gridTopRef = useRef(null);

  const shop = {
    ...shopDefaults,
    ...settings,
    shop_per_page: Number(settings.shop_per_page) || shopDefaults.shop_per_page,
    shop_grid_columns: Number(settings.shop_grid_columns) || shopDefaults.shop_grid_columns,
  };

  // Ao voltar de um livro, a ordenação, a vista e a densidade voltam como estavam (não vivem
  // no URL). Lidas antes de criar o estado, para a lista começar já na ordem certa: mudar a
  // ordem depois reiniciava a lista e a posição reposta apontava para outros livros.
  const location = useLocation();
  const navType = useNavigationType();
  const [initialPlace] = useState(() => (navType === 'POP' ? readPlace(`${location.pathname}${location.search}`) : null));

  // `?sort=` no endereço (ex.: "Ver todos" das Novidades na página inicial) escolhe a ordem;
  // hoje a ordenação vive no endereço, dentro do `useProductFilters`, por isso um link
  // partilhado mostra mesmo o que diz.
  const [urlSort] = useState(() => new URLSearchParams(location.search).get('sort') || null);
  const [viewMode, setViewMode] = useState(initialPlace?.viewMode === 'list' ? 'list' : 'grid');
  // Agrupar por tipo de produto. Só aparece quando o catálogo tem mais do que um tipo.
  const [grouped, setGrouped] = useState(false);
  // Densidade da grelha no desktop largo: a das Configurações da loja.
  const gridCols = shop.shop_grid_columns || 4;
  const [quickView, setQuickView] = useState(null);
  const [modalProduct, setModalProduct] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);

  useEffect(() => {
    applyShopTheme(settings);
  }, [settings]);




  useEffect(() => {
    if (!quickView) {
      setModalProduct(null);
      setModalLoading(false);
      return undefined;
    }
    setModalProduct(quickView);
    setModalLoading(true);
    // Abriu-se outro livro entretanto: a resposta deste já não serve (mostrava um e punha outro no carrinho).
    let vivo = true;
    getProduct(quickView.id)
      .then((p) => { if (vivo) setModalProduct(p); })
      .catch(() => {})
      .finally(() => { if (vivo) setModalLoading(false); });
    return () => { vivo = false; };
  }, [quickView]);

  const {
    allProducts,
    bookCollections,
    availableFilters,
    filteredProducts,
    sortedProducts,
    sortBy,
    setSortBy,
    activeFilters,
    updateFilter,
    updateOptionFilter,
    clearFilters,
    filterCount,
    catalogStats,
    isLoading,
  } = useProductFilters(null, { defaultSort: normalizeSort(shop.shop_default_sort, DEFAULT_SORT) });

  // A ordem reposta ao voltar atrás ganha à de omissão das Configurações, mas não ao que
  // está escrito no endereço (um link partilhado manda em tudo).
  const reposicaoFeita = useRef(false);
  useEffect(() => {
    if (reposicaoFeita.current || urlSort || !initialPlace?.sortBy) return;
    reposicaoFeita.current = true;
    setSortBy(initialPlace.sortBy);
  }, [initialPlace?.sortBy, urlSort, setSortBy]);

  // Cinco colunas (ou as da densidade escolhida) só no ecrã largo: aí a página enche a última fila.
  const ecraLargo = useConsultaDeEcra(ECRA_LARGO);
  const perPage = ecraLargo && viewMode === 'grid' ? porPaginaCompleto(shop.shop_per_page, gridCols) : shop.shop_per_page;
  const pageCount = Math.max(1, Math.ceil(sortedProducts.length / perPage));
  const currentPage = Math.min(page, pageCount);

  // Telemóvel: a lista cresce sozinha ao deslizar, em lotes do tamanho da página
  // (useInfiniteList). Desktop: as páginas numeradas de sempre. A chave de reinício são os
  // filtros escolhidos (o URL) e a ordenação — nunca os dados, para a chegada dos livros não
  // apagar o lugar reposto ao voltar atrás.
  const isMobile = useIsMobile();
  const infinite = useInfiniteList({
    total: sortedProducts.length,
    batch: perPage,
    resetKey: `${location.search}|${sortBy}`,
    enabled: isMobile && !isLoading,
  });
  // Ao voltar de um livro: os mesmos cartões, a mesma página e a mesma posição no ecrã.
  const savedPlace = useScrollMemory({
    ready: !isLoading && sortedProducts.length > 0,
    snapshot: { count: infinite.count, page: currentPage, sortBy, viewMode },
  });
  const { setCount: setInfiniteCount } = infinite;
  useEffect(() => {
    if (isLoading || !savedPlace) return;
    if (savedPlace.count) setInfiniteCount(savedPlace.count);
    if (savedPlace.page) setPage(savedPlace.page);
    // Só uma vez, quando os livros chegam.
  }, [isLoading]); // eslint-disable-line react-hooks/exhaustive-deps

  const displayProducts = isMobile
    ? sortedProducts.slice(0, infinite.count)
    : sortedProducts.slice((currentPage - 1) * perPage, currentPage * perPage);
  // No telemóvel a lista começa sempre no primeiro e vai crescendo.
  const firstShown = sortedProducts.length === 0 ? 0 : isMobile ? 1 : (currentPage - 1) * perPage + 1;
  const lastShown = isMobile ? displayProducts.length : Math.min(currentPage * perPage, sortedProducts.length);

  useEffect(() => {
    setPage(1);
  }, [filteredProducts, sortBy, filterCount, activeFilters.search]);

  // Mudar de página volta ao topo da lista; senão fica-se a meio da página seguinte.
  const goToPage = (next) => {
    const alvo = Math.min(Math.max(next, 1), pageCount);
    setPage(alvo);
    gridTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };



  // Estável entre renders: uma função criada no JSX muda de identidade a cada render e
  // anula o `memo` dos cartões, que é o que evita refazer os 24 sempre que o painel de
  // filtros abre ou a página muda.
  const handleCartOpen = useCallback(() => setIsCartOpen(true), []);

  // Densidade no desktop largo (ver lib/productGrid.js): a grelha é a mesma do resto do site.
  const gridClass = shopDensityClass(gridCols);

  // Agrupar por tipo só se houver mais do que um tipo — num catálogo só de livros, um título
  // "Livros" por cima de uma lista de livros não diz nada a ninguém.
  const podeAgrupar = useMemo(() => canGroupByType(sortedProducts), [sortedProducts]);
  // Os grupos são dos produtos **que estão nesta página**: agrupar a lista inteira e depois
  // cortar daria grupos com buracos, e a paginação deixava de corresponder ao que se vê.
  const grupos = useMemo(
    () => (grouped && podeAgrupar ? groupByType(displayProducts, sortBy) : []),
    [grouped, podeAgrupar, displayProducts, sortBy],
  );


  const heroTitle = shop.shop_hero_title || shopDefaults.shop_hero_title;
  const heroSubtitle = shop.shop_hero_subtitle || shop.tagline || shopDefaults.shop_hero_subtitle;
  const heroBadge = shop.shop_hero_badge || shopDefaults.shop_hero_badge;

  const escolhidos = filtrosActivos(activeFilters, { updateFilter, updateOptionFilter, disponiveis: availableFilters, coleccoes: bookCollections });
  // Quem procura ou filtra quer ver os livros: o anúncio só fica na loja sem nada escolhido.
  const aVerTudo = escolhidos.length === 0;

  // Um género escolhido na fila de cima (que fica presa ao topo) a meio da lista: a lista nova vê-se do princípio.
  const irParaOsResultados = useCallback(() => {
    requestAnimationFrame(() => {
      const alvo = gridTopRef.current;
      if (alvo && alvo.getBoundingClientRect().top < 0) alvo.scrollIntoView({ block: 'start' });
    });
  }, []);
  // O género que filtra pode estar fora do ecrã, à direita da fila: traz-se para a vista (só a fila anda, nunca a página).
  const filaRef = useRef(null);
  const generoActivo = `${activeFilters.categories.join()}|${activeFilters.promocao}`;
  useEffect(() => {
    const fila = filaRef.current;
    const pilula = fila?.querySelector('[aria-pressed="true"]');
    if (!pilula) return;
    const { left, right } = pilula.getBoundingClientRect();
    const caixa = fila.getBoundingClientRect();
    if (left < caixa.left || right > caixa.right) fila.scrollTo?.({ left: fila.scrollLeft + left - caixa.left - 16 });
  }, [generoActivo, availableFilters.genres.length]);
  const procurar = useCallback((v) => updateFilter('search', v), [updateFilter]);
  const verGenero = useCallback((g) => { updateFilter('search', ''); updateFilter('categories', [g]); }, [updateFilter]);
  const verAutor = useCallback((a) => { updateFilter('search', ''); updateFilter('author', a); }, [updateFilter]);
  const soPesquisa = () => { const termo = activeFilters.search; clearFilters(); updateFilter('search', termo); };

  return (
    <>
      <Helmet>
        <title>{pageTitle(heroTitle)}</title>
        <meta name="description" content={heroSubtitle} />
      </Helmet>

      <Header onCartOpen={handleCartOpen} />
      <ShoppingCart isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} />

      {/* Hero personalizável com fundo configurável */}
      <ShopHeroBackground settings={shop}>
        <motion.div initial={semEntrada ? false : { opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <div className="flex items-center gap-2 text-white/70 text-sm mb-2">
              <Sparkles className="h-4 w-4" />
              <span>{heroBadge}</span>
              <span className="text-white/40">·</span>
              <Link to="/" className="-my-1.5 inline-block py-1.5 hover:text-white transition-colors">Início</Link>
              <ChevronRight className="h-3 w-3" />
              <span className="text-white">Loja</span>
            </div>
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold mb-1 sm:mb-2 tracking-tight">{heroTitle}</h1>
            {/* Mais estreito do que a faixa: os livros ficam à direita, longe do texto (revisão do estilo de 27/11). */}
            <p className="text-white/85 max-w-xl text-sm line-clamp-1 sm:line-clamp-none sm:text-base mb-1 sm:mb-0">{heroSubtitle}</p>
          </motion.div>
      </ShopHeroBackground>

      <QuickViewModal
        product={modalProduct}
        loading={modalLoading}
        open={!!quickView}
        onClose={() => setQuickView(null)}
        onCartOpen={handleCartOpen}
      />

      {/* Géneros rápidos */}
      {isLoading && !availableFilters.genres?.length && (
        <div className="border-b border-border bg-muted/20" aria-hidden="true">
          {/* A mesma caixa da fila a sério: `py-3` à volta de um botão de 40px. */}
          <div className="container-custom py-3 flex gap-2 items-center overflow-hidden">
            <span className="h-4 w-14 shrink-0 rounded bg-muted" />
            {[91, 138, 125, 177].map((largura) => (
              <span key={largura} className="h-10 sm:h-8 shrink-0 rounded-full bg-muted" style={{ width: largura }} />
            ))}
          </div>
        </div>
      )}
      {availableFilters.genres?.length > 0 && (
        <div className="border-b border-border sticky top-(--header-offset,0px) z-30 bg-background/95 backdrop-blur-md shadow-xs">
          <div ref={filaRef} className="container-custom py-3 flex gap-2 overflow-x-auto scrollbar-hide items-center">
            <span className="rotulo shrink-0 mr-1 text-muted-foreground">Género:</span>
            <FilterChip
              active={activeFilters.categories.length === 0 && !activeFilters.collection && !activeFilters.promocao}
              onClick={() => { updateFilter('categories', []); updateFilter('collection', ''); updateFilter('promocao', false); irParaOsResultados(); }}
            >
              Todos ({catalogStats.total})
            </FilterChip>
            {availableFilters.promocoes > 0 && (
              <FilterChip active={activeFilters.promocao} onClick={() => { updateFilter('promocao', !activeFilters.promocao); irParaOsResultados(); }}>
                Em promoção ({availableFilters.promocoes})
              </FilterChip>
            )}
            {availableFilters.genres.map((g) => {
              const active = activeFilters.categories.includes(g);
              return (
                <FilterChip key={g} active={active} onClick={() => { updateFilter('categories', active ? [] : [g]); irParaOsResultados(); }}>
                  {g} ({availableFilters.contagens[g]})
                </FilterChip>
              );
            })}
          </div>
        </div>
      )}

      <main className="container-custom py-6 md:py-10 min-h-screen">
        <PesquisaDaLoja
          className="mb-4 md:mb-6"
          valor={activeFilters.search}
          onProcurar={procurar}
          onGenero={verGenero}
          onAutor={verAutor}
          onIrParaOsResultados={irParaOsResultados}
          catalogo={allProducts}
        />
        {aVerTudo && <EspacoAnuncio posicao="loja-topo" className="mb-6 md:mb-8" />}

        <div className="flex flex-col lg:flex-row gap-8">
          {/* Sidebar filtros */}
          <aside className="hidden lg:block w-72 shrink-0">
            <div className="scrollbar-hide sticky top-28 max-h-[calc(100dvh-8rem)] overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-xs">
              <FilterPanel
                availableFilters={availableFilters}
                activeFilters={activeFilters}
                updateFilter={updateFilter}
                updateOptionFilter={updateOptionFilter}
                clearFilters={clearFilters}
                filterCount={filterCount}
                bookCollections={bookCollections}
              />
            </div>
          </aside>

          <div className="flex-1 min-w-0">
            <CatalogToolbar
              className="mb-6"
              total={sortedProducts.length}
              shownFrom={firstShown}
              shownTo={lastShown}
              shownCount={displayProducts.length}
              noun="produto"
              nounPlural="produtos"
              sortBy={sortBy}
              onSortChange={setSortBy}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              grouped={grouped}
              onGroupedChange={setGrouped}
              canGroup={podeAgrupar}
              filterCount={filterCount}
              onOpenFilters={() => setIsMobileFilterOpen(true)}
            />

            <FiltrosActivos lista={escolhidos} onLimpar={clearFilters} className="mb-5" />

            <div ref={gridTopRef} aria-hidden="true" className="scroll-mt-24" />
            {/* Sem `key` derivada dos filtros. Tinha-a para reanimar a entrada sempre que a
                selecção mudava, mas mudar a `key` faz o React desmontar e montar de novo os
                24 cartões — o caminho mais caro possível para uma acção que o utilizador
                espera ver responder de imediato. A animação de entrada mantém-se na primeira
                montagem; a seguir, o React reconcilia pelos `key={product.id}` de cada
                cartão e reaproveita os que não mudaram. Quem muda um filtro já tem a
                contagem de resultados a dizer-lhe que mudou. */}
            {!isLoading && sortedProducts.length === 0 ? (
              <SemResultados
                termo={activeFilters.search}
                catalogo={allProducts}
                temOutrosFiltros={escolhidos.length > (activeFilters.search ? 1 : 0)}
                onSoPesquisa={soPesquisa}
                onLimpar={clearFilters}
                onCartOpen={handleCartOpen}
                onQuickView={setQuickView}
              />
            ) : grupos.length > 0 ? (
              /* Agrupado por tipo: cada grupo com o seu título e a sua grelha. Serve para
                 quando o catálogo deixa de ser só livros — um uniforme escolar entre dois
                 devocionais não ajuda quem procura leitura. */
              <div className="space-y-10">
                {grupos.map((grupo) => (
                  <section key={grupo.value} aria-labelledby={`grupo-${grupo.value}`}>
                    <div className="mb-4 flex items-baseline gap-2 border-b border-border pb-2">
                      <h2 id={`grupo-${grupo.value}`} className="text-lg font-semibold">{grupo.label}</h2>
                      <span className="text-sm text-muted-foreground tabular-nums">
                        {grupo.products.length}
                      </span>
                    </div>
                    <div className={viewMode === 'grid' ? gridClass : ''}>
                      <ProductsList
                        products={grupo.products}
                        isLoading={false}
                        onCartOpen={handleCartOpen}
                        viewMode={viewMode}
                        onQuickView={setQuickView}
                      />
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: MOTION.base, ease: MOTION.ease }}
                className={viewMode === 'grid' ? gridClass : ''}
              >
                <ProductsList
                  products={displayProducts}
                  // só no catálogo inteiro e na primeira página: quem filtrou ou procurou quer só os resultados
                  intercalar={aVerTudo && currentPage === 1 ? BANDA_ENTRE_OS_LIVROS : null}
                  isLoading={isLoading}
                  skeletonCount={perPage}
                  onCartOpen={handleCartOpen}
                  viewMode={viewMode}
                  onQuickView={setQuickView}
                />
              </motion.div>
            )}

            {/* Enquanto carrega, fica aqui um espaço com a altura da navegação de páginas.
                Sem ele, a navegação aparecia de repente no fim da lista e empurrava o rodapé
                quando os produtos terminavam de carregar. */}
            {isLoading && <div className="mt-10 h-9" aria-hidden />}

            {isMobile && !isLoading && sortedProducts.length > 0 && (
              <CatalogInfiniteTail
                sentinelRef={infinite.sentinelRef}
                hasMore={infinite.hasMore}
                loadMore={infinite.loadMore}
                shown={displayProducts.length}
                total={sortedProducts.length}
                onClearFilters={filterCount > 0 || activeFilters.search ? clearFilters : undefined}
              />
            )}

            {!isMobile && pageCount > 1 && !isLoading && (
              <nav className="mt-10 flex items-center justify-center gap-2" aria-label="Páginas do catálogo">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => goToPage(currentPage - 1)}
                  disabled={currentPage === 1}
                  aria-label="Página anterior"
                  className="min-w-11 h-11 sm:min-w-0 sm:h-8"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span className="hidden sm:inline ml-1">Anterior</span>
                </Button>

                {/* Telemóvel: só "Página 2 de 5" — uma fila de números não cabe em 375 px. */}
                <span className="sm:hidden text-sm text-muted-foreground px-2">
                  Página <strong className="text-foreground">{currentPage}</strong> de {pageCount}
                </span>

                <div className="hidden sm:flex items-center gap-1">
                  {Array.from({ length: pageCount }, (_, i) => i + 1)
                    .filter((n) => n === 1 || n === pageCount || Math.abs(n - currentPage) <= 1)
                    .map((n, i, lista) => (
                      <React.Fragment key={n}>
                        {i > 0 && n - lista[i - 1] > 1 && <span className="px-1 text-muted-foreground">…</span>}
                        <Button
                          variant={n === currentPage ? 'default' : 'outline'}
                          size="sm"
                          className={n === currentPage ? 'btn-primary w-9' : 'w-9'}
                          onClick={() => goToPage(n)}
                          aria-current={n === currentPage ? 'page' : undefined}
                          aria-label={`Página ${n}`}
                        >
                          {n}
                        </Button>
                      </React.Fragment>
                    ))}
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => goToPage(currentPage + 1)}
                  disabled={currentPage === pageCount}
                  aria-label="Página seguinte"
                  className="min-w-11 h-11 sm:min-w-0 sm:h-8"
                >
                  <span className="hidden sm:inline mr-1">Seguinte</span>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </nav>
            )}
          </div>
        </div>

        {/* Filtros do telemóvel: "Ver N livros" preso ao fundo (components/catalog/MobileFilterDrawer). */}
        <MobileFilterDrawer
          open={isMobileFilterOpen}
          onClose={closeMobileFilters}
          titleId="titulo-filtros"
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
            bookCollections={bookCollections}
          />
        </MobileFilterDrawer>
      </main>

      {/* No telemóvel o rodapé curto, no computador o completo (ver components/Footer.jsx). */}
      <Footer />
    </>
  );
};

export default ShopPage;

/** O que falta trazer antes de montar esta página, se ela for a primeira (main.jsx). */
export const antesDeMontar = trazerEspacoAnuncio;
