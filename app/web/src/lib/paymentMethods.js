// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Métodos de pagamento no checkout. As regras são as do servidor
// (supabase/functions/app/checkoutRules.ts): mudar um lado obriga a mudar o outro.

/** Pago antes do envio (transferência, Multicaixa Express): paga-se depois de encomendar. */
export const isPaidUpfront = (type) => type === 'p2p' || type === 'transfer';

/**
 * O método serve para este envio? Com lista ("Disponível para"), só os indicados ("Pagar no Balcão"
 * só no levantamento). Sem lista, as entregas e o levantamento; a edição digital (sem envio) só
 * com o que se paga antes ou pelo gateway — "pagar na entrega" não tem entrega.
 */
export function paymentAllowedForShipping(method, shippingMethod) {
  const list = Array.isArray(method?.shipping_methods) ? method.shipping_methods : [];
  if (list.length) return list.includes(shippingMethod);
  if (shippingMethod === 'digital') return isPaidUpfront(method?.type) || !!String(method?.gateway_provider ?? '').trim() || !!method?.automatic;
  return true;
}

/** Métodos que o cliente pode escolher para o envio escolhido. */
export const paymentMethodsFor = (methods, shippingMethod) =>
  (methods || []).filter((m) => paymentAllowedForShipping(m, shippingMethod));

/** O método com que se paga um livro que tem o seu próprio link (stock_books.pagamento_link). */
export const PAGAMENTO_PROPRIO = { code: 'multicaixa', name: 'Multicaixa Express', type: 'p2p' };

/** Um link de pagamento que se pode dar ao cliente: só https, sem espaços. */
export const linkDePagamentoValido = (link) => /^https:\/\/\S+$/.test(String(link ?? '').trim());

/**
 * O carrinho paga-se pelo link próprio de um livro? As mesmas regras do servidor
 * (checkoutRules.ts: pagamentoProprio): nenhum livro com link → null; só livros com o mesmo link →
 * `{ link, titulos }`; misturado com outros → `{ erro }`, porque o link é um pagamento à parte.
 */
export function pagamentoProprio(cartItems) {
  const livros = new Map();
  for (const item of cartItems || []) {
    const p = item?.product;
    if (p?.id && !livros.has(p.id)) livros.set(p.id, p);
  }
  const todos = [...livros.values()];
  const comLink = todos.filter((p) => linkDePagamentoValido(p.pagamento_link));
  if (!comLink.length) return null;
  const titulos = [...new Set(comLink.map((p) => p.title || 'Este livro'))];
  const links = new Set(comLink.map((p) => String(p.pagamento_link).trim()));
  if (comLink.length !== todos.length || links.size > 1) {
    return { erro: `${titulos.join(', ')} paga-se à parte, pelo Multicaixa Express: faça uma encomenda só com ${titulos.length > 1 ? 'eles' : 'ele'}.` };
  }
  return { link: [...links][0], titulos };
}

/**
 * Os métodos que o carrinho mostra. Com um livro pago pelo seu link, só o Multicaixa Express com
 * esse link — mesmo desligado para o resto da loja, como o servidor faz —; misturado com outros
 * livros, nenhum (o carrinho diz porquê). Sem isso, os do envio escolhido.
 */
export function metodosDoCarrinho(methods, cartItems, shippingMethod) {
  const proprio = pagamentoProprio(cartItems);
  if (!proprio) return paymentMethodsFor(methods, shippingMethod);
  if (proprio.erro) return [];
  const base = (methods || []).find((m) => m.code === PAGAMENTO_PROPRIO.code) || {};
  return [{
    ...base, ...PAGAMENTO_PROPRIO, name: base.name || PAGAMENTO_PROPRIO.name,
    payment_link: proprio.link, shipping_methods: null, gateway_provider: '', automatic: false, proprio: true,
  }];
}

/** Quando o pagamento se faz, dito ao cliente (e não "p2p"/"offline"). */
export function paymentMoment(method, shippingMethod) {
  if (isPaidUpfront(method?.type) || (shippingMethod === 'digital' && method?.automatic)) return 'paga depois de encomendar';
  if (shippingMethod === 'digital') return 'paga na loja';
  return shippingMethod === 'pickup' ? 'paga no levantamento' : 'paga na entrega';
}
