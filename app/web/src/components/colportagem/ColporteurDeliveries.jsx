// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CirclePause, CirclePlay, Loader2, MapPin, MessageCircle, Navigation, Package, Phone, Truck, Undo2, X } from '@/icones';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/hooks/useAuth';
import { useSignal } from '@/hooks/useSignal';
import { useToast } from '@/hooks/use-toast';
import SignaturePad from '@/components/SignaturePad';
import { Pill } from '@/components/admin/igreja/registryUi';
import { kz } from '@/lib/colporteurCommission';
import { safeLinkUrl } from '@/lib/safeLink';
import { accountTopic } from '@/lib/realtimeSignals';
import { accuracyLabel } from '@/lib/deliveryTracking';
import { localizacaoAutorizada, melhorLeitura } from '@/lib/melhorLeitura';
import CourierShare from '@/components/delivery/CourierShare';
import {
  DELIVERY_OFFER_STATUS, deliveryStep, loadMyDeliveries, pauseDeliveries, respondDelivery, setAcceptsDeliveries, setMyLocation,
} from '@/lib/colporteurApi';
import { PAUSAS, fimDaPausa, mensagemDaPausa } from '@/lib/pausaDasEntregas';
import { resumoDasEntregas } from '@/lib/localizacaoDoColportor';

const when = (iso) => (iso ? new Date(iso).toLocaleString('pt-AO', { dateStyle: 'short', timeStyle: 'short' }) : '');
const waLink = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits ? `https://wa.me/${digits.startsWith('244') ? digits : `244${digits.replace(/^0/, '')}`}` : '';
};

/** Quanto falta para o prazo da oferta, em palavras. */
export function timeLeft(expiresAt, now = Date.now()) {
  const ms = Date.parse(expiresAt || '') - now;
  if (!Number.isFinite(ms)) return '';
  if (ms <= 0) return 'prazo esgotado';
  const min = Math.round(ms / 60000);
  if (min < 60) return `faltam ${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `faltam ${h} h ${min % 60} min` : `até ${when(expiresAt)}`;
}

function Items({ items }) {
  return (
    <ul className="text-sm space-y-0.5">
      {(items || []).map((it, i) => (
        <li key={i}>{it.qty}× {it.title}{it.variant ? ` (${it.variant})` : ''}{it.code ? <span className="ml-1 font-mono text-xs text-muted-foreground">{it.code}</span> : null}</li>
      ))}
    </ul>
  );
}

/** Com a localização autorizada, actualiza-se sozinha quando tem mais disto (12 h). */
export const LOCALIZACAO_EM_DIA_MS = 12 * 3600000;

/** A localização serve para escolher o colportor mais perto: com mais de 30 dias, pede-se que a confirme. */
export const locationIsOld = (iso, now = Date.now()) => !!iso && now - new Date(iso).getTime() > 30 * 86400000;

/** A loja onde levantar os livros: morada, horário, contacto e mapa. */
function PickupStore({ store }) {
  const maps = safeLinkUrl(store.maps_url);
  return (
    <div className="rounded-lg bg-muted/40 p-3 text-sm space-y-0.5">
      <p className="font-medium">{store.name}</p>
      {store.address && <p>{store.address}</p>}
      {store.hours && <p className="text-muted-foreground">{store.hours}</p>}
      {(store.phone || store.whatsapp || maps) && (
        <p className="flex flex-wrap gap-3 pt-0.5">
          {store.phone && <a className="text-primary inline-flex items-center gap-1" href={`tel:${store.phone}`}><Phone className="h-3.5 w-3.5" />{store.phone}</a>}
          {store.whatsapp && waLink(store.whatsapp) && <a className="text-primary inline-flex items-center gap-1" href={waLink(store.whatsapp)} target="_blank" rel="noreferrer"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</a>}
          {maps && <a className="text-primary inline-flex items-center gap-1" href={maps} target="_blank" rel="noreferrer"><MapPin className="h-3.5 w-3.5" />Ver no mapa</a>}
        </p>
      )}
    </div>
  );
}

/**
 * Entregas do colportor (migração entregas_por_colportor): a encomenda paga vai ao colportor mais
 * próximo do cliente — por GPS quando os dois têm localização, senão pelo município e pela
 * província. Aqui ele regista onde está, aceita ou recusa dentro do prazo, vê os dados do cliente
 * só depois de aceitar, e marca a saída e a entrega, com a assinatura de quem recebe.
 */
export default function ColporteurDeliveries({ onChanged }) {
  const { toast } = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [locating, setLocating] = useState(false);
  const [deliverForm, setDeliverForm] = useState(null);
  const [releaseForm, setReleaseForm] = useState(null);
  const signatureRef = useRef(null);
  const { user } = useAuth();
  const [, setClock] = useState(0);

  const load = useCallback(async () => {
    try {
      setData(await loadMyDeliveries());
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  // Ofertas novas e mudanças chegam por sinal; sem ele, de minuto a minuto. O relógio mantém certo o
  // tempo que falta para aceitar.
  const live = useSignal(accountTopic(user?.id), ['entregas'], () => { load(); });
  useEffect(() => {
    const refresh = setInterval(load, live ? 300000 : 60000);
    const clock = setInterval(() => setClock((n) => n + 1), 30000);
    return () => { clearInterval(refresh); clearInterval(clock); };
  }, [load, live]);

  const run = async (key, fn, ok) => {
    setBusy(key);
    try {
      const res = await fn();
      if (ok) toast({ title: typeof ok === 'function' ? ok(res) : ok });
      setDeliverForm(null);
      setReleaseForm(null);
      await load();
      onChanged?.();
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi possível', description: err.message });
    } finally {
      setBusy('');
    }
  };

  // A leitura mais precisa (até ±20 m, ou a melhor em 15 s): a primeira de um telemóvel é muitas vezes pela rede, com
  // centenas de metros de erro, e era ela que decidia quem ficava «mais perto» do cliente.
  const locate = async ({ silencioso = false } = {}) => {
    setLocating(true);
    try {
      const fix = await melhorLeitura();
      await setMyLocation(fix.lat, fix.lng);
      await load();
      if (!silencioso) {
        toast({ title: 'Localização registada', description: `${accuracyLabel(fix.accuracy)}. Recebe as entregas mais perto daqui.` });
      }
    } catch (err) {
      if (silencioso) return;
      toast(err?.code === 1
        ? { variant: 'destructive', title: 'Sem acesso à localização', description: 'Autorize a localização (no telemóvel: Definições → Apps → Livraria Adventista → Localização) e tente outra vez.' }
        : { variant: 'destructive', title: 'Não foi possível ler a localização', description: err?.code === 0 ? err.message : 'Ligue o GPS, vá para um sítio aberto e tente outra vez.' });
    } finally {
      setLocating(false);
    }
  };

  // Sem a pessoa carregar em nada: quem aceita entregas e já autorizou a localização fica com ela em dia (mais de 12 h
  // ou nenhuma). Assim a oferta vai mesmo ao mais perto, e não a quem esteve perto há uma semana.
  const actualizou = useRef(false);
  useEffect(() => {
    if (!data?.accepts_deliveries || actualizou.current) return;
    const idade = Date.now() - Date.parse(data.location_updated_at || '');
    if (data.latitude != null && Number.isFinite(idade) && idade < LOCALIZACAO_EM_DIA_MS) return;
    actualizou.current = true;
    localizacaoAutorizada().then((sim) => { if (sim) locate({ silencioso: true }); });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uma vez por abertura, com os dados já carregados
  }, [data?.accepts_deliveries, data?.location_updated_at, data?.latitude]);

  // A entrega do aviso (/colportor?tab=entregas&encomenda=…): fica realçada e à vista.
  const doAviso = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('encomenda') || '' : '';
  useEffect(() => {
    if (!doAviso || !data) return;
    document.getElementById(`entrega-${doAviso}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }, [doAviso, data]);

  // Com dados no ecrã, uma falha a actualizar (rede fraca) não os tira, nem à assinatura a meio.
  if (error && !data) return <p role="alert" className="text-sm text-destructive">{error}</p>;
  if (!data) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> A carregar as entregas…</p>;

  const list = data.deliveries || [];
  const offered = list.filter((d) => d.status === 'offered');
  const accepted = list.filter((d) => d.status === 'accepted');
  const past = list.filter((d) => !['offered', 'accepted'].includes(d.status));

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl border border-border bg-card p-4" aria-label="Disponibilidade e localização">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>
            <span className="font-medium">Aceito fazer entregas</span>
            <span className="block text-xs text-muted-foreground">Encomendas pagas perto de si. Ganha os portes da encomenda, ou o mínimo da Livraria se for maior.</span>
          </span>
          <Switch checked={!!data.accepts_deliveries} disabled={busy === 'aceita'}
            onCheckedChange={(v) => run('aceita', () => setAcceptsDeliveries(v), v ? 'Passa a receber entregas'
              : offered.length ? 'Deixa de receber entregas. As ofertas à espera passaram ao colportor seguinte.' : 'Deixa de receber entregas')} />
        </label>
        {/* A pausa (20261201160000): umas horas ou uns dias sem ofertas, e volta sozinho; as à espera passam já. */}
        {data.accepts_deliveries && (data.paused_until ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200" data-pausa-entregas="em-pausa">
            <span>
              <CirclePause className="mr-1 inline h-4 w-4" aria-hidden="true" />
              Em pausa até {when(data.paused_until)}: não recebe ofertas até lá, e depois volta a recebê-las sozinho.
            </span>
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run('pausa', () => pauseDeliveries(null), 'Volta a receber entregas')}>
              {busy === 'pausa' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CirclePlay className="h-4 w-4" />}Retomar já
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-sm" data-pausa-entregas="">
            <span className="basis-full text-muted-foreground sm:basis-auto">Não pode agora? Pausa nas entregas:</span>
            {PAUSAS.map((p) => (
              <Button key={p.id} size="sm" variant="outline" disabled={!!busy}
                onClick={() => run('pausa', () => pauseDeliveries(fimDaPausa(p.id)), (r) => mensagemDaPausa(r, when))}>
                {p.label}
              </Button>
            ))}
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground">
            <MapPin className="mr-1 inline h-4 w-4" aria-hidden="true" />
            {data.latitude != null
              ? `Localização de ${when(data.location_updated_at)}. Recebe as entregas mais perto daqui.`
              : 'Sem localização: recebe só as entregas do seu município e da sua província.'}
            {locationIsOld(data.location_updated_at) && (
              <strong className="mt-1 block font-medium text-amber-700 dark:text-amber-400">Tem mais de 30 dias: actualize-a se mudou de sítio.</strong>
            )}
          </span>
          <Button size="sm" variant="outline" onClick={() => locate()} disabled={locating || busy === 'local'}>
            {locating || busy === 'local' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Navigation className="h-4 w-4" />}
            {data.latitude != null ? 'Actualizar' : 'Registar a minha localização'}
          </Button>
        </div>
      </section>

      {offered.length > 0 && (
        <section aria-label="Entregas oferecidas" className="space-y-2">
          <h2 className="font-semibold">Para aceitar</h2>
          {offered.map((d) => (
            <article key={d.id} id={`entrega-${d.order_id}`}
              className={`rounded-2xl border-2 border-amber-400/60 bg-amber-50/40 dark:bg-amber-950/20 p-4 space-y-2 ${d.order_id === doAviso ? 'ring-2 ring-amber-500 ring-offset-2' : ''}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{d.order_number} · {d.place}</p>
                <Pill tone="amber">{timeLeft(d.expires_at)}</Pill>
              </div>
              <p className="text-sm text-muted-foreground">
                {d.distance_km != null ? `A ${Number(d.distance_km).toLocaleString('pt-AO')} km de si. ` : ''}
                {Number(d.fee) > 0 ? `Ganha ${kz(d.fee)} por esta entrega. ` : 'Envio grátis para o cliente: esta entrega não tem portes. '}
                {d.has_stock ? 'Tem estes livros consigo.' : d.pickup_store ? 'Os livros levantam-se nesta loja:' : 'Os livros levantam-se na loja.'}
              </p>
              {!d.has_stock && d.pickup_store && <PickupStore store={d.pickup_store} />}
              <Items items={d.items} />
              <div className="flex flex-wrap gap-2 pt-1">
                <Button size="sm" disabled={!!busy} onClick={() => run(`a-${d.id}`, () => respondDelivery(d.id, true), (r) => (r?.status === 'expired' ? 'O prazo já tinha acabado' : 'Entrega aceite'))}>
                  {busy === `a-${d.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Aceitar
                </Button>
                <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run(`r-${d.id}`, () => respondDelivery(d.id, false), 'Recusada: passa a outro colportor')}>
                  <X className="h-4 w-4" />Recusar
                </Button>
              </div>
            </article>
          ))}
        </section>
      )}

      {accepted.length > 0 && (
        <section aria-label="As minhas entregas" className="space-y-2">
          <h2 className="font-semibold">Para entregar</h2>
          {accepted.map((d) => {
            const c = d.customer || {};
            const waitingStore = d.source === 'loja' && !d.picked_up_at;
            const out = d.delivery_status === 'out_for_delivery';
            return (
              <article key={d.id} id={`entrega-${d.order_id}`}
                className={`rounded-2xl border border-border bg-card p-4 space-y-2 ${d.order_id === doAviso ? 'ring-2 ring-primary ring-offset-2' : ''}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">{d.order_number}</p>
                  <Pill tone={out ? 'blue' : 'muted'}>{out ? 'Saiu para entrega' : waitingStore ? 'Levantar na loja' : 'Pronta para sair'}</Pill>
                </div>
                <div className="text-sm space-y-0.5">
                  <p className="font-medium">{c.name}</p>
                  {c.phone && (
                    <p className="flex flex-wrap gap-3">
                      <a className="text-primary inline-flex items-center gap-1" href={`tel:${c.phone}`}><Phone className="h-3.5 w-3.5" />{c.phone}</a>
                      {waLink(c.phone) && <a className="text-primary inline-flex items-center gap-1" href={waLink(c.phone)} target="_blank" rel="noreferrer"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</a>}
                    </p>
                  )}
                  <p>{c.address || [c.street, c.locality, c.municipality, c.province].filter(Boolean).join(', ')}</p>
                  {c.reference && <p className="text-muted-foreground">Referência: {c.reference}</p>}
                  {c.relative_name && <p className="text-muted-foreground">Contacto próximo: {c.relative_name} {c.relative_phone}</p>}
                  {c.notes && <p className="text-muted-foreground italic">Nota: {c.notes}</p>}
                  {c.gps && !d.order_id && (
                    <a className="text-primary inline-flex items-center gap-1" href={`https://www.google.com/maps?q=${c.gps.lat},${c.gps.lng}`} target="_blank" rel="noreferrer">
                      <MapPin className="h-3.5 w-3.5" />Abrir a localização do cliente no mapa
                    </a>
                  )}
                </div>
                {/* O mapa até ao cliente e a partilha da posição (migração trajeto_gps). */}
                {d.order_id && <CourierShare orderId={d.order_id} deliveryStatus={d.delivery_status} pontoEm={c.gps?.updated_at || null} />}
                <Items items={d.items} />
                {d.pickup_store && <PickupStore store={d.pickup_store} />}
                <p className="text-xs text-muted-foreground">
                  {d.source === 'stock' ? 'Entrega com os livros que tem consigo: saem da sua conta à consignação quando marcar "Entregue".'
                    : d.picked_up_at ? `A equipa entregou-lhe os livros a ${when(d.picked_up_at)}.`
                      : `Levante os livros ${d.pickup_store ? 'nesta loja' : 'na loja'}: a equipa marca quando lhos entregar, e só depois pode sair.`}
                  {Number(d.fee) > 0 ? ` Para si: ${kz(d.fee)}.` : ''}
                </p>

                {deliverForm?.id === d.id ? (
                  <form className="rounded-lg bg-muted/40 p-3 space-y-3" onSubmit={(e) => {
                    e.preventDefault();
                    const signature = signatureRef.current?.getDataURL();
                    if (deliverForm.name.trim().length < 2) { toast({ variant: 'destructive', title: 'Escreva o nome de quem recebeu.' }); return; }
                    if (!signature) { toast({ variant: 'destructive', title: 'Falta a assinatura de quem recebeu.' }); return; }
                    run(`e-${d.id}`, () => deliveryStep(d.id, 'delivered', { recipientName: deliverForm.name.trim(), recipientId: deliverForm.bi.trim(), signature }), 'Entrega registada. Obrigado!');
                  }}>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor={`rec-${d.id}`} className="text-xs">Nome de quem recebe</Label>
                        <Input id={`rec-${d.id}`} value={deliverForm.name} maxLength={120} onChange={(e) => setDeliverForm({ ...deliverForm, name: e.target.value })} required />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`bi-${d.id}`} className="text-xs">N.º do Bilhete (opcional)</Label>
                        <Input id={`bi-${d.id}`} value={deliverForm.bi} maxLength={60} onChange={(e) => setDeliverForm({ ...deliverForm, bi: e.target.value })} />
                      </div>
                    </div>
                    <SignaturePad ref={signatureRef} label="Assinatura de quem recebe"
                      hint="Quem recebe assina como está no Bilhete de Identidade, com o dedo ou caneta." />
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" size="sm" disabled={!!busy}>
                        {busy === `e-${d.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Confirmar a entrega
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setDeliverForm(null)}>Cancelar</Button>
                    </div>
                  </form>
                ) : releaseForm?.id === d.id ? (
                  <form className="rounded-lg bg-muted/40 p-3 space-y-2" onSubmit={(e) => {
                    e.preventDefault();
                    run(`d-${d.id}`, () => deliveryStep(d.id, 'release', { reason: releaseForm.reason.trim() }), 'Entrega devolvida: passa a outro colportor ou à equipa');
                  }}>
                    <Label htmlFor={`mot-${d.id}`} className="text-xs">Porque não pode entregar?</Label>
                    <Input id={`mot-${d.id}`} value={releaseForm.reason} maxLength={300} onChange={(e) => setReleaseForm({ ...releaseForm, reason: e.target.value })} />
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" size="sm" variant="destructive" disabled={!!busy}>Devolver a entrega</Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setReleaseForm(null)}>Cancelar</Button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {!out && (
                      <Button size="sm" variant="outline" disabled={!!busy || waitingStore}
                        onClick={() => run(`s-${d.id}`, () => deliveryStep(d.id, 'out_for_delivery'), 'O cliente foi avisado de que saiu')}>
                        <Truck className="h-4 w-4" />Saiu para entrega
                      </Button>
                    )}
                    <Button size="sm" disabled={!!busy || waitingStore} onClick={() => setDeliverForm({ id: d.id, name: c.name || '', bi: '' })}>
                      <Package className="h-4 w-4" />Entregue
                    </Button>
                    {!d.picked_up_at && (
                      <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => setReleaseForm({ id: d.id, reason: '' })}>
                        <Undo2 className="h-4 w-4" />Não posso entregar
                      </Button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}

      {offered.length === 0 && accepted.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Sem entregas de momento. Quando uma encomenda paga perto de si precisar de entrega, recebe um aviso aqui, por WhatsApp e no telemóvel.
        </p>
      )}

      {past.length > 0 && (
        <section aria-label="Entregas anteriores" className="rounded-2xl border border-border bg-card p-4">
          <h2 className="mb-1 font-semibold">Últimos 30 dias</h2>
          {(() => {
            const r = resumoDasEntregas(past);
            return r.entregues > 0 && (
              <p className="mb-1 text-sm text-muted-foreground" data-resumo-entregas>
                {r.entregues === 1 ? '1 entrega feita' : `${r.entregues} entregas feitas`}
                {r.ganhos > 0 ? <> · ganhou <strong className="font-semibold text-emerald-700 dark:text-emerald-400">{kz(r.ganhos)}</strong></> : ''}
              </p>
            );
          })()}
          <ul className="divide-y divide-border text-sm">
            {past.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span>
                  {d.order_number} · {d.place}
                  {d.reason && d.status !== 'delivered' && <span className="block text-xs text-muted-foreground">{d.reason}</span>}
                </span>
                <span className="flex items-center gap-2">
                  {d.status === 'delivered' && Number(d.fee) > 0 && <span className="tabular-nums text-emerald-700 dark:text-emerald-400">+{kz(d.fee)}</span>}
                  <Pill tone={(DELIVERY_OFFER_STATUS[d.status] || DELIVERY_OFFER_STATUS.cancelled).tone}>{(DELIVERY_OFFER_STATUS[d.status] || {}).label || d.status}</Pill>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
