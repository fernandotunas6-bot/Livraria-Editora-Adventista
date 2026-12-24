// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ArrowDownToLine, ArrowRightLeft, ArrowUpFromLine, Boxes, FileSpreadsheet, Search, Truck } from "@/icones";
import { call } from "@/lib/api";
import { useDebounce, useTabelas } from "@/lib/hooks";
import { dataXL, exportarExcel, kzXL } from "@/lib/csv";
import { data, dataHora, hojeISO, kz, qtd } from "@/lib/format";
import { useSession } from "@/store/session";
import { Badge, Button, Card, Empty, Input, Modal, PageHeader, Select, Table, Td, Th, cn, useOrdenacao, LinhasCarregando } from "@/components/ui";

interface LinhaStock {
  id: number;
  referencia: string;
  descricao: string;
  unidade: string | null;
  qtd_minima: number;
  qtd_maxima: number;
  custo_medio: number;
  quantidade: number;
  valor_custo: number;
  ultima_entrada: string | null;
  ultima_saida: string | null;
  /** Notas de encomenda de clientes por facturar / encomendas a fornecedores por receber. */
  reservado: number;
  encomendado: number;
  disponivel: number;
}

/** Sem saídas há tanto tempo, está parado na prateleira. */
const DIAS_PARADO = 90;

/** O que se vem cá ver: o que acabou, o que está a acabar, o que tem encomendas e o que não sai. */
const VISTAS = [
  { id: "todos", label: "Todos", vale: () => true, vazio: "Sem artigos" },
  { id: "esgotados", label: "Esgotados", vale: (l: LinhaStock) => l.quantidade <= 0, vazio: "Nada esgotado" },
  { id: "repor", label: "A acabar", vale: (l: LinhaStock) => l.quantidade > 0 && l.quantidade <= l.qtd_minima, vazio: "Nada no mínimo nem abaixo dele" },
  { id: "encomendas", label: "Com encomendas", vale: (l: LinhaStock) => l.reservado > 0 || l.encomendado > 0, vazio: "Sem encomendas pendentes" },
  { id: "parados", label: "Parados", vale: (l: LinhaStock) => l.quantidade > 0 && parado(l), vazio: `Tudo teve saídas nos últimos ${DIAS_PARADO} dias` },
] as const;
type Vista = (typeof VISTAS)[number]["id"];

const dias = (iso: string) => Math.floor((Date.parse(hojeISO()) - Date.parse(iso.slice(0, 10))) / 86_400_000);
/** Nem saiu nem entrou de novo há mais de 90 dias (o que chegou agora ainda não teve tempo de sair). */
const parado = (l: LinhaStock) => {
  const ultimo = [l.ultima_saida, l.ultima_entrada].filter(Boolean).sort().pop();
  return !ultimo || dias(ultimo) >= DIAS_PARADO;
};

export default function Stock() {
  const t = useTabelas().data;
  const nav = useNavigate();
  const tem = useSession((s) => s.tem);
  const [armazem, setArmazem] = useState(1);
  const [q, setQ] = useState("");
  const [vista, setVista] = useState<Vista>("todos");
  const [hist, setHist] = useState<LinhaStock | null>(null);
  const dq = useDebounce(q);
  const lista = useQuery({
    queryKey: ["stock", armazem, dq],
    queryFn: () => call<LinhaStock[]>("stock.listar", { armazem_id: armazem, q: dq }),
    // a existência acompanha as vendas dos postos sem ter de recarregar
    refetchInterval: 20_000,
  });
  const contagens = useMemo(() => new Map(VISTAS.map((v) => [v.id, (lista.data ?? []).filter(v.vale).length])), [lista.data]);
  const aqui = VISTAS.find((v) => v.id === vista)!;
  const visiveis = useMemo(() => lista.data?.filter(aqui.vale), [lista.data, aqui]);
  const valor = visiveis?.reduce((s, l) => s + l.valor_custo, 0) ?? 0;
  const { ordenados, cab } = useOrdenacao(visiveis, (l, k: "artigo" | "qtd" | "minimo" | "custo" | "valor" | "saida") =>
    ({ artigo: l.descricao, qtd: l.quantidade, minimo: l.qtd_minima, custo: l.custo_medio, valor: l.valor_custo, saida: l.ultima_saida })[k],
  );

  function exportar() {
    exportarExcel(
      `Stock-${vista}-${hojeISO()}.xlsx`,
      [
        ["Referência", "Artigo", "Existência", "Reservado", "Disponível", "Encomendado", "Mínimo", "Custo médio", "Valor", "Última entrada", "Última saída"],
        ...(ordenados ?? []).map((l) => [l.referencia, l.descricao, l.quantidade, l.reservado, l.disponivel, l.encomendado, l.qtd_minima, kzXL(l.custo_medio), kzXL(l.valor_custo), l.ultima_entrada ? dataXL(l.ultima_entrada) : "", l.ultima_saida ? dataXL(l.ultima_saida) : ""]),
      ],
      { titulo: `Stock (${aqui.label.toLowerCase()}) — ${t?.armazens.find((a) => a.id === armazem)?.nome ?? ""} — ${data(hojeISO())}`, folha: "Stock" },
    );
  }

  return (
    <>
      <PageHeader
        title="Stock"
        subtitle="Existências por armazém, valorizadas ao custo médio"
        actions={
          <>
            <Button variant="secondary" onClick={() => nav("/documentos/novo/ES")}>
              <ArrowDownToLine className="size-4" /> Entrada
            </Button>
            <Button variant="secondary" onClick={() => nav("/documentos/novo/SS")}>
              <ArrowUpFromLine className="size-4" /> Saída
            </Button>
            <Button variant="secondary" onClick={() => nav("/documentos/novo/TS")}>
              <ArrowRightLeft className="size-4" /> Transferência
            </Button>
            <Button variant="secondary" onClick={exportar} disabled={!ordenados?.length}>
              <FileSpreadsheet className="size-4" /> Excel
            </Button>
          </>
        }
      />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <div className="relative min-w-64 flex-1">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <Input className="pl-9" placeholder="Pesquisar artigo…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select className="w-48" value={armazem} onChange={(e) => setArmazem(Number(e.target.value))}>
            {t?.armazens.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nome}
              </option>
            ))}
          </Select>
          {/* o que acabou e o que está a acabar levam à encomenda ao fornecedor */}
          {(vista === "esgotados" || vista === "repor") && !!contagens.get(vista) && tem("compras.fatura") && (
            <Button size="sm" onClick={() => nav("/compras/sugestao")}>
              <Truck className="size-4" /> Encomendar ao fornecedor
            </Button>
          )}
          <div className="-my-1 flex w-full gap-1.5 overflow-x-auto py-1" role="group" aria-label="O que ver">
            {VISTAS.map((v) => (
              <button
                key={v.id}
                type="button"
                aria-pressed={vista === v.id}
                onClick={() => setVista(v.id)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] transition",
                  vista === v.id ? "border-brand bg-brand text-white" : "border-line-strong bg-surface text-ink-2 hover:border-brand/50 hover:text-ink",
                )}
              >
                {v.label}
                <span className={cn("num text-[12px]", vista === v.id ? "text-white/75" : "text-ink-3")}>{lista.data ? contagens.get(v.id) : "…"}</span>
              </button>
            ))}
          </div>
        </div>
        {visiveis?.length === 0 ? (
          <Empty icon={<Boxes className="size-6" />} title={dq ? "Nenhum artigo encontrado" : aqui.vazio} />
        ) : (
          <Table className="tabela-compacta max-h-[calc(100vh-348px)] min-h-64">
            <thead>
              <tr>
                <Th {...cab("artigo")}>Artigo</Th>
                <Th className="text-right" {...cab("qtd")}>
                  Existência
                </Th>
                <Th className="text-right max-sm:hidden" {...cab("minimo")}>
                  Mínimo
                </Th>
                <Th className="text-right max-sm:hidden" {...cab("custo")}>
                  Custo médio
                </Th>
                <Th className="text-right" {...cab("valor")}>
                  Valor
                </Th>
                <Th className="max-sm:hidden" {...cab("saida")}>Últimos movimentos</Th>
              </tr>
            </thead>
            <tbody>
              {!lista.data && <LinhasCarregando colunas={6} />}
              {ordenados?.map((l) => (
                // carregar na linha abre os movimentos do artigo
                <tr key={l.id} className="cursor-pointer hover:bg-sunken/60" onClick={() => setHist(l)} title="Ver os movimentos do artigo">
                  <Td>
                    <div className="font-medium sm:min-w-[190px]">{l.descricao}</div>
                    <div className="font-mono text-[11.5px] text-ink-3">{l.referencia}</div>
                  </Td>
                  <Td className="num whitespace-nowrap text-right">
                    <div className={cn("font-medium", l.quantidade <= 0 ? "text-danger" : l.quantidade <= l.qtd_minima && "text-accent-ink")}>
                      {qtd(l.quantidade)} {l.unidade}
                    </div>
                    {/* as encomendas, só nas linhas que as têm */}
                    {l.reservado > 0 && (
                      <div className={cn("text-[11.5px]", l.disponivel < 0 ? "font-medium text-danger" : "text-ink-3")} title={`${qtd(l.reservado)} em encomendas de clientes por facturar`}>
                        {l.disponivel < 0 ? `faltam ${qtd(-l.disponivel)} para as encomendas` : `${qtd(l.disponivel)} livres`}
                      </div>
                    )}
                    {l.encomendado > 0 && <div className="text-[11.5px] text-ink-3">{qtd(l.encomendado)} a chegar</div>}
                  </Td>
                  <Td className="num text-right text-ink-2 max-sm:hidden">{l.qtd_minima ? qtd(l.qtd_minima) : "—"}</Td>
                  <Td className="num text-right text-ink-2 max-sm:hidden">{kz(l.custo_medio)}</Td>
                  <Td className="num text-right">{kz(l.valor_custo)}</Td>
                  {/* última entrada e última saída numa coluna: o dia; a hora no balão */}
                  <Td className="whitespace-nowrap text-[12.5px] leading-tight text-ink-2 max-sm:hidden">
                    <div title={l.ultima_entrada ? `Última entrada: ${dataHora(l.ultima_entrada)}` : "Sem entradas"}>↓ {l.ultima_entrada ? data(l.ultima_entrada) : "—"}</div>
                    <div title={l.ultima_saida ? `Última saída: ${dataHora(l.ultima_saida)}` : "Sem saídas"}>↑ {l.ultima_saida ? data(l.ultima_saida) : "—"}</div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <div className="flex justify-between border-t border-line px-5 py-3 text-[13px] text-ink-2">
          <span>{visiveis ? `${visiveis.length} ${visiveis.length === 1 ? "artigo" : "artigos"}` : "…"}</span>
          <span>
            Valor do stock: <b className="num text-ink">{kz(valor)}</b>
          </span>
        </div>
      </Card>
      {hist && <Movimentos artigo={hist} armazem={armazem} onClose={() => setHist(null)} />}
    </>
  );
}

function Movimentos({ artigo, armazem, onClose }: { artigo: LinhaStock; armazem: number; onClose: () => void }) {
  const { data } = useQuery({
    queryKey: ["movimentos", artigo.id, armazem],
    queryFn: () =>
      call<{ id: number; data_hora: string; quantidade: number; saldo: number; custo: number; numero_doc: string | null; descricao: string; armazem: string }[]>(
        "stock.movimentos",
        { artigo_id: artigo.id, armazem_id: armazem },
      ),
  });
  return (
    <Modal open onClose={onClose} title={`Extracto de movimentos — ${artigo.descricao}`} width="max-w-4xl">
      <Table className="max-h-[60vh]">
        <thead>
          <tr>
            <Th>Data</Th>
            <Th>Documento</Th>
            <Th>Armazém</Th>
            <Th className="text-right">Entrada</Th>
            <Th className="text-right">Saída</Th>
            <Th className="text-right">Saldo</Th>
            <Th className="text-right">Custo médio</Th>
          </tr>
        </thead>
        <tbody>
          {data?.map((m) => (
            <tr key={m.id}>
              <Td className="text-ink-2">{dataHora(m.data_hora)}</Td>
              <Td>{m.numero_doc ?? <Badge>{m.descricao}</Badge>}</Td>
              <Td className="text-ink-2">{m.armazem}</Td>
              <Td className="num text-right text-ok">{m.quantidade > 0 ? qtd(m.quantidade) : ""}</Td>
              <Td className="num text-right text-danger">{m.quantidade < 0 ? qtd(-m.quantidade) : ""}</Td>
              <Td className="num text-right font-medium">{qtd(m.saldo)}</Td>
              <Td className="num text-right text-ink-2">{kz(m.custo)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {data?.length === 0 && <p className="py-8 text-center text-ink-3">Sem movimentos.</p>}
    </Modal>
  );
}
