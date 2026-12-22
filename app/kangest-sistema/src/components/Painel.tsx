// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, ChevronRight, type IconeTipo } from "@/icones";
import { Card, cn } from "@/components/ui";
import { numero } from "@/lib/format";

/** As peças dos painéis (o da loja em pages/Dashboard.tsx e o da escola em pages/escola/PainelEscola.tsx). */

export type TomKpi = "azul" | "ciano" | "rosa" | "violeta" | "verde" | "ambar" | "indigo";
const TOM_KPI: Record<TomKpi, string> = {
  azul: "bg-mod-azul/12 text-mod-azul",
  ciano: "bg-mod-ciano/12 text-mod-ciano",
  rosa: "bg-mod-rosa/12 text-mod-rosa",
  violeta: "bg-mod-violeta/12 text-mod-violeta",
  verde: "bg-mod-verde/12 text-mod-verde",
  ambar: "bg-mod-ambar/14 text-mod-ambar",
  indigo: "bg-mod-indigo/12 text-mod-indigo",
};

/**
 * Um indicador: o ícone na cor do cartão, o valor e a variação face ao período anterior (seta e %, verde a subir e
 * vermelho a descer, nunca só a cor), com o valor anterior no rodapé.
 */
export function CartaoKpi({
  rotulo,
  icon: Icon,
  tom,
  valor,
  anterior,
  formatar,
  carregou,
  dica,
  nomeAnterior = "Período anterior",
  onAnalisar,
  aoClicar,
}: {
  rotulo: string;
  icon: IconeTipo;
  tom: TomKpi;
  valor: number;
  anterior?: number;
  formatar: (v: number) => string;
  carregou: boolean;
  dica?: string;
  nomeAnterior?: string;
  onAnalisar?: () => void;
  aoClicar?: () => void;
}) {
  const temBase = anterior !== undefined && anterior !== 0;
  const v = temBase ? ((valor - anterior!) / Math.abs(anterior!)) * 100 : 0;
  const sobe = v >= 0;
  const Seta = sobe ? ArrowUpRight : ArrowDownRight;
  const corpo = (
    <>
      {/* o valor numa linha só dele: ao lado do ícone e da variação, os milhões ficavam cortados nos ecrãs de 1366 px */}
      <div className="flex min-h-7 items-center gap-2.5">
        <span className={cn("icone-duo grid size-7 shrink-0 place-items-center rounded-lg", TOM_KPI[tom])}>
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          {onAnalisar ? (
            <button type="button" onClick={onAnalisar} title="Ver o detalhe no construtor de relatórios" className="group/kpi inline-flex max-w-full items-center gap-0.5 text-left text-[12.5px] text-ink-2 transition hover:text-ink">
              <span className="truncate">{rotulo}</span>
              <ChevronRight className="size-3.5 shrink-0 opacity-40 transition group-hover/kpi:translate-x-0.5 group-hover/kpi:opacity-100" />
            </button>
          ) : (
            <div className="truncate text-[12.5px] text-ink-2">{rotulo}</div>
          )}
        </div>
        {carregou && temBase && (
          <span className={cn("num inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium", sobe ? "bg-ok-50 text-ok" : "bg-danger-50 text-danger")}>
            <Seta className="size-3.5" aria-label={sobe ? "subiu" : "desceu"} />
            {numero(Math.abs(v), 1)}%
          </span>
        )}
      </div>
      <div className="num mt-2 truncate text-[18px] font-semibold tracking-tight text-ink sm:text-[22px]">
        {carregou ? formatar(valor) : <span className="inline-block h-6 w-28 max-w-full animate-pulse rounded-md bg-sunken align-middle" aria-label="A carregar" />}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-2.5 text-[11.5px] text-ink-3">
        {anterior !== undefined ? (
          <>
            <span className="truncate">{nomeAnterior}</span>
            <span className="num truncate">{carregou ? formatar(anterior) : "…"}</span>
          </>
        ) : (
          <span className="truncate">{dica ?? "\u00a0"}</span>
        )}
      </div>
    </>
  );
  return aoClicar ? (
    <button type="button" onClick={aoClicar} className="min-w-0 rounded-xl border border-line bg-surface p-3.5 text-left shadow-card transition hover:border-line-strong sm:p-4">
      {corpo}
    </button>
  ) : (
    <Card className="min-w-0 p-3.5 sm:p-4" >
      {corpo}
    </Card>
  );
}

/** Um cartão do painel: título, subtítulo e acções à direita. */
export function CartaoPainel({ titulo, subtitulo, accoes, children, className }: { titulo: ReactNode; subtitulo?: ReactNode; accoes?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={cn("flex min-w-0 flex-col p-4 sm:p-5", className)}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-semibold text-ink">{titulo}</div>
          {subtitulo && <div className="mt-0.5 text-[12.5px] text-ink-3">{subtitulo}</div>}
        </div>
        {accoes && <div className="flex shrink-0 items-center gap-1">{accoes}</div>}
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </Card>
  );
}

export function LigacaoCartao({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="whitespace-nowrap text-[12.5px] text-ink-3 underline-offset-2 hover:text-ink hover:underline" onClick={onClick}>
      {children}
    </button>
  );
}

