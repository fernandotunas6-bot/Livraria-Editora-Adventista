// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState } from 'react';
import { Check, Copy, Facebook, MessageCircle, Share2 } from '@/icones';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { canNativeShare, copyText, nativeShare } from '@/lib/nativeShare';
import { noFacebook, noWhatsApp } from '@/lib/redes';

/** As duas redes à vista, com o nome escrito: em cartões e depois de comprar. */
export function BotoesDasRedes({ texto, url, size = 'sm', className = '' }) {
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      <Button asChild size={size} variant="outline"><a href={noWhatsApp(texto, url)} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4 text-emerald-700" aria-hidden="true" /> WhatsApp</a></Button>
      <Button asChild size={size} variant="outline"><a href={noFacebook(url)} target="_blank" rel="noopener noreferrer"><Facebook className="h-4 w-4 text-primary" aria-hidden="true" /> Facebook</a></Button>
    </div>
  );
}

/**
 * Partilhar em qualquer sítio: WhatsApp, Facebook, copiar a ligação e, onde houver, a folha do telemóvel com as outras
 * aplicações. `children` é o botão que abre o menu.
 */
export default function PartilharRedes({ titulo, texto, url, children, align = 'end' }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = async (e) => {
    e.preventDefault();
    if (!(await copyText(url))) return;
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="min-w-52">
        <DropdownMenuItem asChild className="min-h-11 sm:min-h-9"><a href={noWhatsApp(texto, url)} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-2 h-4 w-4" aria-hidden="true" /> WhatsApp</a></DropdownMenuItem>
        <DropdownMenuItem asChild className="min-h-11 sm:min-h-9"><a href={noFacebook(url)} target="_blank" rel="noopener noreferrer"><Facebook className="mr-2 h-4 w-4" aria-hidden="true" /> Facebook</a></DropdownMenuItem>
        <DropdownMenuItem onSelect={copiar} className="min-h-11 sm:min-h-9">
          {copiado ? <Check className="mr-2 h-4 w-4 text-emerald-700" aria-hidden="true" /> : <Copy className="mr-2 h-4 w-4" aria-hidden="true" />} {copiado ? 'Ligação copiada' : 'Copiar a ligação'}
        </DropdownMenuItem>
        {canNativeShare() && (
          <DropdownMenuItem onSelect={() => nativeShare({ title: titulo, text: texto, url })} className="min-h-11 sm:min-h-9"><Share2 className="mr-2 h-4 w-4" aria-hidden="true" /> Outra aplicação</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
