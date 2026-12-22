// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState } from 'react';
import { Copy, MessageCircle, Share2 } from '@/icones';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ligacaoDoLivro, partilhaWhatsApp } from '@/lib/biblioteca';
import { canNativeShare, copyText, nativeShare } from '@/lib/nativeShare';

/** Enviar o livro pelo WhatsApp, com a ligação da livraria. */
export function BotaoWhatsApp({ livro, children = 'WhatsApp', ...botao }) {
  return (
    <Button asChild variant="outline" className="border-editorial-filete bg-editorial-papel" {...botao}>
      <a href={partilhaWhatsApp(livro)} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4 text-emerald-700" aria-hidden="true" /> {children}</a>
    </Button>
  );
}

/** Outras formas: a folha do telemóvel, ou copiar a ligação. */
export default function PartilharLivro({ livro, variant = 'outline', className = 'border-editorial-filete bg-editorial-papel' }) {
  const [copiado, setCopiado] = useState(false);
  const url = ligacaoDoLivro(livro);
  if (canNativeShare()) {
    return (
      <Button type="button" variant={variant} className={className} onClick={() => nativeShare({ title: livro.title, text: livro.author ? `${livro.title}, de ${livro.author}` : livro.title, url })}>
        <Share2 className="h-4 w-4" aria-hidden="true" /> Partilhar
      </Button>
    );
  }
  const copiar = async () => {
    if (!(await copyText(url))) return;
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant={variant} className={className}><Share2 className="h-4 w-4" aria-hidden="true" /> {copiado ? 'Ligação copiada' : 'Partilhar'}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem asChild>
          <a href={partilhaWhatsApp(livro)} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-2 h-4 w-4" aria-hidden="true" /> WhatsApp</a>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={copiar}><Copy className="mr-2 h-4 w-4" aria-hidden="true" /> Copiar a ligação</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
