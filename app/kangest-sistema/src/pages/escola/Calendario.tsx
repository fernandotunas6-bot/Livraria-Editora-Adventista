// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O calendário escolar (services/escola_pedagogica.rs, escola.eventos; migração 0085): as provas, as reuniões de
// pais, os feriados, as interrupções lectivas e os outros eventos do ano lectivo, da escola toda ou de uma turma,
// agrupados por mês. A secretaria marca-os; os professores vêem-nos. Os próximos aparecem no painel da escola.
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarDays, Pencil, Plus, Printer, Trash2 } from "lucide-react";
import { call } from "@/lib/api";
import { data, hojeISO } from "@/lib/format";
import { imprimir } from "@/lib/print";
import { useSession } from "@/store/session";
import { BlocoCarregando, Button, Card, Confirmar, Empty, Field, Input, Modal, Select, cn } from "@/components/ui";
import { InputData } from "@/components/InputData";
import { PrintPortal } from "@/components/DocumentoPrint";
import { CabecalhoEmpresa, useEmpresa } from "@/components/PrintCabecalho";
import { MESES, MESES_LONGOS, rotuloTurma, type Ano, type Turma } from "./comum";

export type TipoEvento = "PROVA" | "REUNIAO" | "FERIADO" | "INTERRUPCAO" | "EVENTO";
export interface Evento {
  id: number;
  titulo: string;
  tipo: TipoEvento;
  inicio: string;
  fim: string;
  turma_id: number | null;
  turma: string | null;
  descricao: string;
}

/** Cada tipo com o nome e a cor (sempre com o nome escrito: a cor nunca diz sozinha o que é). */
export const TIPO_EVENTO: Record<TipoEvento, { nome: string; classe: string }> = {
  PROVA: { nome: "Provas", classe: "bg-mod-violeta/12 text-mod-violeta" },
  REUNIAO: { nome: "Reunião", classe: "bg-mod-azul/12 text-mod-azul" },
  FERIADO: { nome: "Feriado", classe: "bg-mod-rosa/12 text-mod-rosa" },
  INTERRUPCAO: { nome: "Interrupção lectiva", classe: "bg-mod-ambar/14 text-mod-ambar" },
  EVENTO: { nome: "Evento", classe: "bg-mod-esmeralda/12 text-mod-esmeralda" },
};

/** «24 – 28 nov.» ou «11 nov.»: o período de um evento, curto. */
export function periodoEvento(e: Pick<Evento, "inicio" | "fim">) {
  const curto = (d: string) => `${Number(d.slice(8, 10))} ${MESES[Number(d.slice(5, 7)) - 1].toLowerCase()}`;
  if (e.fim === e.inicio) return curto(e.inicio);
  if (e.inicio.slice(0, 7) === e.fim.slice(0, 7)) return `${Number(e.inicio.slice(8, 10))} – ${curto(e.fim)}`;
  return `${curto(e.inicio)} – ${curto(e.fim)}`;
}

export function Calendario({ ano }: { ano: Ano }) {
  const qc = useQueryClient();
  const tem = useSession((s) => s.tem);
  const secretaria = tem("escola");
  const empresa = useEmpresa();
  const eventos = useQuery({ queryKey: ["escola-eventos", ano.id], queryFn: () => call<Evento[]>("escola.eventos", { ano_lectivo_id: ano.id }) });
  const [editar, setEditar] = useState<Partial<Evento> | null>(null);
  const [apagar, setApagar] = useState<Evento | null>(null);
  const [aImprimir, setAImprimir] = useState(false);
  const actualizar = () => qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith("escola-eventos") });
  const hoje = hojeISO();

  const porMes = new Map<string, Evento[]>();
  for (const e of eventos.data ?? []) {
    const m = e.inicio.slice(0, 7);
    porMes.set(m, [...(porMes.get(m) ?? []), e]);
  }

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-ink">Calendário de {ano.designacao}</div>
          <div className="text-[12.5px] text-ink-3">
            {Object.entries(TIPO_EVENTO)
              .map(([, t]) => t.nome)
              .join(" · ")}
          </div>
        </div>
        <Button
          variant="secondary"
          disabled={!eventos.data?.length}
          onClick={() => {
            setAImprimir(true);
            imprimir(`Calendário escolar ${ano.designacao}`);
          }}
        >
          <Printer className="size-4" /> Imprimir
        </Button>
        {secretaria && (
          <Button onClick={() => setEditar({ tipo: "EVENTO", inicio: hoje, fim: hoje })}>
            <Plus className="size-4" /> Marcar evento
          </Button>
        )}
      </Card>

      {eventos.isLoading ? (
        <Card>
          <BlocoCarregando />
        </Card>
      ) : !eventos.data?.length ? (
        <Card>
          <Empty
            icon={<CalendarDays className="size-6" />}
            title="Ainda não há eventos neste ano lectivo"
            text="Marque as provas, as reuniões de pais, os feriados e as interrupções lectivas: os professores vêem-nos aqui e os próximos aparecem no painel da escola."
          />
        </Card>
      ) : (
        [...porMes.entries()].map(([mes, lista]) => (
          <Card key={mes} className="overflow-hidden">
            <div className="border-b border-line bg-sunken/50 px-4 py-2 text-[12.5px] font-semibold text-ink-2">
              {MESES_LONGOS[Number(mes.slice(5, 7)) - 1]} de {mes.slice(0, 4)}
            </div>
            <ul className="divide-y divide-line">
              {lista.map((e) => {
                const passou = e.fim < hoje;
                return (
                  <li key={e.id} className={cn("flex items-center gap-4 px-4 py-3", passou && "opacity-60")}>
                    <div className="w-12 shrink-0 text-center">
                      <div className="text-[19px] font-semibold leading-none text-ink">{Number(e.inicio.slice(8, 10))}</div>
                      <div className="mt-0.5 text-[11px] uppercase text-ink-3">{MESES[Number(e.inicio.slice(5, 7)) - 1]}</div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-ink">{e.titulo}</span>
                        <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-medium", TIPO_EVENTO[e.tipo].classe)}>{TIPO_EVENTO[e.tipo].nome}</span>
                      </div>
                      <div className="mt-0.5 text-[12.5px] text-ink-3">
                        {periodoEvento(e)} · {e.turma ?? "Toda a escola"}
                        {e.descricao ? ` · ${e.descricao}` : ""}
                      </div>
                    </div>
                    {secretaria && (
                      <div className="flex shrink-0 gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setEditar(e)} aria-label={`Corrigir «${e.titulo}»`} title="Corrigir">
                          <Pencil className="size-4" />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setApagar(e)} aria-label={`Apagar «${e.titulo}»`} title="Apagar">
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        ))
      )}

      {editar && (
        <EventoModal
          ano={ano}
          evento={editar}
          onClose={() => setEditar(null)}
          onFeito={() => {
            setEditar(null);
            actualizar();
          }}
        />
      )}
      {apagar && (
        <Confirmar
          titulo={`Apagar «${apagar.titulo}»?`}
          confirmar="Apagar"
          onClose={() => setApagar(null)}
          onConfirmar={async () => {
            await call("escola.eventoApagar", { id: apagar.id });
            toast.success("Evento apagado do calendário.");
            setApagar(null);
            actualizar();
          }}
        >
          Sai do calendário da escola e do painel. Pode marcá-lo outra vez quando quiser.
        </Confirmar>
      )}
      {aImprimir && (
        <PrintPortal>
          <div className="p-2 text-[10.5px] text-black">
            <CabecalhoEmpresa empresa={empresa} titulo="Calendário escolar" numero={ano.designacao} />
            <table className="mt-3 w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-black">
                  <th>Data</th>
                  <th>Evento</th>
                  <th>Tipo</th>
                  <th>Turma</th>
                  <th>Notas</th>
                </tr>
              </thead>
              <tbody>
                {(eventos.data ?? []).map((e) => (
                  <tr key={e.id} className="border-b border-black/20">
                    <td className="whitespace-nowrap pr-2">{e.fim === e.inicio ? data(e.inicio) : `${data(e.inicio)} a ${data(e.fim)}`}</td>
                    <td className="pr-2 font-medium">{e.titulo}</td>
                    <td className="pr-2">{TIPO_EVENTO[e.tipo].nome}</td>
                    <td className="pr-2">{e.turma ?? "Toda a escola"}</td>
                    <td>{e.descricao}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </PrintPortal>
      )}
    </div>
  );
}

function EventoModal({ ano, evento, onClose, onFeito }: { ano: Ano; evento: Partial<Evento>; onClose: () => void; onFeito: () => void }) {
  const turmas = useQuery({ queryKey: ["escola-turmas", ano.id], queryFn: () => call<Turma[]>("escola.turmas", { ano_lectivo_id: ano.id }) });
  const [f, setF] = useState({
    titulo: evento.titulo ?? "",
    tipo: evento.tipo ?? "EVENTO",
    inicio: evento.inicio ?? hojeISO(),
    fim: evento.fim ?? evento.inicio ?? hojeISO(),
    turma_id: evento.turma_id ? String(evento.turma_id) : "",
    descricao: evento.descricao ?? "",
  });
  const [busy, setBusy] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await call("escola.eventoGuardar", {
        id: evento.id ?? null,
        ano_lectivo_id: ano.id,
        titulo: f.titulo,
        tipo: f.tipo,
        inicio: f.inicio,
        fim: f.fim < f.inicio ? f.inicio : f.fim,
        turma_id: f.turma_id ? Number(f.turma_id) : null,
        descricao: f.descricao,
      });
      toast.success(evento.id ? "Evento corrigido." : "Evento marcado no calendário.");
      onFeito();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={evento.id ? "Corrigir o evento" : "Marcar um evento"} width="max-w-lg">
      <form onSubmit={guardar} className="space-y-4">
        <Field label="O que é">
          <Input autoFocus required value={f.titulo} placeholder="Ex.: Provas do 1.º trimestre" onChange={(e) => setF({ ...f, titulo: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tipo">
            <Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoEvento })}>
              {Object.entries(TIPO_EVENTO).map(([id, t]) => (
                <option key={id} value={id}>
                  {t.nome}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Turma" hint="Vazio: a escola toda">
            <Select value={f.turma_id} onChange={(e) => setF({ ...f, turma_id: e.target.value })}>
              <option value="">Toda a escola</option>
              {turmas.data?.map((t) => (
                <option key={t.id} value={t.id}>
                  {rotuloTurma(t)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Início">
            <InputData value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value, fim: f.fim < e.target.value ? e.target.value : f.fim })} />
          </Field>
          <Field label="Fim" hint="Igual ao início num evento de um dia">
            <InputData value={f.fim} min={f.inicio} onChange={(e) => setF({ ...f, fim: e.target.value })} />
          </Field>
        </div>
        <Field label="Notas" hint="Opcional: a hora, a sala, o que levar">
          <Input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={busy}>{evento.id ? "Guardar" : "Marcar"}</Button>
        </div>
      </form>
    </Modal>
  );
}
