// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O contacto com que o cliente prova que a encomenda é dele, no rastreio: o email da compra ou o telefone.
//
// O levantamento na loja nunca exigiu email, mas o rastreio exigia-o: quem não o deu não conseguia ver a encomenda. O
// telefone serve como o email (é o mesmo que já se aceita em /order/payment-reference), e o que se mostra sai mascarado da
// mesma maneira (trackPrivacy.ts).
//
// Sem nada de Deno, para os testes correrem no `npm test`.

/** Os últimos 9 algarismos do telefone (sem o 244 nem o 0 inicial), para comparar números escritos de formas diferentes. */
export const phoneKey = (phone: unknown): string => {
  const digits = String(phone ?? "").replace(/\D/g, "");
  return digits.length < 9 ? "" : digits.slice(-9);
};

export type OrderContact = { email: string; phone: string };

/**
 * O contacto do pedido. O site manda `email` ou `phone`; um telefone escrito no campo do email (uma página antiga, ainda
 * aberta) também conta. Com email, o telefone não se usa: um dos dois tem de bater certo, e não «um qualquer».
 */
export function orderContact(body: Record<string, unknown> | null | undefined): OrderContact {
  const typed = String(body?.email ?? "").trim().toLowerCase();
  if (typed.includes("@")) return { email: typed, phone: "" };
  return { email: "", phone: phoneKey(body?.phone) || phoneKey(typed) };
}

/** O telefone da encomenda é este? Um número curto ou em falta nunca é igual a outro. */
export const samePhone = (orderPhone: unknown, key: string): boolean => key.length === 9 && phoneKey(orderPhone) === key;
