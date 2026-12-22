// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useId, useState } from 'react';
import { Star } from '@/icones';

/** «4,5» com uma estrela, para os cartões. Sem avaliações não mostra nada. */
export function MediaDeEstrelas({ media, contagem, className = '' }) {
  if (!Number(contagem)) return null;
  const valor = Number(media).toFixed(1).replace('.', ',');
  return (
    <span className={`inline-flex items-center gap-1 tabular-nums ${className}`}>
      <Star className="h-3.5 w-3.5 fill-current text-editorial-ouro" aria-hidden="true" />
      <span aria-label={`${valor} de 5, ${contagem} ${Number(contagem) === 1 ? 'avaliação' : 'avaliações'}`}>{valor}</span>
      <span className="text-editorial-tinta-suave" aria-hidden="true">({contagem})</span>
    </span>
  );
}

/** Dar de 1 a 5 estrelas; tocar outra vez na mesma tira a avaliação. */
export function DarEstrelas({ valor = 0, onChange, disabled = false }) {
  const nome = useId();
  const [sobre, setSobre] = useState(0);
  const mostrar = sobre || valor;
  return (
    <fieldset className="flex items-center" onMouseLeave={() => setSobre(0)} disabled={disabled}>
      <legend className="sr-only">A sua avaliação</legend>
      {[1, 2, 3, 4, 5].map((n) => (
        <label key={n} className="grid h-11 w-9 cursor-pointer place-items-center rounded-lg focus-within:ring-2 focus-within:ring-editorial-petroleo" onMouseEnter={() => setSobre(n)}>
          <input
            type="radio" name={nome} value={n} checked={valor === n} className="sr-only"
            onChange={() => onChange(n)} onClick={() => { if (valor === n) onChange(0); }}
          />
          <Star className={`h-6 w-6 transition-colors ${n <= mostrar ? 'fill-current text-editorial-ouro' : 'text-editorial-tinta-suave/50'}`} aria-hidden="true" />
          <span className="sr-only">{n} {n === 1 ? 'estrela' : 'estrelas'}</span>
        </label>
      ))}
    </fieldset>
  );
}
