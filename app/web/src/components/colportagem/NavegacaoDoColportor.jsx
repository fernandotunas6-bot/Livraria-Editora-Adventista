// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { COLPORTEUR_AREAS, COLPORTEUR_LINKS, areaDaVista, colporteurView } from '@/lib/siteAreas';
import { cn } from '@/lib/utils';

/** O número ao lado de uma secção: cheio quando pede resposta (mensagens por ler), discreto quando só informa. */
export function Contador({ n, forte = false, rotulo }) {
  if (!(n > 0)) return null;
  return (
    <span
      className={cn('min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold leading-5 tabular-nums', forte ? 'bg-[#dc2626] text-white' : 'bg-muted text-muted-foreground')}
      aria-label={rotulo ? `${n} ${rotulo}` : undefined}
    >
      {n > 99 ? '99+' : n}
    </span>
  );
}

/** Computador: as secções da área numa barra lateral. No telemóvel é a barra de baixo (BarraDoColportor.jsx). */
export function MenuDoColportor({ tab, onTab, naoLidas = 0, contadores = {} }) {
  const area = areaDaVista(tab).id;
  return (
    <nav aria-label="Área do colportor" className="sticky top-[calc(var(--header-offset,0px)+1.5rem)] hidden self-start md:block" data-menu-do-colportor>
      <ul className="space-y-0.5">
        {COLPORTEUR_AREAS.map(({ id, label, icon: Icone, views }) => {
          const activa = id === area;
          return (
            <li key={id}>
              <button
                type="button" onClick={() => onTab(views[0])} aria-current={activa ? 'page' : undefined} data-area={id}
                className={cn(
                  'flex h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium transition-colors',
                  activa ? 'bg-primary/10 text-primary dark:bg-primary/20' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                )}
              >
                <Icone className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                {id === 'comunidade' ? <Contador n={naoLidas} forte rotulo="por ler" /> : <Contador n={contadores[id]} />}
              </button>
            </li>
          );
        })}
      </ul>
      <ul className="mt-3 space-y-0.5 border-t border-border pt-3">
        {COLPORTEUR_LINKS.map(({ to, label, icon: Icone }) => (
          <li key={to}>
            <Link to={to} className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground">
              <Icone className="h-[18px] w-[18px] shrink-0" aria-hidden="true" /> <span className="truncate">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** As vistas da secção aberta, no topo da página. Uma secção com uma só vista não mostra nada. */
export function VistasDaSeccao({ tab, onTab, naoLidas = 0, contadores = {} }) {
  const area = areaDaVista(tab);
  const activa = useRef(null);
  // No telemóvel a linha desliza: a vista aberta fica sempre à vista.
  useEffect(() => { activa.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' }); }, [tab]);
  if (area.views.length < 2) return null;
  return (
    <nav aria-label={area.label} className="-mx-4 mb-5 overflow-x-auto border-b border-border px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden" data-vistas={area.id}>
      <ul className="flex gap-5">
        {area.views.map((id) => {
          const v = colporteurView(id);
          const aberta = id === tab;
          return (
            <li key={id} className="shrink-0">
              <button
                ref={aberta ? activa : undefined} type="button" onClick={() => onTab(id)} aria-current={aberta ? 'page' : undefined} data-vista={id}
                className={cn('-mb-px flex h-11 items-center gap-2 border-b-2 text-sm font-medium transition-colors', aberta ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}
              >
                {v.curto || v.label}
                {id === 'conversas' ? <Contador n={naoLidas} forte rotulo="por ler" /> : <Contador n={contadores[`vista:${id}`]} />}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
