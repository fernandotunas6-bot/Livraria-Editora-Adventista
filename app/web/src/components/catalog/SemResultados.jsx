// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Library, MessageCircle, Search } from '@/icones';
import { Button } from '@/components/ui/button';
import { ProductGrid } from '@/components/ProductCard';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { buildProductSearchHaystack, maisProximos, matchesTokenizedSearch } from '@/lib/searchUtils';
import { buildWhatsAppUrl } from '@/lib/whatsapp';

/**
 * A lista sem nenhum livro. Em vez de «tente ajustar os filtros», diz o que há a fazer: ver os que ficam sem os filtros,
 * os livros parecidos com o que se escreveu, procurar o mesmo na Biblioteca (os PDF gratuitos) ou pedi-lo à livraria.
 */
export default function SemResultados({ termo = '', catalogo = [], temOutrosFiltros = false, onSoPesquisa, onLimpar, onCartOpen, onQuickView }) {
  const { settings } = useSiteSettings();
  const whatsapp = settings.whatsapp || settings.contact_phone;
  const pesquisa = termo.trim();
  const semFiltros = useMemo(
    () => (pesquisa && temOutrosFiltros ? catalogo.filter((p) => matchesTokenizedSearch(buildProductSearchHaystack(p), pesquisa)).length : 0),
    [catalogo, pesquisa, temOutrosFiltros],
  );
  const parecidos = useMemo(() => (pesquisa && !semFiltros ? maisProximos(catalogo, pesquisa) : []), [catalogo, pesquisa, semFiltros]);

  return (
    <div>
      <div className="rounded-2xl border border-border bg-card px-5 py-10 text-center sm:py-12">
        <Search className="mx-auto mb-3 h-9 w-9 text-muted-foreground/50" aria-hidden="true" />
        <h2 className="text-lg font-semibold text-foreground [overflow-wrap:anywhere]">
          {pesquisa ? `Nada com «${pesquisa}»${semFiltros ? ' nestes filtros' : ''}` : 'Nenhum livro com estes filtros'}
        </h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
          {semFiltros ? `Sem os outros filtros há ${semFiltros} ${semFiltros === 1 ? 'resultado' : 'resultados'}.`
            : pesquisa ? 'Experimente só uma palavra do título, ou procure-o de outra forma.' : 'Retire um dos filtros ou veja o catálogo inteiro.'}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {semFiltros > 0 && <Button onClick={onSoPesquisa} className="btn-primary h-11">Ver {semFiltros === 1 ? 'esse resultado' : `os ${semFiltros} resultados`}</Button>}
          <Button variant={semFiltros > 0 ? 'outline' : 'default'} onClick={onLimpar} className={`h-11 ${semFiltros > 0 ? '' : 'btn-primary'}`}>Ver o catálogo inteiro</Button>
          {pesquisa && (
            <Button asChild variant="outline" className="h-11">
              <Link to={`/biblioteca?q=${encodeURIComponent(pesquisa)}`}><Library className="h-4 w-4" aria-hidden="true" /> Procurar nos PDF grátis</Link>
            </Button>
          )}
          {pesquisa && (
            <Button asChild variant="outline" className="h-11">
              {whatsapp ? (
                <a href={buildWhatsAppUrl(whatsapp, `Olá! Procuro este livro: ${pesquisa}`)} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="h-4 w-4" aria-hidden="true" /> Pedir à livraria
                </a>
              ) : (
                <Link to="/contact"><MessageCircle className="h-4 w-4" aria-hidden="true" /> Pedir à livraria</Link>
              )}
            </Button>
          )}
        </div>
      </div>
      {parecidos.length > 0 && (
        <section className="mt-8" aria-labelledby="livros-parecidos">
          <h2 id="livros-parecidos" className="mb-4 text-lg font-semibold">Talvez sirva um destes</h2>
          <ProductGrid products={parecidos} isLoading={false} onCartOpen={onCartOpen} onQuickView={onQuickView} />
        </section>
      )}
    </div>
  );
}
