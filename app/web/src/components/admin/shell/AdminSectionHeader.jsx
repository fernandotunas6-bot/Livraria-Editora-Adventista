// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { forwardRef } from 'react';

/**
 * Cabeçalho de cada secção, igual em todas: o grupo, o título, o que a secção faz e, à direita,
 * as acções da secção (quando as há). Antes cada separador desenhava o seu, em cinco tamanhos
 * diferentes, e alguns não tinham nenhum.
 *
 * O título recebe o foco ao mudar de secção (sem moldura), para quem navega pelo teclado ou com
 * leitor de ecrã saber logo onde está.
 *
 * Numa vista (Colportagem › Contas), o título é o da vista e por cima fica "Grupo › Secção":
 * com a barra lateral aberta, a linha das vistas não aparece, e é o título que diz onde se está. No computador, o
 * «Grupo › Secção» já está no caminho da barra do topo: aqui só aparece no tablet.
 *
 * No telemóvel fica só o título: a barra do topo e a linha das secções já dizem onde se está, e o caminho e a descrição,
 * lidos uma vez, empurravam o trabalho de todos os dias para baixo.
 * Os botões ficam ao lado do título se couberem; senão, passam para baixo dele.
 */
const AdminSectionHeader = forwardRef(function AdminSectionHeader({ section, view = null, actions }, ref) {
  if (!section) return null;
  const eyebrow = view ? [section.groupLabel, section.label].filter(Boolean).join(' › ') : section.groupLabel;
  const title = view ? view.title || view.label : section.title;
  const description = view?.description || section.description;
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 sm:mb-6 sm:flex-nowrap sm:items-end">
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-1 hidden text-xs text-muted-foreground sm:block md:hidden">{eyebrow}</p>
        )}
        <h1 ref={ref} tabIndex={-1} className="text-xl font-semibold tracking-tight text-foreground focus:outline-hidden sm:text-2xl md:text-[1.75rem]">
          {title}
        </h1>
        {description && <p className="mt-1 hidden max-w-3xl text-sm text-muted-foreground sm:block">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      {/* os botões que a própria secção põe aqui (FerramentasDoTopo.jsx, AccoesDaSeccao) */}
      <div id="painel-accoes" className="flex shrink-0 flex-wrap items-center gap-2 empty:hidden" />
    </div>
  );
});

export default AdminSectionHeader;
