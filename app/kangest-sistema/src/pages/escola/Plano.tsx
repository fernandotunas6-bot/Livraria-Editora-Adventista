// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O plano de cada turma (as disciplinas, o professor, os tempos e o exame), as disciplinas da escola e os professores
// (services/escola_pedagogica.rs e escola_secretaria.rs).
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { call } from "@/lib/api";
import { useSession } from "@/store/session";
import { BlocoCarregando, Button, Field, Input, Modal, Segmentado, Select, Table, Td, Th } from "@/components/ui";
import { rotuloTurma, type Disciplina, type LinhaPlano, type Professor, type Turma } from "./comum";

interface LinhaEdicao {
  disciplina_id: number;
  professor_id: number | null;
  carga_semanal: number;
  exame: boolean;
  obrigatoria_positiva: boolean;
}
type Aba = "plano" | "disciplinas" | "professores";

export function PlanoEDisciplinas({ turmas, turma, onFechar, onFeito }: { turmas: Turma[]; turma: Turma | null; onFechar: () => void; onFeito: () => void }) {
  const [aba, setAba] = useState<Aba>("plano");
  if (!turma) return null;
  return (
    <Modal open onClose={onFechar} title={`Plano da turma ${rotuloTurma(turma)}`} width="max-w-3xl">
      <div className="space-y-4">
        <Segmentado<Aba>
          className="w-fit"
          valor={aba}
          onChange={setAba}
          opcoes={[
            { id: "plano", label: "Plano da turma" },
            { id: "disciplinas", label: "Disciplinas da escola" },
            { id: "professores", label: "Professores" },
          ]}
        />
        {aba === "plano" ? <PlanoDaTurma turma={turma} turmas={turmas} onFeito={onFeito} /> : aba === "disciplinas" ? <Disciplinas /> : <Professores />}
      </div>
    </Modal>
  );
}

function PlanoDaTurma({ turma, turmas, onFeito }: { turma: Turma; turmas: Turma[]; onFeito: () => void }) {
  const qc = useQueryClient();
  const plano = useQuery({ queryKey: ["escola-plano", turma.id], queryFn: () => call<LinhaPlano[]>("escola.plano", { turma_id: turma.id }) });
  const disciplinas = useQuery({ queryKey: ["escola-disciplinas"], queryFn: () => call<Disciplina[]>("escola.disciplinas") });
  const profs = useQuery({ queryKey: ["escola-professores"], queryFn: () => call<{ professores: Professor[] }>("escola.professores") });
  const [linhas, setLinhas] = useState<LinhaEdicao[] | null>(null);
  const [copiar, setCopiar] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (plano.data) setLinhas(plano.data.map((p) => ({ disciplina_id: p.disciplina_id, professor_id: p.professor_id, carga_semanal: p.carga_semanal, exame: !!p.exame, obrigatoria_positiva: !!p.obrigatoria_positiva })));
  }, [plano.data]);
  const discs = disciplinas.data;
  if (!linhas || !discs) return <BlocoCarregando />;
  const livres = discs.filter((d) => d.ativo && !linhas.some((l) => l.disciplina_id === d.id));
  const mesmaClasse = turmas.filter((t) => t.id !== turma.id && t.classe === turma.classe);
  const mudar = (i: number, x: Partial<LinhaEdicao>) => setLinhas(linhas.map((l, j) => (j === i ? { ...l, ...x } : l)));

  async function guardar() {
    setBusy(true);
    try {
      await call("escola.planoGuardar", { turma_id: turma.id, linhas });
      if (copiar.length) {
        const r = await call<{ copiadas: number }>("escola.planoCopiar", { de_turma_id: turma.id, para_turma_ids: copiar });
        toast.success(`Plano guardado e copiado (${r.copiadas} disciplinas novas noutras turmas).`);
      } else {
        toast.success("Plano da turma guardado.");
      }
      qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith("escola-") });
      onFeito();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {!discs.length && <p className="rounded-lg bg-accent-50 px-3 py-2 text-[13px] text-accent-ink">Ainda não há disciplinas: crie-as (ou as habituais) na aba «Disciplinas da escola».</p>}
      <Table titulo="Plano" expandir={false}>
        <thead>
          <tr>
            <Th>Disciplina</Th>
            <Th>Professor</Th>
            <Th className="text-right">Tempos / sem.</Th>
            <Th>Exame</Th>
            <Th>
              <span title="Uma negativa nesta disciplina não deixa transitar">Sem negativa</span>
            </Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={l.disciplina_id} className="border-t border-line">
              <Td className="font-medium">{discs.find((d) => d.id === l.disciplina_id)?.nome ?? l.disciplina_id}</Td>
              <Td>
                <Select className="h-8 w-48 py-0 text-[12.5px]" value={l.professor_id ?? ""} onChange={(e) => mudar(i, { professor_id: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">—</option>
                  {profs.data?.professores.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </Select>
              </Td>
              <Td className="text-right">
                <Input className="h-8 w-16 text-right" inputMode="numeric" value={l.carga_semanal || ""} onChange={(e) => mudar(i, { carga_semanal: Number(e.target.value) || 0 })} />
              </Td>
              <Td>
                <input type="checkbox" aria-label="Tem exame" checked={l.exame} onChange={(e) => mudar(i, { exame: e.target.checked })} />
              </Td>
              <Td>
                <input type="checkbox" aria-label="Não admite negativa" checked={l.obrigatoria_positiva} onChange={(e) => mudar(i, { obrigatoria_positiva: e.target.checked })} />
              </Td>
              <Td className="text-right">
                <button title="Tirar do plano" onClick={() => setLinhas(linhas.filter((_, j) => j !== i))} className="rounded-md p-1.5 text-ink-3 hover:bg-sunken hover:text-danger">
                  <Trash2 className="size-4" />
                </button>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {livres.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {livres.map((d) => (
            <Button key={d.id} size="sm" variant="secondary" onClick={() => setLinhas([...linhas, { disciplina_id: d.id, professor_id: null, carga_semanal: 0, exame: false, obrigatoria_positiva: false }])}>
              <Plus className="size-3.5" /> {d.nome}
            </Button>
          ))}
        </div>
      )}
      {mesmaClasse.length > 0 && (
        <div className="rounded-lg border border-line p-3">
          <div className="mb-2 text-[13px] font-semibold">Copiar este plano para (sem os professores)</div>
          <div className="flex flex-wrap gap-3">
            {mesmaClasse.map((t) => (
              <label key={t.id} className="flex items-center gap-1.5 text-[13px]">
                <input type="checkbox" checked={copiar.includes(t.id)} onChange={(e) => setCopiar(e.target.checked ? [...copiar, t.id] : copiar.filter((x) => x !== t.id))} /> {rotuloTurma(t)}
              </label>
            ))}
          </div>
        </div>
      )}
      <div className="flex justify-end">
        <Button loading={busy} onClick={guardar}>
          Guardar o plano
        </Button>
      </div>
    </div>
  );
}

function Disciplinas() {
  const qc = useQueryClient();
  const lista = useQuery({ queryKey: ["escola-disciplinas"], queryFn: () => call<Disciplina[]>("escola.disciplinas") });
  const [nova, setNova] = useState({ nome: "", sigla: "" });
  const [nivel, setNivel] = useState("primario");
  const actualizar = () => qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith("escola-disciplinas") });
  async function criar() {
    try {
      await call("escola.disciplinaGuardar", { nome: nova.nome, sigla: nova.sigla || null, ordem: (lista.data?.length ?? 0) + 1 });
      setNova({ nome: "", sigla: "" });
      actualizar();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  async function habituais() {
    try {
      const r = await call<{ novas: number }>("escola.disciplinasHabituais", { nivel });
      toast.success(r.novas ? `${r.novas} disciplinas criadas.` : "Já estavam todas.");
      actualizar();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  async function activa(d: Disciplina) {
    try {
      await call("escola.disciplinaGuardar", { id: d.id, nome: d.nome, sigla: d.sigla, ordem: d.ordem, ativo: !d.ativo });
      actualizar();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Nova disciplina" className="min-w-[200px] flex-1">
          <Input value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} />
        </Field>
        <Field label="Sigla">
          <Input className="w-24" placeholder="auto" value={nova.sigla} onChange={(e) => setNova({ ...nova, sigla: e.target.value })} />
        </Field>
        <Button disabled={!nova.nome.trim()} onClick={criar}>
          <Plus className="size-4" /> Criar
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-line p-3">
        <Field label="As disciplinas habituais do">
          <Select value={nivel} onChange={(e) => setNivel(e.target.value)}>
            <option value="primario">Ensino primário</option>
            <option value="ciclo1">I ciclo do secundário</option>
            <option value="ciclo2">II ciclo do secundário</option>
          </Select>
        </Field>
        <Button variant="secondary" onClick={habituais}>
          Criar as habituais
        </Button>
        <span className="text-[12px] text-ink-3">Para começar; confira com o plano curricular da escola.</span>
      </div>
      {!lista.data ? (
        <BlocoCarregando />
      ) : (
        <Table titulo="Disciplinas" expandir={false}>
          <thead>
            <tr>
              <Th>Disciplina</Th>
              <Th>Sigla</Th>
              <Th className="text-right">Turmas</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {lista.data.map((d) => (
              <tr key={d.id} className={d.ativo ? "border-t border-line" : "border-t border-line opacity-55"}>
                <Td className="font-medium">{d.nome}</Td>
                <Td>{d.sigla}</Td>
                <Td className="num text-right">{d.turmas}</Td>
                <Td className="text-right">
                  <Button size="sm" variant="ghost" onClick={() => activa(d)}>
                    {d.ativo ? "Desactivar" : "Activar"}
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}

function Professores() {
  const qc = useQueryClient();
  const gereContas = useSession((s) => s.tem)("sistema.utilizadores");
  const r = useQuery({ queryKey: ["escola-professores"], queryFn: () => call<{ professores: Professor[]; utilizadores: { id: number; nome: string; login: string }[] }>("escola.professores") });
  async function ligar(p: Professor, utilizador: string) {
    try {
      await call("escola.professorGuardar", { funcionario_id: p.id, utilizador_id: utilizador ? Number(utilizador) : null, ativo: true });
      toast.success(utilizador ? `${p.nome} lança agora as notas e as faltas das suas turmas com essa conta.` : "Conta desligada.");
      qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith("escola-professores") });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  const dados = r.data;
  if (!dados) return <BlocoCarregando />;
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-ink-2">
        Os professores são as fichas de funcionário (Recursos Humanos › Funcionários). Ligue cada um à sua conta do KanGest, com a permissão «Escola: notas, faltas e horários», para lançar só as notas
        e as faltas das disciplinas que dá.
      </p>
      <Table titulo="Professores" expandir={false}>
        <thead>
          <tr>
            <Th>Professor</Th>
            <Th>Turmas</Th>
            <Th>Conta do KanGest</Th>
          </tr>
        </thead>
        <tbody>
          {dados.professores.map((p) => (
            <tr key={p.id} className="border-t border-line">
              <Td className="font-medium">
                {p.nome}
                <span className="block text-[12px] font-normal text-ink-3">{p.disciplinas} disciplina(s)</span>
              </Td>
              <Td>{p.turmas ?? "—"}</Td>
              <Td>
                {gereContas ? (
                  <Select className="h-8 w-52 py-0 text-[12.5px]" value={p.utilizador_id ?? ""} onChange={(e) => ligar(p, e.target.value)}>
                    <option value="">— nenhuma —</option>
                    {dados.utilizadores.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nome} ({u.login})
                      </option>
                    ))}
                  </Select>
                ) : (
                  (p.utilizador ?? <span className="text-ink-3">—</span>)
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
