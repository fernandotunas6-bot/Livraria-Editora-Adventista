// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, FileText, FolderOpen, History, Lock, Plus, Printer, ShoppingCart, Sigma, Trash2, Wallet } from "@/icones";
import { call } from "@/lib/api";
import { useFundoAnterior, useTabelas, useTalao58 } from "@/lib/hooks";
import { dataHora, extenso, kz, kzNum, parseKz, qtd } from "@/lib/format";
import { tudoSeleccionado } from "@/lib/campos";
import { imprimir } from "@/lib/print";
import type { CaixaResumo } from "@/lib/types";
import { useSession } from "@/store/session";
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Segmentado, Select, Stat, Table, Td, Th, cn, Carregando } from "@/components/ui";
import { PrintPortal } from "@/components/DocumentoPrint";
import { FechoA4 } from "@/components/FechoA4";
import { ResumoDoPeriodo, type FiltrosFechos } from "@/components/FechoPeriodo";
import { useEmpresa } from "@/components/PrintCabecalho";

interface SessaoLista {
  id: number;
  posto: string | null;
  utilizador: string;
  aberta_em: string;
  fechada_em: string | null;
  valor_inicial: number;
  valor_contado: number | null;
  estado: string;
  total_vendido: number;
  numero_z?: number | null;
  /** o total das vendas online que o fecho incluiu (à parte da gaveta) */
  online_total?: number;
  /** o fecho arquivado: 1 se é de antes do arquivo, refeito com os valores do dia do arquivo */
  reconstruido?: number | null;
  fecho_id?: number | null;
}

export default function Caixa() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const tem = useSession((s) => s.tem);
  const { data: c, refetch, isSuccess } = useQuery({ queryKey: ["caixa"], queryFn: () => call<CaixaResumo | null>("caixa.estado") });
  const [mov, setMov] = useState(false);
  // talão de um movimento (vale de caixa): logo a seguir a registar ou para reimprimir
  const [vale, setVale] = useState<{ id: number; imprimir: boolean } | null>(null);
  const [fechar, setFechar] = useState(false);
  const [relatorio, setRelatorio] = useState<CaixaResumo | null>(null);
  const [historico, setHistorico] = useState(false);
  // o fundo proposto é o da última abertura deste posto; escrevendo-se outro, vale o que se escreve
  const fundoAnterior = useFundoAnterior(isSuccess && !c);
  const [escrito, setInicial] = useState<string | null>(null);
  const inicial = escrito ?? (fundoAnterior === null ? "0,00" : (fundoAnterior / 100).toFixed(2).replace(".", ","));

  async function abrir() {
    try {
      await call("caixa.abrir", { valor_inicial: parseKz(inicial) });
      setInicial(null);
      refetch();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  // a leitura X: o relatório do caixa aberto a meio do dia, sem o fechar (fica na auditoria, numerada)
  async function leituraX() {
    try {
      setRelatorio(await call<CaixaResumo>("caixa.leituraX"));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const acoesTopo = (
    <Button variant="secondary" onClick={() => setHistorico(true)}>
      <History className="size-4" /> Fechos anteriores
    </Button>
  );

  return (
    <>
      {!isSuccess ? (
        // ainda sem resposta: não se mostra «Caixa fechado» (levava a abrir o caixa outra vez)
        <>
          <PageHeader title="Caixa" subtitle="A ver o estado do caixa…" />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-[118px] animate-pulse rounded-2xl bg-sunken/60" />
            ))}
          </div>
        </>
      ) : !c ? (
        <>
          <PageHeader title="Caixa" subtitle="Abertura, movimentos e fecho de caixa" actions={acoesTopo} />
          <Card className="mx-auto max-w-lg">
            <Empty
              icon={<Wallet className="size-6" />}
              title="Caixa fechado"
              text="Abra o caixa com o fundo de maneio para começar a vender."
              action={
                <div className="flex items-end gap-2">
                  <Field label="Fundo de maneio">
                    <Input className="num w-40 text-right" value={inicial} onChange={(e) => setInicial(e.target.value)} {...tudoSeleccionado} onKeyDown={(e) => e.key === "Enter" && abrir()} />
                  </Field>
                  <Button onClick={abrir}>Abrir caixa</Button>
                </div>
              }
            />
          </Card>
        </>
      ) : (
        <>
          <PageHeader
            title="Caixa"
            subtitle={`${c.sessao.posto ?? "Posto"} · aberto por ${c.sessao.utilizador} em ${dataHora(c.sessao.aberta_em)}`}
            actions={
              <>
                {acoesTopo}
                {tem("caixa.movimentos") && (
                  <Button variant="secondary" onClick={() => setMov(true)}>
                    Entrada / Saída de dinheiro
                  </Button>
                )}
                <Button variant="secondary" onClick={() => nav("/pos")}>
                  <ShoppingCart className="size-4" /> POS
                </Button>
                {(c.cego ? tem("caixa.ver_totais") : tem("pos.fecho_caixa") || tem("caixa.ver_totais")) && (
                  <Button variant="secondary" onClick={leituraX} title="O relatório do caixa como está agora, sem o fechar">
                    <FileText className="size-4" /> Leitura X
                  </Button>
                )}
                {tem("pos.fecho_caixa") && (
                  <Button variant="danger" onClick={() => setFechar(true)}>
                    <Lock className="size-4" /> Fechar caixa
                  </Button>
                )}
              </>
            }
          />
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <Stat label="Fundo de maneio" value={kz(c.sessao.valor_inicial)} />
            <Stat label="Total recebido" value={c.cego ? "—" : kz(c.total_vendido)} hint={`${c.documentos} documentos`} />
            <Stat label="Entradas / Saídas" value={kz(c.entradas - c.saidas)} hint={`+${kz(c.entradas)} · −${kz(c.saidas)}`} tone="accent" />
            <Stat
              label="Esperado na gaveta"
              value={c.cego ? "Fecho cego" : kz(c.numerario_esperado)}
              hint={
                c.cego
                  ? "Os totais aparecem no relatório depois de fechar"
                  : c.moedas_estrangeiras?.length
                    ? `E ainda: ${c.moedas_estrangeiras.map((m) => `${kzNum(m.valor)} ${m.moeda}`).join(" · ")}`
                    : undefined
              }
              tone="ok"
              icon={<Wallet className="size-4" />}
            />
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card>
              <div className="px-5 pt-4 font-semibold">Recebimentos por modo de pagamento</div>
              <Table>
                <tbody>
                  {/* só as formas que receberam (no fecho cego vêm todas, sem valor; antes da primeira venda, o numerário) */}
                  {c.por_modo
                    .filter((m) => m.total !== 0 || (m.codigo === "NU" && !c.por_modo.some((x) => x.total)))
                    .map((m) => (
                      <tr key={m.codigo}>
                        <Td>{m.descricao}</Td>
                        <Td className="num text-right font-medium">{m.total === null ? "—" : kz(m.total)}</Td>
                      </tr>
                    ))}
                </tbody>
              </Table>
            </Card>
            <Card>
              <div className="px-5 pt-4 font-semibold">Movimentos de caixa</div>
              <Table>
                <tbody>
                  {c.movimentos.map((m) => (
                    <tr key={m.id}>
                      <Td className="text-ink-2">{dataHora(m.data_hora)}</Td>
                      <Td>
                        <span className="inline-flex items-center gap-1.5">
                          {m.tipo === "ENTRADA" ? <ArrowDownLeft className="size-4 text-ok" /> : <ArrowUpRight className="size-4 text-danger" />}
                          {m.descricao}
                        </span>
                        {m.rubrica && <span className="ml-2 text-[12px] text-ink-3">{m.rubrica}</span>}
                        {m.beneficiario && <span className="block text-[12px] text-ink-3">{m.tipo === "ENTRADA" ? "Recebido de" : "Entregue a"} {m.beneficiario}</span>}
                      </Td>
                      <Td className={cn("num text-right", m.tipo === "ENTRADA" ? "text-ok" : "text-danger")}>
                        {m.tipo === "ENTRADA" ? "+" : "−"}
                        {kz(m.valor)}
                      </Td>
                      <Td className="w-8 text-right">
                        <button title="Imprimir o talão (vale de caixa)" onClick={() => setVale({ id: m.id, imprimir: false })} className="rounded-md p-1.5 text-ink-3 hover:bg-sunken hover:text-ink">
                          <Printer className="size-4" />
                        </button>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              {!c.movimentos.length && (
                <Empty icon={<ArrowLeftRight className="size-6" />} title="Sem movimentos de caixa" text="As entradas e saídas de dinheiro (fundo, sangrias, pagamentos em numerário) aparecem aqui." />
              )}
            </Card>
          </div>
        </>
      )}

      {mov && (
        <Movimento
          onClose={() => setMov(false)}
          onDone={(id, comTalao) => {
            setMov(false);
            refetch();
            if (id && comTalao) setVale({ id, imprimir: true });
          }}
        />
      )}
      {vale && <TalaoVale id={vale.id} imprimirLogo={vale.imprimir} onClose={() => setVale(null)} />}
      {fechar && c && (
        <Fechar
          resumo={c}
          onClose={() => setFechar(false)}
          onDone={(r) => {
            setFechar(false);
            setRelatorio(r);
            qc.setQueryData(["caixa"], null);
            qc.invalidateQueries({ queryKey: ["caixa-fundo"] });
          }}
        />
      )}
      {historico && (
        <Historico
          onClose={() => setHistorico(false)}
          onAbrir={async (id) => {
            try {
              setRelatorio(await call<CaixaResumo>("caixa.obter", { id }));
            } catch (e) {
              toast.error((e as Error).message);
            }
          }}
        />
      )}
      {relatorio && <RelatorioFecho r={relatorio} onClose={() => setRelatorio(null)} />}
    </>
  );
}

interface LinhaVale {
  chave: number;
  descricao: string;
  rubrica: string;
  valor: string;
}

/** Entrada ou saída de dinheiro: uma ou várias linhas (ex.: combustível, água), a quem se entregou e o talão. */
function Movimento({ onClose, onDone }: { onClose: () => void; onDone: (movimentoId: number | null, comTalao: boolean) => void }) {
  const modos = useTabelas().data?.modos_pagamento ?? [];
  const [tipo, setTipo] = useState<"SAIDA" | "ENTRADA">("SAIDA");
  const [modo, setModo] = useState("NU");
  const [beneficiario, setBeneficiario] = useState("");
  const [linhas, setLinhas] = useState<LinhaVale[]>([{ chave: 1, descricao: "", rubrica: "", valor: "" }]);
  const [comTalao, setComTalao] = useState(true);
  const [busy, setBusy] = useState(false);
  const total = linhas.reduce((t, l) => t + parseKz(l.valor || "0"), 0);
  const mudar = (chave: number, m: Partial<LinhaVale>) => setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...m } : l)));

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const usadas = linhas.filter((l) => l.descricao.trim() || l.valor.trim());
    if (!usadas.length) return toast.error("Indique a descrição e o valor.");
    setBusy(true);
    try {
      const r = await call<{ movimento_id?: number }>("caixa.movimento", {
        tipo,
        modo,
        beneficiario,
        linhas: usadas.map((l) => ({ descricao: l.descricao, rubrica: l.rubrica, valor: parseKz(l.valor || "0") })),
      });
      toast.success(tipo === "SAIDA" ? `Saída de ${kz(total)} registada.` : `Entrada de ${kz(total)} registada.`);
      onDone(r.movimento_id ?? null, comTalao);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Entrada / saída de dinheiro" width="max-w-xl">
      <form onSubmit={guardar} className="space-y-4">
        <Segmentado
          valor={tipo}
          onChange={setTipo}
          opcoes={[
            { id: "SAIDA", label: "Saída (pagamento, sangria)", icon: ArrowUpRight },
            { id: "ENTRADA", label: "Entrada (reforço)", icon: ArrowDownLeft },
          ]}
        />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Método">
            <Select value={modo} onChange={(e) => setModo(e.target.value)}>
              {modos.map((m) => (
                <option key={m.codigo} value={m.codigo}>
                  {m.descricao}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={tipo === "SAIDA" ? "Entregue a" : "Recebido de"}>
            <Input value={beneficiario} placeholder="Nome (opcional)" onChange={(e) => setBeneficiario(e.target.value)} />
          </Field>
        </div>
        <div>
          <div className="mb-1.5 grid grid-cols-[minmax(0,1fr)_76px_92px_28px] sm:grid-cols-[minmax(0,1fr)_120px_120px_32px] gap-2 text-[12px] font-medium text-ink-3">
            <span>Descrição</span>
            <span>Rubrica</span>
            <span className="text-right">Valor (Kz)</span>
            <span />
          </div>
          <div className="space-y-2">
            {linhas.map((l, n) => (
              <div key={l.chave} className="grid grid-cols-[minmax(0,1fr)_76px_92px_28px] sm:grid-cols-[minmax(0,1fr)_120px_120px_32px] items-center gap-2">
                <Input
                  autoFocus={n === 0}
                  aria-label="Descrição"
                  required={n === 0}
                  placeholder={n === 0 ? "Ex.: Combustível" : "Outra despesa"}
                  value={l.descricao}
                  onChange={(e) => mudar(l.chave, { descricao: e.target.value })}
                />
                <Input aria-label="Rubrica" placeholder="Opcional" value={l.rubrica} onChange={(e) => mudar(l.chave, { rubrica: e.target.value })} />
                <Input aria-label="Valor" required={n === 0} className="num text-right" inputMode="decimal" value={l.valor} onChange={(e) => mudar(l.chave, { valor: e.target.value })} />
                {linhas.length > 1 ? (
                  <button type="button" title="Tirar esta linha" onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))} className="grid size-8 place-items-center rounded-md text-ink-3 hover:bg-sunken hover:text-danger">
                    <Trash2 className="size-4" />
                  </button>
                ) : (
                  <span />
                )}
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={linhas.length >= 30}
              onClick={() => setLinhas((ls) => [...ls, { chave: Math.max(...ls.map((x) => x.chave)) + 1, descricao: "", rubrica: "", valor: "" }])}
            >
              <Plus className="size-4" /> Acrescentar linha
            </Button>
            <span className="text-[14px]">
              Total <b className="num">{kz(total)}</b>
            </span>
          </div>
        </div>
        <label className="flex items-center gap-2 text-[13.5px]">
          <input type="checkbox" checked={comTalao} onChange={(e) => setComTalao(e.target.checked)} /> Imprimir o talão (vale de caixa) para assinar
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={busy}>Registar</Button>
        </div>
      </form>
    </Modal>
  );
}

interface Vale {
  id: number;
  tipo: "ENTRADA" | "SAIDA";
  data_hora: string;
  valor: number;
  descricao: string;
  rubrica: string | null;
  beneficiario: string | null;
  utilizador: string | null;
  posto: string | null;
  modo: string | null;
  linhas: { descricao: string; rubrica: string | null; valor: number }[];
}

/** Talão do movimento (vale de caixa): o que saiu ou entrou, linha a linha, com assinaturas. */
function TalaoVale({ id, imprimirLogo, onClose }: { id: number; imprimirLogo: boolean; onClose: () => void }) {
  const v = useQuery({ queryKey: ["caixa-vale", id], queryFn: () => call<Vale>("caixa.movimentoObter", { id }) }).data;
  const t58 = useTalao58();
  const e = useEmpresa();
  const impresso = useRef(false);
  // logo a seguir a registar: imprime sozinho, uma vez, quando já há os dados
  useEffect(() => {
    if (imprimirLogo && v && e && !impresso.current) {
      impresso.current = true;
      imprimir();
    }
  }, [imprimirLogo, v, e]);
  const linha = (k: string, val: string, forte = false) => (
    <div className={cn("flex justify-between gap-2", forte && "font-bold")}>
      <span>{k}</span>
      <span className="text-right">{val}</span>
    </div>
  );
  const saida = v?.tipo === "SAIDA";
  const linhas = v ? (v.linhas.length ? v.linhas : [{ descricao: v.descricao, rubrica: v.rubrica, valor: v.valor }]) : [];
  const conteudo = v && (
    <div
      className={cn("print-ticket mx-auto bg-white text-black", t58 ? "talao-58 w-[220px] p-2 text-[9.5px] leading-[1.3]" : "w-[300px] p-3 text-[11px] leading-[1.35]")}
      style={{ fontFamily: "Arial, Helvetica, sans-serif" }}
    >
      {e && (
        <div className="text-center">
          <div className="text-[13px] font-bold">{e.nome}</div>
          {e.endereco && <div>{e.endereco}</div>}
          {e.nif && <div>NIF: {e.nif}</div>}
        </div>
      )}
      <div className="mt-2 text-center text-[12.5px] font-bold">
        VALE DE CAIXA — {saida ? "SAÍDA" : "ENTRADA"} Nº {v.id}
      </div>
      {linha("Data:", dataHora(v.data_hora))}
      {v.posto && linha("Posto:", v.posto)}
      {v.utilizador && linha("Operador:", v.utilizador)}
      {v.beneficiario && linha(saida ? "Entregue a:" : "Recebido de:", v.beneficiario)}
      <div className="mt-2 flex justify-between border-y border-black py-0.5 font-bold">
        <span>Descrição</span>
        <span>Valor</span>
      </div>
      {linhas.map((l, n) => (
        <div key={n} className="flex justify-between gap-2">
          <span className="min-w-0">
            {l.descricao}
            {l.rubrica && <span> ({l.rubrica})</span>}
          </span>
          <span className="shrink-0">{kz(l.valor)}</span>
        </div>
      ))}
      <div className="mt-1 border-t border-black pt-1">
        {linha("TOTAL:", kz(v.valor), true)}
        {v.modo && linha("Método:", v.modo)}
      </div>
      <div className="mt-1">São: {extenso(v.valor)}</div>
      <div className="mt-6 grid grid-cols-2 gap-3 text-center">
        <div className="border-t border-black pt-0.5">O responsável</div>
        <div className="border-t border-black pt-0.5">{saida ? "Recebi" : "Entreguei"}</div>
      </div>
    </div>
  );
  return (
    <Modal open onClose={onClose} title="Talão do movimento de caixa" width="max-w-md" footer={<Button onClick={imprimir} disabled={!v}><Printer className="size-4" /> Imprimir</Button>}>
      <div className="flex max-h-[60vh] items-start justify-center overflow-y-auto rounded-xl bg-sunken p-4">{conteudo ?? <Carregando />}</div>
      {conteudo && <PrintPortal>{conteudo}</PrintPortal>}
    </Modal>
  );
}

/** Notas e moedas de kwanza (iguais às aceites pelo servidor). */
const NOTAS = [5000, 2000, 1000, 500, 200, 100, 50];
const MOEDAS = [20, 10, 5, 2, 1];

function Fechar({ resumo, onClose, onDone }: { resumo: CaixaResumo; onClose: () => void; onDone: (r: CaixaResumo) => void }) {
  const modos = useTabelas().data?.modos_pagamento ?? [];
  const [porNotas, setPorNotas] = useState(true);
  const [qtds, setQtds] = useState<Record<number, string>>({});
  const [contado, setContado] = useState("");
  const [outros, setOutros] = useState<Record<string, string>>({});
  const [obs, setObs] = useState("");
  // as vendas online da loja: vem marcado o que diz a opção do posto; escolhe-se aqui só para este fecho
  const online = resumo.online;
  const [incluirOnline, setIncluirOnline] = useState(online?.incluidas ?? true);
  const [busy, setBusy] = useState(false);
  // só se acusa a falta de explicação a quem já quis fechar
  const [tentou, setTentou] = useState(false);
  const corpo = useRef<HTMLDivElement>(null);
  const totalNotas = [...NOTAS, ...MOEDAS].reduce((s, d) => s + d * 100 * (Number(qtds[d]) || 0), 0);
  const valor = porNotas ? totalNotas : parseKz(contado || "0");
  const contou = porNotas ? Object.values(qtds).some((q) => q !== "") : contado.trim() !== "";
  const esperado = resumo.numerario_esperado;
  const dif = esperado === null ? null : valor - esperado;
  const fundo = resumo.sessao.valor_inicial;
  // a diferença tem de vir explicada acima do limite do posto (por omissão, qualquer uma); nunca no fecho cego
  const limiar = resumo.justificar_acima;
  const explicar = contou && dif !== null && limiar !== null && limiar !== undefined && Math.abs(dif) > limiar;
  const faltaExplicar = explicar && !obs.trim();
  // outras formas de pagamento a conferir (talão do TPA, transferências…)
  const outrosModos = modos.filter((m) => m.codigo !== "NU" && m.codigo !== "CS" && (resumo.cego || (resumo.por_modo.find((p) => p.codigo === m.codigo)?.total ?? 0) !== 0));
  const focar = (selector: string) => corpo.current?.querySelector<HTMLInputElement>(selector)?.focus();

  async function fechar() {
    if (!contou && esperado !== 0) {
      toast.error("Conte primeiro o dinheiro da gaveta.", { description: "Se a gaveta está vazia, escreva 0." });
      return focar("[data-contar]");
    }
    if (faltaExplicar) {
      setTentou(true);
      return focar("[data-obs]");
    }
    setBusy(true);
    try {
      const contagem = porNotas ? Object.fromEntries(Object.entries(qtds).filter(([, q]) => Number(q) > 0).map(([d, q]) => [d, Number(q)])) : undefined;
      const contado_modos = Object.fromEntries(Object.entries(outros).filter(([, v]) => v.trim() !== "").map(([k, v]) => [k, parseKz(v)]));
      const r = await call<CaixaResumo>("caixa.fechar", {
        contagem: porNotas ? contagem : undefined,
        valor_contado: porNotas ? undefined : parseKz(contado || "0"),
        contado_modos,
        observacoes: obs || undefined,
        incluir_online: incluirOnline,
      });
      toast.success(`Caixa fechado (Z n.º ${r.sessao.numero_z ?? r.sessao.id}).`);
      onDone(r);
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  }

  /** Enter passa ao campo seguinte: conta-se tudo sem largar o teclado numérico. */
  function seguinte(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement) || e.target.type === "checkbox") return;
    e.preventDefault();
    const campos = [...(corpo.current?.querySelectorAll<HTMLInputElement>("input:not([type=checkbox])") ?? [])];
    campos[campos.indexOf(e.target) + 1]?.focus();
  }

  const celula = (d: number) => {
    const q = Number(qtds[d]) || 0;
    return (
      <label key={d} className="grid grid-cols-[44px_10px_64px_minmax(0,1fr)] items-center gap-2">
        <span className="num text-right text-ink-2">{d.toLocaleString("pt-PT")}</span>
        <span className="text-ink-3">×</span>
        <Input
          data-contar
          aria-label={`Quantas de ${d} Kz`}
          className="num h-8 text-right"
          inputMode="numeric"
          value={qtds[d] ?? ""}
          onChange={(e) => setQtds({ ...qtds, [d]: e.target.value.replace(/\D/g, "") })}
          {...tudoSeleccionado}
        />
        <span className={cn("num truncate text-right text-[12.5px]", q ? "text-ink-2" : "text-ink-3/50")}>{q ? kzNum(d * 100 * q) : "—"}</span>
      </label>
    );
  };
  const linha = (k: string, v: string, classe?: string) => (
    <div className={cn("flex items-baseline justify-between gap-3", classe)}>
      <span>{k}</span>
      <span className="num">{v}</span>
    </div>
  );

  return (
    <Modal
      open
      onClose={onClose}
      title="Fecho de caixa"
      width="max-w-4xl"
      sujo={contou}
      footer={
        <Button variant="danger" loading={busy} onClick={fechar}>
          <Lock className="size-4" /> Fechar o caixa
        </Button>
      }
    >
      <div ref={corpo} onKeyDown={seguinte} className="grid gap-5 md:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">1. Conte o dinheiro da gaveta</p>
            <Segmentado
              valor={porNotas ? "notas" : "total"}
              onChange={(v) => setPorNotas(v === "notas")}
              opcoes={[
                { id: "notas", label: "Notas e moedas" },
                { id: "total", label: "Só o total" },
              ]}
            />
          </div>
          {porNotas ? (
            <div className="grid grid-cols-1 gap-x-8 gap-y-1.5 sm:grid-cols-2">
              <div className="space-y-1.5">{NOTAS.map(celula)}</div>
              <div className="space-y-1.5">{MOEDAS.map(celula)}</div>
            </div>
          ) : (
            <Field label="Numerário contado (Kz)">
              <Input autoFocus data-contar className="num text-right text-lg" inputMode="decimal" value={contado} onChange={(e) => setContado(e.target.value)} />
            </Field>
          )}

          {outrosModos.length > 0 && (
            <div className="mt-5 border-t border-line pt-4">
              <p className="font-medium">2. Confira os outros pagamentos</p>
              <p className="mb-2.5 text-[12.5px] text-ink-3">Pelo talão do TPA ou pelo extracto. O que ficar vazio não se confere.</p>
              <div className="space-y-2">
                {outrosModos.map((m) => {
                  const sistema = resumo.por_modo.find((p) => p.codigo === m.codigo)?.total ?? null;
                  const texto = outros[m.codigo] ?? "";
                  const d = sistema !== null && texto.trim() !== "" ? parseKz(texto) - sistema : null;
                  return (
                    <div key={m.codigo} className="grid grid-cols-[minmax(0,1fr)_130px] items-center gap-x-3 gap-y-0.5 sm:grid-cols-[minmax(0,1fr)_140px_92px]">
                      <span className="min-w-0">
                        <span className="block truncate text-[13.5px]">{m.descricao}</span>
                        {sistema !== null && <span className="num block text-[12px] text-ink-3">No sistema: {kz(sistema)}</span>}
                      </span>
                      <Input aria-label={`${m.descricao} conferido`} className="num h-9 text-right" inputMode="decimal" placeholder="0,00" value={texto} onChange={(e) => setOutros({ ...outros, [m.codigo]: e.target.value })} {...tudoSeleccionado} />
                      {sistema !== null &&
                        (d === null ? (
                          <Button type="button" variant="secondary" size="sm" className="max-sm:col-start-2" onClick={() => setOutros({ ...outros, [m.codigo]: (sistema / 100).toFixed(2).replace(".", ",") })} title="O talão ou o extracto dá o mesmo valor do sistema">
                            Confere
                          </Button>
                        ) : (
                          <span className={cn("num text-right text-[12.5px] font-medium max-sm:col-span-2", d === 0 ? "text-ok" : d < 0 ? "text-danger" : "text-accent-ink")}>{d === 0 ? "Confere" : `${d > 0 ? "+" : "−"}${kzNum(Math.abs(d))}`}</span>
                        ))}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <Field
            label={explicar ? "Explique a diferença" : "Observações (opcional)"}
            className="mt-5 border-t border-line pt-4"
            erro={tentou && faltaExplicar ? "Diga porque não bate certo: fica no relatório e na auditoria." : undefined}
          >
            <Input data-obs value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: nota de 1000 Kz rasgada; reforço de trocos" />
          </Field>
          {online && (online.cego || (online.quantidade ?? 0) > 0) && (
            <label className="mt-3 flex cursor-pointer items-start gap-3 text-[13.5px]">
              <input type="checkbox" className="mt-1" checked={incluirOnline} onChange={(e) => setIncluirOnline(e.target.checked)} />
              <span>
                <span className="font-medium">Incluir as vendas online da loja</span>
                <span className="block text-[12.5px] text-ink-2">
                  {online.cego
                    ? "As vendas da loja online e as encomendas pagas no site para esta loja."
                    : `${online.quantidade} venda(s), ${kz(online.total ?? 0)}${online.na_entrega ? `, das quais ${kz(online.na_entrega)} pagas na entrega` : ""}.`}{" "}
                  Vão à parte no relatório, fora do numerário da gaveta. Cada venda fecha uma só vez.
                </span>
              </span>
            </label>
          )}
        </div>

        {/* as contas, sempre à vista enquanto se conta */}
        <aside className="h-fit space-y-3 rounded-2xl bg-sunken/70 p-4 md:sticky md:top-4">
          <div>
            <div className="text-[12.5px] text-ink-2">Contado na gaveta</div>
            <div className="num text-[26px] font-semibold tracking-tight">{kz(valor)}</div>
          </div>
          {esperado !== null && dif !== null ? (
            <div className="space-y-1.5 border-t border-line pt-3 text-[13.5px]">
              {linha("Esperado", kz(esperado), "text-ink-2")}
              {!contou
                ? null
                : dif === 0
                  ? linha("Bate certo", kz(0), "font-semibold text-ok")
                  : linha(dif < 0 ? "Falta" : "Sobra", kz(Math.abs(dif)), cn("font-semibold", dif < 0 ? "text-danger" : "text-accent-ink"))}
            </div>
          ) : (
            <p className="border-t border-line pt-3 text-[12.5px] text-ink-2">Fecho cego: a diferença só aparece no relatório, depois de fechar.</p>
          )}
          {valor > fundo && (
            <div className="space-y-1.5 border-t border-line pt-3 text-[13.5px]">
              {linha("Fica de fundo", kz(fundo), "text-ink-2")}
              {linha("A entregar", kz(valor - fundo), "font-semibold")}
            </div>
          )}
        </aside>
      </div>
    </Modal>
  );
}

function Historico({ onClose, onAbrir }: { onClose: () => void; onAbrir: (id: number) => void }) {
  const postos = useTabelas().data?.postos ?? [];
  const tem = useSession((s) => s.tem);
  // o resumo dos fechos do período (os mesmos filtros, sem o n.º Z): para quem vê os relatórios ou os totais do caixa
  const [resumo, setResumo] = useState<FiltrosFechos | null>(null);
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [posto, setPosto] = useState("");
  const [numero, setNumero] = useState("");
  const filtros = { de: de || undefined, ate: ate || undefined, posto_id: posto ? Number(posto) : undefined, numero: numero ? Number(numero) : undefined };
  const { data } = useQuery({ queryKey: ["caixa-sessoes", filtros], queryFn: () => call<SessaoLista[]>("caixa.sessoes", filtros) });
  return (
    <Modal open onClose={onClose} title="Fechos de caixa" width="max-w-5xl">
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <Field label="De">
          <Input type="date" value={de} onChange={(e) => setDe(e.target.value)} />
        </Field>
        <Field label="Até">
          <Input type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
        </Field>
        {postos.length > 1 && (
          <Field label="Posto">
            <Select value={posto} onChange={(e) => setPosto(e.target.value)}>
              <option value="">Todos</option>
              {postos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.descricao}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="N.º Z">
          <Input className="num w-24" inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value.replace(/\D/g, ""))} />
        </Field>
        <Button variant="secondary" size="sm" onClick={() => call("sistema.exportarAbrir", { pasta: "fechos" }).catch((e) => toast.error((e as Error).message))}>
          <FolderOpen className="size-4" /> Abrir a pasta dos fechos
        </Button>
        {(tem("relatorios.ver") || tem("caixa.ver_totais")) && (
          <Button size="sm" onClick={() => setResumo({ de: filtros.de, ate: filtros.ate, posto_id: filtros.posto_id })} title="Os fechos do período somados: vendas, pagamentos, sobras e faltas, por dia e por quem fechou">
            <Sigma className="size-4" /> Resumo do período
          </Button>
        )}
      </div>
      {resumo && <ResumoDoPeriodo filtros={resumo} onClose={() => setResumo(null)} />}
      <Table className="max-h-[60vh]">
        <thead>
          <tr>
            <Th>Z</Th>
            <Th>Posto</Th>
            <Th>Operador</Th>
            <Th>Abertura</Th>
            <Th>Fecho</Th>
            <Th className="text-right">Vendido</Th>
            <Th className="text-right">Online</Th>
            <Th className="text-right">Contado</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {data?.map((s) => (
            <tr key={s.id}>
              <Td className="num text-ink-2">
                {s.numero_z ?? "—"}
                {s.reconstruido === 1 && (
                  <Badge tone="neutral" className="ml-1.5">
                    reconstruído
                  </Badge>
                )}
              </Td>
              <Td>{s.posto ?? "—"}</Td>
              <Td>{s.utilizador}</Td>
              <Td className="text-ink-2">{dataHora(s.aberta_em)}</Td>
              <Td className="text-ink-2">{s.estado === "ABERTA" ? <Badge tone="ok">Aberto</Badge> : dataHora(s.fechada_em)}</Td>
              <Td className="num text-right">{kz(s.total_vendido)}</Td>
              <Td className="num text-right text-ink-2">{s.online_total ? kz(s.online_total) : "—"}</Td>
              <Td className="num text-right">{s.valor_contado === null ? "—" : kz(s.valor_contado)}</Td>
              <Td>
                <Button size="sm" variant="ghost" onClick={() => onAbrir(s.id)}>
                  <Printer className="size-4" /> Ver
                </Button>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {!data?.length && <p className="py-8 text-center text-ink-3">Ainda não há fechos de caixa.</p>}
    </Modal>
  );
}

function RelatorioFecho({ r, onClose }: { r: CaixaResumo; onClose: () => void }) {
  const dif = (r.sessao.valor_contado ?? 0) - (r.numerario_esperado ?? 0);
  const t58 = useTalao58();
  // a lista dos documentos da sessão: sai por omissão no talão de 80 mm; no de 58 mm, à escolha
  const [comDocumentos, setComDocumentos] = useState(!t58);
  // a reimpressão de um fecho sai como 2.ª via (como os documentos): sabe-se pelo registo das impressões
  const [segundaVia, setSegundaVia] = useState((r.arquivo?.impressoes.total ?? 0) > 0);
  const [aImprimir, setAImprimir] = useState(false);
  // o talão (curto, para o rolo) ou o relatório completo em A4, com as análises (pedido do dono a 27/11)
  const [formato, setFormato] = useState<"talao" | "a4">("talao");
  const online = r.online;
  const nomeFicheiro = r.arquivo?.ficheiro.replace(/\.html$/, "");

  async function imprimirFecho() {
    if (!r.arquivo) {
      imprimir(nomeFicheiro);
      return;
    }
    setAImprimir(true);
    try {
      const i = await call<{ segunda_via: boolean }>("caixa.fechoImpressao", { id: r.sessao.id, formato: formato === "a4" ? "a4" : t58 ? "talao58" : "talao80" });
      setSegundaVia(i.segunda_via);
      // depois de o talão mostrar a via certa
      window.setTimeout(() => imprimir(i.segunda_via ? `${nomeFicheiro} (2.ª via)` : nomeFicheiro), 60);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAImprimir(false);
    }
  }

  async function guardarOutraVez() {
    try {
      const f = await call<{ nome: string; conteudo: string }>("caixa.fechoFicheiro", { id: r.sessao.id });
      await call("sistema.exportar", { nome: f.nome, conteudo: f.conteudo, pasta: "fechos" });
      toast.success(`Guardado em «Fechos de caixa»: ${f.nome}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  const e = useEmpresa();
  const tabelas = useTabelas();
  const armazem = tabelas.data?.armazens.find((a) => a.id === tabelas.data?.armazem_id);
  const linha = (k: string, v: string, forte = false) => (
    <div className={cn("flex justify-between gap-2", forte && "font-bold")}>
      <span>{k}</span>
      <span>{v}</span>
    </div>
  );
  // desenho do FechoCaixa.fr3 do KIGEST POS: empresa, n.º do fecho, datas, armazém, posto e vendedor,
  // valores por forma de pagamento, total, valor físico e diferença
  const conteudo = (
    <div
      className={cn("print-ticket mx-auto bg-white text-black", t58 ? "talao-58 w-[220px] p-2 text-[9.5px] leading-[1.3]" : "w-[300px] p-3 text-[11px] leading-[1.35]")}
      style={{ fontFamily: "Arial, Helvetica, sans-serif" }}
    >
      {e && (
        <div className="text-center">
          <div className="text-[13px] font-bold">{e.designacao_comercial || e.nome}</div>
          {[e.endereco, e.localidade || e.provincia].filter(Boolean).join(", ")}
          {e.telefone && <div>Tel. {e.telefone}</div>}
        </div>
      )}
      {segundaVia && r.sessao.estado !== "ABERTA" && <div className="mt-2 text-right font-bold">2.ª via em conformidade com o original</div>}
      <div className="mt-2 text-[12.5px] font-bold">
        {r.sessao.estado !== "ABERTA" ? `FECHO DE CAIXA (Z) Nº ${r.sessao.numero_z ?? r.sessao.id}` : r.leitura_x ? `LEITURA X Nº ${r.leitura_x.numero}` : "CAIXA EM ABERTO (X)"}
      </div>
      {r.leitura_x && r.sessao.estado === "ABERTA" && <div>Caixa em aberto · lida a {dataHora(r.leitura_x.em)} por {r.leitura_x.por}</div>}
      {r.arquivo?.reconstruido && <div className="mt-1 border border-black px-1 text-[0.9em]">Reconstruído: fecho de antes do arquivo, refeito com os valores do dia em que se arquivou.</div>}
      {linha("Data Abertura:", dataHora(r.sessao.aberta_em))}
      {linha("Data de Fecho:", r.sessao.fechada_em ? dataHora(r.sessao.fechada_em) : "(em aberto)")}
      {armazem && linha("Armazém:", armazem.nome)}
      {linha("Posto:", r.sessao.posto ?? "—")}
      {linha("Vendedor:", r.sessao.utilizador)}
      <div className="mt-2 flex justify-between border-y border-black py-0.5 font-bold">
        <span>Descrição Pagamento</span>
        <span>Valor</span>
      </div>
      {r.por_modo.map((m) => (
        <div key={m.codigo}>{linha(m.descricao, m.total === null ? "—" : kz(m.total))}</div>
      ))}
      <div className="mt-1 border-t border-black pt-1">
        {linha(`Total de ${r.documentos} documento(s):`, kz(r.total_vendido), true)}
        {linha("Fundo de maneio", kz(r.sessao.valor_inicial))}
        {linha("Entradas", kz(r.entradas))}
        {linha("Saídas", kz(r.saidas))}
        {linha("Numerário esperado:", kz(r.numerario_esperado), true)}
        {(r.moedas_estrangeiras ?? []).map((m) => linha(`Em ${m.moeda} (na gaveta):`, `${kzNum(m.valor)} ${m.moeda}`))}
        {linha("Valor Físico:", r.sessao.valor_contado === null ? "—" : kz(r.sessao.valor_contado), true)}
        {r.sessao.valor_contado !== null && linha(dif < 0 ? "Diferença (falta):" : dif > 0 ? "Diferença (sobra):" : "Diferença:", kz(dif), true)}
      </div>
      {r.sessao.contagem && Object.keys(r.sessao.contagem).length > 0 && (
        <>
          <div className="mt-2 border-y border-black py-0.5 text-center">Contagem do numerário</div>
          {Object.entries(r.sessao.contagem)
            .sort(([a], [b]) => Number(b) - Number(a))
            .map(([d, q]) => (
              <div key={d}>{linha(`${Number(d).toLocaleString("pt-PT")} Kz × ${q}`, kz(Number(d) * 100 * q))}</div>
            ))}
        </>
      )}
      {(r.conferencia ?? []).some((c) => c.codigo !== "NU" && c.contado !== null) && (
        <>
          <div className="mt-2 border-y border-black py-0.5 text-center">Conferência (contado − sistema)</div>
          {(r.conferencia ?? [])
            .filter((c) => c.codigo !== "NU" && c.contado !== null)
            .map((c) => (
              <div key={c.codigo}>{linha(`${c.descricao}: ${kz(c.contado)}`, kz(c.diferenca), c.diferenca !== 0)}</div>
            ))}
        </>
      )}
      {r.sessao.observacoes && <div className="mt-2">Obs.: {r.sessao.observacoes}</div>}
      {r.artigos.length > 0 && (
        <>
          <div className="mt-2 border-y border-black py-0.5 text-center">Artigos vendidos</div>
          {r.artigos.map((a) => (
            <div key={a.referencia} className="flex justify-between gap-2">
              <span className="truncate">
                {qtd(a.quantidade)} x {a.descricao}
              </span>
              <span>{kz(a.total)}</span>
            </div>
          ))}
        </>
      )}
      {comDocumentos && (r.documentos_lista ?? []).length > 0 && (
        <>
          <div className="mt-2 border-y border-black py-0.5 text-center">Documentos da sessão</div>
          {(r.documentos_lista ?? []).map((d) => (
            <div key={d.id} className={cn("flex justify-between gap-2", d.estado === "A" && "line-through")}>
              <span className="truncate">
                {d.numero_doc} {d.data_hora.slice(11, 16)}
                {d.cliente ? ` · ${d.cliente}` : ""}
              </span>
              <span>{kz(d.total)}</span>
            </div>
          ))}
        </>
      )}
      {online && online.incluidas && !online.cego && (online.quantidade ?? 0) > 0 && (
        <>
          <div className="mt-2 border-y border-black py-0.5 text-center font-bold">Vendas online (fora da gaveta)</div>
          {(online.documentos ?? []).map((d) => (
            <div key={`d${d.documento_id}`} className="flex justify-between gap-2">
              <span className="truncate">
                {d.numero_doc}
                {d.cliente ? ` · ${d.cliente}` : ""}
              </span>
              <span>{kz(d.total)}</span>
            </div>
          ))}
          {(online.encomendas ?? []).map((d) => (
            <div key={`e${d.encomenda_id}`} className="flex justify-between gap-2">
              <span className="truncate">
                Encomenda {d.numero}
                {d.cliente ? ` · ${d.cliente}` : ""}
                {d.na_entrega ? " (na entrega)" : ""}
              </span>
              <span>{kz(d.total)}</span>
            </div>
          ))}
          <div className="mt-1 border-t border-black pt-1">
            {(online.por_modo ?? []).map((m) => (
              <div key={m.descricao}>{linha(m.descricao, kz(m.total))}</div>
            ))}
            {linha(`Total online (${online.quantidade}):`, kz(online.total ?? 0), true)}
          </div>
        </>
      )}
      {r.sessao.estado !== "ABERTA" && (
        <div className="mt-7 space-y-6 text-center text-[0.9em]">
          <div className="border-t border-black pt-0.5">Quem fechou ({r.sessao.fechado_por || r.sessao.utilizador})</div>
          <div className="border-t border-black pt-0.5">Quem conferiu</div>
        </div>
      )}
      {e?.rodape && <div className="mt-2 text-center">{e.rodape}</div>}
      {r.arquivo && <div className="mt-2 break-all text-[0.8em]">Arquivado em {dataHora(r.arquivo.criado_em)} · selo {r.arquivo.selo.slice(0, 16)}</div>}
    </div>
  );
  const impresso = formato === "a4" ? <FechoA4 r={r} e={e} comDocumentos={comDocumentos} /> : conteudo;
  return (
    <Modal
      open
      onClose={onClose}
      title="Relatório de fecho"
      width={formato === "a4" ? "max-w-4xl" : "max-w-md"}
      footer={
        <>
          {r.arquivo && (
            <Button variant="secondary" onClick={guardarOutraVez}>
              <FolderOpen className="size-4" /> Guardar outra vez
            </Button>
          )}
          <Button loading={aImprimir} onClick={imprimirFecho}>
            <Printer className="size-4" /> {segundaVia && r.arquivo ? "Imprimir a 2.ª via" : "Imprimir"}
          </Button>
        </>
      }
    >
      <Segmentado
        className="mb-3 w-fit"
        valor={formato}
        onChange={setFormato}
        opcoes={[
          { id: "talao", label: "Talão" },
          { id: "a4", label: "Relatório completo (A4)" },
        ]}
      />
      <div className="flex max-h-[60vh] items-start justify-center overflow-auto rounded-xl bg-sunken p-4">{impresso}</div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {r.sessao.valor_contado !== null && r.sessao.valor_contado > r.sessao.valor_inicial && (
          <Badge tone="brand">
            A entregar {kz(r.sessao.valor_contado - r.sessao.valor_inicial)} · fica o fundo de {kz(r.sessao.valor_inicial)}
          </Badge>
        )}
        {r.sessao.valor_contado !== null && dif !== 0 && <Badge tone={dif < 0 ? "danger" : "accent"}>Diferença de {kz(dif)}</Badge>}
        {r.arquivo && !r.arquivo.selo_confere && <Badge tone="danger">O selo do arquivo não confere</Badge>}
        {r.arquivo && r.arquivo.impressoes.total > 0 && <Badge tone="neutral">Impresso {r.arquivo.impressoes.total}×</Badge>}
        {r.arquivo?.erro_ficheiro && <Badge tone="danger">O ficheiro não ficou gravado: use «Guardar outra vez»</Badge>}
        {(r.documentos_lista ?? []).length > 0 && (
          <label className="ml-auto flex items-center gap-1.5 text-[12.5px] text-ink-2">
            <input type="checkbox" checked={comDocumentos} onChange={(ev) => setComDocumentos(ev.target.checked)} /> Com a lista dos documentos
          </label>
        )}
      </div>
      <PrintPortal>{impresso}</PrintPortal>
    </Modal>
  );
}
