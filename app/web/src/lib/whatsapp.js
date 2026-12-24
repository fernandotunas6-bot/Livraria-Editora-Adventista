// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { kwanza } from '@/lib/money';
import { orderItemTitle } from '@/lib/productTypes';
export function buildWhatsAppUrl(phone, message) {
  const digits = (phone || '').replace(/\D/g, '');
  const num = digits.startsWith('244') ? digits : `244${digits.replace(/^0/, '')}`;
  return `https://wa.me/${num}?text=${encodeURIComponent(message)}`;
}

export function buildBookShareMessage(product, siteUrl = typeof window !== 'undefined' ? window.location.origin : '') {
  // O preço que se paga: com promoção, o promocional (antes ia o preço cheio na mensagem).
  const variant = product.variants?.[0];
  const price = variant?.sale_price_formatted || variant?.price_formatted || '';
  return [
    `📚 *${product.title}*`,
    product.subtitle ? `por ${product.subtitle}` : '',
    product.marketing_hook || '',
    price ? `💰 ${price}` : '',
    '',
    'Ver na Livraria Adventista:',
    `${siteUrl}/product/${product.id}`,
  ].filter(Boolean).join('\n');
}

/**
 * A encomenda feita pelo WhatsApp, escrita para a livraria. `encomenda` é a que o checkout guarda para o recibo (os livros ao
 * preço de venda, os portes e o vale à parte), para a mensagem e o recibo dizerem o mesmo.
 */
export function buildWhatsAppOrderMessage(encomenda) {
  const o = encomenda;
  const onde = o.shippingMethod === 'digital' ? 'Edição digital, na biblioteca da conta'
    : o.shippingMethod === 'pickup' ? `Levantamento: ${o.pickupStore || 'loja'}`
      : [o.address, o.city].filter(Boolean).join(', ');
  return [
    '🛒 *Novo Pedido — Livraria Adventista*',
    o.orderNumber && `Nº: ${o.orderNumber}`,
    o.customerName && `👤 ${o.customerName}`,
    o.email && `📧 ${o.email}`,
    o.phone && `📱 ${o.phone}`,
    onde && `📍 ${onde}`,
    '*Produtos:*',
    // Com a variante (tamanho, edição): sem ela, M e L do mesmo uniforme eram iguais.
    ...(o.items || []).map((i) => `• ${i.quantity}× ${orderItemTitle(i)} — ${kwanza(Number(i.price) * i.quantity)}`),
    o.vale > 0 && `Vale da casa: -${kwanza(o.vale)}`,
    o.shippingCost > 0 && `Envio: ${kwanza(o.shippingCost)}`,
    `*Total: ${kwanza(o.total)}*`,
    o.paymentMethod && `Pagamento: ${o.paymentMethod}`,
    o.notes && `Notas: ${o.notes}`,
  ].filter(Boolean).join('\n');
}

/** Partilhar com qualquer contacto (sem número): o WhatsApp abre a escolha da conversa. */
export function buildWhatsAppShareUrl(message) {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function shareBookOnWhatsApp(product, whatsappPhone) {
  const msg = buildBookShareMessage(product);
  window.open(buildWhatsAppUrl(whatsappPhone, msg), '_blank', 'noopener,noreferrer');
}

export function openWhatsAppOrder(whatsappPhone, encomenda) {
  window.open(buildWhatsAppUrl(whatsappPhone, buildWhatsAppOrderMessage(encomenda)), '_blank', 'noopener,noreferrer');
}
