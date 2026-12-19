// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell, BellOff, BellRing, BookOpenCheck, CheckCheck, ChevronRight, CreditCard, Headset, Loader2, MessagesSquare,
  Package, Settings2, Truck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAuth } from '@/hooks/useAuth';
import { useNotifications } from '@/hooks/useNotifications';
import { relativeTime } from '@/lib/communityText';
import { emptyText, filterNotifications, groupByDay, kindOf } from '@/lib/notificationKinds';
import { cn } from '@/lib/utils';

/** Só caminhos do próprio site: um `href` estranho nunca vira link para fora. */
const safeHref = (href) => (typeof href === 'string' && /^\/(?!\/)/.test(href) ? href : '');

// O estado dos avisos é partilhado (um só pedido para os sinos, o perfil e a barra de baixo).
export { useNotifications };

const ICONS = {
  order: Package,
  payment: CreditCard,
  delivery: Truck,
  colportagem: BookOpenCheck,
  community: MessagesSquare,
  support: Headset,
  reposicao: BellRing,
};

// As cores de cada tipo, claras e escuras (as do aviso por ler; o lido fica neutro).
const TONES = {
  petroleo: 'bg-sky-50 text-editorial-petroleo ring-sky-200/70 dark:bg-sky-950/50 dark:text-sky-300 dark:ring-sky-800/60',
  verde: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800/60',
  ambar: 'bg-amber-50 text-amber-700 ring-amber-200/70 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-800/60',
  ouro: 'bg-editorial-tela text-editorial-ouro-texto ring-editorial-filete dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-800/50',
  violeta: 'bg-violet-50 text-violet-700 ring-violet-200/70 dark:bg-violet-950/50 dark:text-violet-300 dark:ring-violet-800/60',
  tinta: 'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700',
};

/** O ícone do tipo do aviso, num quadrado com a cor do tipo (cinzento quando já está lido). */
export function NotificationIcon({ notification, className }) {
  const Icon = ICONS[notification?.kind] || Bell;
  const tone = notification?.read_at
    ? 'bg-muted text-muted-foreground ring-border'
    : TONES[kindOf(notification).tone] || TONES.tinta;
  return (
    <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1', tone, className)}>
      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
    </span>
  );
}

function NotificationRow({ n, onOpen }) {
  const href = safeHref(n.href);
  const kind = kindOf(n);
  const content = (
    <>
      <NotificationIcon notification={n} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className={cn('block min-w-0 text-[14px] leading-snug', n.read_at ? 'text-foreground/75' : 'font-semibold text-foreground')}>{n.title}</span>
          <time dateTime={n.created_at} className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{relativeTime(n.created_at)}</time>
        </span>
        {n.body && <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-muted-foreground">{n.body}</span>}
        <span className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground/90">
          {!n.read_at && <span className="h-1.5 w-1.5 rounded-full bg-editorial-petroleo" aria-hidden="true" />}
          {kind.label}{!n.read_at && <span className="sr-only">, por ler</span>}
        </span>
      </span>
      {href && <ChevronRight className="mt-3 h-4 w-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />}
    </>
  );
  const cls = cn(
    'group relative flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:outline-hidden',
    !n.read_at && 'bg-sky-50/40 dark:bg-sky-950/15',
  );
  return href
    ? <Link to={href} className={cls} onClick={() => onOpen?.(n)}>{content}</Link>
    : <button type="button" className={cls} onClick={() => onOpen?.(n)}>{content}</button>;
}

/** O estado vazio, com a frase do filtro. */
export function NotificationsEmpty({ filter = 'todos', className }) {
  const { title, body } = emptyText(filter);
  const Icon = filter === 'por-ler' ? CheckCheck : BellOff;
  return (
    <div className={cn('flex flex-col items-center px-6 py-10 text-center', className)}>
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-editorial-tela text-editorial-ouro-texto ring-1 ring-editorial-filete dark:bg-muted dark:text-muted-foreground dark:ring-border">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="text-sm font-semibold text-foreground">{title}</p>
      <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );
}

/**
 * Lista de avisos: usada no sino, no separador «Notificações» do perfil e no resumo da comunidade. Com `grouped`, os
 * avisos vêm por dia (Hoje, Ontem, Esta semana, Mais antigos), com o título de cada grupo preso no topo ao descer.
 */
export function NotificationList({ items, loading, onOpen, className, grouped = false, filter = 'todos', now }) {
  if (loading && items.length === 0) {
    return <div className="flex justify-center py-10" role="status" aria-label="A carregar avisos"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" /></div>;
  }
  if (items.length === 0) return <NotificationsEmpty filter={filter} />;
  if (!grouped) {
    return (
      <ul className={cn('divide-y divide-border', className)}>
        {items.map((n) => <li key={n.id}><NotificationRow n={n} onOpen={onOpen} /></li>)}
      </ul>
    );
  }
  return (
    <div className={className}>
      {groupByDay(items, now).map((g) => (
        <section key={g.id} aria-labelledby={`avisos-${g.id}`}>
          <h4 id={`avisos-${g.id}`} className="sticky top-0 z-[1] border-y border-border/70 bg-background/95 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur supports-[backdrop-filter]:bg-background/80">
            {g.label}
          </h4>
          <ul className="divide-y divide-border">
            {g.items.map((n) => <li key={n.id}><NotificationRow n={n} onOpen={onOpen} /></li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Os dois separadores do sino: «Todos» e «Por ler». */
function BellTabs({ value, onChange, unread }) {
  const tab = (id, label, count) => (
    <button
      type="button"
      role="tab"
      aria-selected={value === id}
      onClick={() => onChange(id)}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors',
        value === id ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
      )}
    >
      {label}
      {count > 0 && <span className={cn('rounded-full px-1.5 text-[10px] tabular-nums', value === id ? 'bg-background/20' : 'bg-muted')}>{count > 99 ? '99+' : count}</span>}
    </button>
  );
  return (
    <div role="tablist" aria-label="Mostrar" className="flex items-center gap-1">
      {tab('todos', 'Todos', 0)}
      {tab('por-ler', 'Por ler', unread)}
    </div>
  );
}

/** Sino do cabeçalho, só para quem tem sessão. */
export default function NotificationBell({ className }) {
  const { isAuthed } = useAuth();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('todos');
  const { items, loading, unread, refresh, markAll, markOne } = useNotifications({ enabled: isAuthed });
  const shown = useMemo(() => filterNotifications(items, tab), [items, tab]);

  if (!isAuthed) return null;
  const label = unread ? `Avisos, ${unread} por ler` : 'Avisos';

  return (
    <Popover open={open} onOpenChange={(v) => { setOpen(v); if (v) refresh(); }}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className={cn('relative rounded-full', className)} aria-label={label}>
          {unread > 0 ? <BellRing className="h-5 w-5" aria-hidden="true" /> : <Bell className="h-5 w-5" aria-hidden="true" />}
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#dc2626] px-1 text-[10px] font-bold text-white ring-2 ring-neutral-900" aria-hidden="true">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl p-0 shadow-xl">
        <div className="border-b border-border bg-gradient-to-b from-editorial-tela/70 to-transparent px-4 pb-2.5 pt-3.5 dark:from-muted/40">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-serif text-[17px] font-semibold leading-tight text-foreground">Avisos</p>
              <p className="text-[11px] text-muted-foreground">{unread ? `${unread} por ler` : 'Tudo em dia'}</p>
            </div>
            {unread > 0 && (
              <button type="button" onClick={markAll} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-editorial-petroleo hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-sky-950/40">
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" /> Marcar tudo como lido
              </button>
            )}
          </div>
          <div className="mt-2.5"><BellTabs value={tab} onChange={setTab} unread={unread} /></div>
        </div>
        <div className="max-h-[min(60vh,28rem)] overflow-y-auto overscroll-contain">
          <NotificationList grouped filter={tab} items={shown} loading={loading} onOpen={(n) => { if (!n.read_at) markOne(n.id); setOpen(false); }} />
        </div>
        <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
          <Link to="/profile?tab=notifications" onClick={() => setOpen(false)} className="text-xs font-semibold text-editorial-petroleo hover:underline dark:text-sky-300">Ver todos os avisos</Link>
          <Link to="/profile?tab=notifications#preferencias" onClick={() => setOpen(false)} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" aria-label="Preferências dos avisos">
            <Settings2 className="h-3.5 w-3.5" aria-hidden="true" /> Preferências
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
