// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useId } from 'react';
import { cn } from '@/lib/utils';

/** O logótipo do KanGest, o mesmo desenho do programa (app/kangest-sistema/src/components/Logo.tsx). */
export default function LogoKanGest({ className }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="100 100 824 824" className={cn('shrink-0', className)} role="img" aria-label="KanGest">
      <defs>
        <linearGradient id={`f${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1c8c80" />
          <stop offset="1" stopColor="#0b433e" />
        </linearGradient>
      </defs>
      <rect x="100" y="100" width="824" height="824" rx="188" fill={`url(#f${id})`} />
      <g fill="none" strokeLinecap="round" strokeWidth="112" transform="translate(-6 0)">
        <line x1="374" y1="318" x2="374" y2="706" stroke="#f7f4ee" />
        <line x1="500" y1="473" x2="668" y2="706" stroke="#f0a531" />
        <line x1="382" y1="590" x2="662" y2="318" stroke="#f7f4ee" />
      </g>
    </svg>
  );
}
