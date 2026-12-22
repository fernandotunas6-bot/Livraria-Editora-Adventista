// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, Check, ChevronDown, Loader2, Siren, Volume2, X } from '@/icones';
import { acknowledgeOrder, dismissAlert, listActionAlerts } from '@/lib/opsApi';
import { useSignal } from '@/hooks/useSignal';
import FerramentaDoTopo from '@/components/admin/shell/FerramentasDoTopo';
import { cn } from '@/lib/utils';

/** "3 avisos por tratar · 2 encomendas por assumir · 1 crítico" */
export function alertSummary(alerts) {
  const list = Array.isArray(alerts) ? alerts : [];
  const claims = list.filter((a) => a.kind === 'new_order').length;
  const critical = list.filter((a) => a.severity === 'critical').length;
  return [
    `${list.length} ${list.length === 1 ? 'aviso por tratar' : 'avisos por tratar'}`,
    claims ? `${claims} ${claims === 1 ? 'encomenda por assumir' : 'encomendas por assumir'}` : '',
    critical ? `${critical} ${critical === 1 ? 'crítico' : 'críticos'}` : '',
  ].filter(Boolean).join(' · ');
}

const peso = (a) => (a.severity === 'critical' ? 0 : a.kind === 'new_order' ? 1 : 2);
/** Por ordem de urgência: os críticos, as encomendas por assumir e o resto (dentro de cada um, a ordem em que chegam). */
export const porUrgencia = (alerts) => [...(Array.isArray(alerts) ? alerts : [])].sort((a, b) => peso(a) - peso(b));

const POLL_MS = 20000;
const SOUND_KEY = 'livraria_alertas_som';

/** Dois toques curtos (Web Audio): sem ficheiro de som para carregar. Crítico: três, mais agudos. */
function ring(critical) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const beeps = critical ? [0, 0.25, 0.5] : [0, 0.3];
    for (const at of beeps) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = critical ? 1046 : 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.2);
    }
    setTimeout(() => ctx.close().catch(() => {}), 1500);
  } catch {
    /* sem som: fica o alerta no ecrã */
  }
}

function systemNotify(alert) {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const n = new Notification(alert.title, { body: alert.body, tag: `alerta-${alert.id}`, requireInteraction: alert.severity === 'critical' });
    n.onclick = () => window.focus();
  } catch {
    /* alguns browsers só deixam notificar pelo service worker */
  }
}

/** Um alerta numa linha: o que é e o botão que o trata. */
function Alerta({ a, busy, onTake, onOpen, className }) {
  const Icone = a.severity === 'critical' ? Siren : BellRing;
  const ocupado = busy === a.id;
  return (
    <div className={cn('flex min-w-0 items-center gap-2.5 text-sm', className)} data-alerta={a.id}>
      <Icone className={cn('h-4 w-4 shrink-0', a.severity === 'critical' ? 'text-destructive' : 'text-amber-600 dark:text-amber-400')} aria-hidden="true" />
      <p className="min-w-0 max-w-none flex-1 truncate">
        <span className="font-semibold">{a.title}</span>
        {a.body && <span className="ml-2 text-muted-foreground max-sm:hidden">{a.body}</span>}
      </p>
      {a.kind === 'new_order' && a.order_id ? (
        <button
          type="button" onClick={() => onTake(a)} disabled={ocupado}
          className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
        >
          {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Check className="h-3.5 w-3.5" aria-hidden="true" />} Assumir
        </button>
      ) : (
        <button type="button" onClick={() => onOpen?.(a)} className="min-h-8 shrink-0 rounded-md border border-border bg-background px-3 text-xs font-semibold hover:bg-muted">
          Ver
        </button>
      )}
      {a.kind !== 'new_order' && (
        <button type="button" aria-label="Marcar como visto" onClick={() => onTake(a)} disabled={ocupado} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/**
 * Alertas da operação no painel, para quem está na loja: cada encomenda nova e cada alerta
 * alto ou crítico aparece numa barra fixa, com som e notificação do sistema, até alguém o
 * assumir. Pensado para o computador ou tablet da loja, que fica com o painel aberto.
 *
 * É uma linha só, com o alerta mais urgente; os outros ficam atrás do botão com o número deles.
 */
export default function StaffAlertBar({ onOpen }) {
  const [alerts, setAlerts] = useState([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [soundOn, setSoundOn] = useState(() => {
    try { return localStorage.getItem(SOUND_KEY) === '1'; } catch { return false; }
  });
  const seen = useRef(new Set());
  const first = useRef(true);

  const poll = useCallback(async () => {
    try {
      const list = await listActionAlerts();
      setAlerts(list);
      setError('');
      const fresh = list.filter((a) => !seen.current.has(a.id));
      for (const a of list) seen.current.add(a.id);
      // Na primeira leitura não toca (eram avisos de antes de abrir o painel).
      if (!first.current && fresh.length) {
        if (soundOn) ring(fresh.some((a) => a.severity === 'critical'));
        if (document.hidden) fresh.slice(0, 3).forEach(systemNotify);
      }
      first.current = false;
    } catch (err) {
      setError(err.message || 'Sem ligação aos avisos.');
    }
  }, [soundOn]);

  // Tempo real: um alerta novo, uma encomenda nova ou uma mensagem chegam na hora; a consulta
  // fica de reserva, de 2 em 2 minutos com o canal ligado (de 20 em 20 segundos sem ele).
  const live = useSignal('painel', ['alertas', 'orders', 'atendimento'], () => poll());

  useEffect(() => {
    poll();
    const timer = window.setInterval(poll, live ? 120_000 : POLL_MS);
    const onVisible = () => { if (!document.hidden) poll(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [poll, live]);

  const enableSound = async () => {
    // O som e as notificações precisam de um clique (regra dos browsers).
    ring(false);
    try { localStorage.setItem(SOUND_KEY, '1'); } catch { /* sem armazenamento */ }
    setSoundOn(true);
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') await Notification.requestPermission();
    } catch { /* recusado */ }
  };

  const take = async (alert) => {
    setBusy(alert.id);
    try {
      let note = '';
      if (alert.kind === 'new_order' && alert.order_id) {
        const r = await acknowledgeOrder(alert.order_id);
        if (r?.already && r.by_name) note = `Esta encomenda já foi assumida por ${r.by_name}.`;
      } else {
        await dismissAlert(alert.id);
      }
      await poll();
      // Depois de actualizar: a leitura limpa os erros, e esta nota tem de ficar à vista.
      if (note) setError(note);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  if (!alerts.length && !error) {
    // Sem nada por tratar não há barra: só, na do topo, o botão para ligar o som das próximas.
    return soundOn ? null : <FerramentaDoTopo icon={Volume2} label="Activar som" title="Activar som: som e notificação a cada encomenda nova, neste aparelho" onClick={enableSound} className="text-primary" />;
  }
  const critical = alerts.some((a) => a.severity === 'critical');
  const [primeiro, ...outros] = porUrgencia(alerts);
  const alerta = (a, className) => <Alerta key={a.id} a={a} busy={busy} onTake={take} onOpen={onOpen} className={className} />;

  return (
    <div
      role="region"
      aria-label="Alertas da operação"
      className={cn(
        'sticky top-0 z-30 border-b',
        critical ? 'border-destructive/30 bg-red-50 dark:bg-red-950/60' : 'border-amber-500/30 bg-amber-50 dark:bg-amber-950/60',
      )}
    >
      <div className="container-custom py-1.5">
        <p className="sr-only" aria-live="polite">{alerts.length > 0 ? alertSummary(alerts) : ''}</p>
        {primeiro && (
          <div className="flex items-center gap-2">
            {primeiro && alerta(primeiro, 'flex-1')}
            {outros.length > 0 && (
              <button
                type="button" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}
                aria-label={expanded ? 'Esconder os outros avisos' : `Ver mais ${outros.length}`} title={alertSummary(alerts)}
                className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-semibold tabular-nums hover:bg-background/70"
              >
                +{outros.length} <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', expanded && 'rotate-180')} aria-hidden="true" />
              </button>
            )}
            {!soundOn && (
              <button
                type="button" onClick={enableSound} aria-label="Activar som" title="Som e notificação do sistema a cada encomenda nova, neste aparelho"
                className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-primary hover:bg-background/70"
              >
                <Volume2 className="h-4 w-4" aria-hidden="true" /> <span className="max-lg:hidden">Activar som</span>
              </button>
            )}
          </div>
        )}
        {error && <p role="alert" className="mt-1 text-xs text-destructive">{error}</p>}
        {expanded && outros.length > 0 && (
          <div className="mt-1.5 max-h-[55vh] overflow-y-auto border-t border-foreground/10 pb-1" data-outros-alertas>
            <p className="pb-0.5 pt-2 text-xs text-muted-foreground">{alertSummary(alerts)}</p>
            {outros.slice(0, 30).map((a) => alerta(a, 'py-1'))}
          </div>
        )}
      </div>
    </div>
  );
}
