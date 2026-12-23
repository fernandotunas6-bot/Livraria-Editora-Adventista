// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O contacto que identifica uma encomenda sem sessão: o email ou o telefone da compra.
//
// O email é opcional na compra de livros impressos (decisão do dono, 23/12/2026): quem não o deu acompanha a
// encomenda, indica o pagamento e confirma a recepção com o número da encomenda e o telefone.
//
// Ver e escrever não valem o mesmo. Quem entrega tem o número da encomenda e o telefone do cliente, e não pode com isso
// confirmar por ele a recepção nem mudar o ponto de entrega: numa encomenda com email, isso pede o email.
//
// Sem nada de Deno, para os testes correrem no `npm test`.

type Row = Record<string, unknown>;
export type OrderContact = { email: string; phone: string };

/** Os últimos 9 algarismos do telefone (sem o 244 nem o 0 inicial), para comparar números escritos de formas diferentes. */
export const phoneKey = (phone: unknown) => String(phone ?? "").replace(/\D/g, "").slice(-9);

/** O contacto de um pedido, ou null se não traz nenhum que sirva. Com os dois, vale o email. */
export function orderContact(body: Row | null | undefined): OrderContact | null {
  const email = String(body?.email ?? "").trim().toLowerCase().slice(0, 254);
  if (email) return { email, phone: "" };
  const phone = phoneKey(body?.phone);
  return phone.length === 9 ? { email: "", phone } : null;
}

/** O telefone é o desta encomenda? Uma encomenda sem telefone nunca responde a um. */
export const samePhone = (order: Row, phone: string) => phone.length === 9 && phoneKey(order.phone) === phone;

/** Procurada pelo telefone, mas feita com um email: vê-se, e para a mudar pede-se o email. */
export const needsOrderEmail = (order: Row, contact: OrderContact) =>
  !contact.email && !!String(order.customer_email ?? "").trim();
