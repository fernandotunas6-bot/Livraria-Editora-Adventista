// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useRef, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, Bookmark, BookOpen, CalendarClock, Download, ExternalLink, Heart, Loader2, Lock } from '@/icones';
import CommunityFeed from '@/components/community/CommunityFeed';
import AbasDaComunidade from '@/components/biblioteca/AbasDaComunidade';
import PaginaDaBiblioteca from '@/components/biblioteca/PaginaDaBiblioteca';
import CapaTipografica from '@/components/biblioteca/CapaTipografica';
import CartaoDoLivro from '@/components/biblioteca/CartaoDoLivro';
import DescargaDialog from '@/components/biblioteca/DescargaDialog';
import { DarEstrelas, MediaDeEstrelas } from '@/components/biblioteca/Estrelas';
import PartilharLivro, { BotaoWhatsApp } from '@/components/biblioteca/PartilharLivro';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useAuthDialog } from '@/hooks/useAuthDialog';
import { useDescarga } from '@/hooks/useDescarga';
import { useModoColportor } from '@/hooks/useModoColportor';
import { useToast } from '@/hooks/use-toast';
import {
  abrirLivro, areaDe, avaliarLivro, caminhoDoLeitor, gostarDoLivro, leSeAqui, LICENCAS, linguaDe, listarLivros, oMeuGosto, pormenores,
} from '@/lib/biblioteca';
import { formatFileSize } from '@/lib/downloads';
import { guardarNaEstante, lugarNoLivro } from '@/lib/leitura';
import { pageTitle } from '@/lib/brand';
import { dadosDoHtml } from '@/lib/arranque';

const eOLivro = (livro, chave) => !!livro && (livro.slug === chave || livro.id === chave);

function DaMesmaArea({ livro }) {
  const [livros, setLivros] = useState([]);
  useEffect(() => {
    if (!livro.area) return undefined;
    let vivo = true;
    listarLivros({ area: livro.area, lingua: livro.language, ordem: 'gostos' }, { limite: 7 }).then((r) => { if (vivo) setLivros(r.livros.filter((l) => l.id !== livro.id).slice(0, 6)); }).catch(() => {});
    return () => { vivo = false; };
  }, [livro.id, livro.area, livro.language]);
  if (!livros.length) return null;
  const area = areaDe(livro.area);
  return (
    <section aria-labelledby="mesma-area">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 id="mesma-area" className="text-xl font-semibold text-editorial-tinta">Também em {area.nome}</h2>
        <Link to={`/biblioteca?area=${livro.area}`} className="shrink-0 text-sm font-semibold text-editorial-petroleo hover:underline">Ver todos</Link>
      </div>
      <ul className="grid grid-cols-3 gap-4 sm:grid-cols-6 lg:gap-6">{livros.map((l) => <CartaoDoLivro key={l.id} livro={l} />)}</ul>
    </section>
  );
}

/** Os gostos e as estrelas de um livro; sem sessão, pede para entrar. */
function Avaliar({ livro, userId, onEntrar }) {
  const { toast } = useToast();
  const [meu, setMeu] = useState({ gosto: false, estrelas: 0 });
  const [soma, setSoma] = useState({ gostos: livro.likes_count || 0, media: Number(livro.rating) || 0, contagem: livro.rating_count || 0 });
  useEffect(() => {
    let vivo = true;
    oMeuGosto(userId, livro.id).then((g) => { if (vivo) setMeu(g); }).catch(() => {});
    return () => { vivo = false; };
  }, [userId, livro.id]);
  const gostar = async () => {
    if (!userId) { onEntrar(); return; }
    const antes = meu;
    const gosto = !meu.gosto;
    setMeu({ ...meu, gosto });
    setSoma((s) => ({ ...s, gostos: Math.max(0, s.gostos + (gosto ? 1 : -1)) }));
    try { await gostarDoLivro(userId, livro.id, gosto); } catch (e) {
      setMeu(antes);
      setSoma((s) => ({ ...s, gostos: Math.max(0, s.gostos + (gosto ? -1 : 1)) }));
      toast({ variant: 'destructive', title: 'Não foi possível guardar', description: e.message });
    }
  };
  const avaliar = async (n) => {
    if (!userId) { onEntrar(); return; }
    const antes = { meu, soma };
    const total = soma.media * soma.contagem - meu.estrelas + n;
    const contagem = soma.contagem + (n ? 1 : 0) - (meu.estrelas ? 1 : 0);
    setMeu({ ...meu, estrelas: n });
    setSoma({ ...soma, contagem, media: contagem ? total / contagem : 0 });
    try { await avaliarLivro(userId, livro.id, n); } catch (e) {
      setMeu(antes.meu); setSoma(antes.soma);
      toast({ variant: 'destructive', title: 'Não foi possível guardar', description: e.message });
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <Button type="button" variant="outline" aria-pressed={meu.gosto} onClick={gostar} className={`border-editorial-filete bg-editorial-papel ${meu.gosto ? 'text-rose-700' : ''}`}>
        <Heart className={`h-4 w-4 ${meu.gosto ? 'fill-current' : ''}`} aria-hidden="true" /> Gosto{soma.gostos > 0 && <span className="tabular-nums">{soma.gostos}</span>}
      </Button>
      <div className="flex items-center gap-2">
        <DarEstrelas valor={meu.estrelas} onChange={avaliar} />
        <MediaDeEstrelas media={soma.media} contagem={soma.contagem} className="text-sm" />
      </div>
    </div>
  );
}

/** Um livro da Biblioteca: ler, descarregar, avaliar, enviar pelo WhatsApp e conversar sobre ele. */
export default function LivroPage() {
  const { chave } = useParams();
  const { hash } = useLocation();
  const { user, isAuthed, ready } = useAuth();
  const userId = isAuthed ? user?.id : null;
  const { openAuth } = useAuthDialog();
  const { toast } = useToast();
  const naApp = useModoColportor();
  // Aberto de um link, o livro já veio com a página (functions/biblioteca/[chave].js).
  const [livro, setLivro] = useState(() => { const l = dadosDoHtml('livro'); return eOLivro(l, chave) ? l : null; });
  const [estado, setEstado] = useState(livro ? 'pronto' : 'a-abrir');
  const aMostrar = useRef(livro);
  aMostrar.current = livro;
  const [lugar, setLugar] = useState(null);
  const { descarregar, aBaixar, falta, fechar } = useDescarga();

  useEffect(() => {
    let vivo = true;
    setLugar(null);
    // O mesmo livro (ao entrar na conta, ou já trazido pela página) actualiza-se sem sair do ecrã.
    if (!eOLivro(aMostrar.current, chave)) { setEstado('a-abrir'); setLivro(null); }
    abrirLivro(chave).then((l) => { if (vivo) { setLivro(l); setEstado(l ? 'pronto' : 'nao-existe'); } }).catch(() => { if (vivo && !eOLivro(aMostrar.current, chave)) setEstado('erro'); });
    return () => { vivo = false; };
  }, [chave, userId]);
  useEffect(() => {
    if (!livro || !ready) return undefined;
    let vivo = true;
    lugarNoLivro(userId, livro).then((l) => { if (vivo) setLugar(l); });
    return () => { vivo = false; };
  }, [livro, userId, ready]);
  useEffect(() => { if (livro && hash === '#conversa') document.getElementById('conversa')?.scrollIntoView(); }, [livro, hash]);

  const guardar = async () => {
    const saved = !lugar?.saved;
    setLugar({ page: 0, total: 0, ...lugar, saved });
    try {
      await guardarNaEstante(userId, livro, { saved });
      toast({ title: saved ? 'Guardado na sua estante' : 'Tirado da sua estante' });
    } catch (e) { setLugar({ ...lugar, saved: !saved }); toast({ variant: 'destructive', title: e.message }); }
  };

  const area = livro ? areaDe(livro.area) : null;
  const paginaDeVolta = lugar?.page > 1 && !lugar.finished_at ? lugar.page : 0;
  return (
    <>
      <Helmet>
        <title>{pageTitle(livro ? `${livro.title}${livro.author ? ` — ${livro.author}` : ''}` : 'Biblioteca')}</title>
        {livro && <meta name="description" content={(livro.description || `Leia ${livro.title}${livro.author ? `, de ${livro.author}` : ''}, grátis na Biblioteca da Livraria Adventista.`).slice(0, 160)} />}
      </Helmet>
      <PaginaDaBiblioteca titulo={livro?.title || 'Biblioteca'} voltar="/biblioteca">
        <div className={`bg-editorial-marinho ${naApp ? '' : 'pt-16 sm:pt-20 md:pt-24'}`}><div className="container-custom"><AbasDaComunidade /></div></div>
        <div className="container-custom py-6 sm:py-8">
          <Link to={area ? `/biblioteca?area=${area.id}` : '/biblioteca'} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-editorial-petroleo hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> {area?.nome || 'Biblioteca'}</Link>

          {estado === 'a-abrir' && <div className="mt-4 grid gap-8 sm:grid-cols-[14rem_1fr]"><Skeleton className="mx-auto aspect-2/3 w-40 rounded-md sm:w-full" /><div className="space-y-3"><Skeleton className="h-9 w-3/4" /><Skeleton className="h-5 w-1/3" /><Skeleton className="h-11 w-48" /></div></div>}
          {(estado === 'nao-existe' || estado === 'erro') && (
            <div className="mt-4 rounded-2xl border border-dashed border-editorial-filete p-10 text-center text-editorial-tinta-suave">
              <p>{estado === 'erro' ? 'Não foi possível abrir este livro. Verifique a ligação à internet.' : 'Este livro já não está na Biblioteca.'}</p>
              <Button asChild variant="outline" className="mt-4 border-editorial-filete bg-editorial-papel"><Link to="/biblioteca">Ver a Biblioteca</Link></Button>
            </div>
          )}

          {livro && (
            <div className="mt-2 space-y-12">
              <article className="grid gap-6 sm:grid-cols-[14rem_1fr] sm:gap-10 lg:grid-cols-[16rem_1fr]">
                <CapaTipografica livro={livro} className="mx-auto w-44 sm:w-full" />
                <div className="min-w-0">
                  <h1 className="text-balance text-3xl font-semibold leading-tight text-editorial-tinta sm:text-4xl">{livro.title}</h1>
                  {livro.author && <p className="mt-2 text-lg text-editorial-tinta-suave"><Link to={`/biblioteca?q=${encodeURIComponent(livro.author)}`} className="hover:text-editorial-petroleo hover:underline">{livro.author}</Link></p>}
                  <p className="mt-1 text-sm text-editorial-tinta-suave">{[pormenores(livro, formatFileSize(livro.file_size)), livro.language !== 'pt' && linguaDe(livro.language).nome].filter(Boolean).join(' · ')}</p>

                  {/* No telemóvel, «Ler» ocupa a linha toda e os outros dividem a de baixo. */}
                  <div className="mt-5 flex flex-wrap gap-2 *:grow *:first:basis-full sm:*:grow-0 sm:*:first:basis-auto">
                    {livro.can_download ? (
                      <Button asChild size="lg" className="bg-editorial-petroleo text-white hover:bg-editorial-petroleo/90">
                        <Link to={caminhoDoLeitor(livro)}>{leSeAqui(livro) ? <BookOpen className="h-4 w-4" aria-hidden="true" /> : <ExternalLink className="h-4 w-4" aria-hidden="true" />} {paginaDeVolta ? `Continuar na página ${paginaDeVolta}` : 'Ler'}</Link>
                      </Button>
                    ) : livro.book_id && <Button asChild size="lg"><Link to={`/product/${livro.book_id}`}><Lock className="h-4 w-4" aria-hidden="true" /> Abre com a compra: ver o livro</Link></Button>}
                    {livro.access !== 'paid' && <BotaoWhatsApp livro={livro} size="lg" className="border-editorial-filete bg-editorial-papel" />}
                    {livro.can_download && <Button type="button" size="lg" variant="outline" className="border-editorial-filete bg-editorial-papel" disabled={aBaixar} onClick={() => descarregar(livro)}>{aBaixar ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />} Descarregar</Button>}
                  </div>

                  <div className="mt-4"><Avaliar livro={livro} userId={userId} onEntrar={() => openAuth({ mode: 'login' })} /></div>

                  <div className="-ml-3 mt-1 flex flex-wrap">
                    <Button type="button" variant="ghost" aria-pressed={!!lugar?.saved} onClick={guardar}><Bookmark className={`h-4 w-4 ${lugar?.saved ? 'fill-current text-editorial-ouro' : ''}`} aria-hidden="true" /> {lugar?.saved ? 'Guardado' : 'Guardar'}</Button>
                    <Button asChild variant="ghost"><Link to={`/leitura?livro=${encodeURIComponent(livro.slug || livro.id)}`}><CalendarClock className="h-4 w-4" aria-hidden="true" /> Criar um plano</Link></Button>
                    {livro.access !== 'paid' && <PartilharLivro livro={livro} variant="ghost" className="" />}
                  </div>

                  {livro.description && <p className="mt-5 max-w-prose whitespace-pre-line leading-relaxed text-editorial-tinta">{livro.description}</p>}

                  {(livro.source || livro.external_url) && (
                    <p className="mt-6 border-t border-editorial-filete pt-3 text-sm text-editorial-tinta-suave">
                      Oferecido por {livro.source || 'uma casa parceira'}{livro.license ? `, ${livro.license === 'dominio-publico' ? 'em domínio público' : `com licença ${LICENCAS[livro.license]}`}` : ''}.
                      {livro.external_url && <> <a href={livro.external_url} target="_blank" rel="noopener noreferrer" className="font-medium text-editorial-petroleo hover:underline">Abrir na fonte oficial</a></>}
                    </p>
                  )}
                </div>
              </article>

              {livro.access !== 'paid' && !naApp && (
                <section id="conversa" aria-labelledby="titulo-da-conversa" className="mx-auto max-w-2xl scroll-mt-28">
                  <h2 id="titulo-da-conversa" className="mb-4 text-xl font-semibold text-editorial-tinta">Conversa sobre este livro</h2>
                  <CommunityFeed book={{ id: livro.id, title: livro.title, biblioteca: true }} />
                </section>
              )}
              <DaMesmaArea livro={livro} />
            </div>
          )}
        </div>
      </PaginaDaBiblioteca>
      <DescargaDialog livro={livro} falta={falta} onClose={fechar} />
    </>
  );
}
