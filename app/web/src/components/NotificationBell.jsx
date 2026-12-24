// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell, BellOff, BellRing, BookOpen, BookOpenCheck, CheckCheck, ChevronDown, CreditCard, Gift, Headset, Loader2, MessagesSquare,
  Package, Settings2, Truck,
} from '@/icones';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAuth } from '@/hooks/useAuth';
import { useNotifications } from '@/hooks/useNotifications';
import { relativeTime } from '@/lib/communityText';
import { emptyText, filtrarAssuntos, juntarPorAssunto, kindOf, partesDaLista } from '@/lib/notificationKinds';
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
  leitura: BookOpen,
  casa: Gift,
};

// As cores de cada tipo, claras e escuras (as do aviso por ler; o lido fica neutro).
const TONES = {
  petroleo: 'bg-sky-50 text-editorial-petroleo dark:bg-sky-950/50 dark:text-sky-300',
  verde: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  ambar: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  ouro: 'bg-editorial-tela text-editorial-ouro-texto dark:bg-amber-950/40 dark:text-amber-200',
  violeta: 'bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300',
  tinta: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
};

/** O ícone do tipo do aviso, na cor do tipo (cinzento quando já está lido). O tipo vai em texto para quem não vê o ícone. */
export function NotificationIcon({ notification, lido = !!notification?.read_at, className }) {
  const Icon = ICONS[notification?.kind] || Bell;
  const { tone, label } = kindOf(notification);
  return (
    <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', lido ? 'bg-muted text-muted-foreground' : TONES[tone] || TONES.tinta, className)}>
      <Icon className="h-4 w-4" aria-hidden="true" />
      <span className="sr-only">{label}:</span>
    </span>
  );
}

/** Liga ao endereço do aviso; sem endereço (ou com um estranho), é um botão que só o marca como lido. */
function Abrir({ n, onClick, className, children }) {
  const href = safeHref(n.href);
  return href
    ? <Link to={href} className={className} onClick={onClick}>{children}</Link>
    : <button type="button" className={className} onClick={onClick}>{children}</button>;
}

/** Um assunto numa linha: o último aviso, e os anteriores atrás de «Mais N deste assunto». */
function Assunto({ a, onOpen }) {
  const [aberto, setAberto] = useState(false);
  const n = a.ultimo;
  const lido = a.porLer.length === 0;
  const abrir = () => onOpen?.(a.porLer);
  const quantos = a.anteriores.length;
  return (
    <li data-assunto={a.id} data-por-ler={a.porLer.length}>
      <Abrir n={n} onClick={abrir} className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:outline-hidden">
        <NotificationIcon notification={n} lido={lido} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className={cn('block min-w-0 text-sm leading-snug', lido ? 'text-foreground/80' : 'font-semibold text-foreground')}>{n.title}</span>
            <span className="flex shrink-0 items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
              <time dateTime={n.created_at}>{relativeTime(n.created_at)}</time>
              {!lido && <span className="h-2 w-2 rounded-full bg-editorial-petroleo dark:bg-sky-400"><span className="sr-only">por ler</span></span>}
            </span>
          </span>
          {n.body && <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-muted-foreground">{n.body}</span>}
        </span>
      </Abrir>
      {quantos > 0 && (
        <div className="-mt-1.5 pb-2 pl-16 pr-4">
          <button
            type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto}
            className="-ml-1 inline-flex min-h-8 items-center gap-1 rounded-md px-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            {aberto ? 'Esconder os anteriores' : `Mais ${quantos} deste assunto`}
            <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', aberto && 'rotate-180')} aria-hidden="true" />
          </button>
          {aberto && (
            <ol className="mt-1 space-y-2.5 border-l border-border pl-3" data-anteriores={quantos}>
              {a.anteriores.map((x) => (
                <li key={x.id}>
                  <Abrir n={x} onClick={abrir} className="block w-full text-left text-[13px] leading-snug hover:underline">
                    <span className={cn('block', !x.read_at && 'font-semibold')}>{x.title}</span>
                    <time dateTime={x.created_at} className="text-xs text-muted-foreground">{relativeTime(x.created_at)}</time>
                  </Abrir>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </li>
  );
}

/** O estado vazio, com a frase do filtro. */
export function NotificationsEmpty({ filter = 'todos', className }) {
  const { title, body } = emptyText(filter);
  const Icon = filter === 'por-ler' ? CheckCheck : BellOff;
  return (
    <div className={cn('flex flex-col items-center px-6 py-10 text-center', className)}>
      <Icon className="mb-3 h-6 w-6 text-muted-foreground" aria-hidden="true" />
      <p className="text-sm font-semibold text-foreground">{title}</p>
      <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );
}

/**
 * Lista de avisos: usada no sino, no separador «Notificações» do perfil e no resumo da comunidade. Recebe os avisos todos e
 * junta-os por assunto; `filter` escolhe os assuntos. Com `grouped`, os que esperam uma resposta vêm primeiro e os outros
 * por dia (Hoje, Ontem, Esta semana, Mais antigos). `onOpen` recebe os ids por ler do assunto que se abriu.
 */
export function NotificationList({ items, loading, onOpen, className, grouped = false, filter = 'todos', now }) {
  const assuntos = useMemo(() => filtrarAssuntos(juntarPorAssunto(items), filter), [items, filter]);
  if (loading && items.length === 0) {
    return <div className="flex justify-center py-10" role="status" aria-label="A carregar avisos"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" /></div>;
  }
  if (assuntos.length === 0) return <NotificationsEmpty filter={filter} />;
  const linhas = (lista) => lista.map((a) => <Assunto key={a.id} a={a} onOpen={onOpen} />);
  if (!grouped) return <ul className={cn('divide-y divide-border', className)}>{linhas(assuntos)}</ul>;
  return (
    <div className={className}>
      {partesDaLista(assuntos, now).map((g) => (
        <section key={g.id} aria-labelledby={`avisos-${g.id}`} data-parte={g.id} className="border-t border-border first:border-t-0">
          <h3 id={`avisos-${g.id}`} className={cn('px-4 pb-1 pt-3 font-sans text-xs font-semibold', g.id === 'pedem' ? 'text-editorial-petroleo dark:text-sky-300' : 'text-muted-foreground')}>
            {g.label}
          </h3>
          <ul>{linhas(g.items)}</ul>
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
        'inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors',
        value === id ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      {label}
      {count > 0 && <span className="tabular-nums text-muted-foreground">{count > 99 ? '99+' : count}</span>}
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
  const { items, loading, unread, refresh, markAll, markMany } = useNotifications({ enabled: isAuthed });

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
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
          <p className="sr-only">Avisos</p>
          <BellTabs value={tab} onChange={setTab} unread={unread} />
          {unread > 0 && (
            <button type="button" onClick={markAll} aria-label="Marcar tudo como lido" className="inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs font-semibold text-editorial-petroleo hover:bg-muted dark:text-sky-300">
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" /> Tudo lido
            </button>
          )}
        </div>
        <div className="max-h-[min(60vh,28rem)] overflow-y-auto overscroll-contain">
          <NotificationList grouped filter={tab} items={items} loading={loading} onOpen={(ids) => { markMany(ids); setOpen(false); }} />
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
