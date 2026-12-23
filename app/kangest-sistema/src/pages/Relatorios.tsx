// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, ChevronDown, FileCode2, FileSpreadsheet, Filter, PackageSearch, Printer, X } from "@/icones";
import { call, levarFicheiro } from "@/lib/api";
import { data, hojeISO, inicioMesISO, kz, numero, qtd } from "@/lib/format";
import { useSession } from "@/store/session";
import type { Entidade } from "@/lib/types";
import { EntidadePicker } from "@/components/Pickers";
import { useTabelas } from "@/lib/hooks";
import { Badge, Button, Card, Field, Input, MenuItem, PageHeader, Popover, Select, Table, Td, Th, cn, useOrdenacao } from "@/components/ui";
import { InventarioSaft } from "@/components/InventarioSaft";
import { dataXL, exportarExcel, kzXL, type CelulaXL } from "@/lib/csv";
import { InputData } from "@/components/InputData";
import { BarraParte } from "@/components/Graficos";
import { GraficoVendas, PeriodoRapido, ResumoVendas } from "@/components/ResumoVendas";
import { PrintPortal } from "@/components/DocumentoPrint";
import { imprimir } from "@/components/DocumentoModal";

const VISTAS = [
  { id: "sintese", label: "Relatório síntese (ano a ano)" },
  { id: "dia", label: "Venda diária" },
  { id: "mes", label: "Por mês" },
  { id: "artigo", label: "Por artigo" },
  { id: "familia", label: "Por família" },
  { id: "cliente", label: "Por cliente" },
  { id: "operador", label: "Por operador" },
  { id: "vendedor", label: "Por vendedor" },
  { id: "pagamento", label: "Por forma de pagamento" },
  { id: "posto", label: "Por posto" },
  { id: "armazem", label: "Por loja (armazém)" },
  { id: "mes_armazem", label: "Lojas por mês" },
  { id: "artigo_operador", label: "Artigos por operador" },
  { id: "artigo_entidade", label: "Artigos por entidade" },
  { id: "documento", label: "Detalhe de documentos" },
  { id: "loja_online", label: "Vendas da loja online" },
  { id: "iva", label: "Mapa de IVA" },
  { id: "iva_dia", label: "Mapa de imposto por dia" },
  { id: "iva_familia", label: "Mapa de imposto por família" },
  { id: "irt_c", label: "IRT Grupo C (por mês)" },
] as const;

type Vista = (typeof VISTAS)[number]["id"];

/** Os 20 mapas arrumados por assunto (como os grupos de mapas do Primavera e o menu de relatórios do Odoo). */
const CATEGORIAS: { id: string; label: string; vistas: Vista[] }[] = [
  { id: "vendas", label: "Vendas", vistas: ["sintese", "dia", "mes", "artigo", "familia", "cliente"] },
  { id: "equipa", label: "Operadores, postos e lojas", vistas: ["operador", "vendedor", "posto", "armazem", "mes_armazem", "artigo_operador"] },
  { id: "documentos", label: "Pagamentos e documentos", vistas: ["pagamento", "artigo_entidade", "documento", "loja_online"] },
  { id: "impostos", label: "Impostos", vistas: ["iva", "iva_dia", "iva_familia", "irt_c"] },
];

type Linha = { chave: string; docs?: number; quantidade?: number; liquido?: number; iva?: number; total: number; lucro?: number; irt?: number; /** calculada aqui: a parte do lucro no líquido */ margem?: number | null };

/** Os mapas que dividem o mesmo total por grupos: cada linha mostra que parte lhe cabe. */
const COM_PESO: Vista[] = ["artigo", "familia", "cliente", "operador", "vendedor", "pagamento", "posto", "armazem"];
/** Os mapas em que o resumo das vendas do período não diz nada (outra base, ou só impostos). */
const SEM_RESUMO: Vista[] = ["sintese", "pagamento", "loja_online", "iva", "iva_dia", "iva_familia", "irt_c"];

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
/** "2026-10" → "Outubro de 2026" */
const mesAno = (chave: string) => `${MESES[Number(chave.slice(5, 7)) - 1] ?? chave} de ${chave.slice(0, 4)}`;

interface Sintese {
  ano: number;
  anterior: number;
  meses: { mes: number; atual: number | null; anterior: number | null; docs_atual: number; docs_anterior: number }[];
  anos: number[];
  mes_em_curso: number | null;
  historico_kigest: number;
}

const pctVar = (atual: number | null, anterior: number | null) => (atual === null || !anterior ? null : (atual - anterior) / Math.abs(anterior));
const fmtPct = (p: number | null) => (p === null ? "—" : `${p > 0 ? "+" : ""}${numero(p * 100, 1, 1)}%`);

/** Tabela do relatório síntese: mês a mês, ano anterior × ano escolhido, variação e acumulados. */
function TabelaSintese({ s }: { s: Sintese }) {
  let acA = 0;
  let acB = 0;
  const linhas = s.meses.map((m) => {
    if (m.atual !== null) acA += m.atual;
    if (m.anterior !== null) acB += m.anterior;
    return { ...m, acA: m.atual !== null || acA ? acA : null, acB: m.anterior !== null || acB ? acB : null };
  });
  const comValor = (k: "atual" | "anterior") => s.meses.filter((m) => m[k] !== null);
  const total = (k: "atual" | "anterior") => comValor(k).reduce((t, m) => t + (m[k] ?? 0), 0);
  const media = (k: "atual" | "anterior") => (comValor(k).length ? Math.round(total(k) / comValor(k).length) : null);
  const melhor = (k: "atual" | "anterior") => comValor(k).reduce<(typeof s.meses)[number] | null>((b, m) => (!b || (m[k] ?? 0) > (b[k] ?? 0) ? m : b), null);
  const v = (x: number | null) => (x === null ? "—" : kz(x));
  const corVar = (x: number | null) => (x === null ? "" : x < 0 ? "text-danger" : x > 0 ? "text-ok" : "");
  return (
    <>
      <thead>
        <tr>
          <Th>Mês</Th>
          <Th className="text-right">{s.anterior}</Th>
          <Th className="text-right">{s.ano}</Th>
          <Th className="text-right">Variação</Th>
          <Th className="text-right">Var. %</Th>
          <Th className="text-right">Acumulado {s.anterior}</Th>
          <Th className="text-right">Acumulado {s.ano}</Th>
        </tr>
      </thead>
      <tbody>
        {linhas.map((m) => {
          const dif = m.atual !== null && m.anterior !== null ? m.atual - m.anterior : null;
          const p = pctVar(m.atual, m.anterior);
          // mês em curso: valor parcial, a variação ainda não é comparável
          const cor = (x: number | null) => (s.mes_em_curso === m.mes ? "text-ink-3" : corVar(x));
          return (
            <tr key={m.mes}>
              <Td>
                <span className="inline-flex items-center gap-2">
                  {MESES[m.mes - 1]}
                  {s.mes_em_curso === m.mes && <Badge tone="accent">em curso</Badge>}
                </span>
              </Td>
              <Td className="num text-right text-ink-2">{v(m.anterior)}</Td>
              <Td className="num text-right font-medium">{v(m.atual)}</Td>
              <Td className={cn("num text-right", cor(dif))}>{dif === null ? "—" : `${dif > 0 ? "+" : ""}${kz(dif)}`}</Td>
              <Td className={cn("num text-right", cor(p))}>{fmtPct(p)}</Td>
              <Td className="num text-right text-ink-2">{v(m.acB)}</Td>
              <Td className="num text-right">{v(m.acA)}</Td>
            </tr>
          );
        })}
      </tbody>
      <tfoot>
        <tr className="font-semibold">
          <Td>Total do ano</Td>
          <Td className="num text-right">{kz(total("anterior"))}</Td>
          <Td className="num text-right">{kz(total("atual"))}</Td>
          <Td className={cn("num text-right", corVar(total("atual") - total("anterior")))}>{kz(total("atual") - total("anterior"))}</Td>
          <Td className="num text-right">{fmtPct(pctVar(total("atual"), total("anterior")))}</Td>
          <Td />
          <Td />
        </tr>
        <tr className="text-ink-2">
          <Td>Média mensal</Td>
          <Td className="num text-right">{v(media("anterior"))}</Td>
          <Td className="num text-right">{v(media("atual"))}</Td>
          <Td colSpan={4} />
        </tr>
        <tr className="text-ink-2">
          <Td>Melhor mês</Td>
          <Td className="text-right">{melhor("anterior") ? `${MESES[melhor("anterior")!.mes - 1]}` : "—"}</Td>
          <Td className="text-right">{melhor("atual") ? `${MESES[melhor("atual")!.mes - 1]}` : "—"}</Td>
          <Td colSpan={4} />
        </tr>
      </tfoot>
    </>
  );
}

export default function Relatorios() {
  const [sp] = useSearchParams();
  const [vista, setVista] = useState<Vista>("dia");
  const categoria = CATEGORIAS.find((c) => c.vistas.includes(vista)) ?? CATEGORIAS[0];
  // ?agrupar=<vista>: os itens de relatório do menu (Total por Dia, Mapa de Imposto…) abrem a vista certa
  useEffect(() => {
    const v = VISTAS.find((x) => x.id === sp.get("agrupar"));
    if (v) setVista(v.id);
  }, [sp]);
  const [de, setDe] = useState(inicioMesISO());
  const [ate, setAte] = useState(hojeISO());
  function escolher(v: Vista) {
    setVista(v);
    setVoltar([]);
    // «Por mês» com um período de um só mês mostraria uma linha: passa a ser o ano até hoje
    if ((v === "mes" || v === "mes_armazem") && de.slice(0, 7) === ate.slice(0, 7)) setDe(`${ate.slice(0, 4)}-01-01`);
  }
  const sessao = useSession((s) => s.sessao);
  const saftParam = sp.get("saft");
  const [entidade, setEntidade] = useState<Entidade | null>(null);
  // Uma loja (armazém) e um canal: «balcao» = programa e POS; «api» = loja online e outras integrações
  const armazens = useTabelas().data?.armazens ?? [];
  const [armazemId, setArmazemId] = useState(0);
  const [canal, setCanal] = useState<"" | "api" | "balcao" | "kigest">("");
  const filtros = { armazem_id: armazemId || null, canal: canal || null };
  const sintese = vista === "sintese";
  const [ano, setAno] = useState(new Date().getFullYear());
  // abrir um mês nos seus dias, e um dia nos seus documentos; o caminho de volta fica à mão
  const [voltar, setVoltar] = useState<{ vista: Vista; de: string; ate: string }[]>([]);
  function abrirLinha(chave: string) {
    setVoltar((v) => [...v, { vista, de, ate }]);
    if (vista === "mes") {
      const [a, m] = chave.split("-").map(Number);
      const fim = `${chave}-${String(new Date(a, m, 0).getDate()).padStart(2, "0")}`;
      setDe(`${chave}-01`);
      setAte(fim > hojeISO() ? hojeISO() : fim);
      setVista("dia");
    } else {
      setDe(chave);
      setAte(chave);
      setVista("documento");
    }
  }
  function recuar() {
    const p = voltar[voltar.length - 1];
    if (!p) return;
    setVista(p.vista);
    setDe(p.de);
    setAte(p.ate);
    setVoltar((v) => v.slice(0, -1));
  }
  const { data: brutas = [], isFetching } = useQuery({
    queryKey: ["relatorio", vista, de, ate, entidade?.id ?? 0, armazemId, canal],
    queryFn: () => call<Linha[]>("relatorios.vendas", { de, ate, agrupar: vista, entidade_id: entidade?.id ?? null, ...filtros }),
    placeholderData: (p) => p,
    enabled: !sintese,
  });
  const qSintese = useQuery({
    queryKey: ["relatorio-sintese", ano, armazemId, canal],
    queryFn: () => call<Sintese>("relatorios.sintese", { ano, ...filtros }),
    placeholderData: (p) => p,
    enabled: sintese,
  });
  const anos = Array.from(new Set([new Date().getFullYear(), ano, ...(qSintese.data?.anos ?? [])])).sort((a, b) => b - a);
  // a margem em percentagem do líquido; sem custo na ficha, o lucro seria tudo e a margem não diz nada
  const linhas = useMemo<Linha[]>(() => brutas.map((l) => (l.lucro === undefined || l.lucro === null ? l : { ...l, margem: l.liquido && l.lucro !== l.liquido ? (l.lucro / l.liquido) * 100 : null })), [brutas]);
  const has = (k: keyof Linha) => linhas.some((l) => l[k] !== undefined && l[k] !== null);
  const { ordenados, cab } = useOrdenacao(linhas, (l, k: keyof Linha) => l[k]);
  // SAF-T de inventários: abre-se pelo botão ou pelo menu (?saft=inventario)
  const [inventario, setInventario] = useState(false);
  useEffect(() => {
    if (sp.get("saft") === "inventario") setInventario(true);
  }, [sp]);
  const soma = (k: keyof Linha) => linhas.reduce((s, l) => s + (Number(l[k]) || 0), 0);
  const comMargem = linhas.filter((l) => l.margem !== null && l.margem !== undefined);
  const margemTotal = comMargem.length ? (comMargem.reduce((s, l) => s + (l.lucro ?? 0), 0) / comMargem.reduce((s, l) => s + (l.liquido ?? 0), 0)) * 100 : null;
  const pct1 = (x: number | null | undefined) => (x === null || x === undefined || !Number.isFinite(x) ? "—" : `${numero(x, 1, 1)}%`);
  const titulo = VISTAS.find((v) => v.id === vista)!.label;
  const totalGeral = soma("total");
  const comPeso = COM_PESO.includes(vista) && linhas.length > 1 && totalGeral > 0;
  const abre = vista === "dia" || vista === "mes";
  // com a margem e a parte do total, o IVA só cabe num ecrã largo (no papel e no Excel vai sempre)
  const ivaSoLargo = comPeso && has("lucro") ? "hidden 2xl:table-cell print:table-cell" : undefined;
  const nFiltros = Number(!!entidade) + Number(!!armazemId) + Number(!!canal);
  const [exportando, setExportando] = useState<"" | "F" | "A" | "E">("");

  async function exportarSaft() {
    setExportando("F");
    try {
      const r = await call<{ ficheiro: string; facturas: number; recibos: number }>("saft.exportar", { de, ate });
      toast.success(`SAF-T de facturação gerado: ${r.facturas} facturas, ${r.recibos} recibos`, { description: r.ficheiro, duration: 10000 });
      await levarFicheiro(r.ficheiro);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExportando("");
    }
  }

  async function exportarSaftCompras() {
    setExportando("A");
    try {
      const r = await call<{ ficheiro: string; documentos: number; fornecedores: number; sem_assinatura: number }>("saft.exportarCompras", { de, ate });
      toast.success(`SAF-T de aquisição gerado: ${r.documentos} documentos de ${r.fornecedores} fornecedores`, { description: r.ficheiro, duration: 10000 });
      await levarFicheiro(r.ficheiro);
      if (r.sem_assinatura) toast.warning(`${r.sem_assinatura} documento(s) de fornecedor sem os 4 caracteres de assinatura (exportados com "0").`, { duration: 10000 });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExportando("");
    }
  }

  /** SAF-T de «Faturação para o Estado»: só documentos de entidades públicas. */
  async function exportarSaftEstado() {
    setExportando("E");
    try {
      const r = await call<{ ficheiro: string; facturas: number }>("saft.exportarEstado", { de, ate });
      if (!r.facturas) toast.warning("Não há documentos de entidades públicas no período.", { duration: 8000 });
      else {
        toast.success(`SAF-T do Estado gerado: ${r.facturas} documentos`, { description: r.ficheiro, duration: 10000 });
        await levarFicheiro(r.ficheiro);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExportando("");
    }
  }

  const descricaoFiltros =
    (armazemId ? ` — ${armazens.find((a) => a.id === armazemId)?.nome ?? "loja"}` : "") +
    (canal === "api" ? " — loja online e API" : canal === "balcao" ? " — balcão" : canal === "kigest" ? " — histórico do KIGEST" : "");
  const primeiraColuna = vista === "dia" ? "Dia" : vista === "mes" ? "Mês" : titulo.replace("Por ", "").replace(/^\w/, (c) => c.toUpperCase());

  /** O mapa à vista, com as mesmas colunas, num livro Excel (números e datas como tal). */
  function exportarRelatorio() {
    const colunas: { t: string; v: (l: Linha) => CelulaXL; total?: CelulaXL }[] = [
      { t: primeiraColuna, v: (l) => (vista === "dia" ? dataXL(l.chave) : vista === "mes" ? mesAno(l.chave) : l.chave), total: "Total" },
      ...(has("docs") ? [{ t: "Docs", v: (l: Linha) => l.docs, total: soma("docs") }] : []),
      ...(has("quantidade") ? [{ t: "Quantidade", v: (l: Linha) => l.quantidade, total: soma("quantidade") }] : []),
      ...(has("liquido") ? [{ t: "Líquido", v: (l: Linha) => kzXL(l.liquido), total: kzXL(soma("liquido")) }] : []),
      ...(has("iva") ? [{ t: "IVA", v: (l: Linha) => kzXL(l.iva), total: kzXL(soma("iva")) }] : []),
      { t: "Total", v: (l) => kzXL(l.total), total: kzXL(soma("total")) },
      ...(has("lucro") ? [{ t: "Margem bruta", v: (l: Linha) => kzXL(l.lucro), total: kzXL(soma("lucro")) }] : []),
      ...(has("margem") ? [{ t: "Margem %", v: (l: Linha) => (typeof l.margem === "number" ? Math.round(l.margem * 10) / 10 : ""), total: margemTotal === null ? "" : Math.round(margemTotal * 10) / 10 }] : []),
      ...(has("irt") ? [{ t: "IRT Grupo C", v: (l: Linha) => kzXL(l.irt), total: kzXL(soma("irt")) }] : []),
    ];
    exportarExcel(
      `Relatorio-${vista}-${de}-a-${ate}.xlsx`,
      [colunas.map((c) => c.t), ...(ordenados ?? []).map((l) => colunas.map((c) => c.v(l))), colunas.map((c) => c.total ?? "")],
      { titulo: `${titulo} — ${data(de)} a ${data(ate)}${entidade ? ` — ${entidade.nome}` : ""}${descricaoFiltros}`, folha: titulo },
    );
  }

  const corpo = (
    <>
      <thead>
        <tr>
          <Th {...cab("chave")}>{primeiraColuna}</Th>
          {has("docs") && (
            <Th className="text-right" {...cab("docs")}>
              Docs
            </Th>
          )}
          {has("quantidade") && (
            <Th className="text-right" {...cab("quantidade")}>
              Quantidade
            </Th>
          )}
          {has("liquido") && (
            <Th className="text-right" {...cab("liquido")}>
              Líquido
            </Th>
          )}
          {has("iva") && (
            <Th className={cn("text-right", ivaSoLargo)} {...cab("iva")}>
              IVA
            </Th>
          )}
          <Th className="text-right" {...cab("total")}>
            Total
          </Th>
          {has("lucro") && (
            <Th className="text-right" {...cab("lucro")}>
              Margem bruta
            </Th>
          )}
          {has("margem") && (
            <Th className="whitespace-nowrap text-right" {...cab("margem")}>
              Margem %
            </Th>
          )}
          {comPeso && <Th className="w-36 whitespace-nowrap">Parte do total</Th>}
          {has("irt") && (
            <Th className="text-right" {...cab("irt")}>
              IRT Grupo C
            </Th>
          )}
        </tr>
      </thead>
      <tbody>
        {(ordenados ?? []).map((l) => (
          <tr key={l.chave} className={cn(abre && "cursor-pointer hover:bg-sunken/60")} onClick={abre ? () => abrirLinha(l.chave) : undefined} title={abre ? (vista === "dia" ? "Ver os documentos deste dia" : "Ver os dias deste mês") : undefined}>
            <Td className={cn(vista === "artigo" && "min-w-52")}>{vista === "artigo" ? <Artigo chave={l.chave} /> : vista === "documento" ? l.chave.replace(/^\d{4}-\d{2}-\d{2}/, (d) => data(d)) : vista === "dia" ? data(l.chave) : vista === "mes" ? mesAno(l.chave) : l.chave}</Td>
            {has("docs") && <Td className="num text-right">{l.docs}</Td>}
            {has("quantidade") && <Td className="num text-right">{qtd(l.quantidade)}</Td>}
            {has("liquido") && <Td className="num text-right">{kz(l.liquido)}</Td>}
            {has("iva") && <Td className={cn("num text-right", ivaSoLargo)}>{kz(l.iva)}</Td>}
            <Td className="num text-right font-medium">{kz(l.total)}</Td>
            {has("lucro") && <Td className={cn("num text-right", (l.lucro ?? 0) < 0 && "text-danger")}>{kz(l.lucro)}</Td>}
            {has("margem") && (
              <Td className={cn("num text-right", (l.margem ?? 0) < 0 ? "text-danger" : "text-ink-2")}>
                <span title={l.margem === null ? "Sem custo na ficha do artigo" : undefined}>{pct1(l.margem)}</span>
              </Td>
            )}
            {comPeso && (
              <Td>
                <span className="flex items-center gap-2">
                  <BarraParte parte={l.total / totalGeral} className="print:hidden" />
                  <span className="num w-12 shrink-0 text-right text-[12.5px] text-ink-2">{pct1((l.total / totalGeral) * 100)}</span>
                </span>
              </Td>
            )}
            {has("irt") && <Td className="num text-right font-medium">{kz(l.irt)}</Td>}
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="font-semibold">
          <Td>Total</Td>
          {has("docs") && <Td className="num text-right">{soma("docs")}</Td>}
          {has("quantidade") && <Td className="num text-right">{qtd(soma("quantidade"))}</Td>}
          {has("liquido") && <Td className="num text-right">{kz(soma("liquido"))}</Td>}
          {has("iva") && <Td className={cn("num text-right", ivaSoLargo)}>{kz(soma("iva"))}</Td>}
          <Td className="num text-right">{kz(soma("total"))}</Td>
          {has("lucro") && <Td className="num text-right">{kz(soma("lucro"))}</Td>}
          {has("margem") && <Td className="num text-right">{pct1(margemTotal)}</Td>}
          {comPeso && <Td />}
          {has("irt") && <Td className="num text-right">{kz(soma("irt"))}</Td>}
        </tr>
      </tfoot>
    </>
  );

  return (
    <>
      <PageHeader
        title="Relatórios"
        subtitle="Análise de vendas (facturas e notas de crédito, excluindo anulados)"
        actions={
          <>
            <Popover
              className="w-72"
              botao={({ alternar }) => (
                <Button variant={saftParam ? "primary" : "secondary"} loading={!!exportando} onClick={alternar}>
                  <FileCode2 className="size-4" /> SAF-T (AO) <ChevronDown className="size-3.5 opacity-80" />
                </Button>
              )}
            >
              {(fechar) => (
                <>
                  <div className="px-3 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-3">Do período {data(de)} a {data(ate)}</div>
                  {(
                    [
                      ["1", "Facturação", exportarSaft],
                      ["compras", "Aquisição (compras)", exportarSaftCompras],
                      ["estado", "Facturação ao Estado", exportarSaftEstado],
                    ] as const
                  ).map(([id, label, f]) => (
                    <MenuItem
                      key={id}
                      icon={FileCode2}
                      onClick={() => {
                        fechar();
                        f();
                      }}
                    >
                      <span className={cn(saftParam === id && "font-semibold text-brand")}>{label}</span>
                    </MenuItem>
                  ))}
                  <div className="my-1 h-px bg-line" />
                  <MenuItem
                    icon={PackageSearch}
                    onClick={() => {
                      fechar();
                      setInventario(true);
                    }}
                  >
                    Inventários (existências a 31/12)
                  </MenuItem>
                </>
              )}
            </Popover>
            <Button variant="secondary" onClick={exportarRelatorio} disabled={sintese || !linhas.length}>
              <FileSpreadsheet className="size-4" /> Excel
            </Button>
            <Button variant="secondary" onClick={imprimir}>
              <Printer className="size-4" /> Imprimir
            </Button>
          </>
        }
      />
      {inventario && <InventarioSaft onClose={() => setInventario(false)} />}
      <div className="mb-3 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line">
        {CATEGORIAS.map((c) => (
          <button
            key={c.id}
            onClick={() => escolher(c.vistas.includes(vista) ? vista : c.vistas[c.id === "vendas" ? 1 : 0])}
            className={cn("-mb-px whitespace-nowrap border-b-2 px-4 py-2.5", categoria.id === c.id ? "border-brand font-medium text-ink" : "border-transparent text-ink-2 hover:text-ink")}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="mb-4 inline-flex flex-wrap gap-1 rounded-lg bg-sunken p-1">
        {categoria.vistas.map((id) => (
          <button
            key={id}
            onClick={() => escolher(id)}
            className={cn("rounded-md px-3 py-1.5 text-[13px]", vista === id ? "bg-surface font-medium shadow-sm" : "text-ink-2 hover:text-ink")}
          >
            {VISTAS.find((v) => v.id === id)!.label}
          </button>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        {sintese ? (
          <>
            <span className="text-[13px] text-ink-2">Ano</span>
            <Select className="w-32" value={String(ano)} onChange={(e) => setAno(Number(e.target.value))}>
              {anos.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </Select>
            <span className="text-[13px] text-ink-3">comparado com {ano - 1}</span>
          </>
        ) : (
          <>
            <PeriodoRapido
              de={de}
              ate={ate}
              onChange={(d, a) => {
                setDe(d);
                setAte(a);
                setVoltar([]);
              }}
            />
            <div className="flex items-center gap-2">
              <InputData className="w-36" value={de} onChange={(e) => setDe(e.target.value)} />
              <span className="text-ink-3">até</span>
              <InputData className="w-36" value={ate} onChange={(e) => setAte(e.target.value)} />
            </div>
          </>
        )}
        {/* o que está a filtrar vê-se sem abrir o menu, e tira-se num toque */}
        {entidade && !sintese && <FiltroActivo onTirar={() => setEntidade(null)}>{entidade.nome}</FiltroActivo>}
        {!!armazemId && <FiltroActivo onTirar={() => setArmazemId(0)}>{armazens.find((a) => a.id === armazemId)?.nome ?? "Loja"}</FiltroActivo>}
        {canal && <FiltroActivo onTirar={() => setCanal("")}>{canal === "api" ? "Loja online" : canal === "balcao" ? "Balcão" : "Histórico do KIGEST"}</FiltroActivo>}
        <div className="ml-auto">
          <Popover
            className="w-80 max-w-[90vw] p-4"
            botao={({ aberto, alternar }) => (
              <Button variant="secondary" onClick={alternar} aria-expanded={aberto}>
                <Filter className="size-4" /> Filtrar
                {nFiltros > 0 && <span className="num grid size-5 place-items-center rounded-full bg-brand text-[11.5px] text-white">{nFiltros}</span>}
              </Button>
            )}
          >
            {(fechar) => (
              <div className="space-y-3">
                {!sintese && <EntidadePicker tipo="C" label="Cliente" valor={entidade} onChange={setEntidade} />}
                {armazens.length > 1 && (
                  <Field label="Loja (armazém)">
                    <Select value={String(armazemId)} onChange={(e) => setArmazemId(Number(e.target.value))}>
                      <option value="0">Todas as lojas</option>
                      {armazens.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.nome}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
                <Field label="Onde se vendeu">
                  <Select value={canal} onChange={(e) => setCanal(e.target.value as "" | "api" | "balcao" | "kigest")}>
                    <option value="">Em todo o lado</option>
                    <option value="balcao">Balcão (programa e POS)</option>
                    <option value="api">Loja online e API</option>
                    <option value="kigest">Histórico do KIGEST</option>
                  </Select>
                </Field>
                <div className="flex justify-between gap-2 pt-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!nFiltros}
                    onClick={() => {
                      setEntidade(null);
                      setArmazemId(0);
                      setCanal("");
                    }}
                  >
                    Limpar
                  </Button>
                  <Button size="sm" onClick={fechar}>
                    Ver
                  </Button>
                </div>
              </div>
            )}
          </Popover>
        </div>
      </div>
      {voltar.length > 0 && (
        <button type="button" onClick={recuar} className="mb-3 inline-flex items-center gap-1.5 rounded-md text-[13.5px] font-medium text-brand hover:underline">
          <ArrowLeft className="size-4" /> Voltar a «{VISTAS.find((v) => v.id === voltar[voltar.length - 1].vista)!.label}»
        </button>
      )}
      {!SEM_RESUMO.includes(vista) && (
        <ResumoVendas de={de} ate={ate} filtros={{ entidade_id: entidade?.id ?? null, ...filtros }}>
          {abre && <GraficoVendas linhas={linhas} de={de} ate={ate} rotuloMes={mesAno} aoAbrir={abrirLinha} />}
        </ResumoVendas>
      )}
      {vista === "irt_c" && <TaxaGrupoC />}
      {sintese ? (
        <Card className={cn("transition-opacity", qSintese.isFetching && "opacity-60")}>
          {qSintese.data && (
            <Table>
              <TabelaSintese s={qSintese.data} />
            </Table>
          )}
          {!!qSintese.data?.historico_kigest && (
            <p className="border-t border-line px-4 py-2.5 text-[12px] text-ink-3">
              Inclui <span className="num">{kz(qSintese.data.historico_kigest)}</span> de vendas importadas do KIGEST.
            </p>
          )}
        </Card>
      ) : (
        <Card className={cn("transition-opacity", isFetching && "opacity-60")}>
          <Table className="max-h-[calc(100vh-240px)] rounded-xl">{corpo}</Table>
          {!linhas.length && <p className="py-12 text-center text-ink-3">Sem dados no período.</p>}
        </Card>
      )}
      <PrintPortal>
        <div className="p-2 text-[11px] text-black">
          <div className="mb-1 text-[16px] font-bold">{sintese ? `Relatório síntese de vendas ${ano}` : titulo}</div>
          <div className="mb-3">
            {sintese ? `Mês a mês, comparado com ${ano - 1}` : `Período ${data(de)} a ${data(ate)}`}
            {!sintese && entidade ? ` · ${entidade.nome}` : ""}
            {descricaoFiltros.replaceAll(" — ", " · ")} · emitido por {sessao?.nome}
          </div>
          <table className="w-full border-collapse text-left">{sintese ? qSintese.data && <TabelaSintese s={qSintese.data} /> : corpo}</table>
        </div>
      </PrintPortal>
    </>
  );
}

/** «LIV-0001 — O Grande Conflito» → o nome em cima, a referência pequena por baixo. */
function Artigo({ chave }: { chave: string }) {
  const i = chave.indexOf(" — ");
  if (i < 0) return <>{chave}</>;
  return (
    <>
      <span className="block">{chave.slice(i + 3)}</span>
      <span className="font-mono text-[12px] text-ink-3">{chave.slice(0, i)}</span>
    </>
  );
}

function FiltroActivo({ children, onTirar }: { children: ReactNode; onTirar: () => void }) {
  return (
    <span className="inline-flex max-w-56 items-center gap-1 rounded-full bg-brand-50 py-1 pl-3 pr-1 text-[13px] text-brand-700">
      <span className="truncate">{children}</span>
      <button type="button" onClick={onTirar} aria-label="Tirar este filtro" className="grid size-6 shrink-0 place-items-center rounded-full hover:bg-brand/15">
        <X className="size-3.5" />
      </button>
    </span>
  );
}

/** Taxa do IRT Grupo C sobre o volume de vendas (empresário em nome individual / regime simplificado). */
function TaxaGrupoC() {
  const qc = useQueryClient();
  const admin = useSession((s) => s.tem)("sistema.parametrizacao");
  const atual = useQuery({ queryKey: ["irt-c"], queryFn: () => call<{ taxa: number }>("relatorios.irtC") }).data;
  const [taxa, setTaxa] = useState<string | null>(null);
  const valor = taxa ?? String(atual?.taxa ?? "").replace(".", ",");
  async function gravar() {
    try {
      await call("relatorios.irtCGuardar", { taxa: Number(valor.replace(",", ".")) });
      toast.success("Taxa do IRT Grupo C gravada.");
      setTaxa(null);
      qc.invalidateQueries({ queryKey: ["irt-c"] });
      qc.invalidateQueries({ queryKey: ["relatorio"] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <div className="mb-3 flex flex-wrap items-center gap-3 text-[13px] text-ink-2">
      <span>Taxa sobre o volume de vendas sem IVA (%):</span>
      <Input className="num w-24 text-right" value={valor} disabled={!admin} onChange={(e) => setTaxa(e.target.value)} />
      {admin && taxa !== null && (
        <Button size="sm" onClick={gravar}>
          Gravar
        </Button>
      )}
      <span className="text-ink-3">
        6,5% é a taxa do Grupo C mantida no OGE 2026; actividades agrícolas, silvícolas, pecuárias e piscatórias acima de 10 milhões Kz: 10%. Confirme com o seu contabilista.
      </span>
    </div>
  );
}
