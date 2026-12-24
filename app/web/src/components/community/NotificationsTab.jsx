// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCheck } from '@/icones';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { NotificationList, useNotifications } from '@/components/NotificationBell.jsx';
import { loadCommunityMessages, loadCommunityNotify, setCommunityMessages, setCommunityNotify } from '@/lib/communityApi';
import { filterCounts } from '@/lib/notificationKinds';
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
            'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors',
            value === f.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
        >
          {f.label}
          {(f.id === 'por-ler' ? f.total : f.unread) > 0 && (
            <span className="tabular-nums opacity-70">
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
  const { items, loading, unread, markAll, markMany } = useNotifications({ enabled: !!userId, limit });
  const [filter, setFilter] = useState('todos');
  const [notify, setNotify] = useState(true);
  const [messages, setMessages] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!userId) return;
    loadCommunityNotify(userId).then(setNotify).catch(() => {});
    loadCommunityMessages(userId).then(setMessages).catch(() => {});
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

  const save = async (on, show, store) => {
    setSaving(true); setError(''); show(on);
    try { await store(userId, on); } catch { show(!on); setError('Não foi possível guardar. Tente de novo.'); } finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="border-b px-4 pb-3 pt-4 sm:px-5">
          <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h2 className="text-xl font-semibold leading-tight text-foreground">
              Notificações <span className="ml-1 font-sans text-sm font-normal text-muted-foreground">{unread ? `${unread} por ler` : 'tudo lido'}</span>
            </h2>
            {unread > 0 && (
              <Button type="button" variant="ghost" size="sm" className="-mr-2 text-editorial-petroleo dark:text-sky-300" onClick={markAll} aria-label="Tudo lido: marcar tudo como lido">
                <CheckCheck className="h-4 w-4" aria-hidden="true" /> <span className="sm:hidden">Tudo lido</span><span className="max-sm:hidden">Marcar tudo como lido</span>
              </Button>
            )}
          </div>
          <div className="mt-2.5"><FilterChips counts={counts} value={current} onChange={setFilter} /></div>
        </div>
        <NotificationList grouped filter={current} items={items} loading={loading} onOpen={markMany} />
        {items.length >= limit && limit < MAX && (
          <div className="border-t px-4 py-3 text-center">
            <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={() => setLimit((l) => Math.min(MAX, l + PAGE))}>
              Ver avisos mais antigos
            </Button>
          </div>
        )}
      </div>

      <div id="preferencias" className="scroll-mt-24 overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="px-4 pb-3 pt-4 sm:px-5">
          <h3 className="text-base font-semibold">Preferências</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">Os avisos das encomendas, dos pagamentos e das entregas chegam sempre: são sobre o que comprou.</p>
        </div>
        <div className="divide-y border-t">
          <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5">
            <div>
              <p id="notify-community-label" className="text-sm font-medium">Respostas, gostos e mensagens na comunidade</p>
              <p className="text-xs text-muted-foreground">Quando alguém responde, gosta das suas publicações ou lhe escreve em privado. Os gostos chegam agrupados.</p>
            </div>
            <Switch checked={notify} disabled={saving} onCheckedChange={(on) => save(on, setNotify, setCommunityNotify)} aria-labelledby="notify-community-label" />
          </div>
          <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5">
            <div>
              <p id="community-messages-label" className="text-sm font-medium">Receber mensagens privadas de leitores</p>
              <p className="text-xs text-muted-foreground">Desligado, os leitores da comunidade não lhe podem escrever em privado, nem você a eles. As conversas ficam guardadas.</p>
            </div>
            <Switch checked={messages} disabled={saving} onCheckedChange={(on) => save(on, setMessages, setCommunityMessages)} aria-labelledby="community-messages-label" />
          </div>
          <Link to="/profile?tab=settings" className="flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-muted/50 sm:px-5">
            <div>
              <p className="text-sm font-medium">Notificações neste aparelho</p>
              <p className="text-xs text-muted-foreground">Receber os avisos no telemóvel ou no computador, mesmo com o site fechado.</p>
            </div>
            <span className="text-xs font-semibold text-editorial-petroleo dark:text-sky-300">Configurar</span>
          </Link>
        </div>
        {error && <p className="border-t px-4 py-3 text-sm text-destructive sm:px-5" role="alert">{error}</p>}
      </div>
    </div>
  );
}
