// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { MessageCircle, Share2 } from '@/icones';
import { Button } from '@/components/ui/button';
import PartilharRedes from '@/components/casa/PartilharRedes';
import { ligacaoDoLivro, partilhaWhatsApp } from '@/lib/biblioteca';

/** Enviar o livro pelo WhatsApp, com a ligação da livraria. */
export function BotaoWhatsApp({ livro, children = 'WhatsApp', ...botao }) {
  return (
    <Button asChild variant="outline" className="border-editorial-filete bg-editorial-papel" {...botao}>
      <a href={partilhaWhatsApp(livro)} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4 text-emerald-700" aria-hidden="true" /> {children}</a>
    </Button>
  );
}

/** Partilhar nas redes, copiar a ligação ou abrir a folha do telemóvel. */
export default function PartilharLivro({ livro, variant = 'outline', className = 'border-editorial-filete bg-editorial-papel' }) {
  return (
    <PartilharRedes titulo={livro.title} texto={livro.author ? `${livro.title}, de ${livro.author}` : livro.title} url={ligacaoDoLivro(livro)} align="start">
      <Button type="button" variant={variant} className={className}><Share2 className="h-4 w-4" aria-hidden="true" /> Partilhar</Button>
    </PartilharRedes>
  );
}
