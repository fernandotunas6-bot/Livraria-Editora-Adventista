// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { X } from '@/icones';
import { Button } from '@/components/ui/button';
import { productType } from '@/lib/productTypes';

const kz = (v) => Number(v || 0).toLocaleString('pt-AO');

/** O que está a filtrar a lista, uma entrada por filtro, cada uma com a maneira de a retirar. */
export function filtrosActivos(filtros, { updateFilter, updateOptionFilter, disponiveis = {}, coleccoes = [], fixa = null }) {
  const fixo = (c) => !!fixa && c.toLowerCase() === fixa.toLowerCase();
  const lista = [];
  const junta = (chave, nome, tirar) => lista.push({ chave, nome, tirar });
  if (filtros.search) junta('search', `«${filtros.search}»`, () => updateFilter('search', ''));
  filtros.categories.filter((c) => !fixo(c)).forEach((c) => junta(`g-${c}`, c, () => updateFilter('categories', filtros.categories.filter((x) => x !== c))));
  if (filtros.author) junta('author', filtros.author, () => updateFilter('author', ''));
  const coleccao = coleccoes.find((c) => c.id === filtros.collection);
  if (coleccao) junta('collection', coleccao.title, () => updateFilter('collection', ''));
  if (filtros.productType) junta('tipo', productType(filtros.productType).plural, () => updateFilter('productType', ''));
  if (filtros.publisher) junta('publisher', filtros.publisher, () => updateFilter('publisher', ''));
  if (filtros.language) junta('language', filtros.language, () => updateFilter('language', ''));
  if (filtros.isbn) junta('isbn', `ISBN ${filtros.isbn}`, () => updateFilter('isbn', ''));
  if (filtros.yearFrom || filtros.yearTo) {
    junta('ano', filtros.yearFrom && filtros.yearTo ? `${filtros.yearFrom} a ${filtros.yearTo}` : filtros.yearFrom ? `Desde ${filtros.yearFrom}` : `Até ${filtros.yearTo}`,
      () => { updateFilter('yearFrom', ''); updateFilter('yearTo', ''); });
  }
  const min = filtros.minPrice > (disponiveis.minPrice || 0);
  const max = filtros.maxPrice !== Infinity && filtros.maxPrice < (disponiveis.maxPrice || 0);
  if (min || max) {
    junta('preco', min && max ? `${kz(filtros.minPrice)} a ${kz(filtros.maxPrice)} Kz` : min ? `Desde ${kz(filtros.minPrice)} Kz` : `Até ${kz(filtros.maxPrice)} Kz`,
      () => { updateFilter('minPrice', 0); updateFilter('maxPrice', Infinity); });
  }
  if (filtros.inStockOnly) junta('stock', 'Com stock', () => updateFilter('inStockOnly', false));
  if (filtros.promocao) junta('promocao', 'Em promoção', () => updateFilter('promocao', false));
  if (filtros.featuredOnly) junta('destaque', 'Destaques', () => updateFilter('featuredOnly', false));
  Object.entries(filtros.options || {}).filter(([nome]) => disponiveis.options && nome in disponiveis.options)
    .forEach(([nome, valores]) => valores.forEach((v) => junta(`o-${nome}-${v}`, v, () => updateOptionFilter(nome, valores.filter((x) => x !== v)))));
  return lista;
}

/** A fila dos filtros escolhidos: cada um sai com um toque. O que se escreveu não vem aqui: está no campo, com o seu ×. */
export default function FiltrosActivos({ lista: todos, onLimpar, className = '' }) {
  const lista = todos.filter((f) => f.chave !== 'search');
  if (!lista.length) return null;
  return (
    <ul className={`flex flex-wrap items-center gap-2 ${className}`} aria-label="Filtros escolhidos">
      {lista.map((f) => (
        <li key={f.chave} className="max-w-full">
          <button
            type="button"
            onClick={f.tirar}
            aria-label={`Retirar o filtro ${f.nome}`}
            className="control-press flex h-10 max-w-full items-center gap-1.5 rounded-full bg-primary/10 pl-3.5 pr-2.5 text-sm font-medium text-primary hover:bg-primary/15 sm:h-8"
          >
            <span className="truncate">{f.nome}</span>
            <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </button>
        </li>
      ))}
      {lista.length > 1 && (
        <li><Button variant="ghost" size="sm" onClick={onLimpar} className="h-10 text-sm sm:h-8">Limpar tudo</Button></li>
      )}
    </ul>
  );
}
