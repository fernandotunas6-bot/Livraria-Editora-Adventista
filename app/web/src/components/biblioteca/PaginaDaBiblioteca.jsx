// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState } from 'react';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import CabecalhoDaApp from '@/components/colportagem/CabecalhoDaApp';
import { useModoColportor } from '@/hooks/useModoColportor';

/**
 * A moldura das páginas da Biblioteca e dos planos: o cabeçalho e o rodapé da loja; na app dos colportores
 * (hooks/useModoColportor.js), o cabeçalho da app, porque a loja não está lá.
 */
export default function PaginaDaBiblioteca({ titulo = 'Biblioteca', voltar = '/colportor', children }) {
  const [isCartOpen, setIsCartOpen] = useState(false);
  const modoColportor = useModoColportor();
  if (modoColportor) return <><CabecalhoDaApp titulo={titulo} voltar={voltar} largura="max-w-6xl" /><main className="min-h-[80vh] bg-editorial-tela">{children}</main></>;
  return (
    <>
      <Header onCartOpen={() => setIsCartOpen(true)} />
      <ShoppingCart isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} />
      <main className="min-h-[70vh] bg-editorial-tela">{children}</main>
      <Footer />
    </>
  );
}
