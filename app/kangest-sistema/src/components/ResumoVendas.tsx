// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { call } from "@/lib/api";
import { datasDe, iso, periodoComparado } from "@/lib/construtor";
import { data, hojeISO, kz, numero } from "@/lib/format";
import { Card, Delta, Segmentado, cn } from "@/components/ui";
import { BarChart, type Ponto } from "@/components/BarChart";

export interface DiaDeVendas {
  chave: string;
  docs?: number;
  total: number;
}

// ------------------------------------------------------------------ período

const atras = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return iso(d);
};
/** Os períodos que se pedem ao balcão; as datas ao lado servem para qualquer outro. */
const PERIODOS = [
  { id: "hoje", label: "Hoje", datas: () => [hojeISO(), hojeISO()] },
  { id: "ontem", label: "Ontem", datas: () => [atras(1), atras(1)] },
  { id: "7dias", label: "7 dias", datas: () => [atras(6), hojeISO()] },
  { id: "mes", label: "Este mês", datas: () => datasDe("mes")! },
  { id: "mes_anterior", label: "Mês passado", datas: () => datasDe("mes_anterior")! },
  { id: "ano", label: "Este ano", datas: () => datasDe("ano")! },
] as const;

export function PeriodoRapido({ de, ate, onChange }: { de: string; ate: string; onChange: (de: string, ate: string) => void }) {
  // no dia 1, «Hoje» e «Este mês» são as mesmas datas: fica marcado o primeiro
  const actual = PERIODOS.find((p) => p.datas()[0] === de && p.datas()[1] === ate)?.id ?? "";
  return (
    <Segmentado
      className="max-w-full overflow-x-auto"
      valor={actual as string}
      opcoes={PERIODOS.map((p) => ({ id: p.id as string, label: p.label }))}
      onChange={(id) => {
        const [d, a] = PERIODOS.find((p) => p.id === id)!.datas();
        onChange(d, a);
      }}
    />
  );
}

// ------------------------------------------------------------------ resumo do período

const intervalo = (de: string, ate: string) => (de === ate ? data(de) : `${data(de).slice(0, de.slice(0, 4) === ate.slice(0, 4) ? 5 : 10)} a ${data(ate)}`);

/** Os dias do intervalo até hoje, com zero onde não houve vendas (um dia fechado também se vê no gráfico). */
function porDia(linhas: DiaDeVendas[], de: string, ate: string): DiaDeVendas[] {
  const mapa = new Map(linhas.map((l) => [l.chave.slice(0, 10), l]));
  const hoje = hojeISO();
  const fim = ate < hoje ? ate : hoje;
  const out: DiaDeVendas[] = [];
  const d = new Date(`${de}T12:00:00`);
  while (iso(d) <= fim && out.length < 400) {
    out.push(mapa.get(iso(d)) ?? { chave: iso(d), docs: 0, total: 0 });
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/**
 * O período num relance: o que se vendeu e se subiu ou desceu face ao período anterior, quantas vendas foram, quanto
 * vale cada uma e o melhor dia. São as vendas do período com os mesmos filtros do mapa (com IVA, líquidas de notas de
 * crédito), seja qual for o agrupamento por baixo.
 */
export function ResumoVendas({ de, ate, filtros, children }: { de: string; ate: string; filtros: { entidade_id: number | null; armazem_id: number | null; canal: string | null }; children?: ReactNode }) {
  const [deAntes, ateAntes] = periodoComparado(de, ate, "anterior", de === ate ? "hoje" : undefined);
  const pedir = (d: string, a: string) => ({
    queryKey: ["relatorio-resumo", d, a, filtros],
    queryFn: () => call<DiaDeVendas[]>("relatorios.vendas", { de: d, ate: a, agrupar: "dia", ...filtros }),
    placeholderData: (p: DiaDeVendas[] | undefined) => p,
    enabled: !!d && !!a && d <= a,
  });
  const agora = useQuery(pedir(de, ate));
  const antes = useQuery(pedir(deAntes, ateAntes));
  const somar = (l?: DiaDeVendas[]) => ({ total: (l ?? []).reduce((s, x) => s + x.total, 0), docs: (l ?? []).reduce((s, x) => s + (x.docs ?? 0), 0) });
  const a = somar(agora.data);
  const b = somar(antes.data);
  const melhor = (agora.data ?? []).reduce<DiaDeVendas | null>((m, l) => (!m || l.total > m.total ? l : m), null);
  const media = (x: { total: number; docs: number }) => (x.docs ? Math.round(x.total / x.docs) : 0);
  const v = (x: string) => (agora.data ? x : "…");

  return (
    <Card className={cn("mb-4 transition-opacity", agora.isFetching && "opacity-60")}>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-4 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <Valor rotulo="Vendas" valor={v(kz(a.total))} grande>
          <Delta atual={a.total} anterior={b.total} periodo={`face a ${intervalo(deAntes, ateAntes)}`} />
        </Valor>
        <Valor rotulo="Documentos" valor={v(numero(a.docs))}>
          <Delta atual={a.docs} anterior={b.docs} periodo="" />
        </Valor>
        <Valor rotulo="Em média, cada um" valor={v(kz(media(a)))}>
          <Delta atual={media(a)} anterior={media(b)} periodo="" />
        </Valor>
        {de !== ate && <Valor rotulo="Melhor dia" valor={v(melhor && melhor.total > 0 ? data(melhor.chave) : "—")}>{melhor && melhor.total > 0 && <span className="num text-[12px] text-ink-3">{kz(melhor.total)}</span>}</Valor>}
      </dl>
      {children}
    </Card>
  );
}

function Valor({ rotulo, valor, grande, children }: { rotulo: string; valor: string; grande?: boolean; children?: ReactNode }) {
  return (
    <div className={cn("min-w-0", grande && "max-lg:col-span-2")}>
      <dt className="text-[13px] text-ink-2">{rotulo}</dt>
      <dd className="mt-0.5">
        <span className={cn("num block truncate font-semibold tracking-tight", grande ? "text-[26px] leading-tight" : "text-[18px]")}>{valor}</span>
        <span className="mt-1 flex items-center empty:hidden">{children}</span>
      </dd>
    </div>
  );
}

// ------------------------------------------------------------------ gráfico

/** As vendas do período em colunas, por dia ou por mês; um toque numa coluna abre esse dia ou esse mês. */
export function GraficoVendas({ linhas, de, ate, rotuloMes, aoAbrir }: { linhas: DiaDeVendas[]; de: string; ate: string; rotuloMes: (chave: string) => string; aoAbrir: (chave: string) => void }) {
  // pelas próprias linhas: ao trocar de mapa, as anteriores ficam à vista até chegarem as novas
  const porMes = linhas[0]?.chave.length === 7;
  const serie = porMes ? linhas : porDia(linhas, de, ate);
  // com um só dia não há evolução; com mais de dois meses de dias, as colunas deixam de se distinguir
  if (serie.length < 2 || serie.length > 62 || !serie.some((l) => l.total)) return null;
  const dados: Ponto[] = serie.map((l) => ({
    chave: porMes ? rotuloMes(l.chave) : data(l.chave),
    rotulo: porMes ? `${l.chave.slice(5, 7)}/${l.chave.slice(2, 4)}` : l.chave.slice(8, 10),
    valor: l.total,
  }));
  return (
    <div className="border-t border-line px-3 pb-2 pt-3 print:hidden">
      <BarChart dados={dados} formatar={(x) => kz(x)} altura={190} aoClicar={(i) => aoAbrir(serie[i].chave)} />
    </div>
  );
}
