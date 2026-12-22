// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { digitsOnly } from '@/lib/angolaPhone';

/**
 * O contacto com que se encontra uma encomenda, a partir do que a pessoa escreveu: `{ email }`, `{ phone }` ou null. O
 * levantamento na loja não exige email, por isso o telefone da compra serve como ele (supabase/functions/app/orderContact.ts).
 */
export function contactoDaCompra(escrito) {
  const texto = String(escrito || '').trim();
  if (texto.includes('@')) return { email: texto };
  return digitsOnly(texto).length >= 9 ? { phone: texto } : null;
}
