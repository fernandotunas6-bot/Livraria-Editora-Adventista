// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useRef, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link, useSearchParams } from 'react-router-dom';
import { Loader2, ShoppingCart as CartIcon } from '@/icones';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useCart } from '@/hooks/useCart';
import { carrinhoGuardado } from '@/lib/casa';
import { pageTitle } from '@/lib/brand';
import { avisoDaReposicao, juntarAoCarrinho, linhasDoEndereco, linhasGuardadas } from '@/lib/repor';

/**
 * O carrinho pronto, a partir de um aviso: /repor?livros=<livro>:<quantos>[:<edição>] (compra contínua) ou
 * /repor?carrinho=guardado. Junta os livros com o preço e o stock de agora e abre o carrinho; encomendar é da pessoa.
 */
export default function ReporPage() {
  const [params] = useSearchParams();
  const { ready, isAuthed } = useAuth();
  const { cartItems, addToCart } = useCart();
  const [aberto, setAberto] = useState(false);
  const [r, setR] = useState(null);
  const feito = useRef(false);
  const guardado = params.get('carrinho') === 'guardado';

  useEffect(() => {
    if (feito.current || (guardado && !ready)) return;
    feito.current = true;
    (async () => {
      // O carrinho guardado volta sozinho em quem entra com ele vazio (LigacoesDaCasa): aqui não se junta duas vezes.
      const linhas = (guardado ? (isAuthed && !cartItems.length ? linhasGuardadas(await carrinhoGuardado().catch(() => [])) : []) : linhasDoEndereco(params.toString()))
        .filter((l) => !cartItems.some((i) => i.variant.id === l.variantId));
      const res = await juntarAoCarrinho(linhas, addToCart);
      setR({ ...res, pedidos: linhas.length });
      if (res.juntos.length || cartItems.length) setAberto(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- corre uma vez, com o carrinho do momento em que a página abre
  }, [ready, isAuthed]);

  const vazio = r && !cartItems.length;
  return (
    <>
      <Helmet><title>{pageTitle('O seu carrinho')}</title><meta name="robots" content="noindex" /></Helmet>
      <Header pinned onCartOpen={() => setAberto(true)} />
      <ShoppingCart isCartOpen={aberto} setIsCartOpen={setAberto} />
      <main className="section-spacing min-h-[60vh] bg-background">
        <div className="container-custom max-w-xl text-center">
          {!r ? <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" aria-label="A preparar o carrinho" /> : (
            <>
              <CartIcon className="mx-auto h-10 w-10 text-primary" aria-hidden="true" />
              <h1 className="mt-4 text-2xl font-semibold sm:text-3xl">{vazio ? 'O carrinho está vazio' : 'O carrinho está pronto'}</h1>
              <p className="mt-2 text-muted-foreground">
                {vazio ? (guardado && !isAuthed ? 'Entre na sua conta para ver os livros que guardou.' : 'Estes livros já não estão disponíveis.') : 'Os preços e o stock são os de agora. Confirme quando quiser.'}
                {(r.faltam.length > 0 || r.escolher.length > 0) && ` ${avisoDaReposicao(r)}`}
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                {vazio
                  ? <Button asChild className="btn-primary"><Link to={guardado && !isAuthed ? '/login' : '/shop'}>{guardado && !isAuthed ? 'Entrar' : 'Ir à loja'}</Link></Button>
                  : <Button className="btn-primary" onClick={() => setAberto(true)}>Abrir o carrinho</Button>}
                <Button asChild variant="outline"><Link to="/profile?tab=casa">Os meus lembretes</Link></Button>
              </div>
            </>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
