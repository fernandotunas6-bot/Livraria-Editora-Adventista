// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { forwardRef } from 'react';

const TEM_FUNDO = /(^|\s)fill-(?!none|transparent)/;
// A partir de 24 px o ícone já é ilustração (um ecrã vazio, um cartão): mostra a sombra.
const GRANDE = /(^|\s)(h|size)-([6-9]|[1-9]\d)(\s|$)/;

/**
 * Faz um ícone: o traço, a sombra (que só aparece no que está aberto ou escolhido e nos ícones grandes; ver `.icone-sombra`
 * em src/index.css) e, em alguns, o desenho cheio, usado quando se pede com `fill-…` (a estrela dada, o coração marcado).
 * É decorativo por omissão: quem o quer lido dá-lhe `aria-label`.
 */
export function icone(nome, linha, sombra = '', cheio = '') {
  const Icone = forwardRef(function Icone({ size = 24, className = '', fill, strokeWidth: _grossura, ...resto }, ref) {
    const pintado = fill ? fill !== 'none' : TEM_FUNDO.test(className);
    const lido = resto['aria-label'] || resto['aria-labelledby'] || resto.role;
    return (
      <svg
        ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width={size} height={size} fill="currentColor"
        aria-hidden={lido ? undefined : true} data-icone={nome} className={className || undefined} {...resto}
      >
        {sombra && !pintado && <path className="icone-sombra" d={sombra} data-visivel={GRANDE.test(className) || undefined} />}
        <path d={pintado && cheio ? cheio : linha} stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
      </svg>
    );
  });
  Icone.displayName = nome;
  return Icone;
}
