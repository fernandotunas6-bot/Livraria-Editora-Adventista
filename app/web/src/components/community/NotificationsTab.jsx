// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, CheckCheck, MessagesSquare, Smartphone, Zap } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { NotificationList, useNotifications } from '@/components/NotificationBell.jsx';
import { loadCommunityNotify, setCommunityNotify } from '@/lib/communityApi';
import { filterCounts, filterNotifications } from '@/lib/notificationKinds';
import { cn } from '@/lib/utils';

const PAGE = 50;
const MAX = 200;

/** Os filtros por tipo, com quantos avisos por ler tem cada um. */
function FilterChips({ counts, value, onChange }) {
  return (
    <div role="tablist" aria-label="Filtrar avisos" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      {counts.map((f) => (
        <button
          key={f.id}
          type="button"
          role="tab"
          aria-selected={value === f.id}
          onClick={() => onChange(f.id)}
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
            value === f.id
              ? 'border-foreground bg-foreground text-background'
              : 'border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground',
          )}
        >
          {f.label}
          {(f.id === 'por-ler' ? f.total : f.unread) > 0 && (
            <span className={cn('rounded-full px-1.5 text-[10px] tabular-nums', value === f.id ? 'bg-background/20' : 'bg-sky-100 text-editorial-petroleo dark:bg-sky-950 dark:text-sky-300')}>
              {f.id === 'por-ler' ? f.total : f.unread}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/** Separador «Notificações» do perfil: todos os avisos, por tipo e por dia, e as preferências. */
export default function NotificationsTab({ userId }) {
  const [limit, setLimit] = useState(PAGE);
  const { items, loading, unread, markAll, markOne } = useNotifications({ enabled: !!userId, limit });
  const [filter, setFilter] = useState('todos');
  const [notify, setNotify] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!userId) return;
    loadCommunityNotify(userId).then(setNotify).catch(() => {});
  }, [userId]);

  // «#preferencias» (o atalho do sino) desce logo às preferências
  useEffect(() => {
    if (typeof window === 'undefined' || window.location.hash !== '#preferencias') return;
    const t = setTimeout(() => document.getElementById('preferencias')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
    return () => clearTimeout(t);
  }, []);

  const counts = useMemo(() => filterCounts(items), [items]);
  // um filtro que ficou sem avisos (ex.: marcou tudo como lido em «Por ler» de um tipo) volta a «Todos»
  const current = counts.some((f) => f.id === filter) ? filter : 'todos';
  const shown = useMemo(() => filterNotifications(items, current), [items, current]);

  const toggle = async (on) => {
    setSaving(true); setError(''); setNotify(on);
    try { await setCommunityNotify(userId, on); } catch { setNotify(!on); setError('Não foi possível guardar. Tente de novo.'); } finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="border-b bg-gradient-to-br from-editorial-tela via-editorial-papel to-transparent px-4 py-5 sm:px-6 dark:from-muted/50 dark:via-card">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-editorial-ouro-texto dark:text-amber-200">Centro de avisos</p>
              <h3 className="mt-0.5 font-serif text-2xl font-semibold leading-tight text-foreground">Notificações</h3>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                <Zap className="h-3.5 w-3.5 text-editorial-petroleo dark:text-sky-300" aria-hidden="true" />
                {unread ? `${unread} por ler · chegam na hora, sem recarregar a página` : 'Tudo lido · os avisos novos chegam na hora'}
              </p>
            </div>
            {unread > 0 && (
              <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={markAll}>
                <CheckCheck className="mr-1.5 h-4 w-4" aria-hidden="true" /> Marcar tudo como lido
              </Button>
            )}
          </div>
          <div className="mt-4"><FilterChips counts={counts} value={current} onChange={setFilter} /></div>
        </div>
        <NotificationList grouped filter={current} items={shown} loading={loading} onOpen={(n) => { if (!n.read_at) markOne(n.id); }} />
        {items.length >= limit && limit < MAX && (
          <div className="border-t px-4 py-3 text-center">
            <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={() => setLimit((l) => Math.min(MAX, l + PAGE))}>
              Ver avisos mais antigos
            </Button>
          </div>
        )}
      </div>

      <div id="preferencias" className="scroll-mt-24 rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
        <h3 className="mb-1 flex items-center gap-2 text-lg font-bold"><BellRing className="h-5 w-5 text-primary" aria-hidden="true" /> Preferências</h3>
        <p className="mb-4 text-sm text-muted-foreground">Os avisos das encomendas, dos pagamentos e das entregas chegam sempre: são sobre o que comprou.</p>
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-4 rounded-xl border p-3">
            <div className="flex items-start gap-3">
              <MessagesSquare className="mt-0.5 h-4 w-4 shrink-0 text-violet-600 dark:text-violet-300" aria-hidden="true" />
              <div>
                <p id="notify-community-label" className="text-sm font-medium">Respostas e gostos na comunidade</p>
                <p className="text-xs text-muted-foreground">Quando alguém responde ou gosta das suas publicações. Os gostos chegam agrupados.</p>
              </div>
            </div>
            <Switch checked={notify} disabled={saving} onCheckedChange={toggle} aria-labelledby="notify-community-label" />
          </div>
          <Link to="/profile?tab=settings" className="flex items-center justify-between gap-4 rounded-xl border p-3 transition-colors hover:bg-muted/50">
            <div className="flex items-start gap-3">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-editorial-petroleo dark:text-sky-300" aria-hidden="true" />
              <div>
                <p className="text-sm font-medium">Notificações neste aparelho</p>
                <p className="text-xs text-muted-foreground">Receber os avisos no telemóvel ou no computador, mesmo com o site fechado.</p>
              </div>
            </div>
            <span className="text-xs font-semibold text-editorial-petroleo dark:text-sky-300">Configurar</span>
          </Link>
        </div>
        {error && <p className="mt-2 text-sm text-destructive" role="alert">{error}</p>}
      </div>
    </div>
  );
}
