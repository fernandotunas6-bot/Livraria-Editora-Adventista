// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { m as motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, ShoppingCart } from '@/icones';
import { getFeaturedProducts, formatCurrency } from '@/api/EcommerceApi';
import { capaGerada } from '@/lib/capaGerada';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { useCart } from '@/hooks/useCart';
import QuickViewModal from '@/components/QuickViewModal';
import { MOTION } from '@/lib/motion';
import { Link, useNavigate } from 'react-router-dom';
import { needsVariantChoice, variantNames } from '@/lib/productTypes';
import { inStock, sortProducts } from '@/lib/productSort';
import { useSwipe } from '@/hooks/useSwipe';
import { ECRA_MEDIO, useConsultaDeEcra } from '@/hooks/useConsultaDeEcra';

/** Um livro em destaque: a capa ao lado do título; o resumo, o preço e os botões por baixo no telemóvel, ao lado no resto. */
function Destaque({ livro, onVer, onComprar }) {
  const resumo = livro.description?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const variante = livro.variants?.[0];
  return (
    <article className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-5 gap-y-5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:grid-rows-[1fr_auto] sm:gap-x-8 sm:gap-y-3">
      <button
        type="button"
        onClick={onVer}
        className="block aspect-2/3 w-full self-start overflow-hidden rounded-xl bg-white/5 shadow-2xl ring-1 ring-white/10 sm:row-span-2"
        aria-label={`Ver ${livro.title}`}
      >
        <img src={livro.image || capaGerada(livro)} alt="" className="h-full w-full object-cover" />
      </button>

      <div className="min-w-0 self-center sm:self-end">
        {livro.type?.value && <p className="text-sm text-[#22d3ee]">{livro.type.value}</p>}
        <h3 className="mt-1 line-clamp-4 text-xl font-bold leading-tight text-white sm:line-clamp-3 lg:text-2xl/tight">{livro.title}</h3>
        {livro.subtitle && <p className="mt-1.5 text-sm text-slate-300">{livro.subtitle}</p>}
      </div>

      <div className="col-span-2 min-w-0 sm:col-span-1 sm:self-start">
        {resumo && <p className="line-clamp-3 text-sm leading-relaxed text-slate-300 sm:line-clamp-2">{resumo}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
          {/* O preço em vigor (com a promoção), o mesmo dos cartões e do carrinho. */}
          <p className="flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums">
              {variante?.sale_price_formatted || variante?.price_formatted || formatCurrency(livro.price_in_cents)}
            </span>
            {variante?.sale_price_formatted && <span className="text-sm tabular-nums text-slate-400 line-through">{variante.price_formatted}</span>}
          </p>
          <div className="flex flex-1 gap-2 sm:flex-none">
            {livro.purchasable ? (
              <Button onClick={onComprar} className="btn-primary h-11 flex-1 sm:flex-none">
                <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                {needsVariantChoice(livro) ? variantNames(livro.product_type, livro.versions).pick : 'Comprar'}
              </Button>
            ) : (
              <span className="grid h-11 place-items-center rounded-md bg-white/10 px-4 text-sm text-slate-300">Esgotado</span>
            )}
            <Button asChild variant="outline" className="h-11 flex-1 border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white sm:flex-none">
              <Link to={`/product/${livro.id}`}>Ver o livro</Link>
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}

/**
 * Os destaques da semana, na página inicial: dois livros por vista no computador, um no telemóvel. Muda sozinho de seis
 * em seis segundos, pára com o rato ou o foco por cima, e não se mexe com menos movimento pedido.
 */
export default function DestaquesSemana({ onCartOpen }) {
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [quickView, setQuickView] = useState(null);
  const timerRef = useRef(null);
  // Dois livros lado a lado no computador, um no telemóvel e no tablet.
  const porVista = useConsultaDeEcra(ECRA_MEDIO) ? 2 : 1;
  const vistas = useMemo(() => {
    const out = [];
    for (let i = 0; i < books.length; i += porVista) out.push(books.slice(i, i + porVista));
    return out;
  }, [books, porVista]);
  const { addToCart } = useCart();
  const { toast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    getFeaturedProducts(12)
      .then((res) => {
        // O critério "Destaques" da loja (lib/productSort.js): em destaque primeiro, depois
        // as promoções a valer, depois quem chegou há menos tempo — e sempre com os
        // esgotados no fim. Antes o desempate era o `order`, que é o ano de publicação.
        const lista = (res.products || []).filter((b) => b.book_code || inStock(b));
        setBooks(sortProducts(lista, 'featured').slice(0, 6));
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (vistas.length <= 1 || paused) return undefined;
    // Quem pediu menos movimento muda de destaque com as setas.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return undefined;
    timerRef.current = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % vistas.length);
    }, 6000);
    return () => clearInterval(timerRef.current);
  }, [vistas.length, paused]);

  // Antes das saídas antecipadas (as regras dos hooks): deslizar muda de destaque.
  const swipe = useSwipe({
    onNext: () => setCurrentIndex((prev) => (prev + 1) % Math.max(vistas.length, 1)),
    onPrev: () => setCurrentIndex((prev) => (prev - 1 + vistas.length) % Math.max(vistas.length, 1)),
  });

  if (loading) {
    // Com a altura da secção pronta, para a página não saltar quando os livros chegam.
    return (
      <section className="bg-slate-950 py-10 md:py-14" aria-busy="true" aria-label="A carregar os destaques">
        <div className="container-custom" aria-hidden="true">
          <div className="h-8 w-60 rounded bg-white/10" />
          <div className="mt-6 grid grid-cols-[7.5rem_minmax(0,1fr)] gap-5 md:mt-8 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-8 lg:max-w-[50%]">
            <div className="aspect-2/3 rounded-xl bg-white/10" />
            <div className="space-y-3 self-center">
              <div className="h-7 w-4/5 rounded bg-white/10" />
              <div className="h-4 w-1/2 rounded bg-white/10" />
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (books.length === 0) return null;

  // A janela pode mudar de largura a meio: a vista actual volta a caber.
  const vista = Math.min(currentIndex, vistas.length - 1);
  const handleNext = () => setCurrentIndex((vista + 1) % vistas.length);
  const handlePrev = () => setCurrentIndex((vista - 1 + vistas.length) % vistas.length);

  // Como nos cartões: o aviso tem "Ver" e o carrinho não abre sozinho. Antes o aviso de
  // "adicionado" saía mesmo quando o stock não chegava (o erro do addToCart ficava por tratar).
  const comprar = async (livro) => {
    const variant = livro.variants?.[0];
    if (!variant) return;
    if (needsVariantChoice(livro)) { navigate(`/product/${livro.id}`); return; }
    try {
      await addToCart(livro, variant, 1, variant.inventory_quantity, { silent: true });
      toast({ variant: 'cart-success', product: livro, onCartOpen });
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi possível adicionar', description: err.message });
    }
  };

  const seta = 'grid h-11 w-11 place-items-center rounded-full border border-white/15 text-white transition-colors hover:bg-white/10';

  return (
    <>
    <section
      className="relative bg-slate-950 py-10 text-white md:py-14"
      aria-label="Destaques da semana"
      {...(vistas.length > 1 ? swipe : {})}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="container-custom">
        <div className="mb-6 flex min-h-11 items-center justify-between gap-4 md:mb-8">
          <h2 className="text-xl font-bold tracking-tight sm:text-2xl md:text-3xl">Destaques da semana</h2>
          {vistas.length > 1 && (
            <div className="flex shrink-0 items-center gap-2">
              <span className="px-1 text-sm tabular-nums text-slate-400" aria-hidden="true">{vista + 1} / {vistas.length}</span>
              <button type="button" onClick={handlePrev} className={seta} aria-label="Destaque anterior">
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button type="button" onClick={handleNext} className={seta} aria-label="Destaque seguinte">
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* A altura fica reservada: entre um destaque e o seguinte, o que está por baixo não se mexe. Os dois cruzam-se na
            mesma célula, sem um momento em branco. */}
        <div className="grid min-h-[20rem] grid-cols-1 sm:min-h-[16.5rem]">
          <AnimatePresence initial={false}>
            <motion.div
              key={vistas[vista].map((l) => l.id).join('|')}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: MOTION.base, ease: MOTION.ease }}
              className="col-start-1 row-start-1 grid min-w-0 content-start gap-12 lg:grid-cols-2"
            >
              {vistas[vista].map((livro) => (
                <Destaque key={livro.id} livro={livro} onVer={() => setQuickView(livro)} onComprar={() => comprar(livro)} />
              ))}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>

    <QuickViewModal
      product={quickView}
      open={!!quickView}
      onClose={() => setQuickView(null)}
      onCartOpen={onCartOpen}
    />
    </>
  );
}
