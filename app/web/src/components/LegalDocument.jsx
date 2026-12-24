// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { Fragment, useEffect, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link, useLocation } from 'react-router-dom';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import PageBannerSlider from '@/components/PageBannerSlider';
import { pageTitle } from '@/lib/brand';
import { inlineParts } from '@/lib/privacyPolicy';
import PrecisaDeAjuda from '@/components/ajuda/PrecisaDeAjuda';

function Inline({ text }) {
  return inlineParts(text).map((part, i) => {
    if (part.href) return <Link key={i} to={part.href} className="font-medium text-primary underline underline-offset-2">{part.text}</Link>;
    if (part.bold) return <strong key={i} className="font-semibold text-foreground">{part.text}</strong>;
    return <Fragment key={i}>{part.text}</Fragment>;
  });
}

function SectionIndex({ sections }) {
  return (
    <ol className="space-y-1 text-sm">
      {sections.map((s) => (
        <li key={s.id}><a href={`#${s.id}`} className="block rounded px-2 py-2 text-muted-foreground hover:bg-muted hover:text-foreground lg:py-1">{s.title}</a></li>
      ))}
    </ol>
  );
}

/** Uma tabela curta: a primeira coluna diz o quê, as outras respondem. Cabe em 320 px sem deslizar. */
function Tabela({ head, rows }) {
  return (
    <table className="w-full border-collapse text-left text-sm sm:text-[15px]">
      <thead>
        <tr className="border-b border-border text-xs text-muted-foreground">
          {head.map((h) => <th key={h} scope="col" className="py-2 pr-3 font-medium last:pr-0">{h}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map(([titulo, ...resto]) => (
          <tr key={titulo} className="border-b border-border align-top last:border-b-0">
            <th scope="row" className="w-[42%] py-3 pr-3 font-medium leading-snug text-foreground">{titulo}</th>
            {resto.map((celula, i) => (
              <td key={i} className={`py-3 pr-3 leading-snug last:pr-0 ${i === 0 ? 'whitespace-nowrap font-medium tabular-nums text-foreground' : 'text-muted-foreground'}`}>{celula}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Passos numerados, com o número num círculo e a linha a ligar ao seguinte. */
function Passos({ itens }) {
  return (
    <ol>
      {itens.map((item, i) => (
        <li key={i} className="relative flex gap-3 pb-4 last:pb-0">
          {i < itens.length - 1 && <span className="absolute bottom-0 left-3.5 top-8 w-px bg-border" aria-hidden="true" />}
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary" aria-hidden="true">{i + 1}</span>
          <span className="pt-0.5"><Inline text={item} /></span>
        </li>
      ))}
    </ol>
  );
}

function Bloco({ bloco }) {
  if (bloco.list) {
    return (
      <ul className="list-disc space-y-1.5 pl-5 marker:text-muted-foreground">
        {bloco.list.map((item, j) => <li key={j}><Inline text={item} /></li>)}
      </ul>
    );
  }
  if (bloco.table) return <Tabela {...bloco.table} />;
  if (bloco.steps) return <Passos itens={bloco.steps} />;
  return <p><Inline text={bloco.p} /></p>;
}

/**
 * Página legal (privacidade, termos, políticas de venda): índice e secções, com os blocos de `{ p }`, `{ list }`,
 * `{ table: { head, rows } }` e `{ steps }`. O texto fica em lib/privacyPolicy.js, lib/termsPolicy.js e
 * lib/politicasDeVenda.js. `topo` aparece antes das secções e `children` depois delas; com `subtitle`, a data passa
 * para quem chama.
 */
export default function LegalDocument({ title, subtitle, description, updated, sections, topo = null, children = null }) {
  const [isCartOpen, setIsCartOpen] = useState(false);
  const { hash, pathname } = useLocation();

  // /privacidade#comunidade (o link da comunidade): o site volta ao topo a cada mudança de
  // página, por isso a secção só se mostra depois disso.
  useEffect(() => {
    const id = decodeURIComponent(hash.replace(/^#/, ''));
    if (!id) return undefined;
    const t = setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 120);
    return () => clearTimeout(t);
  }, [hash]);

  return (
    <>
      <Helmet>
        <title>{pageTitle(title)}</title>
        <meta name="description" content={description} />
      </Helmet>
      <Header onCartOpen={() => setIsCartOpen(true)} />
      <ShoppingCart isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} />

      <PageBannerSlider>
        <h1 className="mb-2 text-3xl font-bold leading-tight md:text-4xl/tight">{title}</h1>
        <p className="max-w-xl text-base text-white/85">{subtitle || `Última actualização: ${updated}`}</p>
      </PageBannerSlider>

      <main className="section-spacing bg-background">
        {topo && <div className="container-custom mb-8 max-w-5xl md:mb-12">{topo}</div>}
        <div className="container-custom grid max-w-5xl gap-8 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-12">
          {/* No telemóvel, recolhido: aberto, o índice ocupava o ecrã inteiro antes do texto. */}
          <details className="min-w-0 rounded-lg border border-border lg:hidden">
            <summary className="cursor-pointer px-3 py-3 text-sm font-semibold text-foreground">Nesta página ({sections.length} secções)</summary>
            <nav aria-label="Nesta página" className="px-1 pb-2"><SectionIndex sections={sections} /></nav>
          </details>
          <div className="hidden min-w-0 space-y-6 lg:sticky lg:top-24 lg:block lg:self-start">
            <nav aria-label="Nesta página">
              <p className="rotulo mb-2 text-muted-foreground">Nesta página</p>
              <SectionIndex sections={sections} />
            </nav>
            {/* Com um índice comprido (os termos), a coluna já não tem espaço vazio e o cartão ficava fora do ecrã. */}
            {sections.length <= 8 && <PrecisaDeAjuda pathname={pathname} titulo="Precisa de ajuda?" />}
          </div>

          <article className="min-w-0 space-y-10 text-[15px] leading-relaxed text-foreground/85">
            {sections.map((s) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-titulo`} className="scroll-mt-24">
                <h2 id={`${s.id}-titulo`} className="mb-3 text-2xl font-semibold text-foreground">{s.title}</h2>
                <div className="space-y-3">
                  {s.blocks.map((b, i) => <Bloco key={i} bloco={b} />)}
                </div>
              </section>
            ))}
            {children}
          </article>
        </div>
      </main>
      <Footer />
    </>
  );
}
