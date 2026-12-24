// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, Feather, X } from '@/icones';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import CommunityFeed from '@/components/community/CommunityFeed';
import MessagesLink from '@/components/community/chat/MessagesLink';
import UnreadNotices from '@/components/community/UnreadNotices';
import { ClubBanner, CommunityHero, CommunitySidebar, FeedToolbar, MobileHighlights, TopicNav } from '@/components/community/CommunityParts';
import { loadCurrentClub, loadSidebar, loadTopics } from '@/lib/communityApi';
import { filtersFromSearch, searchFromFilters } from '@/lib/communityStyle';
import { useAuth } from '@/hooks/useAuth';
import { useAuthDialog } from '@/hooks/useAuthDialog';
import { useIsMobile } from '@/hooks/use-mobile';
import { useForaDoEcra } from '@/hooks/useForaDoEcra';
import { pageTitle } from '@/lib/brand';

/**
 * Comunidade de Leitores: revista literária e rede social ao mesmo tempo. Temas e tipos de
 * publicação, ordenação (Recentes, Em alta, Sem resposta), pesquisa, clube do livro do mês e a
 * coluna lateral. Os filtros ficam no endereço (`?tema=&tipo=&ordem=&q=&livro=`).
 */
export default function CommunityPage() {
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => filtersFromSearch(params.toString()), [params]);
  const [topics, setTopics] = useState([]);
  const [sidebar, setSidebar] = useState(null);
  const [club, setClub] = useState(null);
  const { isAuthed } = useAuth();
  const { openAuth } = useAuthDialog();
  const isMobile = useIsMobile();
  // O botão "Escrever": '' (fechado), 'escolha' (conversar ou publicar) ou 'publicar' (a folha do compositor, no telemóvel).
  const [writing, setWriting] = useState('');
  const [botaoDoTopo, setBotaoDoTopo] = useState(null);
  const topoPassou = useForaDoEcra(botaoDoTopo, isMobile);

  useEffect(() => {
    let alive = true;
    Promise.allSettled([loadTopics(), loadSidebar(), loadCurrentClub()]).then(([t, s, c]) => {
      if (!alive) return;
      if (t.status === 'fulfilled') setTopics(t.value.filter((x) => x.active !== false));
      if (s.status === 'fulfilled') setSidebar(s.value);
      if (c.status === 'fulfilled') setClub(c.value);
    });
    return () => { alive = false; };
  }, []);

  const change = useCallback((patch) => {
    const next = { ...filters, ...patch };
    setParams(new URLSearchParams(searchFromFilters(next).replace(/^\?/, '')), { replace: false });
  }, [filters, setParams]);

  const counts = useMemo(() => Object.fromEntries((sidebar?.topics || []).map((t) => [t.slug, t.posts])), [sidebar]);
  const activeTopic = topics.find((t) => t.slug === filters.topic);
  const bookTitle = filters.book
    ? (sidebar?.books || []).find((b) => b.id === filters.book)?.title || (club?.book_id === filters.book ? club.book_title : '')
    : '';

  // Pergunta o que se quer escrever; o resto (a sala, a folha ou o editor do feed) é do CommunityFeed.
  const write = () => {
    if (!isAuthed) { openAuth({ mode: 'login' }); return; }
    setWriting('escolha');
  };

  const title = activeTopic ? `${activeTopic.name} — Comunidade` : 'Comunidade de Leitores';

  return (
    <>
      <Helmet>
        <title>{pageTitle(title)}</title>
        <meta name="description" content={activeTopic?.description || 'Converse com outros leitores sobre livros, a Bíblia e a vida: citações, perguntas e recomendações.'} />
      </Helmet>
      <Header onCartOpen={() => setIsCartOpen(true)} />
      <ShoppingCart isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} />
      <main className="bg-editorial-tela">
        <CommunityHero stats={sidebar} onWrite={write} aoTerBotao={setBotaoDoTopo}>{isAuthed && <MessagesLink />}</CommunityHero>
        <div className="container-custom py-8">
          {/* No telemóvel uma coluna flexível (a grelha só no computador): numa célula de grelha a
              fila de temas não tinha espaço para ficar colada ao topo enquanto se desce o feed. */}
          <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)_18rem] xl:grid-cols-[15rem_minmax(0,1fr)_20rem]">
            <div className="sticky top-(--header-offset,0px) z-30 -mx-4 min-w-0 bg-editorial-tela/95 px-4 py-2 backdrop-blur-xs sm:-mx-6 sm:px-6 lg:top-24 lg:mx-0 lg:self-start lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
              <TopicNav topics={topics} active={filters.topic} counts={counts} onChange={(topic) => change({ topic })} />
            </div>

            <div className="min-w-0 space-y-4">
              <UnreadNotices />
              <ClubBanner club={!filters.book && !filters.topic ? club : null} />
              {!filters.book && !filters.topic && !filters.query && <MobileHighlights sidebar={sidebar} />}
              {activeTopic && (
                <div className="rounded-2xl border border-editorial-filete bg-editorial-papel p-4">
                  <h2 className="text-2xl font-semibold text-editorial-tinta">{activeTopic.name}</h2>
                  {activeTopic.description && <p className="mt-1 text-sm text-editorial-tinta-suave">{activeTopic.description}</p>}
                </div>
              )}
              {filters.book && (
                <div className="flex items-center gap-2 rounded-2xl border border-editorial-filete bg-editorial-papel p-3 text-sm text-editorial-tinta">
                  <BookOpen className="h-4 w-4 text-editorial-ouro" aria-hidden="true" />
                  <span className="flex-1">A discussão sobre <strong>{bookTitle || 'este livro'}</strong></span>
                  <button type="button" onClick={() => change({ book: '' })} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-editorial-petroleo hover:bg-editorial-tela">
                    <X className="h-3.5 w-3.5" aria-hidden="true" /> Ver tudo
                  </button>
                </div>
              )}
              <FeedToolbar filters={filters} onChange={change} />
              <CommunityFeed
                filters={filters} topics={topics}
                onWrite={write} composerInSheet={isMobile}
                writing={writing} onWritingChange={setWriting}
                onClearFilters={() => setParams(new URLSearchParams(), { replace: false })}
              />
            </div>

            <div className="hidden min-w-0 lg:sticky lg:top-24 lg:block lg:self-start">
              <CommunitySidebar sidebar={sidebar} />
            </div>
          </div>
        </div>
      </main>
      {/* Escrever a qualquer altura do feed (no telemóvel), por cima da barra de navegação; só depois de o do topo sair do ecrã. */}
      {topoPassou && !writing && (
        <button
          type="button" onClick={write}
          className="fixed right-4 z-40 inline-flex h-12 items-center gap-2 rounded-full bg-editorial-marinho px-5 text-sm font-semibold text-white shadow-[0_8px_24px_-6px_rgba(12,30,58,0.55)] transition-[bottom] duration-300 active:scale-95 md:hidden"
          style={{ bottom: 'calc(1rem + var(--barra-navegacao, 0px) + env(safe-area-inset-bottom, 0px))' }}
        >
          <Feather className="h-4 w-4 text-[#e2c27d]" aria-hidden="true" /> Escrever
        </button>
      )}
      <Footer />
    </>
  );
}
