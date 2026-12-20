// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os horários (services/escola_pedagogica.rs): a semana de cada turma. O KanGest não deixa a mesma turma, o mesmo
// professor ou a mesma sala em dois sítios à mesma hora. Um professor vê o seu horário.
import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarClock, Plus, Printer, Trash2 } from "lucide-react";
import { call } from "@/lib/api";
import { imprimir } from "@/lib/print";
import { useSession } from "@/store/session";
import { BlocoCarregando, Button, Card, Empty, Field, Input, Modal, Select } from "@/components/ui";
import { PrintPortal } from "@/components/DocumentoPrint";
import { CabecalhoEmpresa, useEmpresa } from "@/components/PrintCabecalho";
import { DIAS, rotuloTurma, type Ano, type LinhaPlano, type Professor, type Turma } from "./comum";

interface Tempo {
  id: number;
  turma_id: number;
  dia: number;
  inicio: string;
  fim: string;
  disciplina_id: number;
  disciplina: string;
  sigla: string;
  professor_id: number | null;
  professor: string | null;
  sala: string;
  turma: string;
}

export function Horarios({ ano }: { ano: Ano }) {
  const qc = useQueryClient();
  const toda = useSession((s) => s.tem)("escola");
  const empresa = useEmpresa();
  const turmas = useQuery({ queryKey: ["escola-turmas", ano.id], queryFn: () => call<Turma[]>("escola.turmas", { ano_lectivo_id: ano.id }) });
  const [turmaId, setTurmaId] = useState(toda ? "" : "meu");
  const [novo, setNovo] = useState<number | null>(null);
  const [aImprimir, setAImprimir] = useState(false);
  useEffect(() => {
    if (toda && !turmaId && turmas.data?.length) setTurmaId(String(turmas.data[0].id));
  }, [toda, turmas.data, turmaId]);
  const turma = turmaId && turmaId !== "meu" ? Number(turmaId) : null;
  const horario = useQuery({
    queryKey: ["escola-horario", turmaId],
    queryFn: () => call<Tempo[]>("escola.horario", turma ? { turma_id: turma } : {}),
    enabled: !!turmaId,
  });
  const actualizar = () => qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith("escola-horario") });
  const escolhida = turma ? turmas.data?.find((t) => t.id === turma) : undefined;
  const titulo = turma ? (escolhida ? rotuloTurma(escolhida) : "") : "O meu horário";

  async function apagar(t: Tempo) {
    try {
      await call("escola.horarioApagar", { id: t.id });
      actualizar();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const tempos = horario.data ?? [];
  const grelha = (
    <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
      {[1, 2, 3, 4, 5, 6].map((d) => {
        const doDia = tempos.filter((t) => t.dia === d);
        return (
          <div key={d} className="min-w-0 rounded-xl border border-line">
            <div className="flex items-center justify-between border-b border-line px-3 py-2 text-[13px] font-semibold">
              {DIAS[d]}
              {toda && turma && (
                <button title={`Juntar um tempo à ${DIAS[d].toLowerCase()}`} onClick={() => setNovo(d)} className="rounded p-1 text-ink-3 hover:bg-sunken hover:text-ink print:hidden">
                  <Plus className="size-3.5" />
                </button>
              )}
            </div>
            <ul className="divide-y divide-line/70">
              {doDia.map((t) => (
                <li key={t.id} className="group flex items-start justify-between gap-2 px-3 py-2 text-[12.5px]">
                  <span className="min-w-0">
                    <span className="num block font-medium">
                      {t.inicio}–{t.fim}
                    </span>
                    <span className="block">{t.disciplina}</span>
                    <span className="block text-ink-3">{[turma ? t.professor : t.turma, t.sala].filter(Boolean).join(" · ")}</span>
                  </span>
                  {toda && turma && (
                    <button title="Tirar este tempo" onClick={() => apagar(t)} className="rounded p-1 text-ink-3 opacity-0 hover:text-danger group-hover:opacity-100 print:hidden">
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </li>
              ))}
              {!doDia.length && <li className="px-3 py-2 text-[12px] text-ink-3">—</li>}
            </ul>
          </div>
        );
      })}
    </div>
  );

  return (
    <Card>
      <div className="flex flex-wrap items-end gap-3 border-b border-line p-3">
        <Field label="Horário de">
          <Select className="w-52" value={turmaId} onChange={(e) => setTurmaId(e.target.value)}>
            {!toda && <option value="meu">O meu horário</option>}
            {turmas.data?.map((t) => (
              <option key={t.id} value={t.id}>
                {rotuloTurma(t)}
              </option>
            ))}
          </Select>
        </Field>
        <Button
          className="ml-auto"
          variant="secondary"
          disabled={!tempos.length}
          onClick={() => {
            setAImprimir(true);
            imprimir(`Horário ${titulo}`);
            setTimeout(() => setAImprimir(false), 20000);
          }}
        >
          <Printer className="size-4" /> Imprimir
        </Button>
      </div>
      <div className="p-3">
        {!horario.data ? (
          turmaId ? <BlocoCarregando /> : <Empty icon={<CalendarClock className="size-6" />} title="Sem turmas" text="Crie as turmas primeiro." />
        ) : (
          grelha
        )}
      </div>
      {novo && turma && <NovoTempo turma={turma} dia={novo} onClose={() => setNovo(null)} onFeito={actualizar} />}
      {aImprimir && (
        <PrintPortal>
          <div className="p-2 text-[11px] text-black">
            <CabecalhoEmpresa empresa={empresa} titulo={`Horário — ${titulo}`} numero={ano.designacao} />
            <table className="mt-3 w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-black">
                  {[1, 2, 3, 4, 5, 6].map((d) => (
                    <th key={d}>{DIAS[d]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="align-top">
                  {[1, 2, 3, 4, 5, 6].map((d) => (
                    <td key={d} className="border-r border-black/20 pr-2">
                      {tempos
                        .filter((t) => t.dia === d)
                        .map((t) => (
                          <div key={t.id} className="mb-2">
                            <b>
                              {t.inicio}–{t.fim}
                            </b>
                            <br />
                            {t.disciplina}
                            <br />
                            {[turma ? t.professor : t.turma, t.sala].filter(Boolean).join(" · ")}
                          </div>
                        ))}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </PrintPortal>
      )}
    </Card>
  );
}

function NovoTempo({ turma, dia, onClose, onFeito }: { turma: number; dia: number; onClose: () => void; onFeito: () => void }) {
  const plano = useQuery({ queryKey: ["escola-plano", turma], queryFn: () => call<LinhaPlano[]>("escola.plano", { turma_id: turma }) });
  const profs = useQuery({ queryKey: ["escola-professores"], queryFn: () => call<{ professores: Professor[] }>("escola.professores") });
  const [f, setF] = useState({ inicio: "07:30", fim: "08:15", disciplina_id: "", professor_id: "", sala: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!f.disciplina_id && plano.data?.length) setF((x) => ({ ...x, disciplina_id: String(plano.data![0].disciplina_id) }));
  }, [plano.data, f.disciplina_id]);
  async function guardar(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await call("escola.horarioGuardar", {
        turma_id: turma,
        dia,
        inicio: f.inicio,
        fim: f.fim,
        disciplina_id: Number(f.disciplina_id),
        professor_id: f.professor_id ? Number(f.professor_id) : null,
        sala: f.sala || null,
      });
      toast.success("Tempo juntado ao horário.");
      onFeito();
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open onClose={onClose} title={`Novo tempo — ${DIAS[dia]}`} width="max-w-md">
      {plano.data && !plano.data.length ? (
        <p className="text-[13.5px] text-ink-2">A turma ainda não tem plano: escolha as disciplinas em «Turmas e plano».</p>
      ) : (
        <form onSubmit={guardar} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Início">
              <Input type="time" required value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} />
            </Field>
            <Field label="Fim">
              <Input type="time" required value={f.fim} onChange={(e) => setF({ ...f, fim: e.target.value })} />
            </Field>
            <Field label="Disciplina" className="col-span-2">
              <Select required value={f.disciplina_id} onChange={(e) => setF({ ...f, disciplina_id: e.target.value })}>
                {plano.data?.map((p) => (
                  <option key={p.disciplina_id} value={p.disciplina_id}>
                    {p.disciplina}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Professor" hint="Vazio: o da disciplina no plano">
              <Select value={f.professor_id} onChange={(e) => setF({ ...f, professor_id: e.target.value })}>
                <option value="">—</option>
                {profs.data?.professores.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Sala">
              <Input value={f.sala} onChange={(e) => setF({ ...f, sala: e.target.value })} />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button loading={busy}>Juntar</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
