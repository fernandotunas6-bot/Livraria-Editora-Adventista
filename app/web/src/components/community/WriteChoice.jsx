// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { ChevronRight, Feather, MessagesSquare } from '@/icones';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export const WRITE_CHOICE_TITLE = 'O que quer fazer?';
export const WRITE_CHOICE_TEXT = 'Conversar com outros leitores ou publicar para todos lerem.';

function Option({ icon: Icon, title, text, onClick, tone }) {
  return (
    <button
      type="button" onClick={onClick}
      className="flex min-h-19 w-full items-center gap-3.5 rounded-2xl border border-editorial-filete bg-editorial-papel p-3.5 text-left transition-colors hover:bg-editorial-tela focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-editorial-petroleo active:bg-editorial-tela"
    >
      <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-full ${tone}`}><Icon className="h-6 w-6" aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-editorial-tinta">{title}</span>
        <span className="mt-0.5 block text-sm leading-snug text-editorial-tinta-suave">{text}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-editorial-tinta-suave" aria-hidden="true" />
    </button>
  );
}

/**
 * O que o botão «Escrever» da comunidade oferece: conversar (a sala dos leitores e as mensagens privadas) ou escrever uma
 * publicação. No telemóvel aparece na folha de baixo (`ComposerSheet`); no computador, numa janela (`WriteChoiceDialog`).
 * `mayPublish` falso (conta nova): a segunda opção diz quem pode publicar, e o toque leva à explicação.
 */
export function WriteOptions({ onChat, onPost, mayPublish = true }) {
  return (
    <div className="space-y-2.5">
      <Option
        icon={MessagesSquare} title="Conversar" onClick={onChat} tone="bg-editorial-petroleo text-white"
        text="Com todos os leitores, em privado com um leitor, ou com a livraria."
      />
      <Option
        icon={Feather} title="Escrever uma publicação" onClick={onPost} tone="bg-editorial-marinho text-[#e2c27d]"
        text={mayPublish ? 'Uma ideia, uma pergunta, uma citação ou um livro que recomenda.' : 'Para os Leitores da comunidade. Veja como entrar.'}
      />
    </div>
  );
}

/** A mesma escolha, numa janela pequena (no computador). */
export default function WriteChoiceDialog({ open, onOpenChange, ...options }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-editorial-papel sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl text-editorial-tinta">{WRITE_CHOICE_TITLE}</DialogTitle>
          <DialogDescription>{WRITE_CHOICE_TEXT}</DialogDescription>
        </DialogHeader>
        <WriteOptions {...options} />
      </DialogContent>
    </Dialog>
  );
}
