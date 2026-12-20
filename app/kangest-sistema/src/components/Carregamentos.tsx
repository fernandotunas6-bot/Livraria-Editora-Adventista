// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { Component, useEffect, type ErrorInfo, type ReactNode } from "react";
import { useIsFetching, useIsMutating } from "@tanstack/react-query";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { BlocoCarregando, Button, Card, cn } from "@/components/ui";
import { marcarActividade, useActividadeMarcada, useAtrasado } from "@/lib/actividade";
import { erroDeCarregamento } from "@/lib/carregavel";

/*
 * Os carregamentos pequenos e dentro de cada área (pedido do dono de 28/11; SPEC-COMPONENTES §7c). Depois do arranque,
 * nada tapa o programa inteiro: o menu e o cabeçalho ficam, e espera só a parte que ainda não tem os dados.
 */

/**
 * A barra fina por baixo do cabeçalho. Aparece quando um ecrã espera pelos dados pela primeira vez, quando se grava
 * (`useMutation`) e quando um ecrã abre pela primeira vez, e só depois de 250 ms. O que se actualiza por trás, com os
 * dados já no ecrã (as sondagens de 15 em 15 s, a sincronização), não a mostra.
 */
export function BarraDeActividade({ className }: { className?: string }) {
  const primeiraVez = useIsFetching({ predicate: (q) => q.state.status === "pending" });
  const aGravar = useIsMutating();
  const marcadas = useActividadeMarcada();
  const visivel = useAtrasado(primeiraVez + aGravar + marcadas > 0);
  return (
    <div aria-hidden className={cn("pointer-events-none relative h-0.5 overflow-hidden text-brand transition-opacity", visivel ? "opacity-100" : "opacity-0", className)}>
      {visivel && <div className="marca-actividade" />}
    </div>
  );
}

/** Um ecrã a abrir: a forma do ecrã (o título e um cartão) no lugar dele, e a barra do topo. */
export function PaginaCarregando() {
  useEffect(() => marcarActividade(), []);
  return (
    <div role="status" aria-label="A abrir o ecrã" className="space-y-5">
      <div className="space-y-2">
        <div className="h-6 w-56 max-w-[60%] animate-pulse rounded-md bg-sunken" />
        <div className="h-3.5 w-80 max-w-[80%] animate-pulse rounded bg-sunken/70" />
      </div>
      <Card>
        <BlocoCarregando linhas={5} />
      </Card>
    </div>
  );
}

type EstadoDoLimite = { erro: Error | null; chave: string };

/**
 * Um erro num ecrã fica nesse ecrã: o menu e o cabeçalho continuam, e há «Tentar outra vez». Antes, um erro ao desenhar
 * um ecrã deixava a janela em branco. Mudar de ecrã (outra `chave`) limpa o erro.
 */
export class LimiteDoEcra extends Component<{ chave: string; children: ReactNode }, EstadoDoLimite> {
  state: EstadoDoLimite = { erro: null, chave: this.props.chave };

  static getDerivedStateFromError(erro: unknown): Partial<EstadoDoLimite> {
    return { erro: erro instanceof Error ? erro : new Error(String(erro)) };
  }

  static getDerivedStateFromProps(p: { chave: string }, s: EstadoDoLimite): Partial<EstadoDoLimite> | null {
    return p.chave !== s.chave ? { erro: null, chave: p.chave } : null;
  }

  componentDidCatch(erro: Error, info: ErrorInfo) {
    console.error("Erro no ecrã", erro, info.componentStack);
  }

  render() {
    const { erro } = this.state;
    if (!erro) return this.props.children;
    const doCodigo = erroDeCarregamento(erro);
    return (
      <Card className="max-w-2xl p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-estado-aviso-fundo text-estado-aviso">
            <AlertTriangle className="size-5" />
          </span>
          <div className="min-w-0 space-y-2">
            <h2 className="text-[16px] font-semibold text-ink">{doCodigo ? "Este ecrã não abriu" : "Este ecrã encontrou um erro"}</h2>
            <p className="text-[13.5px] leading-relaxed text-ink-2">
              {doCodigo
                ? "O código do ecrã não chegou. Acontece quando o KanGest do servidor foi actualizado com esta janela aberta: recarregue para ficar com a versão nova."
                : "O resto do programa continua a funcionar. Pode tentar outra vez, ou ir para outro ecrã pelo menu."}
            </p>
            <p className="break-words font-mono text-[12px] text-ink-3">{erro.message}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {doCodigo ? (
                <Button onClick={() => window.location.reload()}>
                  <RefreshCw className="size-4" /> Recarregar
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => this.setState({ erro: null })}>
                  <RefreshCw className="size-4" /> Tentar outra vez
                </Button>
              )}
            </div>
          </div>
        </div>
      </Card>
    );
  }
}
