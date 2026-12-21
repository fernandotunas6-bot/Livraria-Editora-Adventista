// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, BarChart3, ChevronRight, Landmark, Scale } from "lucide-react";
import { call } from "@/lib/api";
import { data, numero } from "@/lib/format";
import { useKz, useOcultarValores } from "@/lib/privacidade";
import { datasDe, linkPronto } from "@/lib/construtor";
import { menuDoModo, type ItemMenu } from "@/lib/menu";
import { useTabelas } from "@/lib/hooks";
import { modoPorId } from "@/lib/modos";
import { useSession } from "@/store/session";
import { Card, PageHeader, Segmentado, cn } from "@/components/ui";
import { CartaoPainel } from "@/components/Painel";
import { IconeModulo } from "@/components/IconeModulo";

/**
 * O relatório geral: o desempenho das vendas no período, os dados financeiros (a receber, a pagar, o saldo e a
 * posição líquida) e todos os relatórios e mapas do KanGest arrumados pelo módulo a que pertencem (os itens do menu
 * marcados `relatorio` em lib/menu.ts), para se chegar a qualquer um sem procurar.
 */
interface LinhaVendas {
  chave: string;
  docs?: number;
  total: number;
}
interface Dash {
  a_receber: number;
  a_pagar: number;
}
interface ContaTes {
  ativo: number;
  saldo: number;
}

type PeriodoGeral = "mes" | "mes_anterior" | "ano";
const OPCOES: { id: PeriodoGeral; label: string }[] = [
  { id: "mes", label: "Este mês" },
  { id: "mes_anterior", label: "Mês passado" },
  { id: "ano", label: "Este ano" },
];

export default function RelatorioGeral() {
  const nav = useNavigate();
  const tem = useSession((s) => s.tem);
  const pode = useSession((s) => s.pode);
  const modo = modoPorId(useTabelas().data?.modo);
  const kz = useKz();
  const [ocultar] = useOcultarValores();
  const [periodo, setPeriodo] = useState<PeriodoGeral>("mes");
  const [de, ate] = datasDe(periodo) ?? ["", ""];
  const porMes = periodo === "ano";

  const vendas = useQuery({
    queryKey: ["painel-vendas", de, ate, porMes ? "mes" : "dia", ""],
    queryFn: () => call<LinhaVendas[]>("relatorios.vendas", { de, ate, agrupar: porMes ? "mes" : "dia" }),
    enabled: tem("relatorios.ver"),
  });
  const dash = useQuery({ queryKey: ["dashboard"], queryFn: () => call<Dash>("dashboard") });
  const contas = useQuery({ queryKey: ["tes-contas"], queryFn: () => call<ContaTes[]>("tesouraria.contas"), enabled: tem("tesouraria.fluxo") });

  const linhas = vendas.data ?? [];
  const receita = linhas.reduce((s, l) => s + l.total, 0);
  const docs = linhas.reduce((s, l) => s + (l.docs ?? 0), 0);
  const melhor = linhas.reduce<LinhaVendas | null>((m, l) => (!m || l.total > m.total ? l : m), null);
  const serie = useMemo(() => preencher(vendas.data ?? [], de, ate, porMes), [vendas.data, de, ate, porMes]);
  const saldo = contas.data ? contas.data.filter((c) => c.ativo).reduce((s, c) => s + c.saldo, 0) : null;

  // os relatórios de cada módulo, pela ordem do menu deste tipo de gestão e só os que o utilizador pode abrir
  const visivel = (i: ItemMenu) => (!i.perm || tem(i.perm)) && (!i.minPerfil || pode(i.minPerfil));
  const modulos = menuDoModo(modo.id)
    .map((g) => ({ ...g, itens: g.itens.filter((i) => i.relatorio && i.to && visivel(i)) }))
    .filter((g) => g.itens.length > 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Relatório geral"
        subtitle="O desempenho, os dados financeiros e todos os relatórios por módulo"
        actions={<Segmentado opcoes={OPCOES} valor={periodo} onChange={setPeriodo} />}
      />

      <div className="grid gap-4 lg:grid-cols-5">
        {/* o cartão escuro do desempenho: o número grande, três apoios e a linha do período */}
        <section className="relative flex min-w-0 flex-col overflow-hidden rounded-xl bg-brand-700 p-5 text-white shadow-card lg:col-span-3" aria-label="Desempenho de vendas">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[13px] font-medium text-white/80">Desempenho de vendas</div>
              <div className="text-[12px] text-white/60">
                {de && ate ? `${data(de)} – ${data(ate)}` : ""} · com IVA, líquido de notas de crédito
              </div>
            </div>
            {tem("relatorios.ver") && (
              <button
                type="button"
                onClick={() => nav(linkPronto(porMes ? "vendas_mes" : "vendas_dia", periodo))}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-[12.5px] font-medium text-white transition hover:bg-white/20"
              >
                <BarChart3 className="size-4" /> Analisar
              </button>
            )}
          </div>
          <div className="num mt-4 text-[28px] font-semibold tracking-tight sm:text-[32px]">{vendas.data ? kz(receita) : "…"}</div>
          <dl className="mt-3 grid grid-cols-3 gap-3 border-t border-white/15 pt-3 text-[12px]">
            <div className="min-w-0">
              <dt className="text-white/60">Documentos</dt>
              <dd className="num mt-0.5 truncate text-[15px] font-semibold">{vendas.data ? numero(docs) : "…"}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-white/60">Ticket médio</dt>
              <dd className="num mt-0.5 truncate text-[15px] font-semibold">{vendas.data ? kz(docs ? Math.round(receita / docs) : 0) : "…"}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-white/60">{porMes ? "Melhor mês" : "Melhor dia"}</dt>
              <dd className="num mt-0.5 truncate text-[15px] font-semibold">{melhor ? (porMes ? melhor.chave.slice(5, 7) + "/" + melhor.chave.slice(0, 4) : data(melhor.chave).slice(0, 5)) : "—"}</dd>
            </div>
          </dl>
          <Linha valores={serie} ocultar={ocultar} />
        </section>

        <CartaoPainel titulo="Dados financeiros" subtitulo="Hoje, em todas as contas" className="lg:col-span-2">
          <ul className="space-y-1">
            <LinhaFinanceira icon={ArrowDownLeft} cor="verde" rotulo="A receber de clientes" valor={dash.data ? kz(dash.data.a_receber) : "…"} onClick={() => nav("/contas/receber")} />
            <LinhaFinanceira icon={ArrowUpRight} cor="rosa" rotulo="A pagar a fornecedores" valor={dash.data ? kz(dash.data.a_pagar) : "…"} onClick={() => nav("/contas/pagar")} />
            {saldo !== null && <LinhaFinanceira icon={Landmark} cor="azul" rotulo="Saldo em caixa e bancos" valor={kz(saldo)} negativo={saldo < 0} onClick={() => nav("/tesouraria")} />}
          </ul>
          {dash.data && (
            <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
              <span className="flex items-center gap-2 text-[12.5px] text-ink-2">
                <Scale className="size-4 text-ink-3" /> Posição líquida
              </span>
              <span className={cn("num text-[15px] font-semibold", (saldo ?? 0) + dash.data.a_receber - dash.data.a_pagar < 0 ? "text-danger" : "text-ink")}>
                {kz((saldo ?? 0) + dash.data.a_receber - dash.data.a_pagar)}
              </span>
            </div>
          )}
        </CartaoPainel>
      </div>

      <div>
        <h2 className="mb-2.5 mt-2 text-[13px] font-semibold text-ink-2">Relatórios por módulo</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {modulos.map((g) => (
            <Card key={g.id} className="p-4">
              <div className="mb-2 flex items-center gap-2.5">
                <IconeModulo icon={g.icon} cor={g.cor} />
                <span className="font-semibold text-ink">{g.titulo}</span>
                <span className="ml-auto text-[11.5px] text-ink-3">{g.itens.length}</span>
              </div>
              <ul className="-mx-2">
                {g.itens.map((i) => (
                  <li key={i.to}>
                    <button
                      type="button"
                      onClick={() => nav(i.to!)}
                      className="group flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-ink-2 transition hover:bg-sunken hover:text-ink"
                    >
                      <span className="truncate">{i.label}</span>
                      <ChevronRight className="size-3.5 shrink-0 text-ink-3 opacity-0 transition group-hover:opacity-100" />
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}

function LinhaFinanceira({ icon, cor, rotulo, valor, negativo, onClick }: { icon: typeof Landmark; cor: "verde" | "rosa" | "azul"; rotulo: string; valor: string; negativo?: boolean; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="group -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-sunken/60">
        <IconeModulo icon={icon} cor={cor} />
        <span className="min-w-0 flex-1 truncate text-[13px] text-ink-2">{rotulo}</span>
        <span className={cn("num shrink-0 text-[14px] font-semibold", negativo ? "text-danger" : "text-ink")}>{valor}</span>
        <ChevronRight className="size-4 shrink-0 text-ink-3 opacity-0 transition group-hover:opacity-100" />
      </button>
    </li>
  );
}

/** Os dias (ou os meses) do período, com zero onde não houve vendas, até hoje. */
function preencher(linhas: LinhaVendas[], de: string, ate: string, porMes: boolean): number[] {
  if (!de || !ate) return [];
  const mapa = new Map(linhas.map((l) => [l.chave.slice(0, porMes ? 7 : 10), l.total]));
  const hoje = new Date().toISOString().slice(0, 10);
  const fim = ate < hoje ? ate : hoje;
  const out: number[] = [];
  const d = new Date(de + "T12:00:00");
  while (d.toISOString().slice(0, 10) <= fim && out.length < 400) {
    const k = d.toISOString().slice(0, porMes ? 7 : 10);
    out.push(mapa.get(k) ?? 0);
    if (porMes) d.setMonth(d.getMonth() + 1);
    else d.setDate(d.getDate() + 1);
  }
  return out;
}

/** A linha do período no cartão escuro: só a forma (os números estão por cima), sem eixos. */
function Linha({ valores, ocultar }: { valores: number[]; ocultar: boolean }) {
  if (valores.length < 2 || ocultar) return <div className="mt-4 h-16" aria-hidden />;
  const max = Math.max(...valores, 1);
  const L = 600;
  const A = 64;
  const pts = valores.map((v, i) => [(i / (valores.length - 1)) * L, A - 4 - (v / max) * (A - 10)] as const);
  const linha = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${L} ${A}`} preserveAspectRatio="none" className="mt-4 h-16 w-full" aria-hidden>
      <defs>
        <linearGradient id="rg-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${linha} L${L},${A} L0,${A} Z`} fill="url(#rg-area)" />
      <path d={linha} fill="none" stroke="#ffffff" strokeOpacity="0.9" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}
