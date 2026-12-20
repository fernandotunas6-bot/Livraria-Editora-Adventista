// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// As faltas (services/escola_pedagogica.rs): a chamada de um dia, por disciplina ou do dia inteiro, e o resumo da turma.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Save, UserCheck } from "lucide-react";
import { call } from "@/lib/api";
import { hojeISO } from "@/lib/format";
import { Badge, BlocoCarregando, Button, Card, Empty, Field, Input, Segmentado, Select, Table, Td, Th, cn } from "@/components/ui";
import { rotuloTurma, type Ano, type LinhaPlano, type Turma } from "./comum";

type TipoFalta = "" | "INJUSTIFICADA" | "JUSTIFICADA";
interface Chamada {
  data: string;
  alunos: { matricula_id: number; numero: number | null; nome: string; tipo: TipoFalta | null; motivo: string | null }[];
}
interface Resumo {
  turma: string;
  limite: number;
  disciplinas: { id: number; nome: string; sigla: string }[];
  alunos: { matricula_id: number; numero: number | null; nome: string; injustificadas: number; justificadas: number; dia_inteiro: number; excedeu: boolean; por_disciplina: Record<string, { injustificadas: number; justificadas: number }> }[];
}

export function Faltas({ ano }: { ano: Ano }) {
  const qc = useQueryClient();
  const turmas = useQuery({ queryKey: ["escola-turmas", ano.id], queryFn: () => call<Turma[]>("escola.turmas", { ano_lectivo_id: ano.id }) });
  const [turmaId, setTurmaId] = useState("");
  const [dia, setDia] = useState(hojeISO());
  const [disciplina, setDisciplina] = useState("");
  const [modo, setModo] = useState<"chamada" | "resumo">("chamada");
  const [marcas, setMarcas] = useState<Record<number, { tipo: TipoFalta; motivo: string }>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!turmaId && turmas.data?.length) setTurmaId(String(turmas.data[0].id));
  }, [turmas.data, turmaId]);
  const turma = Number(turmaId) || null;
  const plano = useQuery({ queryKey: ["escola-plano", turma], queryFn: () => call<LinhaPlano[]>("escola.plano", { turma_id: turma }), enabled: !!turma });
  const chamada = useQuery({
    queryKey: ["escola-faltas", turma, dia, disciplina],
    queryFn: () => call<Chamada>("escola.faltas", { turma_id: turma, data: dia, disciplina_id: disciplina ? Number(disciplina) : null }),
    enabled: !!turma && modo === "chamada",
  });
  const resumo = useQuery({ queryKey: ["escola-faltas-resumo", turma], queryFn: () => call<Resumo>("escola.faltasResumo", { turma_id: turma }), enabled: !!turma && modo === "resumo" });
  useEffect(() => {
    const m: Record<number, { tipo: TipoFalta; motivo: string }> = {};
    for (const a of chamada.data?.alunos ?? []) m[a.matricula_id] = { tipo: a.tipo ?? "", motivo: a.motivo ?? "" };
    setMarcas(m);
  }, [chamada.data]);

  async function guardar() {
    if (!chamada.data) return;
    setBusy(true);
    try {
      const r = await call<{ marcadas: number }>("escola.faltasGuardar", {
        turma_id: turma,
        data: dia,
        disciplina_id: disciplina ? Number(disciplina) : null,
        faltas: chamada.data.alunos.map((a) => ({ matricula_id: a.matricula_id, tipo: marcas[a.matricula_id]?.tipo || null, motivo: marcas[a.matricula_id]?.motivo || null })),
      });
      toast.success(r.marcadas ? `${r.marcadas} ${r.marcadas === 1 ? "falta marcada" : "faltas marcadas"}.` : "Chamada guardada: todos presentes.");
      qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith("escola-faltas") || String(x.queryKey[0]).startsWith("escola-pauta") });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (turmas.data && !turmas.data.length)
    return (
      <Card>
        <Empty icon={<UserCheck className="size-6" />} title="Sem turmas" text="Não há turmas suas neste ano lectivo." />
      </Card>
    );
  const marcar = (id: number, tipo: TipoFalta) => setMarcas((m) => ({ ...m, [id]: { tipo, motivo: m[id]?.motivo ?? "" } }));
  const faltas = Object.values(marcas).filter((m) => m.tipo).length;
  const r = resumo.data;

  return (
    <Card>
      <div className="flex flex-wrap items-end gap-3 border-b border-line p-3">
        <Field label="Turma">
          <Select className="w-48" value={turmaId} onChange={(e) => setTurmaId(e.target.value)}>
            {turmas.data?.map((t) => (
              <option key={t.id} value={t.id}>
                {rotuloTurma(t)}
              </option>
            ))}
          </Select>
        </Field>
        <Segmentado<"chamada" | "resumo">
          className="w-fit"
          valor={modo}
          onChange={setModo}
          opcoes={[
            { id: "chamada", label: "Chamada" },
            { id: "resumo", label: "Resumo da turma" },
          ]}
        />
        {modo === "chamada" && (
          <>
            <Field label="Dia">
              <Input type="date" max={hojeISO()} value={dia} onChange={(e) => setDia(e.target.value || hojeISO())} />
            </Field>
            <Field label="Disciplina">
              <Select className="w-52" value={disciplina} onChange={(e) => setDisciplina(e.target.value)}>
                <option value="">O dia inteiro</option>
                {plano.data?.map((p) => (
                  <option key={p.disciplina_id} value={p.disciplina_id}>
                    {p.disciplina}
                  </option>
                ))}
              </Select>
            </Field>
            <Button className="ml-auto" loading={busy} disabled={!chamada.data?.alunos.length} onClick={guardar}>
              <Save className="size-4" /> Guardar a chamada{faltas ? ` (${faltas} faltas)` : ""}
            </Button>
          </>
        )}
      </div>
      {modo === "chamada" ? (
        !chamada.data ? (
          <BlocoCarregando />
        ) : !chamada.data.alunos.length ? (
          <Empty icon={<UserCheck className="size-6" />} title="Sem alunos" text="Ainda não há alunos matriculados nesta turma." />
        ) : (
          <Table titulo="Chamada">
            <thead>
              <tr>
                <Th>N.º</Th>
                <Th>Aluno</Th>
                <Th>Presença</Th>
                <Th>Motivo</Th>
              </tr>
            </thead>
            <tbody>
              {chamada.data.alunos.map((a) => {
                const m = marcas[a.matricula_id] ?? { tipo: "" as TipoFalta, motivo: "" };
                return (
                  <tr key={a.matricula_id} className={cn("border-t border-line", m.tipo === "INJUSTIFICADA" && "bg-danger-50/40", m.tipo === "JUSTIFICADA" && "bg-accent-50/40")}>
                    <Td className="num text-ink-3">{a.numero ?? ""}</Td>
                    <Td className="font-medium">{a.nome}</Td>
                    <Td>
                      <Segmentado<TipoFalta>
                        className="w-fit"
                        valor={m.tipo}
                        onChange={(t) => marcar(a.matricula_id, t)}
                        opcoes={[
                          { id: "", label: "Presente" },
                          { id: "INJUSTIFICADA", label: "Falta" },
                          { id: "JUSTIFICADA", label: "Justificada" },
                        ]}
                      />
                    </Td>
                    <Td>
                      {m.tipo && (
                        <Input
                          className="h-8"
                          aria-label={`Motivo da falta de ${a.nome}`}
                          value={m.motivo}
                          onChange={(e) => setMarcas((x) => ({ ...x, [a.matricula_id]: { ...m, motivo: e.target.value } }))}
                        />
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )
      ) : !r ? (
        <BlocoCarregando />
      ) : (
        <Table titulo={`Faltas de ${r.turma}`}>
          <thead>
            <tr>
              <Th>N.º</Th>
              <Th>Aluno</Th>
              {r.disciplinas.map((d) => (
                <Th key={d.id} className="px-2 text-center">
                  <span title={d.nome}>{d.sigla || d.nome}</span>
                </Th>
              ))}
              <Th className="text-right">Dia inteiro</Th>
              <Th className="text-right">Injust.</Th>
              <Th className="text-right">Just.</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {r.alunos.map((a) => (
              <tr key={a.matricula_id} className="border-t border-line">
                <Td className="num text-ink-3">{a.numero ?? ""}</Td>
                <Td className="font-medium">{a.nome}</Td>
                {r.disciplinas.map((d) => {
                  const f = a.por_disciplina[String(d.id)];
                  return (
                    <Td key={d.id} className={cn("num px-2 text-center", r.limite > 0 && (f?.injustificadas ?? 0) >= r.limite && "font-semibold text-danger")}>
                      {f && f.injustificadas + f.justificadas ? f.injustificadas + f.justificadas : ""}
                    </Td>
                  );
                })}
                <Td className="num text-right">{a.dia_inteiro || ""}</Td>
                <Td className="num text-right">{a.injustificadas}</Td>
                <Td className="num text-right">{a.justificadas}</Td>
                <Td>{a.excedeu && <Badge tone="danger">Acima do limite</Badge>}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {modo === "resumo" && r && <p className="border-t border-line p-3 text-[12px] text-ink-3">{r.limite > 0 ? `A partir de ${r.limite} faltas injustificadas numa disciplina, o aluno não transita (Configuração da escola).` : "Sem limite de faltas (Configuração da escola)."}</p>}
    </Card>
  );
}
