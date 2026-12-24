// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { useEffect, useState } from 'react';
import { estadoDaLoja } from '@/lib/horarioDaLoja';
import { cn } from '@/lib/utils';

/** «Aberta agora · fecha às 17h30», pelo horário da ficha da loja. Sem um horário que se perceba, não ocupa nada. */
export default function EstadoDaLoja({ horario, className }) {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  const estado = estadoDaLoja(horario, agora);
  if (!estado) return null;
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-x-1.5 text-xs', className)} data-loja-aberta={estado.aberta ? 'sim' : 'nao'}>
      <span className={cn('size-2 shrink-0 rounded-full', estado.aberta ? 'bg-emerald-500' : 'bg-muted-foreground/50')} aria-hidden="true" />
      <span className={cn('font-semibold', estado.aberta ? 'text-emerald-700 dark:text-emerald-300' : 'text-foreground')}>{estado.texto}</span>
      {estado.nota && <span className="text-muted-foreground">· {estado.nota}</span>}
    </span>
  );
}
