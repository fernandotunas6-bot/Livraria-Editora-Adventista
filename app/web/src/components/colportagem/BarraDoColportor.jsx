// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
import React, { useEffect, useState } from 'react';
import { ChevronRight, Home, LayoutGrid, MessagesSquare, Send, Timer } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { COLPORTEUR_VIEWS } from '@/lib/siteAreas';
import { cn } from '@/lib/utils';

/** Os quatro de todos os dias, na barra; o resto em «Mais». */
export const NA_BARRA = [
  { id: 'inicio', rotulo: 'Início', icone: Home },
  { id: 'trabalho', rotulo: 'Trabalho', icone: Timer },
  { id: 'relatorio', rotulo: 'Relatório', icone: Send },
  { id: 'conversas', rotulo: 'Conversas', icone: MessagesSquare },
];
export const EM_MAIS = COLPORTEUR_VIEWS.filter((v) => !NA_BARRA.some((b) => b.id === v.id));

const ALTURA = 64;

/**
 * A barra de baixo da área do colportor, no telemóvel (como numa app): Início, Trabalho, Relatório, Conversas e «Mais».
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
  const emMais = EM_MAIS.some((v) => v.id === tab);
  const ir = (id) => {
    setMais(false);
    onTab(id);
  };
  const item = (activo) => cn(
    'control-press relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors',
    activo ? 'text-primary' : 'text-muted-foreground',
  );
  const pilula = (activo) => cn('flex h-7 w-12 items-center justify-center rounded-full transition-colors', activo && 'bg-primary/12 dark:bg-primary/25');
  return (
    <>
      <nav
        aria-label="Área do colportor"
        className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur-xs md:hidden"
        data-barra-do-colportor
      >
        <div className="mx-auto flex max-w-lg" style={{ height: ALTURA }}>
          {NA_BARRA.map(({ id, rotulo, icone: Icone }) => (
            <button key={id} type="button" onClick={() => ir(id)} className={item(tab === id)} aria-current={tab === id ? 'page' : undefined} data-separador={id}>
              <span className={pilula(tab === id)}><Icone className="h-5 w-5" aria-hidden="true" /></span>
              {rotulo}
              {id === 'conversas' && naoLidas > 0 && (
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
            <SheetDescription>Grupos, entregas, livros, relatórios, conta e o seu perfil.</SheetDescription>
          </SheetHeader>
          <ul className="mt-4 grid gap-2">
            {EM_MAIS.map(({ id, label, icon: Icone, description }) => (
              <li key={id}>
                <button
                  type="button" onClick={() => ir(id)} data-mais={id}
                  className={cn('control-press flex w-full items-center gap-3 rounded-2xl border border-border p-3 text-left transition-colors hover:bg-muted/50', tab === id && 'border-primary/40 bg-primary/5')}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icone className="h-5 w-5" aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      {label}
                      {contadores[id] > 0 && <span className="rounded-full bg-muted px-1.5 text-[10px] font-semibold tabular-nums text-muted-foreground">{contadores[id]}</span>}
                    </span>
                    <span className="block text-xs leading-snug text-muted-foreground">{description}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </>
  );
}
