// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { memo } from 'react';
import { ChevronRight } from '@/icones';
import { cn } from '@/lib/utils';
import { kwanza } from '@/lib/money';
import { orderUnits, unitsLabel } from '@/lib/customerOrders';
import { displayAngolaPhone } from '@/lib/angolaPhone';
import {
  formatOrderNumber, getDeliveryStatusColor, getDeliveryStatusLabel, getOrderStatusColor, getOrderStatusLabel, getPaymentStatusColor,
  getPaymentStatusLabel, orderLocality, orderPickupStore,
} from '@/lib/orderUtils';

const Etiqueta = ({ className, children, ...resto }) => (
  <span className={cn('rounded px-2 py-0.5 text-[11px] font-medium sm:text-[10px]', className)} {...resto}>{children}</span>
);

/** Como os livros chegam ao cliente, e onde. */
export function destinoDaEncomenda(o) {
  if (o.shipping_method === 'digital') return 'Edição digital (sem envio)';
  const onde = o.shipping_method === 'pickup' ? orderPickupStore(o) : orderLocality(o, ', ');
  return `${o.shipping_method === 'pickup' ? 'Levantamento' : 'Entrega'}${onde ? ` · ${onde}` : ''}`;
}

/**
 * Uma encomenda na lista do painel; tocar abre a página dela (PaginaEncomenda.jsx). No telemóvel cada uma ocupava meio
 * ecrã: o número, o nome, o que falta fazer e o valor cabem agora em metade, e o email e o estado geral, que a etiqueta da
 * entrega já diz, ficam para o computador.
 */
function LinhaDaEncomenda({ encomenda: o, canal, onAbrir }) {
  const abrir = () => onAbrir(o);
  const cancelada = o.status === 'cancelled';
  const problema = o.customer_feedback?.outcome === 'problem';
  const comEntrega = !!o.delivery_status && !cancelada;
  return (
    <div
      role="button"
      tabIndex={0}
      data-encomenda={formatOrderNumber(o)}
      className="flex cursor-pointer flex-wrap justify-between gap-x-3 gap-y-1 rounded-xl border bg-card p-3 hover:bg-muted/20 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:flex-nowrap sm:gap-3 sm:p-4"
      aria-label={`Abrir a encomenda ${formatOrderNumber(o)}`}
      onClick={abrir}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        abrir();
      }}
    >
      <div className="order-2 min-w-0 basis-full sm:order-1 sm:flex-1 sm:basis-0">
        <div className="hidden flex-wrap items-center gap-2 sm:flex">
          <p className="font-semibold">{formatOrderNumber(o)}</p>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${getOrderStatusColor(o.status)}`}>{getOrderStatusLabel(o.status)}</span>
        </div>
        <p className="text-sm font-medium sm:mt-1 sm:font-normal sm:text-muted-foreground">
          {o.customer_name || 'Cliente'}
          <span className="hidden sm:inline">{o.customer_email || o.phone ? ` · ${o.customer_email || displayAngolaPhone(o.phone)}` : ''}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          {new Date(o.created).toLocaleString('pt-AO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
          {' · '}{unitsLabel(orderUnits(o))}{' · '}{destinoDaEncomenda(o)}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {/* no telemóvel, o estado geral só quando a entrega não o diz (por começar, ou cancelada) */}
          {!comEntrega && <Etiqueta className={cn('sm:hidden', getOrderStatusColor(o.status))}>{getOrderStatusLabel(o.status)}</Etiqueta>}
          {comEntrega && <Etiqueta className={getDeliveryStatusColor(o.delivery_status)}>{getDeliveryStatusLabel(o.delivery_status)}</Etiqueta>}
          {/* "Pendente" repetia a etiqueta do estado ao lado: no pagamento diz o que é. */}
          {!cancelada && (
            <Etiqueta className={getPaymentStatusColor(o.payment_status || 'pending')}>
              {{ paid: 'Paga', pending: 'Por pagar' }[o.payment_status || 'pending'] || getPaymentStatusLabel(o.payment_status)}
            </Etiqueta>
          )}
          <Etiqueta className={o.order_type === 'whatsapp_order' ? 'bg-green-100 text-green-800' : 'hidden bg-marca/10 text-primary sm:inline'}>{canal}</Etiqueta>
          {o.customer_feedback?.outcome === 'ok' && (
            <Etiqueta className="bg-emerald-100 text-emerald-800" title={`Confirmado em ${new Date(o.customer_confirmed_at).toLocaleString('pt-AO')}`}>✓ Cliente confirmou</Etiqueta>
          )}
          {problema && <Etiqueta className="bg-red-100 text-red-800" title={o.customer_feedback.message}>! Problema reportado</Etiqueta>}
        </div>
        {problema && (
          <p className="mt-1.5 rounded bg-red-50 px-2 py-1 text-xs text-red-800">
            <strong>Cliente:</strong> {o.customer_feedback.message}
            {o.customer_feedback.resolved_at
              ? <span className="ml-2 text-emerald-700">✓ Resolvido{o.customer_feedback.resolution ? `: ${o.customer_feedback.resolution}` : ''}</span>
              : <span className="ml-2 text-red-900">· por resolver (ver Acompanhamento)</span>}
          </p>
        )}
      </div>
      <div className="order-1 flex basis-full items-center gap-2 sm:order-2 sm:basis-auto sm:gap-3">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold sm:hidden">{formatOrderNumber(o)}</p>
        <p className="font-bold tabular-nums text-primary">{kwanza(o.total)}</p>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </div>
    </div>
  );
}

export default memo(LinhaDaEncomenda);
