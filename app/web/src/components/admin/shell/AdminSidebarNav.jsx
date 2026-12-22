// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, ExternalLink } from 'lucide-react';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader,
  SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarMenuSub, SidebarMenuSubButton,
  SidebarMenuSubItem, SidebarRail, useSidebar,
} from '@/components/ui/sidebar';
import { cn } from '@/lib/utils';
import { agruparVistas, badgeLabel, somarNumeros } from '@/lib/adminSections';

const MENU_KEY = 'livraria_painel_menu_abertos';
const lerAbertos = () => {
  try {
    const l = JSON.parse(localStorage.getItem(MENU_KEY) || '[]');
    return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : [];
  } catch { return []; }
};

/** Os grupos que a pessoa abriu, lembrados neste aparelho. O grupo onde se está abre sempre, sem ficar na lista. */
function useAbertos() {
  const [abertos, setAbertos] = useState(lerAbertos);
  const alternar = (id) => setAbertos((l) => {
    const novo = l.includes(id) ? l.filter((x) => x !== id) : [...l, id];
    try { localStorage.setItem(MENU_KEY, JSON.stringify(novo)); } catch { /* sem armazenamento */ }
    return novo;
  });
  return [abertos, alternar];
}

function Numero({ badge, className }) {
  if (!badge) return null;
  return (
    <span
      className={cn(
        'inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums',
        badge.tone === 'warning' ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300' : 'bg-primary/10 text-primary',
        className,
      )}
    >
      {badge.count > 99 ? '99+' : badge.count}
      <span className="sr-only"> ({badgeLabel(badge)})</span>
    </span>
  );
}

/** O nome de um grupo, que abre e fecha o que tem por baixo. Fechado, mostra a soma do que pede acção lá dentro. */
function NomeDoGrupo({ aberto, fixo, onClick, controla, badge, icon: Icone, className, children }) {
  return (
    <button
      type="button" onClick={onClick} aria-expanded={aberto} aria-controls={controla} disabled={fixo}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2 text-left outline-hidden ring-sidebar-ring transition-colors focus-visible:ring-2 enabled:hover:bg-sidebar-accent enabled:hover:text-sidebar-foreground',
        className,
      )}
    >
      {Icone && <Icone aria-hidden="true" className="h-4 w-4 shrink-0" />}
      <span className="flex-1 truncate">{children}</span>
      {!aberto && <Numero badge={badge} />}
      {!fixo && <ChevronRight aria-hidden="true" className={cn('h-3.5 w-3.5 shrink-0 opacity-60 transition-transform duration-200', aberto && 'rotate-90')} />}
    </button>
  );
}

/** As vistas da secção aberta. Com grupos, só o grupo da vista onde se está (e os que a pessoa abriu) mostra as suas. */
function Vistas({ item, view, go, abertos, alternar }) {
  const base = useId();
  return (
    <SidebarMenuSub aria-label={`Vistas de ${item.label}`}>
      {agruparVistas(item.views).map((g) => {
        const chave = `${item.id}/${g.label}`;
        const aqui = g.items.some((v) => v.id === view);
        const aberto = !g.label || aqui || abertos.includes(chave);
        return (
          <React.Fragment key={chave}>
            {g.label && (
              <li>
                <NomeDoGrupo
                  aberto={aberto} fixo={aqui} onClick={() => alternar(chave)} controla={`${base}-${g.items[0].id}`}
                  badge={somarNumeros(g.items.map((v) => v.badge))} className="h-9 text-xs font-semibold text-sidebar-foreground/75 md:h-7"
                >
                  {g.label}
                </NomeDoGrupo>
              </li>
            )}
            {aberto && g.items.map((v, i) => {
              const viewActive = v.id === view;
              const ViewIcon = v.icon;
              return (
                <SidebarMenuSubItem key={v.id} id={g.label && i === 0 ? `${base}-${v.id}` : undefined}>
                  <SidebarMenuSubButton asChild isActive={viewActive} className={cn('h-9 md:h-7', viewActive && 'font-medium text-primary')}>
                    <button
                      type="button" data-vista={v.id}
                      aria-current={viewActive ? 'page' : undefined}
                      title={v.description || undefined}
                      onClick={() => go(item.id, { view: v.id })}
                      className="w-full text-left"
                    >
                      {ViewIcon && <ViewIcon aria-hidden="true" className={viewActive ? 'text-primary!' : 'opacity-70'} />}
                      <span className="flex-1 truncate">{v.label}</span>
                      <Numero badge={v.badge && v.badge.tone !== 'count' ? v.badge : null} className="ml-auto" />
                    </button>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              );
            })}
          </React.Fragment>
        );
      })}
    </SidebarMenuSub>
  );
}

/**
 * Disposição "Barra lateral": as secções à esquerda, por grupos que abrem e fecham, com o número do que há a tratar.
 * Só o grupo onde se está vem aberto (e os que a pessoa abriu neste aparelho); um grupo fechado mostra a soma do que
 * pede acção lá dentro. Um grupo com uma secção só não leva nome: é a própria secção.
 *
 * Recolhe aos ícones (botão do topo, Ctrl+B ou a margem da barra), e aí os nomes passam a dica e os números a um ponto.
 * No telemóvel é a gaveta que abre do botão de menu — nas duas disposições.
 *
 * A secção aberta desdobra-se e mostra as suas vistas (Colportagem › Resumo, Candidaturas,
 * Contas…), com os números do que pedem acção; as outras secções continuam à vista. Recolhida aos
 * ícones, as vistas ficam na linha das vistas dentro da secção.
 */
export default function AdminSidebarNav({ nav, active, view = null, onNavigate, collapsible = 'icon' }) {
  const { isMobile, setOpenMobile, openMobile } = useSidebar();
  const navRef = useRef(null);
  const base = useId();
  const [abertos, alternar] = useAbertos();

  // A secção aberta fica à vista na lista (Colportagem, Configurações… ficam lá em baixo) — e,
  // desdobrada, a vista aberta dela, que fica por baixo do nome.
  useEffect(() => {
    const el = navRef.current;
    const target = el?.querySelector('[data-sidebar="menu-sub-button"][data-active="true"]')
      || el?.querySelector('[data-sidebar="menu-button"][data-active="true"]');
    target?.scrollIntoView?.({ block: 'nearest' });
  }, [active, view, openMobile]);

  const go = (id, opts) => {
    onNavigate(id, opts);
    if (isMobile) setOpenMobile(false);
  };

  return (
    <Sidebar collapsible={collapsible} aria-label="Menu do painel">
      <SidebarHeader className="border-b border-sidebar-border">
        <Link
          to="/admin"
          className="flex h-10 items-center gap-2.5 rounded-md px-1.5 outline-hidden ring-sidebar-ring focus-visible:ring-2"
          onClick={(e) => { e.preventDefault(); go('inicio'); }}
        >
          <img src="/logo-icon.svg" alt="" className="h-8 w-8 shrink-0 object-contain" />
          <span className="min-w-0 group-data-[collapsible=icon]:hidden">
            <span className="block truncate text-sm font-semibold text-sidebar-foreground">Painel</span>
            <span className="block truncate text-xs text-sidebar-foreground/80">Livraria Adventista</span>
          </span>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <nav aria-label="Secções do painel" ref={navRef}>
          {nav.map((group) => {
            const comNome = !!group.label && group.items.length > 1;
            const aqui = group.items.some((i) => i.id === active);
            const aberto = !comNome || aqui || abertos.includes(group.id);
            return (
            <SidebarGroup key={group.id} className="py-0.5" data-grupo={group.id} data-aberto={aberto}>
              {comNome && (
                <NomeDoGrupo
                  aberto={aberto} fixo={aqui} onClick={() => alternar(group.id)} controla={`${base}-${group.id}`} icon={group.icon}
                  badge={somarNumeros(group.items.map((i) => i.badge))}
                  className="h-10 text-sm text-sidebar-foreground group-data-[collapsible=icon]:hidden md:h-8"
                >
                  {group.label}
                </NomeDoGrupo>
              )}
              {/* Recolhida aos ícones, os nomes dos grupos não se vêem: aparecem os ícones todos. */}
              <SidebarGroupContent id={`${base}-${group.id}`} className={cn(comNome && 'pl-3 group-data-[collapsible=icon]:pl-0', !aberto && 'hidden group-data-[collapsible=icon]:block')}>
                <SidebarMenu>
                  {group.items.map((item) => {
                    const isActive = item.id === active;
                    const Icon = item.icon;
                    const hasViews = item.views?.length > 1;
                    const viewAlerts = (item.views || []).filter((v) => v.badge && v.badge.tone !== 'count');
                    return (
                      <SidebarMenuItem key={item.id}>
                        <SidebarMenuButton
                          isActive={isActive}
                          aria-current={isActive && !(hasViews && view) ? 'page' : undefined}
                          aria-expanded={hasViews ? isActive : undefined}
                          tooltip={item.badge ? `${item.label} · ${badgeLabel(item.badge)}` : item.label}
                          onClick={() => go(item.id)}
                          // 40 px na gaveta do telemóvel (toque), 32 px com rato.
                          className={cn('relative h-10 md:h-8', isActive && 'text-primary [&>svg]:text-primary')}
                        >
                          <Icon aria-hidden="true" />
                          <span>{item.label}</span>
                          {hasViews && (
                            <ChevronRight
                              aria-hidden="true"
                              className={cn('ml-auto transition-transform duration-200 group-data-[collapsible=icon]:hidden', isActive && 'rotate-90', item.badge && 'mr-7')}
                            />
                          )}
                          {/* Recolhida, o número vira um ponto no ícone. */}
                          {(item.badge || (!isActive && viewAlerts.length > 0)) && (
                            <span
                              aria-hidden="true"
                              className={cn(
                                'absolute right-1 top-1 hidden h-2 w-2 rounded-full group-data-[collapsible=icon]:block',
                                (item.badge?.tone || 'warning') === 'warning' ? 'bg-amber-500' : 'bg-primary',
                              )}
                            />
                          )}
                        </SidebarMenuButton>
                        {item.badge && (
                          <SidebarMenuBadge
                            className={cn(
                              'rounded-full',
                              item.badge.tone === 'warning' ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300' : 'bg-primary/10 text-primary',
                            )}
                          >
                            {item.badge.count > 99 ? '99+' : item.badge.count}
                            <span className="sr-only"> ({badgeLabel(item.badge)})</span>
                          </SidebarMenuBadge>
                        )}
                        {hasViews && isActive && <Vistas item={item} view={view} go={go} abertos={abertos} alternar={alternar} />}
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            );
          })}
        </nav>
      </SidebarContent>

      {/* Em baixo fica espaço para o botão do atendimento (canto inferior esquerdo, por cima da
          barra), que de outro modo tapava "Ver a loja". */}
      <SidebarFooter className="border-t border-sidebar-border pb-20">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Ver a loja">
              <a href="/" target="_blank" rel="noopener noreferrer">
                <ExternalLink aria-hidden="true" />
                <span>Ver a loja</span>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
