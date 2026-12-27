// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Regras do checkout que não dependem da base de dados. Testes em checkoutRules.test.ts.

/**
 * Valor numérico das definições. Vazio ou inválido usa o valor por omissão; 0 é um valor válido.
 * Com `Number(x) || 1500`, pôr os portes a 0 (grátis) no painel cobrava 1500.
 */
export function settingNumber(value: unknown, fallback: number): number {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** Canais de venda que o site pode declarar. Outro valor conta como compra online. */
export const SALE_CHANNELS: readonly string[] = ["web_purchase", "whatsapp"];

export function saleChannelFrom(value: unknown): string {
  const channel = String(value ?? "").trim();
  return SALE_CHANNELS.includes(channel) ? channel : "web_purchase";
}

/** Pago antes do envio (transferência, Multicaixa Express): a referência pode vir depois da encomenda. */
export const isPaidUpfront = (type: unknown) => type === "p2p" || type === "transfer";

/** Os envios que o checkout aceita; 'digital' é a encomenda só de edições digitais (sem envio). */
export const SHIPPING_METHODS: readonly string[] = ["delivery", "express", "pickup", "digital"];

/**
 * O método de pagamento serve para este envio?
 *
 * - Com lista ("Disponível para" em Pagamentos), só os envios indicados.
 * - Sem lista, serve para as entregas e o levantamento. Para a edição digital (sem envio), só os
 *   que se pagam antes — transferência, Multicaixa Express — ou pelo gateway: "pagar na entrega"
 *   não tem entrega, e o livro só abre com o pagamento confirmado. Pagar no balcão por um livro
 *   digital é possível, mas só com 'digital' marcado nesse método.
 */
export function paymentAllowedForShipping(
  method: { shipping_methods?: unknown; type?: unknown; gateway_provider?: unknown } | null | undefined,
  shipping: string,
): boolean {
  const list = Array.isArray(method?.shipping_methods)
    ? (method!.shipping_methods as unknown[]).filter((s): s is string => typeof s === "string")
    : [];
  if (list.length) return list.includes(shipping);
  if (shipping === "digital") return isPaidUpfront(method?.type) || !!String(method?.gateway_provider ?? "").trim();
  return true;
}

/** O método com que se paga um livro que tem o seu próprio link (stock_books.pagamento_link). */
export const PAGAMENTO_PROPRIO = { code: "multicaixa", name: "Multicaixa Express", type: "p2p" } as const;

/** Um link de pagamento que se pode dar ao cliente: só https, sem espaços (como a restrição da base de dados). */
export const linkDePagamentoValido = (link: unknown) => /^https:\/\/\S+$/.test(String(link ?? "").trim());

/**
 * O carrinho paga-se pelo link próprio de um livro (stock_books.pagamento_link, migração
 * 20261227120000_livro_pago_por_link_proprio)? Começou como teste, com o Hinário Umbundu.
 *
 * - Nenhum livro com link: null — paga-se como sempre.
 * - Só livros com o mesmo link: esse link, pago por Multicaixa Express, e a venda não vai para o
 *   KanGest.
 * - Misturado com outros livros (ou com outro link): erro. O link é um pagamento à parte, com o
 *   valor dele: junto com outros livros, o cliente pagava uns e não os outros.
 *
 * O carrinho do site (lib/paymentMethods.js) segue as mesmas regras.
 */
export function pagamentoProprio(
  bookIds: string[],
  books: { id: string; title?: string | null; pagamento_link?: string | null }[],
): null | { link: string; titulos: string[] } | { erro: string } {
  const porId = new Map(books.map((b) => [b.id, b]));
  const doCarrinho = [...new Set(bookIds)].map((id) => porId.get(id)).filter((b) => !!b) as typeof books;
  const comLink = doCarrinho.filter((b) => linkDePagamentoValido(b.pagamento_link));
  if (!comLink.length) return null;
  const titulos = [...new Set(comLink.map((b) => String(b.title || "Este livro")))];
  const links = new Set(comLink.map((b) => String(b.pagamento_link).trim()));
  if (comLink.length !== doCarrinho.length || links.size > 1) {
    return { erro: `${titulos.join(", ")} paga-se à parte, pelo Multicaixa Express: faça uma encomenda só com ${titulos.length > 1 ? "eles" : "ele"}.` };
  }
  return { link: [...links][0], titulos };
}

/** Como o cliente lê o envio, nas mensagens do checkout. */
export function shippingPhrase(shipping: string): string {
  if (shipping === "pickup") return "levantamento na loja";
  if (shipping === "digital") return "a edição digital";
  if (shipping === "express") return "entrega expressa";
  return "entrega ao domicílio";
}

/** Assinatura desenhada no site: imagem PNG em data URL, até `maxLength` caracteres. */
export function isPngSignature(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.startsWith("data:image/png;base64,") && value.length <= maxLength;
}

/** Referência de pagamento escrita pelo cliente: uma linha, até 120 caracteres. */
export function cleanPaymentReference(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
}

type OrderLike = {
  id?: string; status?: string; delivery_status?: string; payment_status?: string;
  payment_reference?: string; payment_method_code?: string; created?: string; updated?: string;
  amount_paid?: number | string; acknowledged_at?: string | null; shipping_method?: string;
};

/**
 * Encomendas a cancelar por falta de pagamento: pagas antes do envio (o método está em
 * `upfrontCodes`), sem nada pago, ainda não preparadas, e paradas há mais de `days` dias. `days`
 * 0 (o valor por omissão) desliga a regra: nada é cancelado.
 *
 * - Pendente e sem referência: conta desde a encomenda.
 * - Pagamento rejeitado pela equipa (`failed`) e nenhum outro indicado: conta desde a rejeição
 *   (`updated`), para o cliente ter o mesmo prazo para indicar a referência certa.
 * - Quem tem uma referência por verificar, ou já pagou uma parte, fica de fora: espera pela
 *   equipa, não pelo relógio.
 */
export function unpaidOrdersToCancel<T extends OrderLike>(orders: T[], upfrontCodes: Set<string>, days: number, now = Date.now()): T[] {
  if (!(days > 0)) return [];
  const limit = now - days * 24 * 3600_000;
  return orders.filter((o) => {
    const status = o.payment_status || "pending";
    const since = new Date(String((status === "failed" ? o.updated || o.created : o.created) || "")).getTime();
    return o.status !== "cancelled"
      && ["received", "confirmed"].includes(o.delivery_status || "received")
      && (status === "pending" || status === "failed")
      && !(Number(o.amount_paid) > 0)
      && !String(o.payment_reference || "").trim()
      && upfrontCodes.has(String(o.payment_method_code || ""))
      && Number.isFinite(since) && since < limit;
  });
}

/**
 * Encomendas de pagamento no fim (na entrega ou no balcão: o método não está em `upfrontCodes`) que
 * ninguém da equipa confirmou (`acknowledged_at` vazio), ainda por preparar, sem nada pago, e com mais
 * de `days` dias. Reservam stock sem que ninguém as trate (análise crítica de 2026-11-20). `days` 0
 * (o valor por omissão) desliga a regra.
 */
export function unconfirmedOrdersToCancel<T extends OrderLike>(orders: T[], upfrontCodes: Set<string>, days: number, now = Date.now()): T[] {
  if (!(days > 0)) return [];
  const limit = now - days * 24 * 3600_000;
  return orders.filter((o) => {
    const since = new Date(String(o.created || "")).getTime();
    return (o.status || "pending") === "pending"
      && (o.delivery_status || "received") === "received"
      && !o.acknowledged_at
      && ["pending", "failed"].includes(o.payment_status || "pending")
      && !(Number(o.amount_paid) > 0)
      && !upfrontCodes.has(String(o.payment_method_code || ""))
      && (o.shipping_method || "") !== "digital"
      && Number.isFinite(since) && since < limit;
  });
}

/**
 * Caminho para onde o site volta depois do checkout. Só o caminho, nunca outro domínio: o
 * valor vem do browser e volta no `url` da resposta.
 *
 * O `pathname` de um URL pode começar por `//` — `https://x.ao//evil.com` dá `//evil.com` —, e
 * um caminho assim é um URL relativo ao protocolo, que o browser abre noutro domínio. As barras
 * do início colapsam numa só, como o `safeInternalPath` faz no site (`lib/authSession.js`).
 */
export function successPath(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "/success";
  try {
    const u = new URL(value.trim(), "https://loja.invalid");
    const path = (u.pathname + u.search).replace(/^[/\\]+/, "/");
    return path.slice(0, 200) || "/success";
  } catch {
    return "/success";
  }
}
