// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

const FOCAVEIS = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Uma janela feita à mão (as do produto, da colecção, do método de pagamento e do diapositivo), desenhada no fim da
 * página (portal), e não dentro do separador. Um elemento com transform, filtro ou backdrop-filter à volta já não a
 * pode prender nem deslocar (o «fora de contexto» no MacBook: um `position: fixed` dentro dele posiciona-se por ele, e
 * não pelo ecrã). Como as janelas do Radix: o foco entra e fica lá dentro (Tab e Shift+Tab dão a volta), Escape
 * fecha, o foco volta ao botão que a abriu, e a página por trás não desliza.
 *
 * `bloqueada` (a gravar): nem Escape nem um clique fora a fecham. `fecharAoClicarFora`: por omissão, sim. `papel`: falso
 * quando a janela lá dentro já tem role="dialog".
 */
export default function JanelaNoTopo({ onFechar, rotulo, bloqueada = false, fecharAoClicarFora = true, papel = true, className, children }) {
  const fundo = useRef(null);
  const fechar = useRef(onFechar);
  fechar.current = onFechar;
  const presa = useRef(bloqueada);
  presa.current = bloqueada;

  useEffect(() => {
    const antes = document.activeElement;
    const no = fundo.current;
    // o foco entra: no primeiro campo, ou na própria janela
    const primeiro = no?.querySelector('[autofocus]') || no?.querySelector(FOCAVEIS);
    (primeiro || no)?.focus?.({ preventScroll: true });
    // a página por trás não desliza
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const tecla = (e) => {
      if (e.key === 'Escape' && !presa.current) {
        e.stopPropagation();
        fechar.current?.();
        return;
      }
      if (e.key !== 'Tab' || !no) return;
      const lista = [...no.querySelectorAll(FOCAVEIS)].filter((el) => !el.closest('[hidden], [inert], [aria-hidden="true"]'));
      if (!lista.length) { e.preventDefault(); no.focus(); return; }
      const [a, z] = [lista[0], lista.at(-1)];
      if (e.shiftKey && (document.activeElement === a || !no.contains(document.activeElement))) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && (document.activeElement === z || !no.contains(document.activeElement))) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', tecla, true);
    return () => {
      document.removeEventListener('keydown', tecla, true);
      document.body.style.overflow = overflow;
      if (antes && typeof antes.focus === 'function' && document.contains(antes)) antes.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div
      ref={fundo}
      tabIndex={-1}
      role={papel ? 'dialog' : undefined}
      aria-modal={papel ? 'true' : undefined}
      aria-label={papel ? rotulo : undefined}
      data-janela-no-topo=""
      className={cn('fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 outline-hidden safe-overlay', className)}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && fecharAoClicarFora && !presa.current) fechar.current?.();
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
