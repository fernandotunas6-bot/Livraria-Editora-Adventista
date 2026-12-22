// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { createContext, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { RefreshCw } from '@/icones';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const LUGAR = 'painel-ferramentas';

/** O lugar, na barra do topo do painel, dos botões que pertencem a outra parte do ecrã (AdminTopBar.jsx). */
export const LugarDasFerramentas = () => <span id={LUGAR} className="contents" />;

/**
 * Um botão da página (expandir a secção, activar o som dos alertas) posto na barra do topo, só com o ícone. Antes cada um
 * ocupava uma linha inteira por cima do conteúdo, em todas as secções. Sem a barra (numa página solta), fica onde está.
 */
export default function FerramentaDoTopo({ icon: Icone, label, title, onClick, className }) {
  const [lugar, setLugar] = useState(null);
  useEffect(() => { setLugar(document.getElementById(LUGAR)); }, []);
  const botao = (
    <Button type="button" variant="ghost" size="icon" className={cn('h-9 w-9 shrink-0 text-muted-foreground', className)} onClick={onClick} aria-label={label} title={title || label}>
      <Icone className="h-4 w-4" aria-hidden="true" />
    </Button>
  );
  return lugar ? createPortal(botao, lugar) : botao;
}

/** Onde ficam os botões da secção aberta: no cabeçalho dela ou, com a secção expandida, na barra do «Voltar» (SeccaoExpansivel.jsx). */
export const ContextoDasAccoes = createContext(null);

/**
 * Os botões da secção («Novo slide», «Actualizar»), ao lado do título e não numa linha só para eles por cima da lista.
 * Fora do painel (a mesma peça na conta do cliente, um teste) aparecem no sítio, à direita.
 */
export function AccoesDaSeccao({ children }) {
  const lugar = useContext(ContextoDasAccoes);
  return lugar ? createPortal(children, lugar) : <div className="flex flex-wrap items-center justify-end gap-2">{children}</div>;
}

/** «Actualizar» da secção: só o ícone, a rodar enquanto lê. */
export function BotaoActualizar({ onClick, loading = false, title = 'Actualizar' }) {
  return (
    <Button type="button" variant="outline" size="icon" className="h-9 w-9 shrink-0" onClick={onClick} disabled={loading} aria-label={title} title={title}>
      <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} aria-hidden="true" />
    </Button>
  );
}
