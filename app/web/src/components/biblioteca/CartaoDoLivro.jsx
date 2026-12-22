// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { Link } from 'react-router-dom';
import { Heart, MessageCircle } from '@/icones';
import CapaTipografica from '@/components/biblioteca/CapaTipografica';
import { MediaDeEstrelas } from '@/components/biblioteca/Estrelas';
import { caminhoDoLivro, etiquetaDaLingua } from '@/lib/biblioteca';

/** Um livro na grelha: a capa, o título, o autor e, quando há, a avaliação, os gostos e a conversa. */
export default function CartaoDoLivro({ livro, conversas = 0 }) {
  const lingua = etiquetaDaLingua(livro);
  const notas = [livro.kind === 'estudo' ? 'Estudo' : '', lingua, livro.year || ''].filter(Boolean).join(' · ');
  return (
    <li className="min-w-0">
      <Link to={caminhoDoLivro(livro)} className="group block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-editorial-petroleo">
        <CapaTipografica livro={livro} className="w-full transition-transform duration-300 group-hover:-translate-y-1 motion-reduce:transition-none" />
        <span className="mt-2.5 line-clamp-2 block text-sm font-semibold leading-snug text-editorial-tinta group-hover:text-editorial-petroleo">{livro.title}</span>
        {livro.author && <span className="mt-0.5 line-clamp-1 block text-xs text-editorial-tinta-suave">{livro.author}</span>}
        <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-editorial-tinta-suave">
          {notas && <span>{notas}</span>}
          <MediaDeEstrelas media={livro.rating} contagem={livro.rating_count} />
          {livro.likes_count > 0 && <span className="inline-flex items-center gap-1 tabular-nums"><Heart className="h-3.5 w-3.5" aria-hidden="true" />{livro.likes_count}<span className="sr-only"> gostos</span></span>}
          {conversas > 0 && <span className="inline-flex items-center gap-1 tabular-nums"><MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />{conversas}<span className="sr-only"> comentários</span></span>}
        </span>
      </Link>
    </li>
  );
}
