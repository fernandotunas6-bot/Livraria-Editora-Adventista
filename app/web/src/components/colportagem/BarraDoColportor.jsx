// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Home, LayoutGrid, MessagesSquare, ShoppingBasket, Timer } from '@/icones';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { COLPORTEUR_AREAS, COLPORTEUR_LINKS, areaDaVista, colporteurView } from '@/lib/siteAreas';
import { cn } from '@/lib/utils';
import { Contador } from './NavegacaoDoColportor';

/** As quatro secções de todos os dias, na barra; as outras em «Mais». `vista`: a que abre. «Vender» é a do meio. */
export const NA_BARRA = [
  { id: 'inicio', vista: 'inicio', rotulo: 'Início', icone: Home },
  { id: 'trabalho', vista: 'trabalho', rotulo: 'Trabalho', icone: Timer },
  { id: 'vender', vista: 'vender', rotulo: 'Vender', icone: ShoppingBasket, meio: true },
  { id: 'comunidade', vista: 'conversas', rotulo: 'Conversas', icone: MessagesSquare },
];
export const EM_MAIS = COLPORTEUR_AREAS.filter((a) => !NA_BARRA.some((b) => b.id === a.id));

const ALTURA = 64;

/**
 * A barra de baixo da área do colportor, no telemóvel (como numa app): Início, Trabalho, Vender, Conversas e «Mais», com as
 * outras secções. As vistas de cada secção estão no topo da página (NavegacaoDoColportor.jsx).
 * No lugar da barra da loja (lib/mobileNav.js esconde-a em /colportor). Publica a altura em `--barra-colportor`, para os
 * botões flutuantes ficarem por cima (index.css, .float-above-bar).
 */
export default function BarraDoColportor({ tab, onTab, naoLidas = 0, contadores = {} }) {
  const [mais, setMais] = useState(false);
  useEffect(() => {
    const raiz = document.documentElement;
    raiz.style.setProperty('--barra-colportor', `${ALTURA}px`);
    return () => raiz.style.setProperty('--barra-colportor', '0px');
  }, []);
  const area = areaDaVista(tab).id;
  const emMais = EM_MAIS.some((a) => a.id === area);
  const ir = (id) => {
    setMais(false);
    onTab(id);
  };
  const item = (activo) => cn(
    'control-press relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors',
    activo ? 'text-primary' : 'text-muted-foreground',
  );
  const pilula = (activo, meio) => cn(
    'flex items-center justify-center rounded-full transition-colors',
    meio ? 'h-8 w-12 bg-primary text-primary-foreground' : cn('h-7 w-12', activo && 'bg-primary/12 dark:bg-primary/25'),
  );
  return (
    <>
      <nav
        aria-label="Área do colportor"
        className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur-xs md:hidden"
        data-barra-do-colportor
      >
        <div className="mx-auto flex max-w-lg" style={{ height: ALTURA }}>
          {NA_BARRA.map(({ id, vista, rotulo, icone: Icone, meio }) => (
            <button key={id} type="button" onClick={() => ir(vista)} className={item(area === id)} aria-current={area === id ? 'page' : undefined} data-separador={vista}>
              <span className={pilula(area === id, meio)}><Icone className="h-5 w-5" aria-hidden="true" /></span>
              {rotulo}
              {id === 'comunidade' && naoLidas > 0 && (
                <span className="absolute left-1/2 top-1.5 ml-2 min-w-[1.1rem] rounded-full bg-[#dc2626] px-1 text-center text-[10px] font-bold leading-[1.1rem] text-white tabular-nums" aria-label={`${naoLidas} por ler`}>
                  {naoLidas > 99 ? '99+' : naoLidas}
                </span>
              )}
            </button>
          ))}
          <button type="button" onClick={() => setMais(true)} className={item(emMais)} aria-current={emMais ? 'page' : undefined} aria-haspopup="dialog" data-separador="mais">
            <span className={pilula(emMais)}><LayoutGrid className="h-5 w-5" aria-hidden="true" /></span>
            Mais
          </button>
        </div>
      </nav>

      <Sheet open={mais} onOpenChange={setMais}>
        <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-3xl pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          <SheetHeader className="text-left">
            <SheetTitle>Mais</SheetTitle>
            <SheetDescription className="sr-only">As outras secções da área do colportor.</SheetDescription>
          </SheetHeader>
          <div className="mt-3 space-y-4">
            {EM_MAIS.map((a) => (
              <section key={a.id} aria-label={a.label}>
                {a.views.length > 1 && <h3 className="mb-1 px-1 text-xs font-medium text-muted-foreground">{a.label}</h3>}
                <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
                  {a.views.map((id) => {
                    const { label, curto, icon: Icone } = colporteurView(id);
                    return (
                      <li key={id}>
                        <button type="button" onClick={() => ir(id)} data-mais={id} aria-current={tab === id ? 'page' : undefined} className={cn('flex min-h-12 w-full items-center gap-3 px-3.5 text-left text-sm font-medium transition-colors hover:bg-muted/50', tab === id && 'bg-primary/5 text-primary')}>
                          <Icone className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                          <span className="min-w-0 flex-1 truncate">{curto || label}</span>
                          <Contador n={contadores[`vista:${id}`]} />
                          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            <section aria-label="Ler">
              <h3 className="mb-1 px-1 text-xs font-medium text-muted-foreground">Ler</h3>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
                {COLPORTEUR_LINKS.map(({ to, label, icon: Icone }) => (
                  <li key={to}>
                    <Link to={to} onClick={() => setMais(false)} className="flex min-h-12 items-center gap-3 px-3.5 text-sm font-medium hover:bg-muted/60">
                      <Icone className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{label}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
