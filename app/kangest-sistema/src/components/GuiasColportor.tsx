// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Livraria → Loja online → Colportores (pedido do dono, 19/12: «a loja emite a guia»): a loja escolhe o colportor e os
 * livros e emite a guia de consignação, de devolução ou de compra. A guia sai no site, com a conta do site da pessoa
 * (o stock à venda, a conta do colportor, o limite e o aviso na app do colportor, na hora), e aqui sai o documento de
 * stock: SS na consignação e na compra, ES na devolução (src-tauri/src/sinc/pessoa.rs, `colportor_guia`).
 */
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BookOpen, PackageMinus, PackagePlus, Search, ShoppingCart, Trash2, UserRound } from "lucide-react";
import { call } from "@/lib/api";
import { kz, qtd } from "@/lib/format";
import type { Artigo } from "@/lib/types";
import { ArtigoPicker } from "@/components/Pickers";
import { Badge, Button, Card, Carregando, Empty, Field, Input, Segmentado, cn } from "@/components/ui";

export type TipoGuia = "entrega" | "devolucao" | "compra";

interface ColportorLoja {
  id: string;
  code: string;
  nome: string;
  status: string;
  activo: boolean;
  loja: string | null;
  da_loja: boolean;
  em_mao: number;
  valor_em_mao: number;
  saldo: number;
}
interface ListaColportores {
  sem_sessao?: boolean;
  erro?: string;
  loja?: { id: string; name: string } | null;
  colportores?: ColportorLoja[];
}
interface LivroEmMao {
  book_id: string;
  referencia: string;
  title: string;
  qty: number;
  unit_price: number;
  artigo_id: number | null;
  descricao: string | null;
}
interface Linha {
  artigo_id: number;
  descricao: string;
  referencia: string;
  quantidade: number;
  /** o máximo: o stock da loja (saída) ou o que o colportor tem (devolução) */
  maximo: number | null;
}
interface Resultado {
  guia: { number: string; amount: number; store?: string | null };
  documento: { numero?: string } | null;
  erro_documento?: string;
}

const TIPOS: { id: TipoGuia; label: string; icon: typeof PackagePlus }[] = [
  { id: "entrega", label: "Consignação", icon: PackagePlus },
  { id: "devolucao", label: "Devolução", icon: PackageMinus },
  { id: "compra", label: "Compra", icon: ShoppingCart },
];

export const DOCUMENTO_DA_GUIA: Record<TipoGuia, string> = { entrega: "SS", compra: "SS", devolucao: "ES" };

/** Kz do site (kwanzas com cêntimos) para o formato do KanGest (cêntimos). */
const emKz = (v: number | null | undefined) => kz(Math.round(Number(v ?? 0) * 100));

/** Os colportores pela pesquisa (nome ou código), sem acentos nem maiúsculas. */
export function filtrarColportores(lista: ColportorLoja[], texto: string): ColportorLoja[] {
  const limpa = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const t = limpa(texto.trim());
  return t ? lista.filter((c) => limpa(`${c.nome} ${c.code} ${c.loja ?? ""}`).includes(t)) : lista;
}

/** Junta um artigo às linhas (ou soma 1 se já lá está), sem passar do máximo. */
export function juntarLinha(linhas: Linha[], nova: Omit<Linha, "quantidade">, quantidade = 1): Linha[] {
  const i = linhas.findIndex((l) => l.artigo_id === nova.artigo_id);
  const tecto = (q: number, max: number | null) => (max == null ? q : Math.min(q, Math.max(0, Math.floor(max))));
  if (i >= 0) return linhas.map((l, n) => (n === i ? { ...l, quantidade: tecto(l.quantidade + quantidade, l.maximo) } : l));
  return [...linhas, { ...nova, quantidade: tecto(quantidade, nova.maximo) }];
}

/** O que falta para poder emitir (ou vazio). */
export function oQueFalta(colportor: ColportorLoja | null, tipo: TipoGuia, linhas: Linha[]): string {
  if (!colportor) return "Escolha o colportor.";
  if (tipo !== "devolucao" && !colportor.activo) return "Só um colportor activo recebe livros.";
  const validas = linhas.filter((l) => l.quantidade > 0);
  if (!validas.length) return tipo === "devolucao" ? "Diga quantos livros devolve." : "Junte os livros da guia.";
  if (validas.some((l) => !Number.isInteger(l.quantidade))) return "As quantidades são livros inteiros.";
  if (validas.some((l) => l.maximo != null && l.quantidade > l.maximo)) return "Há quantidades acima do que existe.";
  return "";
}

export default function GuiasColportor() {
  const qc = useQueryClient();
  const lista = useQuery({ queryKey: ["loja-colportores"], queryFn: () => call<ListaColportores>("loja.conta.colportores"), refetchInterval: 60000 });
  const [pesquisa, setPesquisa] = useState("");
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [tipo, setTipo] = useState<TipoGuia>("entrega");
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [notas, setNotas] = useState("");
  const [aEmitir, setAEmitir] = useState(false);
  const [ultima, setUltima] = useState<Resultado | null>(null);

  const colportores = useMemo(() => lista.data?.colportores ?? [], [lista.data]);
  const visiveis = useMemo(() => filtrarColportores(colportores, pesquisa), [colportores, pesquisa]);
  const colportor = colportores.find((c) => c.id === escolhido) ?? null;
  const emMao = useQuery({
    queryKey: ["loja-colportor-em-mao", escolhido],
    queryFn: () => call<{ livros?: LivroEmMao[]; sem_sessao?: boolean; erro?: string }>("loja.conta.colportor.em_mao", { colportor: escolhido }),
    enabled: !!escolhido,
  });

  function escolher(id: string) {
    setEscolhido(id);
    setLinhas([]);
    setUltima(null);
    const c = colportores.find((x) => x.id === id);
    if (c && !c.activo) setTipo("devolucao");
  }
  function mudarTipo(t: TipoGuia) {
    setTipo(t);
    setLinhas([]);
  }
  function juntarArtigo(a: Artigo) {
    if (a.tipo !== "P") return toast.warning(`«${a.descricao}» é um serviço: não entra em guias.`);
    setLinhas((ls) => juntarLinha(ls, { artigo_id: a.id, descricao: a.descricao, referencia: a.referencia, maximo: null }));
  }
  function quantidade(artigo: number, valor: string, max: number | null) {
    const n = Math.max(0, Math.floor(Number(valor) || 0));
    setLinhas((ls) => ls.map((l) => (l.artigo_id === artigo ? { ...l, quantidade: max == null ? n : Math.min(n, max) } : l)));
  }
  function devolver(l: LivroEmMao, valor: string) {
    if (l.artigo_id == null) return;
    const n = Math.max(0, Math.min(l.qty, Math.floor(Number(valor) || 0)));
    setLinhas((ls) => {
      const sem = ls.filter((x) => x.artigo_id !== l.artigo_id);
      return n > 0 ? [...sem, { artigo_id: l.artigo_id!, descricao: l.descricao ?? l.title, referencia: l.referencia, quantidade: n, maximo: l.qty }] : sem;
    });
  }

  const falta = oQueFalta(colportor, tipo, linhas);
  async function emitir() {
    if (!colportor || falta) return;
    setAEmitir(true);
    try {
      const r = await call<Resultado>("loja.conta.colportor.guia", {
        colportor: colportor.id,
        tipo,
        linhas: linhas.filter((l) => l.quantidade > 0).map((l) => ({ artigo_id: l.artigo_id, quantidade: l.quantidade })),
        notas,
        codigo: colportor.code,
        nome: colportor.nome,
      });
      setUltima(r);
      if (r.erro_documento) toast.warning(r.erro_documento, { duration: 15000 });
      else toast.success(`Guia ${r.guia.number} emitida: ${colportor.nome} já a vê na app.`);
      setLinhas([]);
      setNotas("");
      for (const k of [["loja-colportores"], ["loja-colportor-em-mao", colportor.id], ["loja-produtos"], ["art-picker"]]) qc.invalidateQueries({ queryKey: k });
    } catch (x) {
      toast.error((x as Error).message);
    } finally {
      setAEmitir(false);
    }
  }

  if (lista.isLoading) return <Carregando texto="A ler os colportores do site…" />;
  if (lista.error) return <p className="text-[13px] text-danger">{(lista.error as Error).message}</p>;
  if (lista.data?.sem_sessao) {
    return (
      <Card>
        <Empty
          icon={<UserRound className="size-6" />}
          title="Entre com a sua conta do site"
          text={`As guias dos colportores saem com a sua conta do site e as suas permissões (Colportagem). ${lista.data.erro ?? ""}`}
        />
      </Card>
    );
  }

  const livrosEmMao = emMao.data?.livros ?? [];
  const totalUnidades = linhas.reduce((s, l) => s + (l.quantidade || 0), 0);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
      <Card className="p-3">
        <div className="relative mb-2">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <Input className="pl-9" placeholder="Nome ou código do colportor" value={pesquisa} onChange={(e) => setPesquisa(e.target.value)} />
        </div>
        {lista.data?.loja && <p className="mb-2 px-1 text-[12px] text-ink-3">Primeiro os da {lista.data.loja.name}.</p>}
        {!visiveis.length ? (
          <p className="px-1 py-6 text-center text-[13px] text-ink-3">{colportores.length ? "Nenhum colportor com essa pesquisa." : "Ainda não há colportores activos."}</p>
        ) : (
          <ul className="max-h-[32rem] space-y-1 overflow-y-auto" data-colportores>
            {visiveis.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => escolher(c.id)}
                  aria-pressed={escolhido === c.id}
                  className={cn("w-full rounded-lg border px-3 py-2 text-left transition", escolhido === c.id ? "border-brand bg-brand-50" : "border-transparent hover:bg-sunken")}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-ink">{c.nome}</span>
                    <span className="font-mono text-[11.5px] text-ink-3">{c.code}</span>
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-ink-3">
                    {c.da_loja ? <Badge tone="brand">desta loja</Badge> : c.loja && <span>{c.loja}</span>}
                    {!c.activo && <Badge tone="accent">{c.status}</Badge>}
                    <span>{c.em_mao} em mão</span>
                    <span>· saldo {emKz(c.saldo)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="p-4">
        {!colportor ? (
          <Empty icon={<BookOpen className="size-6" />} title="Escolha um colportor" text="Depois, os livros que leva (consignação ou compra) ou os que devolve." />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-[16px] font-semibold text-ink">{colportor.nome}</h3>
                <p className="text-[12.5px] text-ink-3">
                  {colportor.code} · {colportor.em_mao} livros em mão ({emKz(colportor.valor_em_mao)}) · saldo {emKz(colportor.saldo)}
                </p>
              </div>
              <Segmentado<TipoGuia> valor={tipo} opcoes={colportor.activo ? TIPOS : TIPOS.filter((t) => t.id === "devolucao")} onChange={mudarTipo} className="min-w-[18rem]" />
            </div>

            {tipo === "devolucao" ? (
              emMao.isLoading ? (
                <Carregando texto="A ver o que tem em mão…" />
              ) : !livrosEmMao.length ? (
                <p className="text-[13px] text-ink-3">Este colportor não tem livros à consignação.</p>
              ) : (
                <ul className="divide-y divide-line rounded-lg border border-line" data-em-mao>
                  {livrosEmMao.map((l) => {
                    const linha = linhas.find((x) => x.artigo_id === l.artigo_id);
                    return (
                      <li key={l.book_id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[13px]">
                        <span className="min-w-0">
                          <span className="font-medium text-ink">{l.descricao ?? l.title}</span>
                          <span className="ml-2 font-mono text-[11.5px] text-ink-3">{l.referencia || "sem referência"}</span>
                          <span className="block text-[12px] text-ink-3">tem {l.qty} · {emKz(l.unit_price)} cada</span>
                        </span>
                        {l.artigo_id == null ? (
                          <span className="text-[12px] text-ink-3">Sem artigo neste KanGest: devolve-se no painel do site.</span>
                        ) : (
                          <Input
                            type="number" min={0} max={l.qty} step={1} inputMode="numeric" aria-label={`Devolve de ${l.title}`}
                            className="w-24 text-right" value={linha?.quantidade ?? ""} placeholder="0"
                            onChange={(e) => devolver(l, e.target.value)}
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              )
            ) : (
              <>
                <ArtigoPicker onPick={juntarArtigo} filtro={(a) => a.tipo === "P"} placeholder="Junte os livros: descrição, referência ou código de barras…" />
                {!linhas.length ? (
                  <p className="text-[13px] text-ink-3">Leia os códigos de barras ou pesquise. Cada leitura soma um.</p>
                ) : (
                  <ul className="divide-y divide-line rounded-lg border border-line" data-linhas>
                    {linhas.map((l) => (
                      <li key={l.artigo_id} className="flex items-center justify-between gap-2 px-3 py-2 text-[13px]">
                        <span className="min-w-0 truncate">
                          <span className="font-medium text-ink">{l.descricao}</span>
                          <span className="ml-2 font-mono text-[11.5px] text-ink-3">{l.referencia}</span>
                        </span>
                        <span className="flex items-center gap-1">
                          <Input
                            type="number" min={1} step={1} inputMode="numeric" aria-label={`Quantidade de ${l.descricao}`}
                            className="w-24 text-right" value={l.quantidade || ""}
                            onChange={(e) => quantidade(l.artigo_id, e.target.value, l.maximo)}
                          />
                          <Button size="sm" variant="ghost" aria-label={`Tirar ${l.descricao}`} onClick={() => setLinhas((ls) => ls.filter((x) => x.artigo_id !== l.artigo_id))}>
                            <Trash2 className="size-4" />
                          </Button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}

            <Field label="Notas (vão para a guia e para o documento de stock)">
              <Input value={notas} maxLength={300} onChange={(e) => setNotas(e.target.value)} placeholder="Campanha, território…" />
            </Field>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
              <p className="text-[12.5px] text-ink-3">
                {falta || `${qtd(totalUnidades)} livros · sai no site e aqui como ${DOCUMENTO_DA_GUIA[tipo]} (${tipo === "devolucao" ? "entrada" : "saída"} de stock)`}
              </p>
              <Button onClick={emitir} loading={aEmitir} disabled={!!falta}>
                Emitir a guia
              </Button>
            </div>

            {ultima && (
              <div className={cn("rounded-lg border p-3 text-[13px]", ultima.erro_documento ? "border-accent bg-accent-50" : "border-ok/40 bg-ok/5")} role="status">
                <p className="font-medium text-ink">
                  Guia {ultima.guia.number} · {emKz(Math.abs(Number(ultima.guia.amount)))}
                  {ultima.guia.store ? ` · ${ultima.guia.store}` : ""}
                </p>
                <p className="text-ink-2">{ultima.erro_documento ?? `Documento de stock ${ultima.documento?.numero ?? DOCUMENTO_DA_GUIA[tipo]} emitido. O colportor foi avisado na app.`}</p>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
