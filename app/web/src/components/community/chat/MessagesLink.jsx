// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { Link } from 'react-router-dom';
import { MessagesSquare } from '@/icones';
import { Button } from '@/components/ui/button';
import { useMensagensPorLer } from '@/hooks/useMensagensPorLer';
import { chatPath } from '@/lib/readerChat';

/** «Mensagens», no topo da comunidade, com o número das que estão por ler. */
export default function MessagesLink() {
  const n = useMensagensPorLer();
  return (
    <Button asChild variant="outline" className="h-11 rounded-full border-white/35 bg-transparent px-5 font-semibold text-white hover:bg-white/10 hover:text-white">
      <Link to={chatPath()} data-mensagens-por-ler={n}>
        <MessagesSquare className="h-4 w-4" aria-hidden="true" /> Mensagens
        {n > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#e2c27d] px-1.5 text-[11px] font-bold tabular-nums text-editorial-marinho">{n > 99 ? '99+' : n}<span className="sr-only"> por ler</span></span>}
      </Link>
    </Button>
  );
}
