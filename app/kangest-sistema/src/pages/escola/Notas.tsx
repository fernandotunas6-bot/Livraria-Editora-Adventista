// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// As notas e as pautas (services/escola_pedagogica.rs): lançar as notas de uma disciplina num trimestre (MAC, NPP,
// NPT e, no 3.º, o exame), a pauta trimestral e a final, o resultado de cada aluno e o boletim.
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BookOpenCheck, Printer, Save } from "lucide-react";
import { call } from "@/lib/api";
import { data, hojeISO } from "@/lib/format";
import { imprimir } from "@/lib/print";
import { useSession } from "@/store/session";
import { Badge, BlocoCarregando, Button, Card, Empty, Field, Input, Segmentado, Select, Table, Td, Th, cn } from "@/components/ui";
import { PrintPortal } from "@/components/DocumentoPrint";
import { CabecalhoEmpresa, useEmpresa } from "@/components/PrintCabecalho";
import { RESULTADO, lerNota, nota, rotuloTurma, type Ano, type LinhaPlano, type Turma } from "./comum";

interface AlunoNotas {
  matricula_id: number;
  numero: number | null;
  nome: string;
  mac: number | null;
  npp: number | null;
  npt: number | null;
  mt: number | null;
  mfd: number | null;
  exame: number | null;
  recurso: number | null;
  cf: number | null;
}
interface NotasDisciplina {
  turma: string;
  disciplina: string;
  tem_exame: boolean;
  trimestre: number;
  escala_max: number;
  nota_minima: number;
  alunos: AlunoNotas[];
}
interface Valor {
  mt?: number | null;
  mts?: (number | null)[];
  mfd?: number | null;
  exame?: number | null;
  recurso?: number | null;
  cf?: number | null;
}
interface Pauta {
  turma: string;
  ano: string;
  trimestre: number | null;
  escala_max: number;
  nota_minima: number;
  max_negativas: number;
  disciplinas: { id: number; nome: string; sigla: string; exame: boolean; obrigatoria_positiva: boolean }[];
  alunos: {
    matricula_id: number;
    numero: number | null;
    processo: string;
    nome: string;
    sexo: string | null;
    valores: Record<string, Valor>;
    media: number | null;
    negativas: number;
    faltas_injustificadas: number;
    faltas_justificadas: number;
    resultado: string | null;
    resultado_automatico: string | null;
    resultado_manual: boolean;
  }[];
}
interface Boletim {
  aluno: string;
  processo: string;
  numero: number | null;
  turma: string;
  ano: string;
  escala_max: number;
  nota_minima: number;
  resultado: string | null;
  faltas_dia_injustificadas: number;
  faltas_dia_justificadas: number;
  disciplinas: { disciplina: string; tem_exame: boolean; mt1: number | null; mt2: number | null; mt3: number | null; mfd: number | null; exame: number | null; recurso: number | null; cf: number | null; faltas_injustificadas: number; faltas_justificadas: number }[];
}

type Modo = "lancar" | "pauta";

export function Notas({ ano }: { ano: Ano }) {
  const [modo, setModo] = useState<Modo>("lancar");
  const turmas = useQuery({ queryKey: ["escola-turmas", ano.id], queryFn: () => call<Turma[]>("escola.turmas", { ano_lectivo_id: ano.id }) });
  const [turmaId, setTurmaId] = useState("");
  useEffect(() => {
    if (!turmaId && turmas.data?.length) setTurmaId(String(turmas.data[0].id));
  }, [turmas.data, turmaId]);
  if (!turmas.data)
    return (
      <Card>
        <BlocoCarregando />
      </Card>
    );
  if (!turmas.data.length)
    return (
      <Card>
        <Empty icon={<BookOpenCheck className="size-6" />} title="Sem turmas" text="Não há turmas suas neste ano lectivo (a secretaria liga os professores às disciplinas no plano de cada turma)." />
      </Card>
    );
  const turma = turmas.data.find((t) => String(t.id) === turmaId) ?? turmas.data[0];
  return (
    <div className="space-y-4">
      <Card className="p-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Turma">
            <Select className="w-52" value={turma.id} onChange={(e) => setTurmaId(e.target.value)}>
              {turmas.data.map((t) => (
                <option key={t.id} value={t.id}>
                  {rotuloTurma(t)}
                </option>
              ))}
            </Select>
          </Field>
          <Segmentado<Modo>
            className="w-fit"
            valor={modo}
            onChange={setModo}
            opcoes={[
              { id: "lancar", label: "Lançar notas" },
              { id: "pauta", label: "Pautas e resultados" },
            ]}
          />
        </div>
      </Card>
      {modo === "lancar" ? <Lancar turma={turma} /> : <PautaDaTurma turma={turma} />}
    </div>
  );
}

function Lancar({ turma }: { turma: Turma }) {
  const qc = useQueryClient();
  const plano = useQuery({ queryKey: ["escola-plano", turma.id], queryFn: () => call<LinhaPlano[]>("escola.plano", { turma_id: turma.id }) });
  const [disciplina, setDisciplina] = useState("");
  const [trimestre, setTrimestre] = useState(1);
  const [editadas, setEditadas] = useState<Record<number, Partial<Record<"mac" | "npp" | "npt" | "exame" | "recurso", string>>>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (plano.data?.length && !plano.data.some((p) => String(p.disciplina_id) === disciplina)) setDisciplina(String(plano.data[0].disciplina_id));
  }, [plano.data, disciplina]);
  const notas = useQuery({
    queryKey: ["escola-notas", turma.id, disciplina, trimestre],
    queryFn: () => call<NotasDisciplina>("escola.notas", { turma_id: turma.id, disciplina_id: Number(disciplina), trimestre }),
    enabled: !!disciplina,
  });
  useEffect(() => setEditadas({}), [disciplina, trimestre, turma.id]);

  if (plano.data && !plano.data.length)
    return (
      <Card>
        <Empty icon={<BookOpenCheck className="size-6" />} title="A turma ainda não tem plano" text="A secretaria escolhe as disciplinas da turma em «Turmas e plano»." />
      </Card>
    );
  const n = notas.data;
  const valor = (a: AlunoNotas, k: "mac" | "npp" | "npt" | "exame" | "recurso") => editadas[a.matricula_id]?.[k] ?? (a[k] === null ? "" : String(a[k]).replace(".", ","));
  const mudar = (id: number, k: "mac" | "npp" | "npt" | "exame" | "recurso", v: string) => setEditadas((e) => ({ ...e, [id]: { ...e[id], [k]: v } }));
  const fora = (v: string) => {
    const x = lerNota(v);
    return v.trim() !== "" && (x === null || x < 0 || (n ? x > n.escala_max : false));
  };
  const comExame = !!n?.tem_exame && trimestre === 3;
  const sujas = Object.keys(editadas).length;

  async function guardar() {
    if (!n) return;
    const ids = Object.keys(editadas).map(Number);
    const valores = Object.values(editadas).flatMap((e) => Object.values(e));
    if (valores.some((v) => v !== undefined && fora(v))) return toast.error(`Há notas fora da escala (0 a ${n.escala_max}).`);
    setBusy(true);
    try {
      const linhas = n.alunos.filter((a) => ids.includes(a.matricula_id));
      await call("escola.notasGuardar", {
        turma_id: turma.id,
        disciplina_id: Number(disciplina),
        trimestre,
        notas: linhas.map((a) => ({ matricula_id: a.matricula_id, mac: lerNota(valor(a, "mac")), npp: lerNota(valor(a, "npp")), npt: lerNota(valor(a, "npt")) })),
      });
      if (comExame)
        await call("escola.examesGuardar", {
          turma_id: turma.id,
          disciplina_id: Number(disciplina),
          notas: linhas.map((a) => ({ matricula_id: a.matricula_id, nota: lerNota(valor(a, "exame")), recurso: lerNota(valor(a, "recurso")) })),
        });
      toast.success(`Notas de ${linhas.length} ${linhas.length === 1 ? "aluno guardadas" : "alunos guardadas"}.`);
      setEditadas({});
      qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith("escola-notas") || String(x.queryKey[0]).startsWith("escola-pauta") });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const celula = (a: AlunoNotas, k: "mac" | "npp" | "npt" | "exame" | "recurso") => (
    <Td className="px-1">
      <Input
        aria-label={`${k.toUpperCase()} de ${a.nome}`}
        inputMode="decimal"
        className={cn("h-8 w-16 px-2 text-right", fora(valor(a, k)) && "border-danger")}
        value={valor(a, k)}
        onChange={(e) => mudar(a.matricula_id, k, e.target.value)}
      />
    </Td>
  );
  const mostrarNota = (v: number | null) => <span className={cn(v !== null && n && v < n.nota_minima && "font-semibold text-danger")}>{nota(v)}</span>;

  return (
    <Card>
      <div className="flex flex-wrap items-end gap-3 border-b border-line p-3">
        <Field label="Disciplina">
          <Select className="w-56" value={disciplina} onChange={(e) => setDisciplina(e.target.value)}>
            {plano.data?.map((p) => (
              <option key={p.disciplina_id} value={p.disciplina_id}>
                {p.disciplina}
                {p.exame ? " (com exame)" : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Segmentado
          className="w-fit"
          valor={String(trimestre)}
          onChange={(v) => setTrimestre(Number(v))}
          opcoes={[
            { id: "1", label: "1.º trimestre" },
            { id: "2", label: "2.º trimestre" },
            { id: "3", label: "3.º trimestre" },
          ]}
        />
        <span className="text-[12.5px] text-ink-3">{n ? `Notas de 0 a ${n.escala_max}; positiva a partir de ${nota(n.nota_minima)}.` : ""}</span>
        <Button className="ml-auto" loading={busy} disabled={!sujas} onClick={guardar}>
          <Save className="size-4" /> Guardar{sujas ? ` (${sujas})` : ""}
        </Button>
      </div>
      {!n ? (
        <BlocoCarregando />
      ) : !n.alunos.length ? (
        <Empty icon={<BookOpenCheck className="size-6" />} title="Sem alunos" text="Ainda não há alunos matriculados nesta turma." />
      ) : (
        <Table titulo={`Notas de ${n.disciplina}`}>
          <thead>
            <tr>
              <Th>N.º</Th>
              <Th>Aluno</Th>
              <Th className="text-right">MAC</Th>
              <Th className="text-right">NPP</Th>
              <Th className="text-right">NPT</Th>
              <Th className="text-right">MT</Th>
              {trimestre === 3 && <Th className="text-right">MFD</Th>}
              {comExame && <Th className="text-right">Exame</Th>}
              {comExame && <Th className="text-right">Recurso</Th>}
              {trimestre === 3 && <Th className="text-right">Final</Th>}
            </tr>
          </thead>
          <tbody>
            {n.alunos.map((a) => (
              <tr key={a.matricula_id} className={cn("border-t border-line", editadas[a.matricula_id] && "bg-accent-50/40")}>
                <Td className="num text-ink-3">{a.numero ?? ""}</Td>
                <Td className="font-medium">{a.nome}</Td>
                {celula(a, "mac")}
                {celula(a, "npp")}
                {celula(a, "npt")}
                <Td className="num text-right">{mostrarNota(a.mt)}</Td>
                {trimestre === 3 && <Td className="num text-right">{mostrarNota(a.mfd)}</Td>}
                {comExame && celula(a, "exame")}
                {comExame && celula(a, "recurso")}
                {trimestre === 3 && <Td className="num text-right font-semibold">{mostrarNota(a.cf)}</Td>}
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <p className="border-t border-line p-3 text-[12px] text-ink-3">
        MAC: média das avaliações contínuas · NPP: prova do professor · NPT: prova trimestral · MT: média do trimestre (com os pesos da Configuração da escola). As médias recalculam-se ao guardar.
      </p>
    </Card>
  );
}

function PautaDaTurma({ turma }: { turma: Turma }) {
  const qc = useQueryClient();
  const toda = useSession((s) => s.tem)("escola");
  const empresa = useEmpresa();
  const [trimestre, setTrimestre] = useState<"1" | "2" | "3" | "final">("final");
  const [aImprimir, setAImprimir] = useState<"pauta" | Boletim | null>(null);
  const p = useQuery({ queryKey: ["escola-pauta", turma.id, trimestre], queryFn: () => call<Pauta>("escola.pauta", { turma_id: turma.id, trimestre: trimestre === "final" ? null : Number(trimestre) }) });
  const final = trimestre === "final";
  const actualizar = () => qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith("escola-") });
  const resumo = useMemo(() => {
    const l = p.data?.alunos ?? [];
    return { transitam: l.filter((a) => a.resultado === "TRANSITA").length, nao: l.filter((a) => a.resultado === "NAO_TRANSITA").length, por: l.filter((a) => !a.resultado).length };
  }, [p.data]);

  async function decidir(matricula: number, resultado: string | null) {
    try {
      await call("escola.resultadoGuardar", { matricula_id: matricula, resultado });
      actualizar();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  async function fechar() {
    try {
      const r = await call<{ gravados: number; por_decidir: number }>("escola.resultadosFechar", { turma_id: turma.id });
      toast.success(`${r.gravados} resultado(s) gravado(s)${r.por_decidir ? `; ${r.por_decidir} ainda sem notas` : ""}. A passagem de ano usa-os.`);
      actualizar();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  async function boletim(matricula: number) {
    try {
      const b = await call<Boletim>("escola.boletim", { matricula_id: matricula });
      setAImprimir(b);
      imprimir(`Boletim ${b.aluno} ${b.ano}`);
      setTimeout(() => setAImprimir(null), 20000);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  const pd = p.data;
  const v = (val: Valor | undefined) => (final ? val?.cf : val?.mt) ?? null;
  const cor = (x: number | null | undefined) => (x !== null && x !== undefined && pd && x < pd.nota_minima ? "font-semibold text-danger" : "");

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-line p-3">
        <Segmentado<"1" | "2" | "3" | "final">
          className="w-fit"
          valor={trimestre}
          onChange={setTrimestre}
          opcoes={[
            { id: "1", label: "1.º T" },
            { id: "2", label: "2.º T" },
            { id: "3", label: "3.º T" },
            { id: "final", label: "Pauta final" },
          ]}
        />
        {final && pd && (
          <span className="text-[12.5px] text-ink-2">
            Transitam {resumo.transitam} · não transitam {resumo.nao} · por decidir {resumo.por}
          </span>
        )}
        <div className="ml-auto flex gap-2">
          {final && toda && (
            <Button size="sm" variant="secondary" onClick={fechar} title="Grava o resultado automático dos alunos que não foram decididos à mão">
              Gravar os resultados
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            disabled={!pd}
            onClick={() => {
              setAImprimir("pauta");
              imprimir(`Pauta ${turma.classe} ${turma.turma} ${final ? "final" : `${trimestre}.º trimestre`}`);
              setTimeout(() => setAImprimir(null), 20000);
            }}
          >
            <Printer className="size-4" /> Imprimir a pauta
          </Button>
        </div>
      </div>
      {!pd ? (
        <BlocoCarregando />
      ) : !pd.disciplinas.length ? (
        <Empty icon={<BookOpenCheck className="size-6" />} title="A turma ainda não tem plano" text="Escolha as disciplinas em «Turmas e plano»." />
      ) : (
        <Table titulo={`Pauta de ${pd.turma}`}>
          <thead>
            <tr>
              <Th>N.º</Th>
              <Th>Aluno</Th>
              {pd.disciplinas.map((d) => (
                <Th key={d.id} className="px-2 text-center" >
                  <span title={d.nome}>{d.sigla || d.nome}</span>
                </Th>
              ))}
              <Th className="text-right">Média</Th>
              <Th className="text-right">Neg.</Th>
              <Th className="text-right">Faltas</Th>
              {final && <Th>Resultado</Th>}
              <Th />
            </tr>
          </thead>
          <tbody>
            {pd.alunos.map((a) => (
              <tr key={a.matricula_id} className="border-t border-line">
                <Td className="num text-ink-3">{a.numero ?? ""}</Td>
                <Td className="font-medium">{a.nome}</Td>
                {pd.disciplinas.map((d) => {
                  const x = v(a.valores[String(d.id)]);
                  return (
                    <Td key={d.id} className={cn("num px-2 text-center", cor(x))}>
                      {nota(x)}
                    </Td>
                  );
                })}
                <Td className="num text-right">{nota(a.media)}</Td>
                <Td className={cn("num text-right", a.negativas > 0 && "text-danger")}>{a.negativas}</Td>
                <Td className="num text-right" title={`${a.faltas_injustificadas} injustificadas, ${a.faltas_justificadas} justificadas`}>
                  {a.faltas_injustificadas + a.faltas_justificadas}
                </Td>
                {final && (
                  <Td className="whitespace-nowrap">
                    {a.resultado ? <Badge tone={a.resultado === "TRANSITA" ? "ok" : "danger"}>{RESULTADO[a.resultado]}</Badge> : <span className="text-ink-3">por decidir</span>}
                    {a.resultado_manual && <span className="ml-1 text-[11px] text-ink-3">(à mão)</span>}
                    {toda && (
                      <Select
                        aria-label={`Resultado de ${a.nome}`}
                        className="ml-2 h-8 w-36 py-0 text-[12px]"
                        value={a.resultado_manual ? (a.resultado ?? "") : "auto"}
                        onChange={(e) => decidir(a.matricula_id, e.target.value === "auto" ? null : e.target.value)}
                      >
                        <option value="auto">Automático{a.resultado_automatico ? ` (${RESULTADO[a.resultado_automatico]})` : ""}</option>
                        <option value="TRANSITA">Transita</option>
                        <option value="NAO_TRANSITA">Não transita</option>
                      </Select>
                    )}
                  </Td>
                )}
                <Td className="text-right">
                  <Button size="sm" variant="ghost" onClick={() => boletim(a.matricula_id)}>
                    Boletim
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {aImprimir === "pauta" && pd && (
        <PrintPortal>
          <div className="p-2 text-[10.5px] text-black">
            <CabecalhoEmpresa empresa={empresa} titulo={`Pauta ${final ? "final" : `do ${trimestre}.º trimestre`} — ${pd.turma}`} numero={pd.ano} />
            <table className="mt-3 w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-black">
                  <th>N.º</th>
                  <th>Nome</th>
                  {pd.disciplinas.map((d) => (
                    <th key={d.id} className="text-center">
                      {d.sigla || d.nome}
                    </th>
                  ))}
                  <th className="text-right">Média</th>
                  {final && <th>Resultado</th>}
                </tr>
              </thead>
              <tbody>
                {pd.alunos.map((a) => (
                  <tr key={a.matricula_id} className="border-b border-black/20">
                    <td>{a.numero ?? ""}</td>
                    <td>{a.nome}</td>
                    {pd.disciplinas.map((d) => (
                      <td key={d.id} className="text-center">
                        {nota(v(a.valores[String(d.id)]))}
                      </td>
                    ))}
                    <td className="text-right">{nota(a.media)}</td>
                    {final && <td>{a.resultado ? RESULTADO[a.resultado] : ""}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3">{pd.disciplinas.map((d) => `${d.sigla}: ${d.nome}`).join(" · ")}</p>
            <div className="mt-12 flex justify-between">
              <div className="w-60 border-t border-black pt-1 text-center">O Director de Turma</div>
              <div className="w-60 border-t border-black pt-1 text-center">O Director</div>
            </div>
            <p className="mt-4">{data(hojeISO())}</p>
          </div>
        </PrintPortal>
      )}
      {aImprimir && aImprimir !== "pauta" && (
        <PrintPortal>
          <div className="p-4 text-[12px] text-black">
            <CabecalhoEmpresa empresa={empresa} titulo="Boletim de notas" numero={aImprimir.ano} />
            <p className="mt-4">
              <b>{aImprimir.aluno}</b> · processo n.º {aImprimir.processo} · {aImprimir.turma}
              {aImprimir.numero ? ` · n.º ${aImprimir.numero}` : ""}
            </p>
            <table className="mt-3 w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-black">
                  <th>Disciplina</th>
                  <th className="text-center">1.º T</th>
                  <th className="text-center">2.º T</th>
                  <th className="text-center">3.º T</th>
                  <th className="text-center">Média</th>
                  <th className="text-center">Exame</th>
                  <th className="text-center">Final</th>
                  <th className="text-center">Faltas</th>
                </tr>
              </thead>
              <tbody>
                {aImprimir.disciplinas.map((d) => (
                  <tr key={d.disciplina} className="border-b border-black/20">
                    <td>{d.disciplina}</td>
                    <td className="text-center">{nota(d.mt1)}</td>
                    <td className="text-center">{nota(d.mt2)}</td>
                    <td className="text-center">{nota(d.mt3)}</td>
                    <td className="text-center">{nota(d.mfd)}</td>
                    <td className="text-center">{d.tem_exame ? nota(d.recurso ?? d.exame) : "—"}</td>
                    <td className="text-center font-bold">{nota(d.cf)}</td>
                    <td className="text-center">{d.faltas_injustificadas + d.faltas_justificadas}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3">
              Notas de 0 a {aImprimir.escala_max}. Faltas ao dia inteiro: {aImprimir.faltas_dia_injustificadas + aImprimir.faltas_dia_justificadas}.
              {aImprimir.resultado ? ` Resultado: ${RESULTADO[aImprimir.resultado]}.` : ""}
            </p>
            <div className="mt-12 flex justify-between">
              <div className="w-56 border-t border-black pt-1 text-center">O Director de Turma</div>
              <div className="w-56 border-t border-black pt-1 text-center">O Encarregado de Educação</div>
            </div>
          </div>
        </PrintPortal>
      )}
    </Card>
  );
}
