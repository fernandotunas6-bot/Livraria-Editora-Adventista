// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { useMensagensPorLer } from '@/hooks/useMensagensPorLer';
import { cn } from '@/lib/utils';

/**
 * O número das mensagens por ler, ao lado de «Mensagens» nos menus da conta. Pergunta quando aparece: os menus só o montam
 * abertos, e carregam-no à parte (as fontes das conversas não vão com o cabeçalho).
 */
export default function UnreadCount({ className }) {
  const n = useMensagensPorLer();
  if (!n) return null;
  return (
    <span className={cn('ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-bold tabular-nums text-primary-foreground', className)} data-mensagens-por-ler={n}>
      {n > 99 ? '99+' : n}<span className="sr-only"> por ler</span>
    </span>
  );
}
