// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState, useEffect, useMemo } from 'react';
import { Helmet } from 'react-helmet';
import { Link, useParams } from 'react-router-dom';
import { m as motion } from 'framer-motion';
import { ChevronRight, BookOpen, Filter, X } from '@/icones';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import ShoppingCart from '@/components/ShoppingCart';
import ProductCard from '@/components/ProductCard';
import { PRODUCT_GRID_CLASS } from '@/lib/productGrid';
import { useCatalogWindow } from '@/hooks/useCatalogWindow';
import CatalogInfiniteTail from '@/components/CatalogInfiniteTail';
import QuickViewModal from '@/components/QuickViewModal';
import { pageTitle } from '@/lib/brand';
import { getCollections } from '@/api/PlatformApi';
import { getCollectionProducts, getProducts } from '@/api/EcommerceApi';
import { ehGeneroGeral } from '@/lib/bookConstants';
import EspacoAnuncio from '@/components/anuncios/EspacoAnuncioLazy';
import CatalogToolbar from '@/components/catalog/CatalogToolbar.jsx';
import { DEFAULT_SORT, canGroupByType, groupByType, normalizeSort, sortProducts } from '@/lib/productSort';
import { Button } from '@/components/ui/button';
import PageBannerSlider from '@/components/PageBannerSlider';

// Normalized helper to avoid accent differences matching (e.g. "Religião" vs "religiao")
const getNormalizedGenre = (genre) => {
  if (!genre) return '';
  return genre.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
};

const CATEGORY_MAPPINGS = {
  educational: ['educacao', 'saude', 'familia', 'educativo', 'juvenil'],
  inspirational: ['religiao', 'devocional', 'biografia', 'inspiracional'],
  children: ['infantil', 'criancas', 'infanto-juvenil']
};

/**
 * As células que sobram na última fila da grelha (duas colunas no tablet, três no computador): a publicidade ocupa-as, em
 * vez de um buraco. Com a fila cheia, faz a sua própria fila.
 */
export function celulasLivres(quantas) {
  const tablet = quantas % 2 === 0 ? 'sm:col-span-2' : 'sm:col-span-1';
  return `${tablet} ${{ 0: 'lg:col-span-3', 1: 'lg:col-span-2', 2: 'lg:col-span-1' }[quantas % 3]}`;
}

/** Os géneros do catálogo com o número de livros, e o menu «Géneros» por baixo das coleções. */
function PorGenero() {
  const [generos, setGeneros] = useState([]);
  useEffect(() => {
    let vivo = true;
    getProducts().then(({ products }) => {
      if (!vivo) return;
      const conta = new Map();
      for (const p of products) {
        const g = p.type?.value;
        if (g && !ehGeneroGeral(g)) conta.set(g, (conta.get(g) || 0) + 1);
      }
      setGeneros([...conta.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt')));
    }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  if (!generos.length) return null;
  return (
    <section aria-labelledby="por-genero">
      <h2 id="por-genero" className="text-2xl font-semibold">Por género</h2>
      <ul className="mt-4 grid grid-cols-1 gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
        {generos.map(([nome, quantos]) => (
          <li key={nome} className="border-b border-border">
            <Link to={`/shop?category=${encodeURIComponent(nome)}`} className="group flex min-h-12 items-center justify-between gap-4 py-2.5">
              <span className="font-medium group-hover:text-primary">{nome}</span>
              <span className="text-sm tabular-nums text-muted-foreground">{quantos}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function CollectionsPage() {
  const { slug } = useParams();
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [collections, setCollections] = useState([]);
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Filtering and Modal States
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [quickView, setQuickView] = useState(null);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const activeCollection = slug
    ? collections.find((c) => c.slug === slug || c.id === slug)
    : null;

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const cols = await getCollections();
        setCollections(cols);
        if (slug) {
          const col = cols.find((c) => c.slug === slug || c.id === slug);
          if (col) {
            // A mesma conversão da loja e da ficha do produto (ver `getCollectionProducts`):
            // a conversão própria que aqui estava partia o carrinho e mostrava preços e
            // disponibilidade diferentes dos do resto do site.
            setBooks(await getCollectionProducts(col.id));
            // Reset filters on collection change
            setSelectedCategory('all');
          }
        }
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [slug]);

  // Pre-calculate category counts
  const counts = useMemo(() => {
    let educational = 0;
    let inspirational = 0;
    let children = 0;

    books.forEach((book) => {
      // Num produto o género está em `type.value` — a conversão de sempre põe-no lá.
      const g = getNormalizedGenre(book.type?.value);
      if (CATEGORY_MAPPINGS.educational.includes(g)) educational++;
      if (CATEGORY_MAPPINGS.inspirational.includes(g)) inspirational++;
      if (CATEGORY_MAPPINGS.children.includes(g)) children++;
    });

    return { educational, inspirational, children };
  }, [books]);

  // Filter books based on active category
  const filteredBooks = useMemo(() => {
    if (selectedCategory === 'all') return books;
    const allowed = CATEGORY_MAPPINGS[selectedCategory] || [];
    return books.filter((book) => {
      const g = getNormalizedGenre(book.type?.value);
      return allowed.includes(g);
    });
  }, [books, selectedCategory]);

  // Ordenação, a mesma da loja e das categorias (lib/productSort.js). Esta página não tinha
  // nenhuma: ficava na ordem fixa que o servidor devolve, e quem quisesse ver a colecção pelo
  // preço tinha de ir à loja e filtrar por colecção.
  const [sortBy, setSortByState] = useState(DEFAULT_SORT);
  const setSortBy = (v) => setSortByState(normalizeSort(v));
  const [grouped, setGrouped] = useState(false);

  const sortedBooks = useMemo(() => sortProducts(filteredBooks, sortBy), [filteredBooks, sortBy]);
  const podeAgrupar = useMemo(() => canGroupByType(sortedBooks), [sortedBooks]);

  // Telemóvel: a coleção cresce ao deslizar, como a loja; desktop: inteira, como sempre.
  const catalog = useCatalogWindow({
    items: sortedBooks,
    ready: !loading,
    resetKey: `${slug || ''}|${selectedCategory}|${sortBy}`,
  });

  const grupos = useMemo(
    () => (grouped && podeAgrupar ? groupByType(catalog.visible, sortBy) : []),
    [grouped, podeAgrupar, catalog.visible, sortBy],
  );

  return (
    <>
      <Helmet>
        <title>{pageTitle(activeCollection ? activeCollection.title : 'Coleções')}</title>
        {activeCollection?.seo_description && (
          <meta name="description" content={activeCollection.seo_description} />
        )}
      </Helmet>
      <Header onCartOpen={() => setIsCartOpen(true)} />
      <ShoppingCart isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} />

      <PageBannerSlider contentClassName="text-left">
        <nav aria-label="Caminho" className="mb-2 flex items-center gap-2 text-sm text-white/75">
          <Link to="/" className="-my-1.5 inline-block py-1.5 hover:text-white">Início</Link>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
          {activeCollection ? (
            <>
              <Link to="/colecoes" className="-my-1.5 inline-block py-1.5 hover:text-white">Coleções</Link>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
              <span className="text-white" aria-current="page">{activeCollection.title}</span>
            </>
          ) : (
            <span className="text-white" aria-current="page">Coleções</span>
          )}
        </nav>
        <h1 className="mb-2 text-3xl font-bold leading-tight md:text-4xl/tight">
          {activeCollection ? activeCollection.title : 'Coleções de Livros'}
        </h1>
        <p className="max-w-xl text-base text-white/85">
          {activeCollection
            ? (activeCollection.marketing_tagline || activeCollection.description?.replace(/<[^>]+>/g, '').slice(0, 200))
            : 'Explore catálogos temáticos seleccionados para fortalecer a sua fé e conhecimento.'}
        </p>
      </PageBannerSlider>

      <main className="min-h-screen bg-background">
        <section className="container-custom py-12">
          {loading ? (
            <p className="text-center text-muted-foreground py-20">A carregar...</p>
          ) : !slug ? (
            <div className="space-y-16">
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {collections.map((col, i) => (
                  <motion.div
                    key={col.id}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.05 }}
                  >
                    <Link
                      to={`/colecoes/${col.slug || col.id}`}
                      className="group block bg-card border rounded-2xl overflow-hidden hover:shadow-lg hover:border-primary/30 transition-all"
                    >
                      {col.cover ? (
                        <img src={col.cover} alt={col.title} className="w-full h-44 object-cover group-hover:scale-105 transition-transform duration-base" />
                      ) : (
                        <div className="w-full h-44 bg-linear-to-br from-primary/20 to-[#0c4a6e]/20 flex items-center justify-center">
                          <BookOpen className="h-12 w-12 text-primary/50" />
                        </div>
                      )}
                      <div className="p-5">
                        <h2 className="font-bold text-lg group-hover:text-primary transition-colors">{col.title}</h2>
                        {col.marketing_tagline && (
                          <p className="text-sm text-muted-foreground mt-1">{col.marketing_tagline}</p>
                        )}
                        {col.featured && (
                          <span className="inline-block mt-2 text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">Destaque</span>
                        )}
                      </div>
                    </Link>
                  </motion.div>
                ))}
                {collections.length > 0 && (
                  <EspacoAnuncio posicao="coluna" className={celulasLivres(collections.length)} />
                )}
                {collections.length === 0 && (
                  <p className="col-span-full text-center text-muted-foreground py-16">
                    Nenhuma coleção disponível de momento.
                  </p>
                )}
              </div>
              <PorGenero />
            </div>
          ) : activeCollection ? (
            <div className="flex flex-col lg:flex-row gap-8">
              {/* Category Filtering Sidebar */}
              <aside className="w-full lg:w-64 shrink-0">
                {/* Desktop Sidebar Panel */}
                <div className="hidden lg:block bg-card border rounded-2xl p-5 shadow-xs space-y-4">
                  <h3 className="rotulo text-foreground">Filtrar categoria</h3>
                  <div className="space-y-1">
                    {[
                      { id: 'all', label: 'Todos os Livros', count: books.length },
                      { id: 'educational', label: 'Educativos', count: counts.educational },
                      { id: 'inspirational', label: 'Inspiracionais', count: counts.inspirational },
                      { id: 'children', label: 'Infantis', count: counts.children }
                    ].map((cat) => (
                      <button
                        key={cat.id}
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`w-full flex items-center justify-between text-left px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                          selectedCategory === cat.id
                            ? 'bg-primary/10 text-primary font-bold'
                            : 'hover:bg-muted text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <span>{cat.label}</span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${selectedCategory === cat.id ? 'bg-primary/20 text-primary' : 'bg-muted text-muted-foreground'}`}>
                          {cat.count}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Mobile Filter Action Area */}
                <div className="lg:hidden flex items-center justify-between bg-card border rounded-xl p-4 shadow-xs">
                  <div className="flex items-center gap-2">
                    <Filter className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-bold text-foreground">Filtro Ativo</span>
                  </div>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => setMobileFilterOpen(true)}
                    className="rounded-full text-xs"
                  >
                    Filtrar ({selectedCategory === 'all' ? 'Todos' : selectedCategory === 'educational' ? 'Educativo' : selectedCategory === 'inspirational' ? 'Inspiracional' : 'Infantil'})
                  </Button>
                </div>

                {/* Mobile Slide-out Drawer */}
                {mobileFilterOpen && (
                  <div className="fixed inset-0 z-50 bg-black/60 lg:hidden flex justify-end">
                    <div className="bg-background w-80 h-full p-6 pt-[calc(1.5rem+env(safe-area-inset-top,0px))] shadow-2xl flex flex-col animate-in slide-in-from-right duration-base">
                      <div className="flex items-center justify-between border-b pb-4 mb-6">
                        <h3 className="text-lg font-bold text-foreground">Filtrar por Categoria</h3>
                        <Button variant="ghost" size="icon" onClick={() => setMobileFilterOpen(false)}>
                          <X className="h-5 w-5" />
                        </Button>
                      </div>
                      <div className="space-y-2 flex-1 overflow-y-auto">
                        {[
                          { id: 'all', label: 'Todos os Livros', count: books.length },
                          { id: 'educational', label: 'Educativos', count: counts.educational },
                          { id: 'inspirational', label: 'Inspiracionais', count: counts.inspirational },
                          { id: 'children', label: 'Infantis', count: counts.children }
                        ].map((cat) => (
                          <button
                            key={cat.id}
                            onClick={() => {
                              setSelectedCategory(cat.id);
                              setMobileFilterOpen(false);
                            }}
                            className={`w-full flex items-center justify-between text-left px-4 py-3 rounded-xl text-sm font-semibold transition-all ${
                              selectedCategory === cat.id
                                ? 'bg-primary/10 text-primary font-bold'
                                : 'hover:bg-muted text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            <span>{cat.label}</span>
                            <span className={`text-xs px-2 py-0.5 rounded-full ${selectedCategory === cat.id ? 'bg-primary/20 text-primary' : 'bg-muted text-muted-foreground'}`}>
                              {cat.count}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </aside>

              {/* Books Grid. `min-w-0` para a coluna poder encolher: sem isso, qualquer fila
                  que deslize na horizontal alarga a página no telemóvel (achado 68). */}
              <div className="flex-1 min-w-0">
                {sortedBooks.length > 0 ? (
                  <>
                    <CatalogToolbar
                      className="mb-6"
                      total={sortedBooks.length}
                      shownFrom={1}
                      shownTo={catalog.visible.length}
                      shownCount={catalog.visible.length}
                      sortBy={sortBy}
                      onSortChange={setSortBy}
                      grouped={grouped}
                      onGroupedChange={setGrouped}
                      canGroup={podeAgrupar}
                    />
                    {grupos.length > 0 ? (
                      <div className="space-y-10">
                        {grupos.map((grupo) => (
                          <section key={grupo.value} aria-labelledby={`grupo-col-${grupo.value}`}>
                            <div className="mb-4 flex items-baseline gap-2 border-b border-border pb-2">
                              <h2 id={`grupo-col-${grupo.value}`} className="text-lg font-semibold">{grupo.label}</h2>
                              <span className="text-sm text-muted-foreground tabular-nums">{grupo.products.length}</span>
                            </div>
                            <div className={PRODUCT_GRID_CLASS}>
                              {grupo.products.map((book) => (
                                <ProductCard
                                  key={book.id}
                                  product={book}
                                  onQuickView={setQuickView}
                                  onCartOpen={() => setIsCartOpen(true)}
                                />
                              ))}
                            </div>
                          </section>
                        ))}
                      </div>
                    ) : (
                      <div className={PRODUCT_GRID_CLASS}>
                        {catalog.visible.map((book) => (
                          <ProductCard
                            key={book.id}
                            product={book}
                            onQuickView={setQuickView}
                            onCartOpen={() => setIsCartOpen(true)}
                          />
                        ))}
                      </div>
                    )}
                    {catalog.isMobile && (
                      <CatalogInfiniteTail
                        sentinelRef={catalog.infinite.sentinelRef}
                        hasMore={catalog.infinite.hasMore}
                        loadMore={catalog.infinite.loadMore}
                        shown={catalog.visible.length}
                        total={sortedBooks.length}
                        onClearFilters={selectedCategory !== 'all' ? () => setSelectedCategory('all') : undefined}
                      />
                    )}
                  </>
                ) : (
                  <div className="text-center py-20 bg-card border rounded-2xl">
                    <BookOpen className="h-12 w-12 mx-auto text-muted-foreground/60 mb-3" />
                    <p className="text-muted-foreground font-medium">Nenhum livro encontrado nesta categoria.</p>
                    <Button onClick={() => setSelectedCategory('all')} size="sm" variant="outline" className="mt-4 rounded-md">
                      Limpar Filtros
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p className="text-center text-muted-foreground py-16">Coleção não encontrada.</p>
          )}
        </section>
      </main>

      <QuickViewModal 
        product={quickView} 
        open={!!quickView} 
        onClose={() => setQuickView(null)} 
        onCartOpen={() => setIsCartOpen(true)} 
      />

      {/* No telemóvel o rodapé curto, no computador o completo (ver components/Footer.jsx). */}
      <Footer />
    </>
  );
}
