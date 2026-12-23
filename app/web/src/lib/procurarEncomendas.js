// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { looksLikeProductCode, normalizeProductCode } from '@/lib/productTypes';

const simples = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const algarismos = (v) => String(v ?? '').replace(/\D/g, '');

/**
 * A encomenda corresponde ao que se procurou? Pelo número, nome (com ou sem acentos), email, telefone, referência do
 * pagamento e produtos (código «LIV-063» ou «liv63», ou nome). O telefone encontra-se escrito de qualquer maneira: está
 * gravado com espaços e indicativo, e quem o copia do WhatsApp cola-o sem eles.
 */
export function encomendaCorresponde(o, procura) {
  const q = simples(procura).trim();
  if (!q) return true;
  const itens = Array.isArray(o.items) ? o.items : [];
  if (looksLikeProductCode(q)) {
    const codigo = normalizeProductCode(q);
    return itens.some((it) => normalizeProductCode(it.book_code || '') === codigo);
  }
  const numero = algarismos(q).replace(/^(00)?244/, '');
  if (numero.length >= 6 && /^[\d\s+().-]+$/.test(q) && algarismos(o.phone).includes(numero)) return true;
  const texto = simples([o.order_number, o.id, o.customer_name, o.customer_email, o.phone, o.payment_reference, ...itens.map((it) => `${it.book_code || ''} ${it.title || ''}`)].filter(Boolean).join(' '));
  return texto.includes(q);
}
