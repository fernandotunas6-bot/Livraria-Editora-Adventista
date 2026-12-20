import * as React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Check, CirclePause, Clock, Loader2, MapPin, Package, Truck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import { useNotifications } from '@/hooks/useNotifications';
import { useToast } from '@/hooks/use-toast';
import { kz } from '@/lib/colporteurCommission';
import { loadMyDeliveries, pauseDeliveries, respondDelivery } from '@/lib/colporteurApi';
import { fimDaPausa, mensagemDaPausa } from '@/lib/pausaDasEntregas';

const VISTOS = 'entregas.alertas-vistos';
/** Um aviso mais velho do que isto já não abre a janela (a oferta tem 2 h, em horário de funcionamento). */
const RECENTE_MS = 6 * 3600000;

/** Os avisos que pedem resposta: a oferta («Entrega para si — …») e o lembrete («Faltam 25 min para aceitar — …»). */
export const avisoDeOferta = (n) => n?.kind === 'colportagem' && /^(Entrega para si|Faltam \d+ min para aceitar)/.test(String(n.title || ''));

/** A encomenda da ligação do aviso (/colportor?tab=entregas&encomenda=…), desde 20261201130000. */
export function encomendaDoAviso(href) {
  try {
    return new URL(String(href || ''), 'https://x').searchParams.get('encomenda') || '';
  } catch {
    return '';
  }
}

/** «faltam 45 min», «faltam 1 h 10 min». */
export function tempoParaAceitar(expira, agora = Date.now()) {
  const ms = Date.parse(expira || '') - agora;
  if (!Number.isFinite(ms) || ms <= 0) return 'prazo esgotado';
  const min = Math.max(1, Math.round(ms / 60000));
  return min < 60 ? `faltam ${min} min` : `faltam ${Math.floor(min / 60)} h ${min % 60} min`;
}

const lerVistos = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(VISTOS) || '[]'));
  } catch {
    return new Set();
  }
};
const memoria = new Set();
function marcarVisto(id) {
  memoria.add(id);
  try {
    localStorage.setItem(VISTOS, JSON.stringify([...lerVistos(), id].slice(-50)));
  } catch {
    // sem armazenamento (janela privada): fica só nesta abertura
  }
}
const jaVisto = (id) => memoria.has(id) || lerVistos().has(id);

/** O telemóvel vibra e dá dois toques curtos (nem sempre deixa: sem som e sem vibração, a janela aparece na mesma). */
function chamarAtencao() {
  try {
    navigator.vibrate?.([250, 120, 250]);
  } catch {
    // sem vibração
  }
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [0, 0.22].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.12, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.18);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.2);
    });
    setTimeout(() => ctx.close?.(), 800);
  } catch {
    // o navegador não deixa tocar sem um toque da pessoa
  }
}

/**
 * A janela de uma entrega nova, em qualquer página do site e da app (pedido do dono a 1/12: «notificações de entregas,
 * receber e aceitar»). Antes, a oferta só se via na área do colportor, separador Entregas.
 *
 * Usa os avisos do sino (sem pedido a mais para quem não é colportor): quando chega uma oferta ou o lembrete por ler, vai
 * buscar a entrega e mostra onde é, quanto ganha, de onde saem os livros e quanto tempo falta, com «Aceitar» e
 * «Recusar» ali mesmo. Vibra e toca. Cada aviso abre a janela uma vez; «Depois» deixa-o no sino.
 */
export default function AlertaDeEntrega() {
  const { isAuthed } = useAuth() || {};
  const { items, markOne } = useNotifications({ enabled: !!isAuthed });
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const { toast } = useToast();
  const [aberta, setAberta] = useState(null); // { d, aviso }
  const [busy, setBusy] = useState('');

  const aviso = useMemo(
    () => items.find((n) => avisoDeOferta(n) && !n.read_at && !jaVisto(n.id) && Date.now() - Date.parse(n.created_at || 0) < RECENTE_MS),
    [items],
  );

  useEffect(() => {
    // cada aviso abre a janela uma vez: marca-se antes de ir buscar a entrega (senão, «Depois» voltava a abri-la)
    if (!aviso || aberta || jaVisto(aviso.id)) return undefined;
    marcarVisto(aviso.id);
    // no separador Entregas a oferta já está à vista, com os mesmos botões
    if (pathname === '/colportor' && new URLSearchParams(search).get('tab') === 'entregas') return undefined;
    let vivo = true;
    loadMyDeliveries()
      .then((r) => {
        const encomenda = encomendaDoAviso(aviso.href);
        const ofertas = (r?.deliveries || []).filter((d) => d.status === 'offered' && Date.parse(d.expires_at) > Date.now());
        const d = encomenda ? ofertas.find((x) => x.order_id === encomenda) : ofertas[0];
        if (vivo && d) {
          setAberta({ d, aviso });
          chamarAtencao();
        }
      })
      .catch(() => {
        // sem rede: o aviso fica no sino
      });
    return () => {
      vivo = false;
    };
  }, [aviso, aberta, pathname, search]);

  if (!aberta) return null;
  const { d } = aberta;
  const lembrete = /^Faltam/.test(aberta.aviso.title || '');
  const fechar = () => setAberta(null);
  const responder = async (aceitar) => {
    setBusy(aceitar ? 'aceitar' : 'recusar');
    try {
      const r = await respondDelivery(d.id, aceitar);
      markOne?.(aberta.aviso.id);
      if (r?.status === 'expired') toast({ title: 'O prazo já tinha acabado', description: 'A entrega passou a outro colportor.' });
      else if (aceitar) {
        toast({ title: 'Entrega aceite', description: d.has_stock ? 'Pode sair já com os livros.' : 'Levante os livros na loja indicada.' });
        navigate(`/colportor?tab=entregas&encomenda=${encodeURIComponent(d.order_id)}`);
      } else toast({ title: 'Recusada: passa a outro colportor' });
      fechar();
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi possível', description: err.message });
    } finally {
      setBusy('');
    }
  };
  // «Não posso nas próximas 2 horas»: a pausa (20261201160000) passa já esta oferta, e as outras à espera, ao seguinte, e
  // durante 2 horas não chegam mais; depois voltam sozinhas
  const pausar = async () => {
    setBusy('pausa');
    try {
      const r = await pauseDeliveries(fimDaPausa('2h'));
      markOne?.(aberta.aviso.id);
      toast({
        title: mensagemDaPausa(r, (iso) => new Date(iso).toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' })),
        description: 'Retoma antes, se quiser, em Entregas.',
      });
      fechar();
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi possível', description: err.message });
    } finally {
      setBusy('');
    }
  };
  const loja = d.pickup_store?.name || '';
  // a edição digital já não vem na lista do colportor (não a leva)
  const livros = d.items || [];

  return (
    <Dialog open onOpenChange={(v) => { if (!v) fechar(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="mx-auto mb-1 flex h-11 w-11 items-center justify-center rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
            <Truck className="h-5 w-5" aria-hidden="true" />
          </div>
          <DialogTitle className="text-center">{lembrete ? 'A entrega ainda espera por si' : 'Nova entrega para si'}</DialogTitle>
          <DialogDescription className="text-center">
            {d.order_number} · {d.place}
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-2 text-sm">
          <li className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>{d.distance_km != null ? `A ${Number(d.distance_km).toLocaleString('pt-AO')} km de si` : 'Na sua zona'}</span>
          </li>
          <li className="flex items-start gap-2">
            <Package className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>
              {d.has_stock ? 'Tem os livros consigo' : `Os livros levantam-se ${loja ? `em ${loja}` : 'na loja'}`}
              {livros.length ? ` · ${livros.reduce((s, i) => s + Number(i.qty || 1), 0)} livro(s)` : ''}
            </span>
          </li>
          <li className="flex items-start gap-2 font-medium">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            <span>{tempoParaAceitar(d.expires_at)} para responder</span>
          </li>
        </ul>
        <p className="rounded-lg bg-muted/50 p-3 text-center text-base font-semibold">
          {Number(d.fee) > 0 ? `Ganha ${kz(d.fee)}` : 'Envio grátis: sem portes'}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button disabled={!!busy} onClick={() => responder(true)}>
            {busy === 'aceitar' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Check className="mr-1.5 h-4 w-4" />}Aceitar
          </Button>
          <Button variant="outline" disabled={!!busy} onClick={() => responder(false)}>
            {busy === 'recusar' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <X className="mr-1.5 h-4 w-4" />}Recusar
          </Button>
        </div>
        <Button variant="ghost" size="sm" className="w-full" disabled={!!busy} onClick={pausar} data-pausa-2h>
          {busy === 'pausa' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CirclePause className="mr-1.5 h-4 w-4" />}Não posso nas próximas 2 horas
        </Button>
        <div className="flex justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={() => { fechar(); navigate(`/colportor?tab=entregas&encomenda=${encodeURIComponent(d.order_id)}`); }}>
            Ver os pormenores
          </Button>
          <Button variant="ghost" size="sm" onClick={fechar}>Depois</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
