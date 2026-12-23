// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O contacto da compra, com que se encontra uma encomenda: o email ou o telefone, num campo só. O email é opcional na
// compra, e quem não o deu tem o telefone. O servidor faz a mesma conta em supabase/functions/app/orderContact.ts.

/** O que a pessoa escreveu em «Email ou telefone»: com @ é o email; senão, o telefone. */
export function contactoDaCompra(texto) {
  const t = String(texto ?? '').trim();
  return t.includes('@') ? { email: t, phone: '' } : { email: '', phone: t };
}

/** O que falta ao contacto escrito, para dizer junto do campo; '' quando serve. */
export function faltaNoContacto(texto) {
  const { email, phone } = contactoDaCompra(texto);
  if (email) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? '' : 'Este email parece incompleto.';
  if (!phone) return 'Escreva o email ou o telefone da compra.';
  return phone.replace(/\D/g, '').length >= 9 ? '' : 'Escreva o email ou os 9 algarismos do telefone da compra.';
}
