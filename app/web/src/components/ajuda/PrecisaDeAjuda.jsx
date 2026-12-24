// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, HelpCircle, MessageCircle, PackageSearch, Sparkles } from '@/icones';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { isFloatingHidden } from '@/lib/floatingButtons';
import { cn } from '@/lib/utils';

/**
 * «Não encontrou?»: os três caminhos para resolver, nas páginas de ajuda. O assistente abre-se na própria página
 * (`?ajuda=1`) e só aparece quando está ligado e à vista nela. O caminho da própria página não se repete.
 */
export default function PrecisaDeAjuda({ pathname, titulo = 'Não encontrou?', className }) {
  const { settings } = useSiteSettings();
  const comAssistente = settings.chat_enabled !== false && !isFloatingHidden('chat', pathname, settings);
  const caminhos = [
    comAssistente && { para: `${pathname}?ajuda=1`, icone: Sparkles, nome: 'Perguntar ao assistente', texto: 'Resposta na hora' },
    { para: '/track', icone: PackageSearch, nome: 'Rastrear encomenda', texto: 'Com o número e o contacto' },
    { para: '/faq', icone: HelpCircle, nome: 'Perguntas frequentes', texto: 'Entrega, pagamento e devoluções' },
    { para: '/contact', icone: MessageCircle, nome: 'Falar connosco', texto: 'Mensagem, telefone e lojas' },
  ].filter((c) => c && c.para !== pathname);
  return (
    <nav aria-label={titulo} className={cn('rounded-xl border border-border bg-card', className)}>
      <p className="px-4 pt-3.5 text-sm font-semibold text-foreground">{titulo}</p>
      <ul className="mt-1.5 divide-y divide-border">
        {caminhos.map(({ para, icone: Icone, nome, texto }) => (
          <li key={para}>
            <Link to={para} className="group flex items-center gap-3 px-4 py-3 last:rounded-b-xl hover:bg-muted">
              <Icone className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-foreground">{nome}</span>
                <span className="block text-xs text-muted-foreground">{texto}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
