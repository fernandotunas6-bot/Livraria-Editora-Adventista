// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// A estatística da escola (services/escola_pedagogica.rs, escola.aproveitamento): o mapa de aproveitamento do ano
// lectivo por classe e por sexo, como os que se entregam à educação — matriculados, transferidos, desistentes,
// avaliados, aprovados, reprovados e por decidir —, com os totais e a taxa de aprovação. Imprime-se em A4.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Printer } from "lucide-react";
import { call } from "@/lib/api";
import { data, hojeISO, numero } from "@/lib/format";
import { imprimir } from "@/lib/print";
import { BlocoCarregando, Button, Card, Empty, Table, Td, Th, cn } from "@/components/ui";
import { PrintPortal } from "@/components/DocumentoPrint";
import { CabecalhoEmpresa, useEmpresa } from "@/components/PrintCabecalho";
import type { Ano } from "./comum";

interface Conta {
  m: number;
  f: number;
  total: number;
}
const CAMPOS = ["matriculados", "transferidos", "desistentes", "avaliados", "aprovados", "reprovados", "por_decidir"] as const;
type Campo = (typeof CAMPOS)[number];
type LinhaClasse = { classe: string } & Record<Campo, Conta>;
interface Mapa {
  ano: string | null;
  classes: LinhaClasse[];
}

const ROTULO: Record<Campo, string> = {
  matriculados: "Matriculados",
  transferidos: "Transferidos",
  desistentes: "Desistentes",
  avaliados: "Avaliados",
  aprovados: "Aprovados",
  reprovados: "Reprovados",
  por_decidir: "Por decidir",
};

const zero = (): Conta => ({ m: 0, f: 0, total: 0 });
const pct = (parte: number, todo: number) => (todo > 0 ? `${numero((parte / todo) * 100, 1)}%` : "—");

export function Estatistica({ ano }: { ano: Ano }) {
  const empresa = useEmpresa();
  const [aImprimir, setAImprimir] = useState(false);
  const q = useQuery({ queryKey: ["escola-aproveitamento", ano.id], queryFn: () => call<Mapa>("escola.aproveitamento", { ano_lectivo_id: ano.id }) });
  const classes = q.data?.classes ?? [];
  const total = Object.fromEntries(
    CAMPOS.map((c) => [c, classes.reduce((s, l) => ({ m: s.m + l[c].m, f: s.f + l[c].f, total: s.total + l[c].total }), zero())]),
  ) as Record<Campo, Conta>;

  if (q.isLoading) {
    return (
      <Card>
        <BlocoCarregando />
      </Card>
    );
  }
  if (!classes.length) {
    return (
      <Card>
        <Empty icon={<BarChart3 className="size-6" />} title="Ainda não há alunos matriculados" text="O mapa de aproveitamento preenche-se com as matrículas e os resultados do fim do ano." />
      </Card>
    );
  }

  const saidas = total.transferidos.total + total.desistentes.total;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador rotulo="Matriculados" valor={numero(total.matriculados.total)} nota={`${numero(total.matriculados.m)} rapazes · ${numero(total.matriculados.f)} raparigas`} />
        <Indicador rotulo="Saídas do ano" valor={numero(saidas)} nota={`${numero(total.transferidos.total)} transferidos · ${numero(total.desistentes.total)} desistentes`} />
        <Indicador rotulo="Taxa de aprovação" valor={pct(total.aprovados.total, total.avaliados.total)} nota={`${numero(total.aprovados.total)} de ${numero(total.avaliados.total)} avaliados`} />
        <Indicador rotulo="Por decidir" valor={numero(total.por_decidir.total)} nota="Sem resultado final ainda" />
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            <div className="font-semibold text-ink">Mapa de aproveitamento — {q.data?.ano ?? ano.designacao}</div>
            <div className="text-[12.5px] text-ink-3">Por classe e por sexo (M / F / total), como se entrega à educação</div>
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              setAImprimir(true);
              imprimir(`Mapa de aproveitamento ${ano.designacao}`);
            }}
          >
            <Printer className="size-4" /> Imprimir o mapa
          </Button>
        </div>
        <div className="overflow-x-auto">
          <Table titulo="Mapa de aproveitamento">
            <thead>
              <tr>
                <Th>Classe</Th>
                {CAMPOS.map((c) => (
                  <Th key={c} className="px-3 text-center">
                    {ROTULO[c]}
                  </Th>
                ))}
                <Th className="text-right">Aprovação</Th>
              </tr>
            </thead>
            <tbody>
              {classes.map((l) => (
                <tr key={l.classe}>
                  <Td className="whitespace-nowrap font-medium">{l.classe}</Td>
                  {CAMPOS.map((c) => (
                    <Celula key={c} v={l[c]} />
                  ))}
                  <Td className="num text-right">{pct(l.aprovados.total, l.avaliados.total)}</Td>
                </tr>
              ))}
              <tr className="bg-sunken/60 font-semibold">
                <Td>Total</Td>
                {CAMPOS.map((c) => (
                  <Celula key={c} v={total[c]} />
                ))}
                <Td className="num text-right">{pct(total.aprovados.total, total.avaliados.total)}</Td>
              </tr>
            </tbody>
          </Table>
        </div>
      </Card>

      {aImprimir && (
        <PrintPortal>
          <div className="p-2 text-[10px] text-black">
            <CabecalhoEmpresa empresa={empresa} titulo="Mapa de aproveitamento" numero={q.data?.ano ?? ano.designacao} />
            <table className="mt-3 w-full border-collapse text-center">
              <thead>
                <tr className="border-b border-black">
                  <th rowSpan={2} className="text-left">
                    Classe
                  </th>
                  {CAMPOS.map((c) => (
                    <th key={c} colSpan={3} className="border-l border-black/40">
                      {ROTULO[c]}
                    </th>
                  ))}
                  <th rowSpan={2} className="border-l border-black/40">
                    Aprov.
                  </th>
                </tr>
                <tr className="border-b border-black">
                  {CAMPOS.map((c) => (
                    <th key={c} colSpan={3} className="border-l border-black/40 font-normal">
                      M · F · T
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...classes, { classe: "Total", ...total }].map((l) => (
                  <tr key={l.classe} className={cn("border-b border-black/20", l.classe === "Total" && "font-bold")}>
                    <td className="text-left">{l.classe}</td>
                    {CAMPOS.map((c) => (
                      <td key={c} colSpan={3} className="border-l border-black/40">
                        {l[c].m} · {l[c].f} · {l[c].total}
                      </td>
                    ))}
                    <td className="border-l border-black/40">{pct(l.aprovados.total, l.avaliados.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-12 flex justify-between">
              <div className="w-60 border-t border-black pt-1 text-center">O Subdirector Pedagógico</div>
              <div className="w-60 border-t border-black pt-1 text-center">O Director</div>
            </div>
            <p className="mt-4">{data(hojeISO())}</p>
          </div>
        </PrintPortal>
      )}
    </div>
  );
}

function Indicador({ rotulo, valor, nota }: { rotulo: string; valor: string; nota: string }) {
  return (
    <Card className="p-4">
      <div className="text-[12.5px] text-ink-2">{rotulo}</div>
      <div className="num mt-0.5 text-[21px] font-semibold tracking-tight text-ink">{valor}</div>
      <div className="mt-1 truncate text-[11.5px] text-ink-3">{nota}</div>
    </Card>
  );
}

/** O total e, por baixo, os rapazes (M) e as raparigas (F). */
function Celula({ v }: { v: Conta }) {
  return (
    <Td className="px-3 text-center">
      <div className={cn("num font-medium", !v.total && "text-ink-3/60")}>{v.total || "·"}</div>
      {v.total > 0 && (
        <div className="num whitespace-nowrap text-[11px] font-normal text-ink-3">
          {v.m} M · {v.f} F
        </div>
      )}
    </Td>
  );
}
