// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { call } from "./api";
import type { Tabelas } from "./types";

export function useTabelas() {
  return useQuery({ queryKey: ["tabelas"], queryFn: () => call<Tabelas>("tabelas"), staleTime: 60_000 });
}

/** Talão de 58 mm no posto actual (por omissão 80 mm). */
export function useTalao58() {
  return useTabelas().data?.posto?.opcoes?.talao_mm === 58;
}

/** O fundo de maneio da última sessão fechada neste posto (cêntimos), para o propor na abertura; `null` sem histórico. */
export function useFundoAnterior(ligado: boolean) {
  const posto = useTabelas().data?.posto?.id;
  const { data } = useQuery({
    queryKey: ["caixa-fundo", posto],
    queryFn: () => call<{ estado: string; valor_inicial: number }[]>("caixa.sessoes", { posto_id: posto }),
    enabled: ligado && !!posto,
  });
  return data?.find((s) => s.estado === "FECHADA")?.valor_inicial ?? null;
}

export function useDebounce<T>(v: T, ms = 250) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}
