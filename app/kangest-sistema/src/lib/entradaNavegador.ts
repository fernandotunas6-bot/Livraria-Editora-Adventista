// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { NA_APP } from "@/lib/api";

/** Por onde se entra pelo navegador: a conta Google, ou a sessão que a pessoa já tem aberta no site. */
export type ViaNavegador = "google" | "site";

/** O que volta do navegador pela ligação `kangest://auth` (src-tauri/src/lib.rs, o evento «kangest-google»). */
export type RetornoDoNavegador = { estado: string; code: string | null; erro: string | null };

/** Ouve o retorno do navegador enquanto o ecrã está aberto; devolve como deixar de ouvir. Fora do programa, nada. */
export function ouvirRetornoDoNavegador(aoReceber: (r: RetornoDoNavegador) => void): () => void {
  if (!NA_APP) return () => {};
  let desligar: (() => void) | undefined;
  let fechado = false;
  void import("@tauri-apps/api/event").then(({ listen }) =>
    listen<RetornoDoNavegador>("kangest-google", (ev) => aoReceber(ev.payload)).then((f) => {
      if (fechado) f();
      else desligar = f;
    }),
  );
  return () => {
    fechado = true;
    desligar?.();
  };
}

/** O que dizer quando o navegador voltou sem o código. */
export const recusaDoNavegador = (via: ViaNavegador, erro: string | null) => {
  const quem = via === "site" ? "O site" : "O Google";
  return erro ? `${quem} não deixou entrar: ${erro}` : `${quem} não devolveu a entrada: tente outra vez.`;
};
