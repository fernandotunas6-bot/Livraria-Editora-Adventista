// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlarmClock, BookOpenCheck, CalendarClock, ChevronRight, Eye, EyeOff, GraduationCap, HandCoins, Percent, RefreshCw, UserCheck, UserPlus, UsersRound, Wallet,
  type IconeTipo,
} from "@/icones";
import { call } from "@/lib/api";
import { hojeISO, numero } from "@/lib/format";
import { useKz, useOcultarValores } from "@/lib/privacidade";
import { useEmpresa } from "@/components/PrintCabecalho";
import { useSession } from "@/store/session";
import { saudacaoDeNatal, useNatal } from "@/lib/natal";
import { Button, Card, Empty, Table, Td, Th, cn } from "@/components/ui";
import { BarraParte, ColunasAgrupadas } from "@/components/Graficos";
import { CartaoKpi, CartaoPainel, LigacaoCartao } from "@/components/Painel";
import { IconeModulo } from "@/components/IconeModulo";
import type { CorModulo } from "@/lib/menu";
import { MESES, nomeMes, rotuloTurma, type Ano, type Turma } from "@/pages/escola/comum";
import { TIPO_EVENTO, periodoEvento, type Evento } from "@/pages/escola/Calendario";

/**
 * O painel da escola: os alunos, o dinheiro das propinas no ano lectivo (recebido, em dívida, por mês e por turma),
 * as maiores dívidas e os atalhos do dia-a-dia da secretaria e dos professores. Tudo sai de escola.propinas e
 * escola.turmas (services/escola.rs): abrir o painel conta como abrir a Escola (aplica as multas automáticas do dia).
 */
interface Celula {
  mes: string;
  estado: string;
  total?: number;
  pendente?: number;
}
interface LinhaPropina {
  aluno_id: number;
  entidade_id: number;
  nome: string;
  encarregado: string;
  turma_id: number;
  turma: string;
  estado: "ACTIVA" | "ANULADA";
  celulas: Celula[];
  em_divida: number;
  vencido: number;
  pago: number;
}
interface Propinas {
  meses: string[];
  linhas: LinhaPropina[];
  totais?: { em_divida: number; vencido: number; pago: number; meses_por_facturar: number };
}

const FACTURADA = new Set(["PAGA", "PARCIAL", "DIVIDA"]);

interface Atalho {
  label: string;
  dica: string;
  to: string;
  icon: IconeTipo;
  cor: CorModulo;
  perm: "escola" | "escola.pedagogica";
}
const ATALHOS: Atalho[] = [
  { label: "Receber", dica: "Receber propina: o recibo ao encarregado", to: "/recibos/novo", icon: Wallet, cor: "esmeralda", perm: "escola" },
  { label: "Matricular", dica: "Matricular um aluno: o processo e a turma", to: "/escola?vista=alunos", icon: UserPlus, cor: "indigo", perm: "escola" },
  { label: "Devedores", dica: "Os devedores por turma, para imprimir", to: "/escola?vista=devedores", icon: HandCoins, cor: "esmeralda", perm: "escola" },
  { label: "Notas", dica: "Lançar as notas e ver as pautas", to: "/escola?vista=notas", icon: BookOpenCheck, cor: "ceu", perm: "escola.pedagogica" },
  { label: "Faltas", dica: "Marcar as faltas: a chamada do dia", to: "/escola?vista=faltas", icon: UserCheck, cor: "ceu", perm: "escola.pedagogica" },
  { label: "Horários", dica: "Os horários das turmas", to: "/escola?vista=horarios", icon: CalendarClock, cor: "ceu", perm: "escola.pedagogica" },
];

export default function PainelEscola() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const tem = useSession((s) => s.tem);
  const nomeDaPessoa = useSession((s) => s.sessao?.nome ?? "");
  const natal = useNatal();
  const financeiro = tem("escola");
  const empresa = useEmpresa();
  const kz = useKz();
  const [ocultar, setOcultar] = useOcultarValores();

  const anos = useQuery({ queryKey: ["escola-anos"], queryFn: () => call<Ano[]>("escola.anos") });
  const ano = anos.data?.find((a) => a.corrente) ?? anos.data?.[0] ?? null;
  const turmas = useQuery({
    queryKey: ["escola-turmas", ano?.id],
    queryFn: () => call<Turma[]>("escola.turmas", { ano_lectivo_id: ano?.id }),
    enabled: !!ano,
  });
  const propinas = useQuery({
    queryKey: ["escola-propinas-painel", ano?.id],
    queryFn: () => call<Propinas>("escola.propinas", { ano_lectivo_id: ano?.id, turma_id: null }),
    enabled: !!ano && financeiro,
  });

  const r = useMemo(() => resumir(propinas.data), [propinas.data]);
  const carregou = !!propinas.data;
  const actualizar = () => qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith("escola-") });
  const atalhos = ATALHOS.filter((a) => tem(a.perm) || (a.perm === "escola.pedagogica" && financeiro));

  const cabecalho = (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-5">
      <div>
        <h1 className="text-[20px] font-semibold tracking-tight text-ink sm:text-[22px]">Painel da escola</h1>
        <p className="mt-0.5 text-ink-3">{[natal && saudacaoDeNatal(natal, nomeDaPessoa), empresa?.nome, ano && `Ano lectivo ${ano.designacao}`].filter(Boolean).join(" · ") || "Gestão escolar"}</p>
      </div>
      <div className="flex items-center gap-2">
        {financeiro && (
          <Button variant="secondary" size="sm" onClick={() => setOcultar(!ocultar)} title={ocultar ? "Mostrar os valores" : "Ocultar os valores"} aria-label={ocultar ? "Mostrar valores" : "Ocultar valores"}>
            {ocultar ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
          </Button>
        )}
        <Button size="sm" onClick={actualizar}>
          <RefreshCw className={cn("size-4", (propinas.isFetching || turmas.isFetching) && "animate-spin")} /> Actualizar
        </Button>
      </div>
    </div>
  );

  if (anos.data && !ano) {
    return (
      <div>
        {cabecalho}
        <Card>
          <Empty
            icon={<GraduationCap className="size-6" />}
            title="Ainda não há ano lectivo"
            text="Comece por criar o ano lectivo e as turmas; depois matricule os alunos e as propinas facturam-se sozinhas, mês a mês."
            action={financeiro ? <Button onClick={() => nav("/escola?vista=turmas")}>Criar o ano lectivo</Button> : undefined}
          />
        </Card>
      </div>
    );
  }

  const lotacao = (turmas.data ?? []).reduce((s, t) => s + (t.capacidade || 0), 0);
  const nTurmas = turmas.data?.length ?? 0;

  return (
    <div className="space-y-4">
      {cabecalho}

      {financeiro && (
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
          <CartaoKpi
            rotulo="Alunos matriculados"
            icon={UsersRound}
            tom="indigo"
            valor={r.alunos}
            formatar={(v) => numero(v)}
            carregou={carregou}
            dica={turmas.data ? `${nTurmas} ${nTurmas === 1 ? "turma" : "turmas"}${lotacao ? ` · ${numero((r.alunos / lotacao) * 100, 0)}% da lotação` : ""}` : undefined}
            aoClicar={() => nav("/escola?vista=alunos")}
          />
          <CartaoKpi
            rotulo="Propinas recebidas"
            icon={Wallet}
            tom="verde"
            valor={r.pago}
            formatar={kz}
            carregou={carregou}
            dica="No ano lectivo, até hoje"
            aoClicar={() => nav("/escola?vista=cobranca")}
          />
          <CartaoKpi
            rotulo="Em dívida"
            icon={AlarmClock}
            tom="rosa"
            valor={r.emDivida}
            formatar={kz}
            carregou={carregou}
            dica={carregou ? `Já vencido: ${kz(r.vencido)}` : undefined}
            aoClicar={() => nav("/escola?vista=devedores")}
          />
          <CartaoKpi
            rotulo="Taxa de cobrança"
            icon={Percent}
            tom="azul"
            valor={r.taxa}
            formatar={(v) => `${numero(v, 1)}%`}
            carregou={carregou}
            dica={carregou ? `${r.devedores} ${r.devedores === 1 ? "aluno deve" : "alunos devem"} propinas` : undefined}
            aoClicar={() => nav("/escola?vista=cobranca")}
          />
        </div>
      )}

      <div className={cn("grid gap-4", financeiro && "lg:grid-cols-3")}>
        {financeiro && (
          <CartaoPainel
            className="lg:col-span-2"
            titulo="Cobrança das propinas por mês"
            subtitulo="O que se recebeu e o que ainda se deve das propinas já facturadas"
            accoes={<LigacaoCartao onClick={() => nav("/escola?vista=cobranca")}>Mapa de cobrança</LigacaoCartao>}
          >
            {!carregou ? (
              <div className="h-[270px] animate-pulse rounded-lg bg-sunken/60" />
            ) : r.meses.length === 0 ? (
              <p className="grid h-[270px] place-items-center text-center text-[13px] text-ink-3">Ainda não há propinas facturadas neste ano lectivo.</p>
            ) : (
              <ColunasAgrupadas
                grupos={r.meses.map((m) => ({ chave: m.mes, rotulo: nomeMes(m.mes), valores: [m.recebido, m.pendente] }))}
                series={["Recebido", "Em dívida"]}
                formatar={kz}
                ocultarEixo={ocultar}
                altura={270}
              />
            )}
          </CartaoPainel>
        )}

        <div className="flex min-w-0 flex-col gap-4">
          <CartaoPainel titulo="Acções rápidas">
            <div className="grid grid-cols-3 gap-2">
              {atalhos.map((a) => (
                <button
                  key={a.to}
                  type="button"
                  onClick={() => nav(a.to)}
                  title={a.dica}
                  className="group flex min-w-0 flex-col items-center gap-1.5 rounded-lg border border-line px-1.5 py-2.5 text-center transition hover:border-line-strong hover:bg-sunken/50"
                >
                  <IconeModulo icon={a.icon} cor={a.cor} />
                  <span className="w-full truncate text-[12px] font-medium text-ink">{a.label}</span>
                </button>
              ))}
            </div>
          </CartaoPainel>
          <ProximosEventos onAbrir={() => nav("/escola?vista=calendario")} />
        </div>
      </div>

      <div className={cn("grid gap-4", financeiro && "lg:grid-cols-2")}>
        <CartaoPainel
          titulo="Turmas"
          subtitulo={ano ? `${nTurmas} ${nTurmas === 1 ? "turma" : "turmas"} em ${ano.designacao}` : undefined}
          accoes={<LigacaoCartao onClick={() => nav("/escola?vista=turmas")}>Gerir turmas</LigacaoCartao>}
        >
          <div className="-mx-4 sm:-mx-5">
            <Table>
              <thead>
                <tr>
                  <Th className="pl-4 sm:pl-5">Turma</Th>
                  <Th>Alunos</Th>
                  {financeiro && <Th className="text-right">Em dívida</Th>}
                  {financeiro && <Th className="w-40 pr-4 sm:pr-5">Cobrado</Th>}
                </tr>
              </thead>
              <tbody>
                {(turmas.data ?? []).map((t) => {
                  const pt = r.porTurma.get(t.id);
                  const cobrado = pt && pt.pago + pt.emDivida > 0 ? pt.pago / (pt.pago + pt.emDivida) : null;
                  return (
                    <tr key={t.id}>
                      <Td className="pl-4 sm:pl-5">
                        <div className="font-medium text-ink">{rotuloTurma(t)}</div>
                        <div className="text-[11.5px] text-ink-3">{[t.turno, t.sala].filter(Boolean).join(" · ") || "\u00a0"}</div>
                      </Td>
                      <Td className="num">
                        {t.alunos}
                        {t.capacidade ? <span className="text-ink-3">/{t.capacidade}</span> : null}
                      </Td>
                      {financeiro && <Td className={cn("num text-right", pt?.emDivida ? "text-danger" : "text-ink-3")}>{pt?.emDivida ? kz(pt.emDivida) : "—"}</Td>}
                      {financeiro && (
                        <Td className="pr-4 sm:pr-5">
                          {cobrado === null ? (
                            <span className="text-ink-3">—</span>
                          ) : (
                            <div className="flex items-center gap-2">
                              <BarraParte parte={cobrado} className="min-w-12 flex-1" />
                              <span className="num w-9 shrink-0 text-right text-[12px] text-ink-2">{numero(cobrado * 100, 0)}%</span>
                            </div>
                          )}
                        </Td>
                      )}
                    </tr>
                  );
                })}
                {turmas.data?.length === 0 && (
                  <tr>
                    <Td colSpan={4} className="py-8 text-center text-ink-3">
                      Ainda não há turmas neste ano lectivo.
                    </Td>
                  </tr>
                )}
              </tbody>
            </Table>
          </div>
        </CartaoPainel>

        {financeiro && (
          <CartaoPainel
            titulo="Maiores dívidas"
            subtitulo={carregou ? `${r.devedores} ${r.devedores === 1 ? "aluno" : "alunos"} com propinas por pagar` : undefined}
            accoes={<LigacaoCartao onClick={() => nav("/escola?vista=devedores")}>Ver todos</LigacaoCartao>}
          >
            {carregou && r.maiores.length === 0 ? (
              <p className="py-10 text-center text-[13px] text-ink-3">Nenhuma propina em dívida. Tudo em dia.</p>
            ) : (
              <ul className="-mx-2 divide-y divide-line">
                {r.maiores.map((l) => (
                  <li key={l.aluno_id}>
                    <button
                      type="button"
                      onClick={() => nav(`/recibos/novo?entidade=${l.entidade_id}`)}
                      title={`Receber de ${l.encarregado || l.nome}`}
                      className="group flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition hover:bg-sunken/60"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-[12px] font-semibold text-ink-2">{iniciais(l.nome)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-ink">{l.nome}</span>
                        <span className="block truncate text-[11.5px] text-ink-3">
                          {l.turma} · {l.meses} {l.meses === 1 ? "mês" : "meses"}
                          {l.encarregado ? ` · Enc.: ${l.encarregado}` : ""}
                        </span>
                      </span>
                      <span className="num shrink-0 text-[13px] font-medium text-danger">{kz(l.em_divida)}</span>
                      <ChevronRight className="size-4 shrink-0 text-ink-3 opacity-0 transition group-hover:opacity-100" />
                    </button>
                  </li>
                ))}
                {!carregou &&
                  Array.from({ length: 5 }, (_, i) => (
                    <li key={i} className="px-2 py-3">
                      <div className="h-8 animate-pulse rounded-md bg-sunken/60" />
                    </li>
                  ))}
              </ul>
            )}
          </CartaoPainel>
        )}
      </div>
    </div>
  );
}

/** Os próximos eventos do calendário escolar (escola.eventos a partir de hoje). */
function ProximosEventos({ onAbrir }: { onAbrir: () => void }) {
  const eventos = useQuery({ queryKey: ["escola-eventos-proximos", hojeISO()], queryFn: () => call<Evento[]>("escola.eventos", { de: hojeISO(), limite: 4 }) });
  return (
    <CartaoPainel titulo="Próximos eventos" accoes={<LigacaoCartao onClick={onAbrir}>Calendário</LigacaoCartao>} className="flex-1">
      {eventos.data && eventos.data.length === 0 ? (
        <p className="py-4 text-center text-[12.5px] text-ink-3">Nada marcado. Marque as provas e as reuniões no calendário.</p>
      ) : (
        <ul className="space-y-2.5">
          {(eventos.data ?? []).map((e) => (
            <li key={e.id} className="flex items-start gap-3">
              <div className="w-9 shrink-0 rounded-md bg-sunken py-1 text-center">
                <div className="text-[14px] font-semibold leading-none text-ink">{Number(e.inicio.slice(8, 10))}</div>
                <div className="mt-0.5 text-[10px] uppercase text-ink-3">{MESES[Number(e.inicio.slice(5, 7)) - 1]}</div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-ink">{e.titulo}</div>
                <div className="truncate text-[11.5px] text-ink-3">
                  <span className={cn("mr-1.5 rounded px-1 py-px text-[10.5px] font-medium", TIPO_EVENTO[e.tipo].classe)}>{TIPO_EVENTO[e.tipo].nome}</span>
                  {periodoEvento(e)} · {e.turma ?? "Toda a escola"}
                </div>
              </div>
            </li>
          ))}
          {!eventos.data &&
            Array.from({ length: 3 }, (_, i) => (
              <li key={i}>
                <div className="h-9 animate-pulse rounded-md bg-sunken/60" />
              </li>
            ))}
        </ul>
      )}
    </CartaoPainel>
  );
}

/** As contas do painel a partir do mapa das propinas (os valores em cêntimos). */
function resumir(p?: Propinas) {
  const activas = (p?.linhas ?? []).filter((l) => l.estado === "ACTIVA");
  const pago = p?.totais?.pago ?? activas.reduce((s, l) => s + l.pago, 0);
  const emDivida = p?.totais?.em_divida ?? activas.reduce((s, l) => s + l.em_divida, 0);
  const vencido = p?.totais?.vencido ?? activas.reduce((s, l) => s + l.vencido, 0);
  const porMes = new Map<string, { facturado: number; pendente: number }>();
  const porTurma = new Map<number, { pago: number; emDivida: number }>();
  for (const l of p?.linhas ?? []) {
    for (const c of l.celulas) {
      if (!FACTURADA.has(c.estado)) continue;
      const m = porMes.get(c.mes) ?? { facturado: 0, pendente: 0 };
      m.facturado += c.total ?? 0;
      m.pendente += c.pendente ?? 0;
      porMes.set(c.mes, m);
    }
    const t = porTurma.get(l.turma_id) ?? { pago: 0, emDivida: 0 };
    t.pago += l.pago;
    t.emDivida += l.em_divida;
    porTurma.set(l.turma_id, t);
  }
  const meses = (p?.meses ?? [])
    .filter((mes) => porMes.has(mes))
    .map((mes) => {
      const m = porMes.get(mes)!;
      return { mes, recebido: m.facturado - m.pendente, pendente: m.pendente };
    });
  const comDivida = activas.filter((l) => l.em_divida > 0);
  const maiores = [...comDivida]
    .sort((a, b) => b.em_divida - a.em_divida)
    .slice(0, 6)
    .map((l) => ({ ...l, meses: l.celulas.filter((c) => c.estado === "DIVIDA" || c.estado === "PARCIAL").length }));
  return {
    alunos: activas.length,
    pago,
    emDivida,
    vencido,
    taxa: pago + emDivida > 0 ? (pago / (pago + emDivida)) * 100 : 0,
    devedores: comDivida.length,
    meses,
    porTurma,
    maiores,
  };
}

function iniciais(nome: string) {
  const p = nome.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}
