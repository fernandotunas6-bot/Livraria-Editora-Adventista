// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useMemo, useState } from 'react';
import { getProducts, getProduct } from '@/api/EcommerceApi';
import ProductRail from '@/components/home/ProductRail';
import QuickViewModal from '@/components/QuickViewModal';
import { buildShowcaseCategories, categoryShopLink } from '@/lib/catalogCategories';
import { capaPrimeiro, sortProducts } from '@/lib/productSort';

/**
 * Faixas que não entram na página inicial: os destaques já têm a secção própria logo acima
 * (DestaquesSemana), "Disponíveis agora" repete os outros livros todos, e "Catálogo Geral" é
 * uma etiqueta interna, não um tema que o leitor procure.
 */
const HIDDEN_ON_HOME = new Set(['destaques', 'stock', 'catalogo']);

// Quantas prateleiras a página teve da última vez, para o esqueleto ter a altura delas (29/11: a telemetria mostrou
// saltos de 0,58 e 0,92 na página inicial, no «Mais para si», que ficava logo abaixo de duas filas falsas e era
// empurrado milhares de píxeis quando chegavam as seis a dez prateleiras; sobretudo com a rede lenta).
export const PRATELEIRAS_GUARDADAS = 'inicio:prateleiras';
const PRATELEIRAS_POR_OMISSAO = 6;

export function prateleirasEsperadas(storage = globalThis.localStorage) {
  try {
    const n = Number(storage?.getItem(PRATELEIRAS_GUARDADAS));
    return Number.isInteger(n) && n >= 1 && n <= 12 ? n : PRATELEIRAS_POR_OMISSAO;
  } catch {
    return PRATELEIRAS_POR_OMISSAO;
  }
}

/** Esqueleto com a mesma forma das filas, para a página não saltar quando os livros chegam. */
function RailSkeleton() {
  return (
    <div className="container-custom py-7 md:py-9" aria-hidden="true">
      <div className="mb-4 h-7 w-48 rounded bg-muted" />
      <div className="flex gap-3 overflow-hidden sm:gap-4">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="w-[calc((100%-0.75rem)/2)] shrink-0 sm:w-[calc((100%-2rem)/3)] md:w-[calc((100%-3rem)/4)] lg:w-[calc((100%-4rem)/5)] xl:w-[calc((100%-5rem)/6)]">
            <div className="aspect-2/3 rounded-xl bg-muted" />
            <div className="mt-2 h-4 w-4/5 rounded bg-muted" />
            <div className="mt-1.5 h-4 w-1/2 rounded bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Montra da página inicial: primeiro as novidades, depois uma prateleira por tema, cada uma
 * com "Ver todos" para a loja já filtrada. A navegação por tema no topo leva a cada uma.
 */
export default function CatalogShowcase({ onCartOpen }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [modalProduct, setModalProduct] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);

  useEffect(() => {
    getProducts({})
      .then((res) => setProducts(res.products || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selected) {
      setModalProduct(null);
      setModalLoading(false);
      return undefined;
    }
    setModalProduct(selected);
    setModalLoading(true);
    // Abriu-se outro livro entretanto: a resposta deste já não serve (mostrava um e punha outro no carrinho).
    let vivo = true;
    getProduct(selected.id)
      .then((p) => { if (vivo) setModalProduct(p); })
      .catch(() => {})
      .finally(() => { if (vivo) setModalLoading(false); });
    return () => { vivo = false; };
  }, [selected]);

  const rails = useMemo(() => {
    if (!products.length) return [];
    // A ordem é a mesma da loja (lib/productSort.js). Importa porque cada prateleira tem um
    // "Ver todos" que leva à loja com esse critério: ordenar aqui de outra maneira fazia a
    // prateleira e a página a que ela leva mostrarem listas diferentes com o mesmo nome.
    //
    // "Novidades" é a chegada à livraria (`created`), não o ano de publicação — era por este
    // que a prateleira ordenava, e um clássico reeditado este mês contava como de 1950.
    // Os esgotados vão para o fim em qualquer critério, o que já era a intenção aqui.
    return [
      {
        id: 'novidades',
        title: 'Novidades',
        description: 'Os títulos mais recentes da livraria',
        // os 24 últimos a chegar, com os que já têm fotografia à frente
        books: sortProducts(products, 'newest').slice(0, 24).sort(capaPrimeiro).slice(0, 12),
        shopLink: '/shop?sort=newest',
      },
      ...buildShowcaseCategories(products)
        .filter((cat) => !HIDDEN_ON_HOME.has(cat.id))
        .map((cat) => ({ ...cat, books: sortProducts(cat.books, 'featured'), shopLink: categoryShopLink(cat) })),
    ];
  }, [products]);

  // guarda o número de prateleiras para o esqueleto da próxima visita
  useEffect(() => {
    if (!rails.length) return;
    try { localStorage.setItem(PRATELEIRAS_GUARDADAS, String(rails.length)); } catch { /* sem localStorage: fica o de omissão */ }
  }, [rails.length]);

  if (loading) {
    // A mesma forma da montra pronta: o título, os temas e tantas filas como da última vez. Assim, o que vem por baixo
    // (o «Mais para si», o rodapé) já está fora do ecrã enquanto se espera, e não salta quando os livros chegam.
    return (
      <section className="bg-background pt-6 md:pt-10" aria-busy="true" aria-label="A carregar catálogo">
        <div className="container-custom" aria-hidden="true">
          <div className="h-8 w-56 rounded bg-muted md:h-9" />
          <div className="mt-3 flex gap-2 overflow-hidden pb-1">
            {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-9 w-24 shrink-0 rounded-full bg-muted" />)}
          </div>
        </div>
        <div className="divide-y divide-border/50">
          {Array.from({ length: prateleirasEsperadas() }, (_, i) => <RailSkeleton key={i} />)}
        </div>
      </section>
    );
  }

  if (!rails.length) return null;

  return (
    <>
      <section className="bg-background pt-6 md:pt-10">
        <div className="container-custom">
          <h2 className="text-2xl font-bold tracking-tight md:text-3xl">Explore por tema</h2>
          <nav aria-label="Temas" className="mt-3 flex gap-2 overflow-x-auto pb-1 scrollbar-none [&::-webkit-scrollbar]:hidden">
            {rails.map((rail) => (
              <a
                key={rail.id}
                href={`#cat-${rail.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById(`cat-${rail.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="shrink-0 whitespace-nowrap rounded-full border border-border bg-card px-3.5 py-2 text-sm transition-colors hover:border-primary hover:text-primary"
              >
                {rail.title}
              </a>
            ))}
          </nav>
        </div>

        <div className="divide-y divide-border/50">
          {rails.map((rail) => (
            <ProductRail
              key={rail.id}
              id={rail.id}
              title={rail.title}
              description={rail.description}
              products={rail.books}
              shopLink={rail.shopLink}
              onCartOpen={onCartOpen}
              onQuickView={setSelected}
            />
          ))}
        </div>

      </section>

      <QuickViewModal
        product={modalProduct}
        loading={modalLoading}
        open={!!selected}
        onClose={() => setSelected(null)}
        onCartOpen={onCartOpen}
      />
    </>
  );
}
