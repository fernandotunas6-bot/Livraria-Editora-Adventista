import React, { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, ArrowRightLeft, Check, CheckCircle2, CircleDot, Hand, Loader2, MapPin, MessageCircle, Package,
  Phone, Receipt, Store, Truck, Users, XCircle,
} from '@/icones';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { kwanza } from '@/lib/money';
import { valeDaEncomenda } from '@/lib/vales';
import { displayAngolaPhone } from '@/lib/angolaPhone';
import { orderItemTitle } from '@/lib/productTypes';
import {
  formatOrderNumber, getDeliveryStatusColor, getDeliveryStatusLabel, getOrderStatusColor, getOrderStatusLabel, getPaymentStatusColor,
  getPaymentStatusLabel, orderDeliveryAddress, orderLocality, orderPaymentCode, orderPaymentLabel, orderPickupStore,
} from '@/lib/orderUtils';
import { getPaymentMethods } from '@/api/PlatformApi';
import { acknowledgeOrder } from '@/lib/opsApi';
import { isPaidUpfront } from '@/lib/paymentMethods';
import { whatsappLink } from '@/lib/stores';
import { extrasDaEncomenda, lojasEEquipas, motivoSemMudarLoja, pedidosDeAjuda, proximoPasso } from '@/lib/encomendaPagina';
import OrderPaymentsPanel from '@/components/admin/OrderPaymentsPanel';
import OrderColporteurDelivery from '@/components/admin/OrderColporteurDelivery';
import OrderTransfers from '@/components/admin/OrderTransfers';
import CourierShare from '@/components/delivery/CourierShare';
import MenuDoRecibo from '@/components/recibo/MenuDoRecibo';
import AvisarCliente from '@/components/admin/encomenda/AvisarCliente';
import HistoricoEncomenda from '@/components/admin/encomenda/HistoricoEncomenda';
import PassarEncomenda from '@/components/admin/encomenda/PassarEncomenda';

const OrderKanGest = lazy(() => import('@/components/admin/OrderKanGest'));

const ESTADOS = ['pending', 'confirmed', 'shipped', 'delivered'];
const PASSOS_ENTREGA = ['received', 'confirmed', 'preparing', 'shipped', 'in_transit', 'out_for_delivery', 'delivered'];
const PASSOS_LEVANTAMENTO = ['received', 'confirmed', 'preparing', 'shipped', 'delivered'];
const ROTULO_LEVANTAMENTO = { shipped: 'Pronta a levantar', delivered: 'Levantada' };
const TOM_PASSO = {
  primary: 'border-primary/30 bg-primary/5 text-foreground',
  ok: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200',
  warn: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200',
  danger: 'border-destructive/40 bg-destructive/10 text-destructive',
  neutral: 'border-border bg-muted/40 text-muted-foreground',
};
const ESTADO_PEDIDO = { open: 'Aberto', pending: 'À espera do cliente', closed: 'Fechado', bot: 'Com o assistente' };

function Cartao({ id, titulo, icone: Icone, accao, children, className }) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-titulo` : undefined} className={cn('scroll-mt-20 rounded-xl border bg-card', className)}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <h2 id={id ? `${id}-titulo` : undefined} className="flex items-center gap-2 text-sm font-semibold">
          {Icone && <Icone className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
          {titulo}
        </h2>
        {accao}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

function Etiqueta({ className, children, title }) {
  return <span title={title} className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium', className)}>{children}</span>;
}

/**
 * A página de uma encomenda no painel (o dono, 2/12: «uma página especializada na encomenda, bonita, onde seja resolvido
 * tudo sobre a encomenda»). Abre-se com /admin?tab=orders&encomenda=<número>: as ligações dos avisos, dos emails e do
 * KanGest já levavam para aí, e agora abrem a página em vez de filtrar a lista.
 *
 * As acções de sempre chegam do separador das encomendas (onEstado, onEntrega, onTracking: as mesmas regras
 * e os mesmos avisos ao cliente); as novas (passar para outra loja ou equipa, assumir, anotar) ficam no histórico.
 */
export default function PaginaEncomenda({
  order: o, onVoltar, onEstado, onEntrega, definicoes, comAssinatura, onTracking, onMudou, canal,
  canConfirmPayments = false, currentUserName = '', podeKanGestRepetir = false, podeKanGestAbrir = false, podeGerir = true,
}) {
  const { toast } = useToast();
  const [extras, setExtras] = useState({});
  const [versao, setVersao] = useState(0);
  const [passar, setPassar] = useState(null);
  const [opcoes, setOpcoes] = useState({ lojas: [], equipas: [] });
  const [temKanGest, setTemKanGest] = useState(null);
  const [pedidos, setPedidos] = useState([]);
  const [aAssumir, setAAssumir] = useState(false);
  const [linhas, setLinhas] = useState(null);
  const [pagosAntes, setPagosAntes] = useState(() => new Set());

  const recarregar = useCallback(async () => {
    try {
      setExtras(await extrasDaEncomenda(o.id));
    } catch {
      // fica o que a lista trouxe
    }
    pedidosDeAjuda(o.id).then(setPedidos).catch(() => {});
  }, [o.id]);
  useEffect(() => { recarregar(); }, [recarregar, o.updated]);
  useEffect(() => {
    lojasEEquipas().then(setOpcoes).catch(() => {});
    getPaymentMethods().then(({ methods }) => setPagosAntes(new Set((methods || []).filter((m) => isPaidUpfront(m.type)).map((m) => m.code)))).catch(() => {});
  }, []);

  const storeId = extras.store_id !== undefined ? extras.store_id : (o.store_id ?? null);
  const loja = opcoes.lojas.find((l) => l.id === storeId);
  const equipa = opcoes.equipas.find((e) => e.id === extras.team_id);
  const assumidaEm = extras.acknowledged_at || o.acknowledged_at || null;
  const passo = proximoPasso({ ...o, store_id: storeId }, { assumida: !!assumidaEm, temKanGest, lojaNome: loja?.name });
  const cancelada = o.status === 'cancelled' || o.delivery_status === 'cancelled';
  const digital = o.shipping_method === 'digital';
  const levantamento = o.shipping_method === 'pickup';
  const entrega = ['delivery', 'express'].includes(o.shipping_method);
  const semMudarLoja = motivoSemMudarLoja(o);
  const itens = Array.isArray(o.items) ? o.items : [];
  const subtotal = itens.reduce((s, it) => s + Number(it.price || 0) * Number(it.quantity || 0), 0);
  const vale = valeDaEncomenda(itens);
  const pago = Number(o.amount_paid || 0) - Number(o.amount_refunded || 0);
  const emFalta = Math.max(0, Number(o.total || 0) - pago);
  const passos = levantamento ? PASSOS_LEVANTAMENTO : PASSOS_ENTREGA;
  const passoActual = passos.indexOf(o.delivery_status || 'received');

  const feito = (msg) => {
    setPassar(null);
    toast({ title: msg });
    setVersao((v) => v + 1);
    recarregar();
    onMudou?.();
  };
  const falhou = (msg) => toast({ variant: 'destructive', title: 'Não foi possível', description: msg });
  async function assumir() {
    setAAssumir(true);
    try {
      await acknowledgeOrder(o.id);
      feito('Assumiu esta encomenda.');
    } catch (e) {
      falhou(e.message);
    } finally {
      setAAssumir(false);
    }
  }
  const depois = (p) => Promise.resolve(p).finally(() => setVersao((v) => v + 1));
  const irPara = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const accaoDoPasso = {
    assumir: { rotulo: 'Assumir', fazer: assumir, icone: Hand },
    loja: podeGerir && !semMudarLoja ? { rotulo: 'Passar para outra loja', fazer: () => setPassar('loja'), icone: ArrowRightLeft } : null,
    pagamento: { rotulo: 'Ver o pagamento', fazer: () => irPara('enc-pagamento'), icone: Receipt },
    andamento: { rotulo: 'Mudar o andamento', fazer: () => irPara('enc-andamento'), icone: Truck },
    acompanhamento: null,
  }[passo?.accao] || null;

  return (
    <div className="space-y-5" data-pagina-encomenda>
      <button type="button" onClick={onVoltar} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Todas as encomendas
      </button>

      {/* cabeçalho: número, estados, cliente, total */}
      <header className="rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-xl font-semibold tracking-tight sm:text-2xl">{formatOrderNumber(o)}</h1>
              <Etiqueta className={getOrderStatusColor(o.status)}>{getOrderStatusLabel(o.status)}</Etiqueta>
              {!cancelada && <Etiqueta className={getPaymentStatusColor(o.payment_status || 'pending')}>{{ paid: 'Paga', pending: 'Por pagar' }[o.payment_status || 'pending'] || getPaymentStatusLabel(o.payment_status)}</Etiqueta>}
              {!cancelada && !digital && o.delivery_status && <Etiqueta className={getDeliveryStatusColor(o.delivery_status)}>{levantamento && ROTULO_LEVANTAMENTO[o.delivery_status] ? ROTULO_LEVANTAMENTO[o.delivery_status] : getDeliveryStatusLabel(o.delivery_status)}</Etiqueta>}
              {canal && <Etiqueta className="bg-muted text-muted-foreground">{canal}</Etiqueta>}
            </div>
            <p className="text-sm">
              <strong className="font-medium">{o.customer_name || 'Cliente'}</strong>
              {o.customer_email && <span className="text-muted-foreground"> · {o.customer_email}</span>}
            </p>
            <p className="text-xs text-muted-foreground">
              {new Date(o.created).toLocaleString('pt-AO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
              {' · '}{digital ? 'Edição digital' : levantamento ? `Levantamento${orderPickupStore(o) ? ` · ${orderPickupStore(o)}` : ''}` : `${o.shipping_method === 'express' ? 'Entrega expressa' : 'Entrega'}${orderLocality(o, ', ') ? ` · ${orderLocality(o, ', ')}` : ''}`}
              {loja && !(levantamento && orderPickupStore(o) === loja.name) && <> · {loja.name}</>}
            </p>
          </div>
          <div className="w-full sm:w-auto sm:text-right">
            <p className="text-2xl font-bold tabular-nums text-primary">{kwanza(o.total)}</p>
            {!cancelada && emFalta > 0 && <p className="text-xs text-amber-700 dark:text-amber-400">{kwanza(emFalta)} por receber</p>}
            <div className="mt-3 flex flex-wrap gap-2 sm:justify-end">
              <MenuDoRecibo equipa order={o} settings={definicoes} completar={comAssinatura} />
              {podeGerir && !cancelada && o.status !== 'delivered' && (
                <Button size="sm" variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10" onClick={() => depois(onEstado?.(o, 'cancelled'))}>
                  <XCircle className="h-4 w-4" aria-hidden="true" />Cancelar
                </Button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* o que falta fazer agora */}
      {passo && (
        <div role="status" className={cn('flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3', TOM_PASSO[passo.tom] || TOM_PASSO.neutral)}>
          <div className="flex min-w-0 items-start gap-3">
            {passo.tom === 'ok' ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              : passo.tom === 'warn' || passo.tom === 'danger' ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                : <CircleDot className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />}
            <div className="min-w-0">
              <p className="text-sm font-semibold">Próximo passo: {passo.titulo}</p>
              <p className="text-sm opacity-90">{passo.texto}</p>
            </div>
          </div>
          {accaoDoPasso && podeGerir && (
            <Button size="sm" onClick={accaoDoPasso.fazer} disabled={aAssumir}>
              {aAssumir && passo.accao === 'assumir' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <accaoDoPasso.icone className="mr-1.5 h-4 w-4" aria-hidden="true" />}
              {accaoDoPasso.rotulo}
            </Button>
          )}
          {passo.accao === 'acompanhamento' && (
            <Button size="sm" variant="outline" asChild><Link to="/admin?tab=acompanhamento">Abrir o Acompanhamento</Link></Button>
          )}
        </div>
      )}

      <AvisarCliente
        order={o}
        linhas={linhas}
        upfront={pagosAntes.has(orderPaymentCode(o))}
        assinatura={definicoes?.site_name || undefined}
        podeAnotar={podeGerir || canConfirmPayments}
        onAvisado={() => setVersao((v) => v + 1)}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Cartao id="enc-artigos" titulo={`Artigos (${itens.reduce((s, it) => s + Number(it.quantity || 0), 0)})`} icone={Package}>
            <ul className="divide-y">
              {itens.map((item, i) => (
                <li key={i} className="flex items-start justify-between gap-3 py-2.5 first:pt-0">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{item.quantity}× {orderItemTitle(item)}</p>
                    {item.book_code && <p className="font-mono text-[11px] text-muted-foreground">{item.book_code}</p>}
                  </div>
                  <p className="whitespace-nowrap text-right text-sm tabular-nums">
                    {kwanza(Number(item.price) * Number(item.quantity))}
                    {Number(item.list_price) > Number(item.price) && <span className="block text-[11px] text-muted-foreground line-through">{kwanza(Number(item.list_price) * Number(item.quantity))}</span>}
                  </p>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-1 border-t pt-3 text-sm">
              <div className="flex justify-between text-muted-foreground"><dt>Artigos</dt><dd className="tabular-nums">{kwanza(subtotal)}</dd></div>
              {vale > 0 && <div className="flex justify-between text-xs text-muted-foreground"><dt>Vale da casa, já descontado nos artigos</dt><dd className="tabular-nums">{kwanza(vale)}</dd></div>}
              {Number(o.shipping_cost) > 0 && <div className="flex justify-between text-muted-foreground"><dt>Portes</dt><dd className="tabular-nums">{kwanza(o.shipping_cost)}</dd></div>}
              <div className="flex justify-between font-semibold"><dt>Total</dt><dd className="tabular-nums">{kwanza(o.total)}</dd></div>
              {!cancelada && <div className="flex justify-between text-muted-foreground"><dt>Recebido</dt><dd className="tabular-nums">{kwanza(pago)}</dd></div>}
            </dl>
            {o.notes && <p className="mt-3 rounded-md bg-muted/50 px-3 py-2 text-sm italic text-muted-foreground">Nota do cliente: {o.notes}</p>}
          </Cartao>

          <section id="enc-pagamento" className="scroll-mt-20">
            <OrderPaymentsPanel order={o} canConfirm={canConfirmPayments} currentUserName={currentUserName} onChanged={() => { onMudou?.(); setVersao((v) => v + 1); }} />
          </section>

          <Cartao id="enc-cliente" titulo={levantamento ? 'Cliente e levantamento' : digital ? 'Cliente' : 'Cliente e entrega'} icone={MapPin}>
            <div className="grid gap-4 text-sm sm:grid-cols-2">
              <div className="space-y-1.5">
                {o.phone && (
                  <a href={`tel:${o.phone}`} className="flex items-center gap-2 hover:underline">
                    <Phone className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> {displayAngolaPhone(o.phone)}
                  </a>
                )}
                {o.phone && (
                  <a href={whatsappLink(o.phone, `Olá, ${String(o.customer_name || '').split(' ')[0]}. Sobre a sua encomenda ${formatOrderNumber(o)} na Livraria Adventista: `)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 hover:underline">
                    <MessageCircle className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> Escrever no WhatsApp
                  </a>
                )}
                {(o.delivery_relative_name || o.delivery_relative_phone) && (
                  <p className="text-muted-foreground">
                    Contacto próximo: <strong className="text-foreground">{o.delivery_relative_name || '—'}</strong>
                    {o.delivery_relative_phone && <> · {displayAngolaPhone(o.delivery_relative_phone)}</>}
                  </p>
                )}
                {orderPaymentLabel(o) && <p className="text-muted-foreground">Pagamento: <strong className="text-foreground">{orderPaymentLabel(o)}</strong></p>}
                {o.payment_reference && <p className="text-muted-foreground">Referência: <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">{o.payment_reference}</code></p>}
              </div>
              <div className="space-y-1.5">
                {levantamento && <p><span className="text-muted-foreground">Levanta em:</span> <strong>{orderPickupStore(o) || 'Loja'}</strong></p>}
                {orderDeliveryAddress(o) && (
                  <p className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span>
                      {orderDeliveryAddress(o)}
                      {orderLocality(o) && <span className="block text-xs text-muted-foreground">{orderLocality(o)}</span>}
                      {o.delivery_reference && <span className="block text-xs text-primary">Ref.: {o.delivery_reference}</span>}
                    </span>
                  </p>
                )}
                {o.delivery_confirmed_at && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    ✓ Entregue a {o.delivery_confirmed_by || o.delivery_recipient_name} em {new Date(o.delivery_confirmed_at).toLocaleString('pt-AO')}
                  </p>
                )}
              </div>
            </div>
            {entrega && !cancelada && (
              <div className="mt-4 space-y-4 border-t pt-4">
                <OrderColporteurDelivery order={o} onChanged={() => { onMudou?.(); setVersao((v) => v + 1); }} />
                {o.delivery_status !== 'delivered' && o.delivery_route !== 'colportor' && (
                  <CourierShare orderId={o.id} deliveryStatus={o.delivery_status} />
                )}
              </div>
            )}
          </Cartao>

          <Cartao id="enc-andamento" titulo="Andamento" icone={Truck}>
            {cancelada ? (
              <p className="text-sm text-muted-foreground">Cancelada: o stock já voltou à loja, por isso a encomenda não se reabre. Para voltar a vender estes livros a este cliente, registe uma encomenda nova.</p>
            ) : digital ? (
              <p className="text-sm text-muted-foreground"><strong className="text-foreground">Edição digital, sem envio.</strong> Fica concluída sozinha quando o pagamento é confirmado, e o livro abre na biblioteca do cliente.</p>
            ) : (
              <div className="space-y-5">
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">{levantamento ? 'Levantamento' : 'Entrega'}</p>
                  <ol className="flex flex-wrap gap-1.5" aria-label="Passos da entrega">
                    {passos.map((ds, i) => {
                      const feitoJa = i < passoActual;
                      const actual = i === passoActual;
                      return (
                        <li key={ds}>
                          <button
                            type="button"
                            disabled={!podeGerir}
                            aria-current={actual ? 'step' : undefined}
                            onClick={() => !actual && depois(onEntrega?.(o, ds))}
                            className={cn('inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs transition-colors disabled:cursor-default',
                              actual ? 'border-primary bg-primary font-medium text-primary-foreground'
                                : feitoJa ? 'border-primary/30 bg-primary/10 text-foreground hover:border-primary'
                                  : 'bg-background text-muted-foreground hover:border-primary/60 hover:text-foreground')}
                          >
                            {(feitoJa || actual) && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                            {levantamento && ROTULO_LEVANTAMENTO[ds] ? ROTULO_LEVANTAMENTO[ds] : getDeliveryStatusLabel(ds)}
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">Estado da encomenda</p>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Estado da encomenda">
                    {ESTADOS.map((s) => {
                      const actual = o.status === s;
                      return (
                        <button
                          key={s}
                          type="button"
                          disabled={!podeGerir}
                          aria-pressed={actual}
                          onClick={() => !actual && depois(onEstado?.(o, s))}
                          className={cn('inline-flex h-8 items-center gap-1 rounded-md border px-3 text-sm transition-colors disabled:cursor-default',
                            actual ? 'border-primary bg-primary font-medium text-primary-foreground' : 'bg-background hover:border-primary/60')}
                        >
                          {actual && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                          {getOrderStatusLabel(s)}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {!levantamento && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="enc-tracking" className="text-xs">N.º de seguimento</Label>
                      <Input id="enc-tracking" defaultValue={o.tracking_number || ''} onBlur={(e) => onTracking?.(o, e.target.value, o.carrier, o.estimated_delivery)} disabled={!podeGerir} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="enc-transportadora" className="text-xs">Transportadora</Label>
                      <Input id="enc-transportadora" defaultValue={o.carrier || ''} onBlur={(e) => onTracking?.(o, o.tracking_number, e.target.value, o.estimated_delivery)} disabled={!podeGerir} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="enc-data" className="text-xs">Data prevista</Label>
                      <Input id="enc-data" type="date" defaultValue={o.estimated_delivery ? String(o.estimated_delivery).slice(0, 10) : ''} onBlur={(e) => onTracking?.(o, o.tracking_number, o.carrier, e.target.value)} disabled={!podeGerir} />
                    </div>
                  </div>
                )}
              </div>
            )}
          </Cartao>
        </div>

        <aside className="space-y-5">
          <Cartao titulo="Quem trata" icone={Users}>
            <dl className="space-y-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Store className="h-3.5 w-3.5" aria-hidden="true" /> Loja</dt>
                  <dd className="font-medium">{loja?.name || (storeId ? 'Loja inactiva' : 'Sem loja')}</dd>
                </div>
                {podeGerir && (
                  <Button size="sm" variant="ghost" className="h-8 shrink-0" onClick={() => setPassar('loja')} disabled={!!semMudarLoja} title={semMudarLoja || 'Passar para outra loja (com o motivo)'}>
                    <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />Mudar
                  </Button>
                )}
              </div>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Users className="h-3.5 w-3.5" aria-hidden="true" /> Equipa</dt>
                  <dd className="font-medium">{equipa?.name || <span className="font-normal text-muted-foreground">Automática (pela loja e pela função)</span>}</dd>
                </div>
                {podeGerir && (
                  <Button size="sm" variant="ghost" className="h-8 shrink-0" onClick={() => setPassar('equipa')} title="Passar para outra equipa (com o motivo)">
                    <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />Mudar
                  </Button>
                )}
              </div>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Hand className="h-3.5 w-3.5" aria-hidden="true" /> Assumida por</dt>
                  <dd className="font-medium">
                    {assumidaEm
                      ? <>{extras.assumida_por || 'alguém da equipa'} <span className="block text-xs font-normal text-muted-foreground">{new Date(assumidaEm).toLocaleString('pt-AO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span></>
                      : <span className="font-normal text-amber-700 dark:text-amber-400">Ninguém</span>}
                  </dd>
                </div>
                {podeGerir && !cancelada && (
                  <Button size="sm" variant={assumidaEm ? 'ghost' : 'default'} className="h-8 shrink-0" onClick={assumir} disabled={aAssumir}>
                    {aAssumir ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Hand className="h-3.5 w-3.5" aria-hidden="true" />}
                    {assumidaEm ? 'Passar para mim' : 'Assumir'}
                  </Button>
                )}
              </div>
            </dl>
          </Cartao>

          <Suspense fallback={null}>
            <OrderKanGest
              orderId={o.id}
              lojaId={storeId}
              lojaNome={loja?.name || ''}
              podeRepetir={podeKanGestRepetir}
              podeAbrir={podeKanGestAbrir}
              onTemKanGest={setTemKanGest}
              onPassarLoja={podeGerir && !semMudarLoja ? () => setPassar('loja') : null}
            />
          </Suspense>
          <OrderTransfers orderId={o.id} />

          <Cartao titulo="Atendimento" icone={MessageCircle}>
            {pedidos.length ? (
              <ul className="space-y-2 text-sm">
                {pedidos.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{p.ticket_number ? `#${p.ticket_number} · ` : ''}{p.subject}</p>
                      <p className="text-xs text-muted-foreground">{ESTADO_PEDIDO[p.status] || p.status}</p>
                    </div>
                    <Link to={`/admin?tab=support&pedido=${encodeURIComponent(p.id)}`} className="shrink-0 text-xs font-medium text-primary hover:underline">Abrir</Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Nenhum pedido de ajuda sobre esta encomenda.</p>
            )}
          </Cartao>

          <HistoricoEncomenda orderId={o.id} versao={`${versao}:${o.updated || ''}`} podeAnotar={podeGerir || canConfirmPayments} onErro={falhou} onLinhas={setLinhas} />
        </aside>
      </div>

      {passar && (
        <PassarEncomenda
          modo={passar}
          order={o}
          actual={passar === 'loja' ? storeId : extras.team_id || null}
          lojas={opcoes.lojas}
          equipas={opcoes.equipas}
          onClose={() => setPassar(null)}
          onFeito={feito}
        />
      )}
    </div>
  );
}
