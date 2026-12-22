// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useRef } from 'react';
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import PostComposer from '@/components/community/PostComposer';
import { WRITE_CHOICE_TEXT, WRITE_CHOICE_TITLE, WriteOptions } from '@/components/community/WriteChoice';

/**
 * Escrever no telemóvel: o compositor numa folha que sobe do fundo (como a das categorias),
 * em vez de abrir no meio do feed e empurrar as publicações. O botão "Publicar" fica preso ao
 * fundo da folha, por cima do teclado, e o rascunho fica guardado se a folha fechar.
 *
 * `choice` (`{ onChat, onPost, mayPublish }`): em vez do compositor, a mesma folha pergunta se é para conversar ou para
 * publicar. Escolhida a publicação, quem a abriu tira o `choice` e a folha passa ao compositor, sem fechar e voltar a abrir.
 */
export default function ComposerSheet({ open, onOpenChange, choice: asked = null, descricao = 'Cite uma passagem, faça uma pergunta ou recomende uma leitura.', ...composer }) {
  // Enquanto a folha desce, continua a mostrar o que tinha: o título não muda a meio.
  const last = useRef(asked);
  if (open) last.current = asked;
  const choice = open ? asked : last.current;
  return (
    <Drawer open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <DrawerContent className="flex max-h-[92dvh] flex-col bg-editorial-papel">
        <DrawerHeader className="text-left">
          <DrawerTitle className="text-xl text-editorial-tinta">{choice ? WRITE_CHOICE_TITLE : 'Nova publicação'}</DrawerTitle>
          <DrawerDescription>{choice ? WRITE_CHOICE_TEXT : descricao}</DrawerDescription>
        </DrawerHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4">
          {choice && (
            <div className="pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]"><WriteOptions {...choice} /></div>
          )}
          {open && !choice && (
            <PostComposer
              {...composer}
              stickyActions
              onCancel={() => onOpenChange(false)}
              onSent={() => onOpenChange(false)}
            />
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
