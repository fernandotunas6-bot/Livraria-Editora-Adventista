// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowRightLeft, Ban, BarChart3, BookOpenCheck, CalendarClock, CalendarDays, ClipboardList, FileCheck2, FolderOpen, Globe, GraduationCap, HandCoins, IdCard, Plus, Printer, Search,
  Settings2, Trash2, UserCheck, Wallet,
} from "@/icones";
import { call } from "@/lib/api";
import { data, hojeISO, kz, parseKz, toInputKz } from "@/lib/format";
import { imprimir } from "@/lib/print";
import type { Entidade } from "@/lib/types";
import { useSession } from "@/store/session";
import { Badge, Button, Card, Confirmar, Empty, Field, Input, Modal, Segmentado, Select, Stat, Table, Td, Th, cn, BlocoCarregando } from "@/components/ui";
import { EntidadePicker } from "@/components/Pickers";
import { PrintPortal } from "@/components/DocumentoPrint";
import { CabecalhoEmpresa, useEmpresa } from "@/components/PrintCabecalho";
import { nomeMes, rotuloTurma, type Ano, type ConfigEscola, type Professor, type Turma } from "@/pages/escola/comum";
import { Cobranca } from "@/pages/escola/Cobranca";
import { Alunos } from "@/pages/escola/Alunos";
import { Notas } from "@/pages/escola/Notas";
import { Faltas } from "@/pages/escola/Faltas";
import { Horarios } from "@/pages/escola/Horarios";
import { PlanoEDisciplinas } from "@/pages/escola/Plano";
import { Portal } from "@/pages/escola/Portal";
import { Configuracao } from "@/pages/escola/Configuracao";
import { PassagemDeAno } from "@/pages/escola/Passagem";
import { Cartoes } from "@/pages/escola/Cartoes";
import { Estatistica } from "@/pages/escola/Estatistica";
import { Calendario } from "@/pages/escola/Calendario";
import { MENU } from "@/lib/menu";
import { IconeModulo } from "@/components/IconeModulo";

/**
 * A gestão escolar (services/escola*.rs): as propinas e os devedores, a cobrança e as multas, o processo dos alunos,
 * as notas e as pautas, as faltas, os horários, as turmas com o plano, o portal dos encarregados e a configuração.
 * Quem paga é o encarregado; os professores (só «escola.pedagogica») vêem as notas, as faltas e os horários.
 */
type Estado = "PAGA" | "PARCIAL" | "DIVIDA" | "ANULADA" | "POR_FACTURAR" | "FUTURO" | "FORA" | "BOLSA";
interface Celula {
  mes: string;
  estado: Estado;
  total?: number;
  pendente?: number;
  numero_doc?: string | null;
  vence?: string | null;
  multa?: string | null;
}
interface LinhaPropina {
  matricula_id: number;
  aluno_id: number;
  entidade_id: number;
  avenca_id: number | null;
  processo: string;
  nome: string;
  encarregado: string;
  nif: string;
  telefone: string | null;
  turma_id: number;
  turma: string;
  numero: number | null;
  estado: "ACTIVA" | "ANULADA";
  desconto: number;
  desconto_irmaos: number;
  valor_mes: number;
  celulas: Celula[];
  em_divida: number;
  vencido: number;
  pago: number;
}
interface Propinas {
  ano_lectivo_id: number | null;
  meses: string[];
  linhas: LinhaPropina[];
  totais?: { em_divida: number; vencido: number; pago: number; meses_por_facturar: number };
  avencas_por_facturar?: number[];
  multas_aplicadas_agora?: number;
}
interface Devedores {
  total: number;
  turmas: { turma_id: number; turma: string; total: number; alunos: { entidade_id: number; aluno_id: number; nome: string; encarregado: string; telefone: string | null; meses: number; desde: string; valor: number; vencido: number }[] }[];
}

type Vista = "propinas" | "devedores" | "cobranca" | "alunos" | "cartoes" | "notas" | "faltas" | "horarios" | "calendario" | "estatistica" | "turmas" | "portal" | "configuracao";
const VISTAS: { id: Vista; label: string; icon: typeof Wallet; perm: "escola" | "escola.pedagogica" }[] = [
  { id: "propinas", label: "Mapa de propinas", icon: Wallet, perm: "escola" },
  { id: "devedores", label: "Devedores", icon: HandCoins, perm: "escola" },
  { id: "cobranca", label: "Cobrança e multas", icon: ClipboardList, perm: "escola" },
  { id: "alunos", label: "Alunos", icon: FolderOpen, perm: "escola" },
  { id: "cartoes", label: "Cartões de estudante", icon: IdCard, perm: "escola" },
  { id: "notas", label: "Notas e pautas", icon: BookOpenCheck, perm: "escola.pedagogica" },
  { id: "faltas", label: "Faltas", icon: UserCheck, perm: "escola.pedagogica" },
  { id: "horarios", label: "Horários", icon: CalendarClock, perm: "escola.pedagogica" },
  { id: "calendario", label: "Calendário", icon: CalendarDays, perm: "escola.pedagogica" },
  { id: "estatistica", label: "Estatística", icon: BarChart3, perm: "escola.pedagogica" },
  { id: "turmas", label: "Turmas e plano", icon: GraduationCap, perm: "escola" },
  { id: "portal", label: "Portal", icon: Globe, perm: "escola" },
  { id: "configuracao", label: "Configuração", icon: Settings2, perm: "escola" },
];

/** O módulo do menu de cada vista: «Propinas e cobrança», «Secretaria» ou «Pedagógico». */
const MODULO_DA_VISTA: Record<Vista, "escola" | "secretaria" | "pedagogico"> = {
  propinas: "escola",
  devedores: "escola",
  cobranca: "escola",
  alunos: "secretaria",
  cartoes: "secretaria",
  turmas: "secretaria",
  portal: "secretaria",
  configuracao: "secretaria",
  notas: "pedagogico",
  faltas: "pedagogico",
  horarios: "pedagogico",
  calendario: "pedagogico",
  estatistica: "pedagogico",
};

const CELULA: Record<Estado, { classe: string; texto: string; titulo: string }> = {
  PAGA: { classe: "bg-ok-50 text-ok", texto: "✓", titulo: "Paga" },
  PARCIAL: { classe: "bg-accent-50 text-accent-ink", texto: "½", titulo: "Paga em parte" },
  DIVIDA: { classe: "bg-danger-50 text-danger", texto: "!", titulo: "Em dívida" },
  ANULADA: { classe: "bg-sunken text-ink-3 line-through", texto: "×", titulo: "Factura anulada" },
  POR_FACTURAR: { classe: "border border-dashed border-line-strong text-ink-3", texto: "•", titulo: "Por facturar" },
  FUTURO: { classe: "text-ink-3/50", texto: "·", titulo: "Ainda não" },
  FORA: { classe: "text-ink-3/50", texto: "—", titulo: "Fora da matrícula" },
  BOLSA: { classe: "bg-brand-50 text-brand", texto: "B", titulo: "Bolsa integral" },
};

export default function Escola() {
  const [sp, setSp] = useSearchParams();
  const tem = useSession((s) => s.tem);
  const toda = tem("escola");
  const pedido = (sp.get("vista") as Vista) || "propinas";
  // um professor (só a parte pedagógica) começa nas notas
  const permitidas = VISTAS.filter((v) => toda || (v.perm === "escola.pedagogica" && tem("escola.pedagogica")));
  const vista = permitidas.some((v) => v.id === pedido) ? pedido : (permitidas[0]?.id ?? "propinas");
  const [anoId, setAnoId] = useState<number | null>(null);
  const anos = useQuery({ queryKey: ["escola-anos"], queryFn: () => call<Ano[]>("escola.anos") });
  const ano = anos.data?.find((a) => a.id === anoId) ?? anos.data?.find((a) => a.corrente) ?? anos.data?.[0] ?? null;
  const precisaAno = ["propinas", "devedores", "cobranca", "cartoes", "notas", "faltas", "horarios", "calendario", "estatistica"].includes(vista);

  // a escola são três módulos no menu (lib/menu.ts): cada vista mostra o título e os separadores só do seu
  const grupo = MENU.find((g) => g.id === MODULO_DA_VISTA[vista]);
  const doModulo = permitidas.filter((v) => MODULO_DA_VISTA[v.id] === MODULO_DA_VISTA[vista]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div className="flex min-w-0 items-center gap-3">
          {grupo && <IconeModulo icon={grupo.icon} cor={grupo.cor} tamanho="lg" />}
          <div className="min-w-0">
            <h1 className="truncate text-[20px] font-semibold tracking-tight text-ink sm:text-[22px]">{grupo?.titulo ?? "Escola"}</h1>
            <p className="text-ink-3">{ano ? `Ano lectivo ${ano.designacao}` : "Propinas, alunos, notas e o portal dos encarregados"}</p>
          </div>
        </div>
        {anos.data && anos.data.length > 1 && (
          <Select className="w-40" aria-label="Ano lectivo" value={ano?.id ?? ""} onChange={(e) => setAnoId(Number(e.target.value))}>
            {anos.data.map((a) => (
              <option key={a.id} value={a.id}>
                {a.designacao}
              </option>
            ))}
          </Select>
        )}
      </div>
      {doModulo.length > 1 && (
        <nav className="mb-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line" aria-label={grupo?.titulo ?? "Partes da escola"}>
          {doModulo.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={vista === v.id}
              onClick={() => setSp(v.id === "propinas" ? {} : { vista: v.id })}
              className={cn(
                "-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 pb-2.5 pt-1 text-[13px] transition",
                vista === v.id ? "border-brand font-medium text-ink" : "border-transparent text-ink-3 hover:border-line-strong hover:text-ink",
              )}
            >
              <v.icon className="size-4" /> {v.label}
            </button>
          ))}
        </nav>
      )}
      {anos.isLoading ? (
        <Card>
          <BlocoCarregando />
        </Card>
      ) : (!ano && precisaAno) || vista === "turmas" ? (
        toda ? (
          <Turmas
            ano={ano}
            anos={anos.data ?? []}
            onAno={(id) => {
              // ano novo: a seguir criam-se as turmas
              setAnoId(id);
              setSp({ vista: "turmas" });
            }}
          />
        ) : (
          <Card>
            <Empty icon={<GraduationCap className="size-6" />} title="Ainda não há ano lectivo" text="A secretaria cria o ano lectivo e as turmas." />
          </Card>
        )
      ) : vista === "devedores" && ano ? (
        <ListaDevedores ano={ano} />
      ) : vista === "cobranca" && ano ? (
        <Cobranca ano={ano} />
      ) : vista === "alunos" ? (
        <Alunos ano={ano} />
      ) : vista === "notas" && ano ? (
        <Notas ano={ano} />
      ) : vista === "faltas" && ano ? (
        <Faltas ano={ano} />
      ) : vista === "horarios" && ano ? (
        <Horarios ano={ano} />
      ) : vista === "cartoes" && ano ? (
        <Cartoes ano={ano} />
      ) : vista === "calendario" && ano ? (
        <Calendario ano={ano} />
      ) : vista === "estatistica" && ano ? (
        <Estatistica ano={ano} />
      ) : vista === "portal" ? (
        <Portal />
      ) : vista === "configuracao" ? (
        <Configuracao />
      ) : ano ? (
        <MapaPropinas ano={ano} irTurmas={() => setSp({ vista: "turmas" })} />
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------ propinas

function MapaPropinas({ ano, irTurmas }: { ano: Ano; irTurmas: () => void }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const podeFacturar = useSession((s) => s.tem)("vendas.fatura");
  const [turma, setTurma] = useState("");
  const [q, setQ] = useState("");
  const [matricular, setMatricular] = useState(false);
  const [mudar, setMudar] = useState<LinhaPropina | null>(null);
  const [anular, setAnular] = useState<LinhaPropina | null>(null);
  const [facturar, setFacturar] = useState(false);
  const turmas = useQuery({ queryKey: ["escola-turmas", ano.id], queryFn: () => call<Turma[]>("escola.turmas", { ano_lectivo_id: ano.id }) });
  const p = useQuery({
    queryKey: ["escola-propinas", ano.id, turma],
    queryFn: async () => {
      const r = await call<Propinas>("escola.propinas", { ano_lectivo_id: ano.id, turma_id: turma ? Number(turma) : null });
      if (r.multas_aplicadas_agora) toast.info(`${r.multas_aplicadas_agora} ${r.multas_aplicadas_agora === 1 ? "multa por atraso aplicada" : "multas por atraso aplicadas"} (as de hoje).`);
      return r;
    },
  });
  const linhas = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (p.data?.linhas ?? []).filter((l) => !t || l.nome.toLowerCase().includes(t) || l.encarregado.toLowerCase().includes(t) || l.processo.includes(t) || l.nif.includes(t));
  }, [p.data, q]);
  const actualizar = () => qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith("escola-") });
  const porFacturar = p.data?.totais?.meses_por_facturar ?? 0;

  async function emitir() {
    const r = await call<{ emitidos: unknown[]; erros: { avenca: string; erro: string }[] }>("avencas.emitir", { ids: p.data?.avencas_por_facturar ?? [] });
    if (r.emitidos.length) toast.success(`${r.emitidos.length} ${r.emitidos.length === 1 ? "factura de propina emitida" : "facturas de propina emitidas"}.`);
    for (const e of r.erros) toast.error(`${e.avenca}: ${e.erro}`);
    setFacturar(false);
    actualizar();
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Em dívida" value={kz(p.data?.totais?.em_divida)} tone="danger" />
        <Stat label="Já vencido" value={kz(p.data?.totais?.vencido)} tone="danger" hint="Passou o dia-limite" />
        <Stat label="Recebido" value={kz(p.data?.totais?.pago)} tone="ok" />
        <Stat label="Meses por facturar" value={porFacturar} tone="accent" />
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <Input className="pl-9" placeholder="Procurar aluno, encarregado, processo ou NIF" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select className="w-44" aria-label="Turma" value={turma} onChange={(e) => setTurma(e.target.value)}>
            <option value="">Todas as turmas</option>
            {turmas.data?.map((t) => (
              <option key={t.id} value={t.id}>
                {rotuloTurma(t)}
              </option>
            ))}
          </Select>
          {podeFacturar && (
            <Button variant="accent" disabled={!porFacturar} onClick={() => setFacturar(true)}>
              <FileCheck2 className="size-4" /> Facturar propinas{porFacturar ? ` (${porFacturar})` : ""}
            </Button>
          )}
          <Button onClick={() => setMatricular(true)} disabled={!turmas.data?.some((t) => t.ativo)}>
            <Plus className="size-4" /> Matricular aluno
          </Button>
        </div>
        {!linhas.length ? (
          <Empty
            icon={<GraduationCap className="size-6" />}
            title={p.data?.linhas.length ? "Nenhum aluno encontrado" : "Ainda não há alunos matriculados"}
            text={turmas.data?.length ? "Matricule os alunos (ou importe a lista da turma em Sistema › Importar): cada um passa a ter a propina de cada mês." : "Crie primeiro as turmas, com o valor da propina de cada uma."}
            action={
              turmas.data && !turmas.data.length && (
                <Button onClick={irTurmas}>
                  <Plus className="size-4" /> Criar turmas
                </Button>
              )
            }
          />
        ) : (
          <Table titulo="Propinas">
            <thead>
              <tr>
                <Th>Aluno</Th>
                <Th className="text-right">Propina</Th>
                {p.data?.meses.map((m) => (
                  <Th key={m} className="px-1 text-center text-[11px]">
                    {nomeMes(m)}
                  </Th>
                ))}
                <Th className="text-right">Em dívida</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.matricula_id} className={cn("border-t border-line", l.estado === "ANULADA" && "opacity-60")}>
                  <Td className="min-w-[190px]">
                    <div className="font-medium">
                      {l.numero ? <span className="mr-1 text-ink-3">{l.numero}.</span> : null}
                      {l.nome}
                    </div>
                    <div className="text-[12px] text-ink-3">
                      {l.estado === "ANULADA"
                        ? `${l.turma} · Matrícula terminada`
                        : [l.turma, l.encarregado !== l.nome ? `Enc.: ${l.encarregado}` : "", l.desconto > 0 ? `${l.desconto_irmaos ? "Irmãos" : "Bolsa"} ${l.desconto}%` : ""].filter(Boolean).join(" · ")}
                    </div>
                  </Td>
                  <Td className="num whitespace-nowrap text-right">{l.avenca_id ? kz(l.valor_mes) : "—"}</Td>
                  {l.celulas.map((c) => {
                    const v = CELULA[c.estado];
                    return (
                      <Td key={c.mes} className="px-1 text-center">
                        <span
                          title={`${nomeMes(c.mes)}: ${v.titulo}${c.numero_doc ? ` — ${c.numero_doc}` : ""}${c.pendente ? ` (falta ${kz(c.pendente)})` : c.total ? ` (${kz(c.total)})` : ""}${c.vence ? ` · vence ${data(c.vence)}` : ""}${c.multa === "APLICADA" ? " · com multa" : c.multa === "DISPENSADA" ? " · multa dispensada" : ""}`}
                          className={cn("relative inline-grid size-6 place-items-center rounded-md text-[12px] font-semibold", v.classe)}
                        >
                          {v.texto}
                          {c.multa === "APLICADA" && <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-danger" aria-hidden />}
                        </span>
                      </Td>
                    );
                  })}
                  <Td className={cn("num whitespace-nowrap text-right", l.em_divida > 0 && "font-semibold text-danger")}>{kz(l.em_divida)}</Td>
                  <Td className="whitespace-nowrap text-right">
                    {l.em_divida > 0 && (
                      <Button size="sm" variant="secondary" onClick={() => nav(`/recibos/novo?entidade=${l.entidade_id}`)}>
                        Receber
                      </Button>
                    )}
                    {l.estado === "ACTIVA" && (
                      <>
                        <button title="Mudar de turma" onClick={() => setMudar(l)} className="ml-1 rounded-md p-1.5 text-ink-3 hover:bg-sunken hover:text-ink">
                          <ArrowRightLeft className="size-4" />
                        </button>
                        <button title="Anular a matrícula" onClick={() => setAnular(l)} className="rounded-md p-1.5 text-ink-3 hover:bg-sunken hover:text-danger">
                          <Ban className="size-4" />
                        </button>
                      </>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <div className="flex flex-wrap gap-3 border-t border-line p-3 text-[12px] text-ink-3">
          {(["PAGA", "PARCIAL", "DIVIDA", "POR_FACTURAR", "BOLSA"] as Estado[]).map((e) => (
            <span key={e} className="flex items-center gap-1.5">
              <span className={cn("inline-grid size-5 place-items-center rounded text-[11px] font-semibold", CELULA[e].classe)}>{CELULA[e].texto}</span>
              {CELULA[e].titulo}
            </span>
          ))}
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-danger" aria-hidden /> Com multa por atraso
          </span>
        </div>
      </Card>

      {matricular && <Matricular ano={ano} turmas={(turmas.data ?? []).filter((t) => t.ativo)} onClose={() => setMatricular(false)} onFeito={actualizar} />}
      {mudar && <MudarTurma linha={mudar} turmas={(turmas.data ?? []).filter((t) => t.ativo && t.id !== mudar.turma_id)} onClose={() => setMudar(null)} onFeito={actualizar} />}
      {anular && (
        <Confirmar
          titulo={`Anular a matrícula de ${anular.nome}?`}
          confirmar="Anular matrícula"
          onClose={() => setAnular(null)}
          onConfirmar={async () => {
            await call("escola.matriculaAnular", { id: anular.matricula_id });
            toast.success("Matrícula anulada: as propinas deixam de se facturar.");
            setAnular(null);
            actualizar();
          }}
        >
          As propinas dos próximos meses deixam de se facturar. As facturas já emitidas ficam na conta corrente (anule-as com uma nota de crédito, se for o caso). Para um aluno que vai
          para outra escola, use «Transferir» no processo dele.
        </Confirmar>
      )}
      {facturar && (
        <Confirmar titulo="Facturar as propinas?" confirmar="Facturar" perigo={false} onClose={() => setFacturar(false)} onConfirmar={emitir}>
          Emite {porFacturar} {porFacturar === 1 ? "factura" : "facturas"} de propina (uma por aluno e por mês, até ao mês actual), ao encarregado de cada aluno, isentas de IVA e a vencer no
          dia-limite. Nenhum mês se factura duas vezes.
        </Confirmar>
      )}
    </div>
  );
}

interface AlunoLista {
  id: number;
  processo: string;
  nome: string;
  turma: string | null;
  encarregado_id: number | null;
  encarregado: string | null;
  estado: string;
}

type QuemPaga = "novo" | "cliente" | "proprio" | "ficha";

function Matricular({ ano, turmas, onClose, onFeito }: { ano: Ano; turmas: Turma[]; onClose: () => void; onFeito: () => void }) {
  const [alunoNovo, setAlunoNovo] = useState(true);
  const [aluno, setAluno] = useState({ nome: "", sexo: "", data_nascimento: "", documento_numero: "" });
  const [procura, setProcura] = useState("");
  const [escolhido, setEscolhido] = useState<AlunoLista | null>(null);
  const [quemPaga, setQuemPaga] = useState<QuemPaga>("novo");
  const [enc, setEnc] = useState({ nome: "", telefone: "", email: "", nif: "" });
  const [cliente, setCliente] = useState<Entidade | null>(null);
  const [turma, setTurma] = useState(String(turmas[0]?.id ?? ""));
  const [automatico, setAutomatico] = useState(true);
  const [desconto, setDesconto] = useState("");
  const [emolumentos, setEmolumentos] = useState<number[]>([]);
  const hoje = hojeISO().slice(0, 7);
  const [primeiro, setPrimeiro] = useState(hoje < ano.inicio.slice(0, 7) ? ano.inicio.slice(0, 7) : hoje > ano.fim.slice(0, 7) ? ano.fim.slice(0, 7) : hoje);
  const [busy, setBusy] = useState(false);
  const cfg = useQuery({ queryKey: ["escola-config"], queryFn: () => call<ConfigEscola>("escola.config") });
  const alunos = useQuery({
    queryKey: ["escola-alunos-procura", procura],
    queryFn: () => call<AlunoLista[]>("escola.alunos", { q: procura.trim(), estado: "ACTIVO" }),
    enabled: !alunoNovo && procura.trim().length >= 2,
  });
  // quem paga, quando já se sabe: o desconto de irmãos que a matrícula vai ter
  const pagador = quemPaga === "cliente" ? cliente?.id : quemPaga === "ficha" ? escolhido?.encarregado_id : undefined;
  const sugestao = useQuery({
    queryKey: ["escola-sugestao", pagador, ano.id, escolhido?.id],
    queryFn: () => call<{ desconto: number; irmaos: number }>("escola.sugerirDesconto", { encarregado_id: pagador, ano_lectivo_id: ano.id, aluno_id: escolhido?.id }),
    enabled: !!pagador,
  });

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!alunoNovo && !escolhido) return toast.error("Escolha o aluno.");
    if (quemPaga === "cliente" && !cliente) return toast.error("Escolha o encarregado.");
    setBusy(true);
    try {
      const r = await call<{ desconto: number; desconto_irmaos: boolean; emolumentos?: { numero: string }; emolumentos_erro?: string }>("escola.matricular", {
        aluno: alunoNovo ? { ...aluno, sexo: aluno.sexo || null, data_nascimento: aluno.data_nascimento || null } : undefined,
        aluno_id: alunoNovo ? undefined : escolhido?.id,
        encarregado: quemPaga === "novo" ? enc : undefined,
        encarregado_id: quemPaga === "cliente" ? cliente?.id : undefined,
        turma_id: Number(turma),
        desconto: automatico ? null : Number(desconto.replace(",", ".")) || 0,
        primeiro_mes: primeiro,
        emolumentos: emolumentos.map((id) => ({ artigo_id: id, quantidade: 1 })),
      });
      toast.success(`Aluno matriculado${r.desconto_irmaos ? `, com ${r.desconto}% de desconto de irmãos` : ""}.`);
      if (r.emolumentos) toast.success(`Emolumentos facturados: ${r.emolumentos.numero}.`);
      if (r.emolumentos_erro) toast.error(`A matrícula ficou, mas os emolumentos não se facturaram: ${r.emolumentos_erro}`);
      onFeito();
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Matricular aluno — ${ano.designacao}`} width="max-w-2xl">
      <form onSubmit={guardar} className="space-y-5">
        <section className="space-y-3">
          <Segmentado
            valor={alunoNovo ? "novo" : "processo"}
            onChange={(v) => {
              setAlunoNovo(v === "novo");
              setQuemPaga(v === "novo" ? "novo" : "ficha");
            }}
            opcoes={[
              { id: "novo", label: "Aluno novo" },
              { id: "processo", label: "Já tem processo" },
            ]}
          />
          {alunoNovo ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nome do aluno" className="col-span-2">
                <Input required autoFocus value={aluno.nome} onChange={(e) => setAluno({ ...aluno, nome: e.target.value })} />
              </Field>
              <Field label="Data de nascimento">
                <Input type="date" max={hojeISO()} value={aluno.data_nascimento} onChange={(e) => setAluno({ ...aluno, data_nascimento: e.target.value })} />
              </Field>
              <Field label="Sexo">
                <Select value={aluno.sexo} onChange={(e) => setAluno({ ...aluno, sexo: e.target.value })}>
                  <option value="">—</option>
                  <option value="M">Masculino</option>
                  <option value="F">Feminino</option>
                </Select>
              </Field>
              <Field label="N.º do BI ou da cédula (opcional)" className="col-span-2">
                <Input value={aluno.documento_numero} onChange={(e) => setAluno({ ...aluno, documento_numero: e.target.value })} />
              </Field>
            </div>
          ) : (
            <div className="space-y-2">
              <Field label="Procurar o aluno (nome, processo ou encarregado)">
                <Input autoFocus value={procura} onChange={(e) => setProcura(e.target.value)} placeholder="Escreva pelo menos 2 letras" />
              </Field>
              <div className="max-h-44 overflow-y-auto rounded-lg border border-line">
                {(alunos.data ?? []).map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setEscolhido(a)}
                    className={cn("flex w-full items-center justify-between gap-2 border-b border-line/60 px-3 py-2 text-left text-[13px] last:border-0 hover:bg-sunken", escolhido?.id === a.id && "bg-brand-50")}
                  >
                    <span>
                      <span className="font-medium">{a.nome}</span> <span className="text-ink-3">· proc. {a.processo}</span>
                    </span>
                    <span className="text-[12px] text-ink-3">{a.turma ?? "sem turma este ano"}</span>
                  </button>
                ))}
                {procura.trim().length >= 2 && alunos.data?.length === 0 && <p className="px-3 py-2 text-[13px] text-ink-3">Nenhum aluno com esse nome.</p>}
              </div>
            </div>
          )}
        </section>

        <section className="space-y-3">
          <div className="text-[13px] font-semibold">Quem paga (o encarregado de educação)</div>
          <Segmentado<QuemPaga>
            valor={quemPaga}
            onChange={setQuemPaga}
            opcoes={
              alunoNovo
                ? [
                    { id: "novo", label: "Encarregado novo" },
                    { id: "cliente", label: "Já é cliente" },
                    { id: "proprio", label: "O próprio aluno" },
                  ]
                : [
                    { id: "ficha", label: "O do processo" },
                    { id: "cliente", label: "Outro cliente" },
                  ]
            }
          />
          {quemPaga === "novo" && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nome do encarregado" className="col-span-2">
                <Input required value={enc.nome} onChange={(e) => setEnc({ ...enc, nome: e.target.value })} />
              </Field>
              <Field label="Telefone" hint="Para os avisos de propinas por WhatsApp">
                <Input value={enc.telefone} onChange={(e) => setEnc({ ...enc, telefone: e.target.value })} />
              </Field>
              <Field label="NIF (opcional)" hint="Vai nas facturas">
                <Input value={enc.nif} onChange={(e) => setEnc({ ...enc, nif: e.target.value })} />
              </Field>
              <Field label="Email (opcional)" className="col-span-2">
                <Input type="email" value={enc.email} onChange={(e) => setEnc({ ...enc, email: e.target.value })} />
              </Field>
            </div>
          )}
          {quemPaga === "cliente" && <EntidadePicker tipo="C" valor={cliente} onChange={setCliente} label="Encarregado" />}
          {quemPaga === "ficha" && escolhido && <p className="text-[13px] text-ink-2">{escolhido.encarregado ? `Paga ${escolhido.encarregado}.` : "O processo ainda não tem encarregado: escolha «Outro cliente»."}</p>}
          {quemPaga === "proprio" && <p className="text-[13px] text-ink-2">As propinas ficam no nome do aluno (um adulto, por exemplo). Pode mudar-se depois no processo.</p>}
        </section>

        <section className="grid grid-cols-2 gap-3">
          <Field label="Turma" className="col-span-2">
            <Select required value={turma} onChange={(e) => setTurma(e.target.value)}>
              {turmas.map((t) => (
                <option key={t.id} value={t.id}>
                  {rotuloTurma(t)}
                  {t.turno ? ` · ${t.turno}` : ""} — {t.propina ? `${kz(t.propina)}/mês` : "propina do artigo"}
                  {t.capacidade ? ` · ${t.alunos}/${t.capacidade} alunos` : ""}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Primeira propina">
            <Input type="month" required min={ano.inicio.slice(0, 7)} max={ano.fim.slice(0, 7)} value={primeiro} onChange={(e) => setPrimeiro(e.target.value)} />
          </Field>
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-[13px] font-medium text-ink-2">
              <input type="checkbox" checked={automatico} onChange={(e) => setAutomatico(e.target.checked)} /> Desconto de irmãos automático
            </label>
            {automatico ? (
              <p className="text-[12.5px] text-ink-3">
                {sugestao.data ? (sugestao.data.desconto > 0 ? `${sugestao.data.desconto}% (${sugestao.data.irmaos} irmão(s) já matriculados)` : "Sem desconto (primeiro aluno deste encarregado)") : "Calculado ao matricular."}
              </p>
            ) : (
              <Input inputMode="decimal" placeholder="Bolsa ou desconto, % (100 = bolsa integral)" value={desconto} onChange={(e) => setDesconto(e.target.value)} />
            )}
          </div>
        </section>

        {!!cfg.data?.emolumentos.length && (
          <section className="space-y-2">
            <div className="text-[13px] font-semibold">Emolumentos a facturar já</div>
            <div className="flex flex-wrap gap-2">
              {cfg.data.emolumentos.map((a) => (
                <label key={a.id} className={cn("flex items-center gap-2 rounded-lg border px-3 py-1.5 text-[13px]", emolumentos.includes(a.id) ? "border-brand bg-brand-50/50" : "border-line")}>
                  <input type="checkbox" checked={emolumentos.includes(a.id)} onChange={(e) => setEmolumentos(e.target.checked ? [...emolumentos, a.id] : emolumentos.filter((x) => x !== a.id))} />
                  {a.descricao} <span className="text-ink-3">{kz(a.preco)}</span>
                </label>
              ))}
            </div>
          </section>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={busy}>Matricular</Button>
        </div>
      </form>
    </Modal>
  );
}

function MudarTurma({ linha, turmas, onClose, onFeito }: { linha: LinhaPropina; turmas: Turma[]; onClose: () => void; onFeito: () => void }) {
  const [turma, setTurma] = useState(String(turmas[0]?.id ?? ""));
  const [busy, setBusy] = useState(false);
  async function guardar(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await call("escola.mudarTurma", { id: linha.matricula_id, turma_id: Number(turma) });
      toast.success(`${linha.nome} mudou de turma: as próximas propinas são as da turma nova.`);
      onFeito();
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open onClose={onClose} title={`Mudar ${linha.nome} de turma`} width="max-w-md">
      <form onSubmit={guardar} className="space-y-4">
        <p className="text-[13.5px] text-ink-2">Agora em {linha.turma}. As facturas já emitidas, as notas e as faltas ficam como estão.</p>
        <Field label="Turma nova">
          <Select required value={turma} onChange={(e) => setTurma(e.target.value)}>
            {turmas.map((t) => (
              <option key={t.id} value={t.id}>
                {rotuloTurma(t)} — {t.propina ? `${kz(t.propina)}/mês` : "propina do artigo"}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={busy} disabled={!turmas.length}>
            Mudar
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ devedores

function ListaDevedores({ ano }: { ano: Ano }) {
  const nav = useNavigate();
  const empresa = useEmpresa();
  const [aImprimir, setAImprimir] = useState(false);
  const d = useQuery({ queryKey: ["escola-devedores", ano.id], queryFn: () => call<Devedores>("escola.devedores", { ano_lectivo_id: ano.id }) });
  if (!d.data)
    return (
      <Card>
        <BlocoCarregando />
      </Card>
    );
  if (!d.data.turmas.length)
    return (
      <Card>
        <Empty icon={<HandCoins className="size-6" />} title="Não há propinas em dívida" text="Todas as propinas facturadas estão pagas." />
      </Card>
    );
  const alunos = d.data.turmas.reduce((s, t) => s + t.alunos.length, 0);
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
        <div>
          <div className="text-[13px] text-ink-2">Total em dívida</div>
          <div className="num mt-0.5 text-[24px] font-semibold tracking-tight text-danger">{kz(d.data.total)}</div>
          <div className="text-[12px] text-ink-3">
            {alunos} {alunos === 1 ? "aluno" : "alunos"} em {d.data.turmas.length} {d.data.turmas.length === 1 ? "turma" : "turmas"}
          </div>
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            setAImprimir(true);
            imprimir(`Propinas em dívida ${ano.designacao}`);
            setTimeout(() => setAImprimir(false), 20000);
          }}
        >
          <Printer className="size-4" /> Imprimir lista
        </Button>
      </Card>
      {aImprimir && (
        <PrintPortal>
          <div className="p-2 text-[11px] text-black">
            <CabecalhoEmpresa empresa={empresa} titulo={`Propinas em dívida — ${ano.designacao}`} numero={data(hojeISO())} />
            <div className="my-3 text-[13px] font-semibold">Total em dívida: {kz(d.data.total)}</div>
            {d.data.turmas.map((t) => (
              <table key={t.turma_id} className="mb-4 w-full border-collapse text-left">
                <thead>
                  <tr>
                    <th colSpan={5} className="pb-1 text-[12px]">
                      {t.turma}
                    </th>
                    <th className="pb-1 text-right text-[12px]">{kz(t.total)}</th>
                  </tr>
                  <tr className="border-b border-black">
                    <th>Aluno</th>
                    <th>Encarregado</th>
                    <th>Telefone</th>
                    <th className="text-right">Meses</th>
                    <th>Desde</th>
                    <th className="text-right">Em dívida</th>
                  </tr>
                </thead>
                <tbody>
                  {t.alunos.map((a) => (
                    <tr key={a.aluno_id} className="border-b border-black/20">
                      <td>{a.nome}</td>
                      <td>{a.encarregado}</td>
                      <td>{a.telefone ?? ""}</td>
                      <td className="text-right">{a.meses}</td>
                      <td>{nomeMes(a.desde)}</td>
                      <td className="text-right">{kz(a.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          </div>
        </PrintPortal>
      )}
      {d.data.turmas.map((t) => (
        <Card key={t.turma_id}>
          <div className="flex items-center justify-between border-b border-line p-3">
            <span className="font-semibold">{t.turma}</span>
            <span className="num font-semibold text-danger">{kz(t.total)}</span>
          </div>
          <Table>
            <thead>
              <tr>
                {/* larguras fixas: as colunas ficam alinhadas de uma turma para a outra */}
                <Th className="w-[28%]">Aluno</Th>
                <Th className="w-[26%]">Encarregado</Th>
                <Th className="w-[8%] text-right">Meses</Th>
                <Th className="w-[10%]">Desde</Th>
                <Th className="w-[16%] text-right">Em dívida</Th>
                <Th className="w-[12%]" />
              </tr>
            </thead>
            <tbody>
              {t.alunos.map((a) => (
                <tr key={a.aluno_id} className="border-t border-line">
                  <Td className="font-medium">{a.nome}</Td>
                  <Td>
                    {a.encarregado}
                    {a.telefone && <span className="block text-[12px] text-ink-3">{a.telefone}</span>}
                  </Td>
                  <Td className="num text-right">{a.meses}</Td>
                  <Td>{nomeMes(a.desde)}</Td>
                  <Td className="num text-right font-semibold text-danger">
                    {kz(a.valor)}
                    {a.vencido > 0 && a.vencido < a.valor && <span className="block text-[11.5px] font-normal">vencido {kz(a.vencido)}</span>}
                  </Td>
                  <Td className="text-right">
                    <Button size="sm" variant="secondary" onClick={() => nav(`/recibos/novo?entidade=${a.entidade_id}`)}>
                      Receber
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ turmas e ano lectivo

function Turmas({ ano, anos, onAno }: { ano: Ano | null; anos: Ano[]; onAno: (id: number) => void }) {
  const qc = useQueryClient();
  const [editAno, setEditAno] = useState<Partial<Ano> | null>(null);
  const [editTurma, setEditTurma] = useState<Partial<Turma> | null>(null);
  const [plano, setPlano] = useState<Turma | null>(null);
  const [passagem, setPassagem] = useState(false);
  const turmas = useQuery({ queryKey: ["escola-turmas", ano?.id], queryFn: () => call<Turma[]>("escola.turmas", { ano_lectivo_id: ano?.id }), enabled: !!ano });
  const actualizar = () => qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith("escola-") });

  async function apagar(t: Turma) {
    try {
      await call("escola.turmaApagar", { id: t.id });
      toast.success("Turma apagada.");
      actualizar();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  async function renumerar(t: Turma) {
    try {
      const r = await call<{ alunos: number }>("escola.renumerar", { turma_id: t.id });
      toast.success(`${r.alunos} alunos numerados por ordem alfabética.`);
      actualizar();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  if (!ano)
    return (
      <Card>
        <Empty
          icon={<GraduationCap className="size-6" />}
          title="Comece pelo ano lectivo"
          text="Diga o primeiro e o último mês de propina; depois crie as turmas (ou importe a lista das turmas em Sistema › Importar)."
          action={
            <Button onClick={() => setEditAno({})}>
              <Plus className="size-4" /> Novo ano lectivo
            </Button>
          }
        />
        {editAno && <AnoModal ano={editAno} onClose={() => setEditAno(null)} onFeito={(id) => (actualizar(), onAno(id))} />}
      </Card>
    );

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-3">
          <span className="font-semibold">Anos lectivos</span>
          <div className="flex gap-2">
            {anos.length > 1 && (
              <Button size="sm" variant="secondary" onClick={() => setPassagem(true)}>
                <ArrowRightLeft className="size-4" /> Passagem de ano
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => setEditAno({})}>
              <Plus className="size-4" /> Novo ano lectivo
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 p-3">
          {anos.map((a) => (
            <button
              key={a.id}
              onClick={() => setEditAno(a)}
              className={cn("rounded-lg border px-3 py-2 text-left text-[13px] hover:border-brand/40", a.id === ano.id ? "border-brand bg-brand-50/50" : "border-line")}
            >
              <span className="font-medium">{a.designacao}</span> {a.corrente ? <Badge tone="brand">corrente</Badge> : null}
              <span className="block text-ink-3">
                {nomeMes(a.inicio)} a {nomeMes(a.fim)} · {a.alunos} alunos
              </span>
            </button>
          ))}
        </div>
      </Card>
      <Card>
        <div className="flex items-center justify-between border-b border-line p-3">
          <span className="font-semibold">Turmas de {ano.designacao}</span>
          <Button size="sm" onClick={() => setEditTurma({ ano_lectivo_id: ano.id, turma: "A" })}>
            <Plus className="size-4" /> Nova turma
          </Button>
        </div>
        {!turmas.data ? (
          <BlocoCarregando />
        ) : !turmas.data.length ? (
          <Empty icon={<GraduationCap className="size-6" />} title="Sem turmas" text="Crie as turmas com o valor da propina mensal de cada uma." />
        ) : (
          <Table titulo={`Turmas de ${ano.designacao}`}>
            <thead>
              <tr>
                <Th>Turma</Th>
                <Th>Turno e sala</Th>
                <Th>Director</Th>
                <Th className="text-right">Propina / mês</Th>
                <Th className="text-right">Alunos</Th>
                <Th className="text-right">Disciplinas</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {turmas.data.map((t) => (
                <tr key={t.id} onClick={() => setEditTurma(t)} className={cn("cursor-pointer border-t border-line hover:bg-sunken/50", !t.ativo && "opacity-55")}>
                  <Td className="font-medium">
                    {rotuloTurma(t)} {!t.ativo && <Badge>inactiva</Badge>}
                    <span className="block text-[12px] font-normal text-ink-3">notas de 0 a {t.escala_max}</span>
                  </Td>
                  <Td>{[t.turno, t.sala].filter(Boolean).join(" · ") || <span className="text-ink-3">—</span>}</Td>
                  <Td>{t.director ?? <span className="text-ink-3">—</span>}</Td>
                  <Td className="num text-right">{t.propina ? kz(t.propina) : <span className="text-ink-3">do artigo</span>}</Td>
                  <Td className="num text-right">
                    {t.alunos}
                    {t.capacidade ? <span className="text-ink-3">/{t.capacidade}</span> : null}
                  </Td>
                  <Td className="num text-right">{t.disciplinas}</Td>
                  <Td className="whitespace-nowrap text-right" onClick={(e) => e.stopPropagation()}>
                    <Button size="sm" variant="secondary" onClick={() => setPlano(t)}>
                      Plano
                    </Button>
                    {t.alunos > 0 && (
                      <button title="Numerar os alunos por ordem alfabética" onClick={() => renumerar(t)} className="ml-1 rounded-md p-1.5 text-ink-3 hover:bg-sunken hover:text-ink">
                        <ClipboardList className="size-4" />
                      </button>
                    )}
                    {!t.alunos && (
                      <button title="Apagar a turma" onClick={() => apagar(t)} className="rounded-md p-1.5 text-ink-3 hover:bg-sunken hover:text-danger">
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <PlanoEDisciplinas turmas={turmas.data ?? []} turma={plano} onFechar={() => setPlano(null)} onFeito={actualizar} />
      {editAno && <AnoModal ano={editAno} onClose={() => setEditAno(null)} onFeito={(id) => (actualizar(), onAno(id))} />}
      {editTurma && <TurmaModal turma={editTurma} onClose={() => setEditTurma(null)} onFeito={actualizar} />}
      {passagem && <PassagemDeAno anos={anos} de={ano} onClose={() => setPassagem(false)} onFeito={actualizar} />}
    </div>
  );
}

function AnoModal({ ano, onClose, onFeito }: { ano: Partial<Ano>; onClose: () => void; onFeito: (id: number) => void }) {
  const y = new Date().getFullYear();
  const [f, setF] = useState({
    designacao: ano.designacao ?? `${y}/${y + 1}`,
    inicio: ano.inicio?.slice(0, 7) ?? `${y}-09`,
    fim: ano.fim?.slice(0, 7) ?? `${y + 1}-06`,
    corrente: ano.id ? !!ano.corrente : true,
  });
  const [busy, setBusy] = useState(false);
  async function guardar(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await call<{ id: number }>("escola.anoGuardar", { id: ano.id, ...f });
      toast.success("Ano lectivo guardado.");
      onFeito(r.id);
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open onClose={onClose} title={ano.id ? `Ano lectivo ${ano.designacao}` : "Novo ano lectivo"} width="max-w-md">
      <form onSubmit={guardar} className="space-y-4">
        <Field label="Ano lectivo">
          <Input required autoFocus value={f.designacao} onChange={(e) => setF({ ...f, designacao: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Primeira propina">
            <Input type="month" required value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} />
          </Field>
          <Field label="Última propina">
            <Input type="month" required value={f.fim} onChange={(e) => setF({ ...f, fim: e.target.value })} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-[13.5px]">
          <input type="checkbox" checked={f.corrente} onChange={(e) => setF({ ...f, corrente: e.target.checked })} /> Ano corrente (abre por omissão)
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={busy}>Guardar</Button>
        </div>
      </form>
    </Modal>
  );
}

/** A escala por omissão da classe: 0 a 10 até à 6.ª, 0 a 20 a partir da 7.ª (como services/escola.rs). */
function escalaDaClasse(classe: string): number {
  const t = classe.trim().toLowerCase();
  if (t.startsWith("inicia")) return 10;
  const n = parseInt(t, 10);
  return Number.isFinite(n) && n <= 6 ? 10 : 20;
}

function TurmaModal({ turma, onClose, onFeito }: { turma: Partial<Turma>; onClose: () => void; onFeito: () => void }) {
  const [f, setF] = useState({
    classe: turma.classe ?? "",
    turma: turma.turma ?? "A",
    propina: turma.propina ? toInputKz(turma.propina) : "",
    ativo: turma.ativo ?? 1,
    turno: turma.turno ?? "",
    sala: turma.sala ?? "",
    capacidade: turma.capacidade ? String(turma.capacidade) : "",
    director_id: turma.director_id ? String(turma.director_id) : "",
    escala_max: turma.escala_max ? String(turma.escala_max) : "",
    nota_minima: turma.nota_minima !== undefined ? String(turma.nota_minima) : "",
  });
  const [busy, setBusy] = useState(false);
  const profs = useQuery({ queryKey: ["escola-professores"], queryFn: () => call<{ professores: Professor[] }>("escola.professores") });
  const escala = f.escala_max || String(escalaDaClasse(f.classe));
  async function guardar(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await call<{ matriculas_actualizadas: number }>("escola.turmaGuardar", {
        id: turma.id,
        ano_lectivo_id: turma.ano_lectivo_id,
        classe: f.classe,
        turma: f.turma,
        propina: parseKz(f.propina),
        ativo: !!f.ativo,
        turno: f.turno || null,
        sala: f.sala || null,
        capacidade: Number(f.capacidade) || 0,
        director_id: f.director_id ? Number(f.director_id) : null,
        escala_max: Number(escala),
        nota_minima: f.nota_minima ? Number(f.nota_minima.replace(",", ".")) : null,
      });
      toast.success(r.matriculas_actualizadas ? `Turma guardada: a propina nova vale para os próximos meses de ${r.matriculas_actualizadas} alunos.` : "Turma guardada.");
      onFeito();
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open onClose={onClose} title={turma.id ? `Turma ${turma.classe} ${turma.turma}` : "Nova turma"} width="max-w-lg">
      <form onSubmit={guardar} className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <Field label="Classe" className="col-span-2">
            <Input required autoFocus placeholder="Ex.: 7.ª classe" value={f.classe} onChange={(e) => setF({ ...f, classe: e.target.value })} />
          </Field>
          <Field label="Turma">
            <Input required value={f.turma} onChange={(e) => setF({ ...f, turma: e.target.value })} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Propina mensal (Kz)" hint="Em branco: o preço do artigo «Propina mensal».">
            <Input className="num text-right" inputMode="decimal" value={f.propina} onChange={(e) => setF({ ...f, propina: e.target.value })} />
          </Field>
          <Field label="Capacidade" hint="0 ou vazio: sem limite">
            <Input inputMode="numeric" value={f.capacidade} onChange={(e) => setF({ ...f, capacidade: e.target.value })} />
          </Field>
          <Field label="Turno">
            <Select value={f.turno} onChange={(e) => setF({ ...f, turno: e.target.value })}>
              <option value="">—</option>
              <option>Manhã</option>
              <option>Tarde</option>
              <option>Noite</option>
            </Select>
          </Field>
          <Field label="Sala">
            <Input value={f.sala} onChange={(e) => setF({ ...f, sala: e.target.value })} />
          </Field>
          <Field label="Director de turma" className="col-span-2" hint="Um funcionário (Recursos Humanos).">
            <Select value={f.director_id} onChange={(e) => setF({ ...f, director_id: e.target.value })}>
              <option value="">—</option>
              {profs.data?.professores.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Escala das notas" hint="Por omissão: 0 a 10 até à 6.ª classe">
            <Select value={escala} onChange={(e) => setF({ ...f, escala_max: e.target.value, nota_minima: "" })}>
              <option value="20">0 a 20</option>
              <option value="10">0 a 10</option>
            </Select>
          </Field>
          <Field label="Positiva a partir de" hint={`Por omissão: ${Number(escala) / 2}`}>
            <Input inputMode="decimal" placeholder={String(Number(escala) / 2)} value={f.nota_minima} onChange={(e) => setF({ ...f, nota_minima: e.target.value })} />
          </Field>
        </div>
        {turma.id && (
          <label className="flex items-center gap-2 text-[13.5px]">
            <input type="checkbox" checked={!!f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked ? 1 : 0 })} /> Turma activa (aceita matrículas)
          </label>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={busy}>Guardar</Button>
        </div>
      </form>
    </Modal>
  );
}
