// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useState } from 'react';
import EspacoAnuncio, { trazerEspacoAnuncio } from '@/components/anuncios/EspacoAnuncioLazy';
import { Helmet } from 'react-helmet';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import HeroSlider from '@/components/HeroSlider.jsx';
import DestaquesSemana from '@/components/DestaquesSemana.jsx';
import CatalogShowcase from '@/components/home/CatalogShowcase.jsx';
import DiscoveryFeed from '@/components/DiscoveryFeed.jsx';
import { pageTitle, BRAND } from '@/lib/brand';

/**
 * Página inicial: destaques, prateleiras por tema e, a seguir, "Mais para si", que continua
 * a mostrar livros enquanto se desce. Depois dos livros vem só o rodapé (no desktop; no
 * telemóvel a barra inferior faz esse papel). As garantias de envio e a newsletter estão no
 * rodapé, por isso não se repetem aqui entre os livros.
 */
const HomePage = () => {
  const [isCartOpen, setIsCartOpen] = useState(false);
  const openCart = useCallback(() => setIsCartOpen(true), []);

  return (
    <>
      <Helmet>
        <title>{pageTitle('Livros e Histórias')}</title>
        <meta name="description" content={`${BRAND.name} — literatura cristã adventista, educação e inspiração.`} />
      </Helmet>

      <Header onCartOpen={openCart} />
      <ShoppingCart isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} />

      <main>
        <HeroSlider />
        {/* a publicidade da livraria (docs/PUBLICIDADE.md): só ocupa espaço quando há um anúncio para ele */}
        <EspacoAnuncio posicao="inicio-topo" />
        <DestaquesSemana onCartOpen={openCart} />
        <EspacoAnuncio posicao="inicio-meio" />
        <CatalogShowcase onCartOpen={openCart} />
        <EspacoAnuncio posicao="inicio-descoberta" className="container-custom pt-2 pb-4 md:pb-6" />
        <DiscoveryFeed onCartOpen={openCart} />
        <EspacoAnuncio posicao="inicio-fim" />
      </main>

      {/* No telemóvel o rodapé curto, no computador o completo (ver components/Footer.jsx). */}
      <Footer />
    </>
  );
};

export default HomePage;

/** O que falta trazer antes de montar esta página, se ela for a primeira (main.jsx). */
export const antesDeMontar = trazerEspacoAnuncio;
