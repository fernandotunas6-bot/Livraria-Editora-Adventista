// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Partilha dos livros da Biblioteca (/biblioteca/:chave): o que o WhatsApp mostra quando alguém envia um livro. Funções
// puras, usadas pela Pages Function (functions/biblioteca/[chave].js); testadas em partilha-biblioteca.test.mjs.

import { plainSummary } from './seo-paginas.mjs';
import { shareImage } from './partilha-comunidade.mjs';

/** A chave de um livro: o endereço curto (slug) ou o id. */
export const isBookKey = (value) => /^[a-z0-9][a-z0-9-]{1,119}$/.test(String(value || ''));

/** As etiquetas de um livro (a linha de `downloads_list`). */
export function bookShareMeta(book, origin) {
  const base = String(origin).replace(/\/$/, '');
  const titulo = String(book.title || '').trim();
  const autor = String(book.author || '').trim();
  return {
    title: autor ? `${titulo}, de ${autor}` : titulo,
    description: plainSummary(book.description, 180) || 'Leia grátis na Biblioteca da Livraria Adventista: abre no telemóvel, com planos de leitura e notas.',
    image: shareImage(book.cover, base),
    imageAlt: `Capa de ${titulo}`,
    url: `${base}/biblioteca/${encodeURIComponent(book.slug || book.id)}`,
    type: 'book',
  };
}
