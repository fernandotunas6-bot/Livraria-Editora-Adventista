// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/*
 * As esperas que a pessoa vê e que não passam pelo react-query: um ecrã a abrir (lib/carregavel.ts) ou um pedido que
 * um ecrã marca à mão. A barra fina do topo (components/Carregamentos.tsx) soma-as às do react-query (SPEC-COMPONENTES
 * §7c, pedido do dono de 28/11: «carregamentos internos e pequenos»).
 */
let emCurso = 0;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

/** Marca uma espera visível. Devolve a função que a termina, que só conta uma vez (serve de limpeza de um `useEffect`). */
export function marcarActividade(): () => void {
  emCurso += 1;
  avisar();
  let terminada = false;
  return () => {
    if (terminada) return;
    terminada = true;
    emCurso = Math.max(0, emCurso - 1);
    avisar();
  };
}

/** Quantas esperas marcadas estão em curso. */
export function useActividadeMarcada(): number {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => {
        ouvintes.delete(f);
      };
    },
    () => emCurso,
    () => 0,
  );
}

/**
 * `activo` só passa a visível depois de `atraso` ms seguidos, e, uma vez visível, fica pelo menos `minimo` ms: o que é
 * rápido não pisca, e o que acaba logo a seguir não desaparece num relâmpago.
 */
export function useAtrasado(activo: boolean, atraso = 250, minimo = 350): boolean {
  const [visivel, setVisivel] = useState(false);
  const desde = useRef(0);
  useEffect(() => {
    if (activo && !visivel) {
      const t = setTimeout(() => {
        desde.current = Date.now();
        setVisivel(true);
      }, atraso);
      return () => clearTimeout(t);
    }
    if (!activo && visivel) {
      const t = setTimeout(() => setVisivel(false), Math.max(0, minimo - (Date.now() - desde.current)));
      return () => clearTimeout(t);
    }
    return undefined;
  }, [activo, visivel, atraso, minimo]);
  return visivel;
}
