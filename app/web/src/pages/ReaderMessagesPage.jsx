// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, MessagesSquare } from '@/icones';
import { Button } from '@/components/ui/button';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import ConversasColportagem from '@/components/colportagem/ConversasColportagem';
import { useAuth } from '@/hooks/useAuth';
import { useAuthDialog } from '@/hooks/useAuthDialog';
import { useIsMobile } from '@/hooks/use-mobile';
import { pageTitle } from '@/lib/brand';
import { readerPath } from '@/lib/communityStyle';
import { ROOM_ID, chatPath } from '@/lib/readerChat';

/**
 * No telemóvel, a conversa ocupa o que se vê do ecrã: com o teclado aberto, a altura é a do que sobra (`visualViewport`),
 * e a caixa de escrita fica por cima dele em vez de tapada. `data-teclado` tira a folga da barra de gestos.
 */
function useFitKeyboard(ref, enabled) {
  useEffect(() => {
    const el = ref.current;
    const view = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!enabled || !el || !view) return undefined;
    const fit = () => {
      if (view.scale > 1.01) return; // ampliado com os dedos, não é o teclado
      el.style.height = `${Math.round(view.height)}px`;
      el.style.transform = view.offsetTop > 0 ? `translateY(${Math.round(view.offsetTop)}px)` : '';
      el.toggleAttribute('data-teclado', window.innerHeight - view.height > 120);
    };
    fit();
    view.addEventListener('resize', fit);
    view.addEventListener('scroll', fit);
    return () => { view.removeEventListener('resize', fit); view.removeEventListener('scroll', fit); };
  }, [ref, enabled]);
}

/** A conversa no telemóvel: o ecrã inteiro, sem o cabeçalho nem a barra de baixo do site (lib/mobileNav.js). */
function FullScreen({ children }) {
  const frame = useRef(null);
  useFitKeyboard(frame, true);
  return (
    <div ref={frame} className="fixed inset-x-0 top-0 z-45 h-dvh bg-card pb-[env(safe-area-inset-bottom,0px)] pt-[env(safe-area-inset-top,0px)] data-teclado:pb-0">
      {children}
    </div>
  );
}

/**
 * Mensagens: onde leva «Conversar», no botão «Escrever» da comunidade. O chat é o módulo da app
 * (components/colportagem/ConversasColportagem.jsx), com a sala dos leitores, as conversas privadas, os pedidos à livraria e,
 * para os colportores, as da colportagem. No telemóvel, a lista é uma página e cada conversa outra; no computador ficam lado
 * a lado, com a sala aberta à chegada.
 */
export default function ReaderMessagesPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { isAuthed, ready } = useAuth();
  const { openAuth } = useAuthDialog();
  const isMobile = useIsMobile();
  const [isCartOpen, setIsCartOpen] = useState(false);
  const open = useCallback((next, options) => navigate(chatPath(next || ''), options), [navigate]);
  const openProfile = useCallback((key) => navigate(readerPath(key)), [navigate]);
  const chat = (
    <ConversasColportagem
      modo="comunidade" aberta={id || (isMobile ? null : ROOM_ID)} onAbrir={open} onPerfil={openProfile} preencher={!isMobile || !!id}
    />
  );

  const head = (
    <Helmet>
      <title>{pageTitle('Mensagens — Comunidade')}</title>
      <meta name="robots" content="noindex" />
    </Helmet>
  );

  if (isMobile && isAuthed && id) return <>{head}<FullScreen>{chat}</FullScreen></>;

  return (
    <>
      {head}
      <Header pinned onCartOpen={() => setIsCartOpen(true)} />
      <ShoppingCart isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} />
      <main className="min-h-[70vh] bg-editorial-tela py-5 md:py-6">
        <div className="mx-auto w-full max-w-6xl px-4">
          <nav aria-label="Caminho">
            <Link to="/comunidade" className="-ml-2 inline-flex min-h-10 items-center gap-0.5 rounded-full px-2 text-sm font-medium text-editorial-petroleo hover:underline">
              <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Comunidade
            </Link>
          </nav>
          <h1 className="mb-4 text-3xl font-semibold text-editorial-tinta md:text-3xl lg:text-3xl">Mensagens</h1>

          {isAuthed ? (
            <div className="md:h-[calc(100dvh-var(--header-offset,7rem)-10rem)] md:min-h-112">{chat}</div>
          ) : ready && (
            <div className="mx-auto max-w-md rounded-2xl border border-editorial-filete bg-editorial-papel p-8 text-center">
              <MessagesSquare className="mx-auto mb-3 h-8 w-8 text-editorial-ouro" aria-hidden="true" />
              <p className="font-semibold text-editorial-tinta">Entre na sua conta para conversar</p>
              <p className="mt-1 text-sm text-editorial-tinta-suave">Fale com todos na sala dos leitores, em privado com um leitor, ou com a livraria.</p>
              <Button type="button" onClick={() => openAuth({ mode: 'login' })} className="mt-4 rounded-full bg-editorial-petroleo hover:bg-editorial-petroleo/90">Entrar</Button>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
