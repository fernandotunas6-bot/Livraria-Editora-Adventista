// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os dados do recibo (ou da nota de encomenda) e o seu texto. O documento em PDF e os envios estão em lib/reciboPdf.js, à
// parte: o carrinho usa este ficheiro e não precisa do gerador de PDF.

import { orderItemTitle } from '@/lib/productTypes';
import { orderDeliveryAddress, orderPaymentLabel, orderPickupStore } from '@/lib/orderUtils';
import { valeDaEncomenda } from '@/lib/vales';

const SITE_NAME = 'Livraria Adventista';

function fmtMoney(value) {
  const n = Number(value) || 0;
  return `Kz ${n.toLocaleString('pt-AO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(iso) {
  if (!iso) return new Date().toLocaleString('pt-AO');
  return new Date(iso).toLocaleString('pt-AO');
}

/** O recibo em texto: só para onde o PDF não pode seguir (a aplicação Android antiga). */
export function buildReceiptText(order) {
  const lines = [
    `🧾 *${receiptTitle(order).toUpperCase()} — ${SITE_NAME}*`,
    '',
    `Nº: ${order.orderNumber || order.orderId || '—'}`,
    `Data: ${fmtDate(order.createdAt)}`,
    `Tipo: ${order.orderType === 'whatsapp' ? 'Encomenda WhatsApp' : 'Compra Online'}`,
    '',
    `Cliente: ${order.customerName || '—'}`,
    `Email: ${order.email || '—'}`,
    `Telefone: ${order.phone || '—'}`,
  ];

  if (order.deliveryRelativeName) {
    lines.push(`Contacto próximo: ${order.deliveryRelativeName}${order.deliveryRelativePhone ? ` (${order.deliveryRelativePhone})` : ''}`);
  }

  if (order.shippingMethod === 'digital') {
    lines.push('Entrega: Edição digital — na biblioteca da conta, quando o pagamento for confirmado');
  } else if (order.shippingMethod === 'pickup') {
    lines.push(`Entrega: Levantamento — ${order.pickupStore || 'Loja'}`);
  } else {
    lines.push(`Morada: ${order.address || '—'}${order.city ? `, ${order.city}` : ''}`);
    lines.push(`Envio: ${order.shippingLabel || 'Entrega ao domicílio'}`);
  }

  lines.push('', '*Itens:*');
  (order.items || []).forEach((item) => {
    const price = Number(item.price) || 0;
    const qty = Number(item.quantity) || 1;
    lines.push(`• ${qty}× ${orderItemTitle(item)}${item.book_code ? ` [${item.book_code}]` : ''} — ${fmtMoney(price * qty)}`);
  });

  lines.push('');
  if (order.subtotal != null) lines.push(`Subtotal: ${fmtMoney(order.subtotal)}`);
  if (order.vale > 0) lines.push(`Vale da casa: -${fmtMoney(order.vale)}`);
  if (order.shippingCost != null) lines.push(`Envio: ${order.shippingCost > 0 ? fmtMoney(order.shippingCost) : 'Grátis'}`);
  lines.push(`*Total: ${fmtMoney(order.total)}*`);
  if (order.paymentMethod) lines.push(`Pagamento: ${order.paymentMethod}`);
  if (order.paymentReference) lines.push(`Referência: ${order.paymentReference}`);
  if (order.paymentLink) lines.push(`Link de pagamento: ${order.paymentLink}`);

  lines.push('', 'Obrigado pela sua compra!');
  return lines.join('\n');
}

/** Dados da loja para o cabeçalho do recibo, a partir das configurações públicas. */
export function receiptBrand(settings = {}) {
  return {
    name: settings.site_name || SITE_NAME,
    logo: settings.logo_url || '',
    phone: settings.contact_phone || '',
    email: settings.contact_email || '',
    address: settings.contact_address || '',
    // Configurações → Marca (migração relatorio_de_pagamentos).
    legalName: settings.company_legal_name || '',
    nif: settings.company_nif || '',
  };
}

/**
 * "Recibo" só quando o pagamento está confirmado (um reembolso parcial deixa-o pago); antes
 * disso, e sem estado conhecido, "Nota de encomenda". Um recibo prova um pagamento: emiti-lo por
 * pagar dizia ao cliente — e a quem o recebesse — que estava pago.
 */
export function receiptTitle(order) {
  return order?.paymentStatus === 'paid' ? 'Recibo' : 'Nota de encomenda';
}

/** Converte uma encomenda da base de dados no formato do recibo (para emitir no painel). */
export function receiptFromOrder(o) {
  // O vale da casa está descontado no preço de cada livro (`vale`, por unidade): no recibo volta ao preço e tem a sua linha.
  const items = (Array.isArray(o.items) ? o.items : []).map(({ vale, ...it }) => (vale > 0 ? { ...it, price: Number(it.price) + Number(vale) } : it));
  const subtotal = items.reduce((sum, it) => sum + (Number(it.price) || 0) * (Number(it.quantity) || 1), 0);
  return {
    orderId: o.id,
    orderNumber: o.order_number || o.id,
    createdAt: o.created,
    customerName: o.customer_name,
    signerName: o.customer_name,
    email: o.customer_email,
    phone: o.phone,
    // A morada já vem numa linha (a cidade das encomendas antigas incluída).
    address: orderDeliveryAddress(o),
    city: '',
    deliveryRelativeName: o.delivery_relative_name || '',
    deliveryRelativePhone: o.delivery_relative_phone || '',
    shippingMethod: o.shipping_method,
    pickupStore: orderPickupStore(o),
    items,
    subtotal,
    ...(valeDaEncomenda(o.items) > 0 ? { vale: valeDaEncomenda(o.items) } : {}),
    shippingCost: Number(o.shipping_cost) || 0,
    total: Number(o.total) || 0,
    paymentMethod: orderPaymentLabel(o),
    paymentReference: o.payment_reference || '',
    paymentStatus: o.payment_status || '',
    amountPaid: Number(o.amount_paid) || 0,
    amountRefunded: Number(o.amount_refunded) || 0,
    checkoutSignature: o.checkout_signature_data || '',
    signatureSignedAt: o.checkout_signature_at || o.created,
  };
}

export const LAST_ORDER_KEY = 'livraria_last_order';

export function saveLastOrder(order) {
  try {
    sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify(order));
  } catch { /* ignore */ }
}

export function loadLastOrder() {
  try {
    const raw = sessionStorage.getItem(LAST_ORDER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
