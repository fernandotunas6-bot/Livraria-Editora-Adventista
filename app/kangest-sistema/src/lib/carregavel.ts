// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { marcarActividade } from "./actividade";

/*
 * Os ecrãs carregam-se quando se abrem (pedido do dono de 28/11: «carregamentos dinâmicos, internos e pequenos»): o
 * arranque deixa de ler o código dos cinquenta ecrãs de uma vez. Depois da entrada, com o programa parado, os outros
 * carregam-se um a um (`anteciparEcras`), e abrir um ecrã volta a ser imediato. A caixa (POS), o painel, a entrada e a
 * configuração inicial ficam no arranque (App.tsx), porque são os primeiros que se vêem.
 */

// cada ecrã tem as suas propriedades (`tipo` nas entidades, nos recibos…): o `lazy` guarda-as tal como estão
type Ecra = ComponentType<any>;
export type Carregavel<T extends Ecra> = LazyExoticComponent<T> & {
  /** Carrega já o código do ecrã, sem a barra do topo (o que se antecipa não é uma espera da pessoa). */
  antecipar: () => Promise<unknown>;
};

const todos: Array<() => Promise<unknown>> = [];

/** Um ecrã que se carrega quando se abre. Um carregamento que falhe volta a tentar-se na vez seguinte. */
export function carregavel<T extends Ecra>(importar: () => Promise<{ default: T }>): Carregavel<T> {
  let promessa: Promise<{ default: T }> | null = null;
  const carregar = (visivel: boolean) => {
    if (!promessa) {
      // abrir um ecrã que ainda não veio é uma espera da pessoa: a barra do topo mostra-a
      const fim = visivel ? marcarActividade() : () => {};
      promessa = importar().then(
        (m) => {
          fim();
          return m;
        },
        (e: unknown) => {
          fim();
          promessa = null;
          throw e;
        },
      );
    }
    return promessa;
  };
  const ecra = lazy(() => carregar(true)) as Carregavel<T>;
  ecra.antecipar = () => carregar(false);
  todos.push(ecra.antecipar);
  return ecra;
}

type PedidoOcioso = (f: () => void, o?: { timeout: number }) => number;

/**
 * Carrega os ecrãs que faltam, um de cada vez, quando o programa está parado (ou de `intervalo` em `intervalo` ms onde
 * não há `requestIdleCallback`, como no WebKit do Mac). Devolve a função que pára (a limpeza de um `useEffect`).
 */
export function anteciparEcras(inicio = 1500, intervalo = 150): () => void {
  let i = 0;
  let parado = false;
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const ocioso = (globalThis as { requestIdleCallback?: PedidoOcioso }).requestIdleCallback;
  const seguinte = () => {
    if (parado || i >= todos.length) return;
    const f = todos[i++];
    void f()
      .catch(() => undefined)
      .finally(agendar);
  };
  function agendar() {
    if (parado) return;
    if (ocioso) ocioso(seguinte, { timeout: 2000 });
    else relogio = setTimeout(seguinte, intervalo);
  }
  relogio = setTimeout(agendar, inicio);
  return () => {
    parado = true;
    if (relogio) clearTimeout(relogio);
  };
}

/** Um erro ao carregar o código de um ecrã (o servidor mudou de versão no modo web, ou o ficheiro não chegou). */
export function erroDeCarregamento(e: unknown): boolean {
  const m = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  return /dynamically imported module|Importing a module script failed|error loading dynamically|ChunkLoadError|Failed to fetch/i.test(m);
}
