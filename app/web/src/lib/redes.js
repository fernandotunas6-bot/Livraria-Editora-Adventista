// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os endereços das redes sociais, num só sítio: partilhar no WhatsApp e no Facebook, e falar com a página no Messenger.
// Os botões «Gosto» e «Comentar» do Facebook para sites acabaram a 10 de Fevereiro de 2026 (docs/REDES-SOCIAIS.md): o que se
// usa é a partilha, a publicação da página da livraria e os comentários que de lá chegam.

export const noWhatsApp = (texto, url) => `https://wa.me/?text=${encodeURIComponent([texto, url].filter(Boolean).join('\n'))}`;
export const noFacebook = (url) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;

const DO_FACEBOOK = /^https:\/\/(?:[a-z-]+\.)?facebook\.com\//i;

/** Um endereço do Facebook, ou '': o que se põe numa ligação confere-se sempre. */
export const enderecoDoFacebook = (v) => (DO_FACEBOOK.test(String(v || '')) ? String(v) : '');

/** A conversa no Messenger com a página que está nas Configurações, ou '' se o endereço não for de uma página. */
export function messengerDaPagina(facebook) {
  const v = String(facebook || '').trim();
  if (!DO_FACEBOOK.test(v)) return '';
  const u = new URL(v);
  const partes = u.pathname.split('/').filter(Boolean);
  const numero = u.searchParams.get('id') || '';
  if (partes[0] === 'profile.php') return /^\d+$/.test(numero) ? `https://m.me/${numero}` : '';
  if (partes[0] === 'pages' || partes[0] === 'p') { const n = /(\d{6,})$/.exec(partes[partes.length - 1] || ''); return n ? `https://m.me/${n[1]}` : ''; }
  return partes.length === 1 && /^[\w.]{3,}$/.test(partes[0]) ? `https://m.me/${partes[0]}` : '';
}
