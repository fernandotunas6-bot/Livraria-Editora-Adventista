// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link } from 'react-router-dom';
import { ArrowRight, BellRing, CalendarClock, CalendarDays, Gift, Heart, MessageCircle, MessagesSquare, RefreshCw, ShieldCheck, ShoppingBag, UserPlus } from '@/icones';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import PageBannerSlider from '@/components/PageBannerSlider';
import ProcurarPorSi from '@/components/casa/ProcurarPorSi';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useAuthDialog } from '@/hooks/useAuthDialog';
import { frasesDasRegras, regrasLigadas } from '@/lib/casa';
import { pageTitle } from '@/lib/brand';

// Só o que existe no site. Um serviço novo entra aqui quando estiver a funcionar.
const GRUPOS = [
  { id: 'comprar', titulo: 'Comprar sem pensar duas vezes', servicos: [
    { Icone: CalendarClock, titulo: 'Receber sempre', texto: 'A lição do trimestre, as revistas, os livros do grupo. Lembramos na altura certa, com o carrinho pronto, e passamos sozinhos para a edição nova.', to: '/shop', ver: 'Escolher um livro' },
    { Icone: RefreshCw, titulo: 'Comprar de novo', texto: 'Uma encomenda antiga volta ao carrinho com um toque, com o preço e o stock de hoje.', to: '/profile?tab=orders', ver: 'As minhas encomendas' },
    { Icone: ShoppingBag, titulo: 'O carrinho vai consigo', texto: 'O que deixou no telemóvel está no computador. Entre na conta e continue.', to: '/shop', ver: 'Ir à loja' },
  ] },
  { id: 'avisar', titulo: 'Saber primeiro', servicos: [
    { Icone: UserPlus, titulo: 'Seguir um autor', texto: 'Quando chega um livro novo dele, é dos primeiros a saber.', to: '/shop', ver: 'Encontrar autores' },
    { Icone: Heart, titulo: 'A lista de desejos fala', texto: 'Guarde o livro. Se entrar em promoção, avisamos com o preço.', to: '/profile?tab=wishlist', ver: 'A minha lista' },
    { Icone: BellRing, titulo: 'Avise-me quando chegar', texto: 'Esgotou? Um toque, e avisamos quando voltar.', to: '/shop', ver: 'Ver a loja' },
  ] },
  { id: 'ler', titulo: 'Depois da compra', servicos: [
    { Icone: CalendarDays, titulo: 'Plano de leitura', texto: 'Tantas páginas por dia, com lembrete no telemóvel e no calendário.', to: '/leitura', ver: 'Fazer um plano' },
    { Icone: MessagesSquare, titulo: 'Conversar sobre o livro', texto: 'Na Comunidade, no WhatsApp ou no Facebook: cada livro tem a sua conversa.', to: '/comunidade', ver: 'Abrir a Comunidade' },
    { Icone: MessageCircle, titulo: 'Uma pessoa do outro lado', texto: 'O assistente responde logo; quando é preciso, passa a conversa à equipa.', to: '/contact', ver: 'Falar connosco' },
  ] },
];

/** Os serviços a quem compra na livraria, e os vales que o dono tiver ligado (docs/CLIENTE-DA-CASA.md). */
export default function ClienteDaCasaPage() {
  const [carrinho, setCarrinho] = useState(false);
  const { isAuthed, ready } = useAuth();
  const { openAuth } = useAuthDialog();
  const [regras, setRegras] = useState([]);
  useEffect(() => { let vivo = true; regrasLigadas().then((r) => { if (vivo) setRegras(frasesDasRegras(r)); }); return () => { vivo = false; }; }, []);
  return (
    <>
      <Helmet>
        <title>{pageTitle('Cliente da casa')}</title>
        <meta name="description" content="Lembretes para repor o que lê sempre, avisos de autores e promoções, livros que procuramos por si e um carrinho que o acompanha em todos os aparelhos." />
      </Helmet>
      <Header onCartOpen={() => setCarrinho(true)} />
      <ShoppingCart isCartOpen={carrinho} setIsCartOpen={setCarrinho} />
      <PageBannerSlider>
        <h1 className="mb-2 text-3xl font-bold leading-tight md:text-4xl/tight">Cliente da casa</h1>
        <p className="max-w-xl text-base text-white/85">Diga-nos uma vez o que lê. Daí em diante, a livraria trabalha para si.</p>
        <div className="mt-5">
          {ready && !isAuthed
            ? <Button className="bg-white text-primary hover:bg-white/90" onClick={() => openAuth({ mode: 'signup', reason: 'casa' })}>Criar conta, é grátis</Button>
            : <Button asChild className="bg-white text-primary hover:bg-white/90"><Link to="/profile?tab=casa">Abrir a minha casa</Link></Button>}
        </div>
      </PageBannerSlider>
      <main className="section-spacing bg-background">
        <div className="container-custom max-w-5xl">
          {regras.length > 0 && (
            <section aria-labelledby="os-vales" className="mb-12 rounded-2xl border border-primary/25 bg-primary/5 p-5 sm:p-7">
              <h2 id="os-vales" className="flex items-center gap-2 text-xl font-semibold"><Gift className="h-5 w-5 text-primary" aria-hidden="true" /> Vales para quem volta</h2>
              <dl className={`mt-4 grid gap-5 sm:gap-8 ${regras.length > 1 ? 'sm:grid-cols-2' : ''} ${regras.length > 2 ? 'lg:grid-cols-3' : ''}`}>
                {regras.map((r) => <div key={r.id}><dt className="font-semibold">{r.titulo}</dt><dd className="mt-1 text-sm text-muted-foreground">{r.texto}</dd></div>)}
              </dl>
              <p className="mt-4 text-xs text-muted-foreground">Os vales ficam na conta e usam-se no carrinho, um por compra. Não se trocam por dinheiro. Se cancelar a encomenda, o vale volta.</p>
            </section>
          )}
          {GRUPOS.map((g) => (
            <section key={g.id} aria-labelledby={`casa-${g.id}`} className="mb-12">
              <h2 id={`casa-${g.id}`} className="text-xl font-semibold sm:text-2xl">{g.titulo}</h2>
              <ul className="mt-4 grid gap-px overflow-hidden rounded-2xl border border-border bg-border md:grid-cols-3">
                {g.servicos.map((s) => (
                  <li key={s.titulo} className="flex flex-col bg-card p-5">
                    <s.Icone className="h-6 w-6 text-primary" aria-hidden="true" />
                    <h3 className="mt-3 text-base font-semibold">{s.titulo}</h3>
                    <p className="mt-1 flex-1 text-sm text-muted-foreground">{s.texto}</p>
                    <Link to={s.to} className="mt-3 inline-flex min-h-9 items-center gap-1 text-sm font-medium text-primary hover:underline">{s.ver} <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <ProcurarPorSi />
          <p className="mt-6 flex items-start gap-2 text-sm text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> Nada é encomendado nem cobrado sozinho, e escolhe na conta o que quer receber: por email, WhatsApp, SMS ou só no site.</p>
        </div>
      </main>
      <Footer />
    </>
  );
}
