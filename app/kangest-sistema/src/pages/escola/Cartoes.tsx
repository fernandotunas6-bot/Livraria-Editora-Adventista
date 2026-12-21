// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os cartões de estudante de uma turma (dados de services/escola_secretaria.rs): o tamanho de um cartão bancário
// (85,6 × 54 mm), dez por folha A4, com o logótipo e o nome da escola, a fotografia, o nome, o processo, a turma, o ano
// lectivo, a validade e o contacto do encarregado. Escolhe-se a turma e, se for preciso, só alguns alunos.
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { IdCard, Printer } from "lucide-react";
import { call } from "@/lib/api";
import { data } from "@/lib/format";
import { imprimir } from "@/lib/print";
import { BlocoCarregando, Button, Card, Empty, Field, Select } from "@/components/ui";
import { PrintPortal } from "@/components/DocumentoPrint";
import { useEmpresa } from "@/components/PrintCabecalho";
import type { Empresa } from "@/lib/types";
import { rotuloTurma, type Ano, type Turma } from "./comum";

interface AlunoLinha {
  id: number;
  processo: string;
  nome: string;
  estado: string;
  encarregado: string | null;
  encarregado_telefone: string | null;
  numero: number | null;
  turma: string | null;
  tem_foto: number;
}
interface Cartao extends AlunoLinha {
  foto: string | null;
}

/** O ano lectivo guarda o mês da última propina (dia 1): o cartão vale até ao fim desse mês. */
function validade(ano: Ano) {
  const [a, m] = ano.fim.slice(0, 7).split("-").map(Number);
  const d = new Date(Date.UTC(a, m, 0));
  return data(d.toISOString().slice(0, 10));
}

export function Cartoes({ ano }: { ano: Ano }) {
  const empresa = useEmpresa();
  const turmas = useQuery({ queryKey: ["escola-turmas", ano.id], queryFn: () => call<Turma[]>("escola.turmas", { ano_lectivo_id: ano.id }) });
  const [turmaId, setTurmaId] = useState("");
  useEffect(() => {
    if (!turmaId && turmas.data?.length) setTurmaId(String(turmas.data[0].id));
  }, [turmas.data, turmaId]);
  const turma = turmas.data?.find((t) => String(t.id) === turmaId) ?? null;
  const alunos = useQuery({
    queryKey: ["escola-alunos", "", "ACTIVO", ano.id],
    queryFn: () => call<AlunoLinha[]>("escola.alunos", { q: null, estado: "ACTIVO", ano_lectivo_id: ano.id }),
  });
  const daTurma = useMemo(
    () => (turma ? (alunos.data ?? []).filter((a) => a.turma === rotuloTurma(turma)).sort((a, b) => (a.numero ?? 999) - (b.numero ?? 999) || a.nome.localeCompare(b.nome)) : []),
    [alunos.data, turma],
  );
  // as fotografias da turma (uma a uma, só as dos alunos que a têm)
  const fotos = useQuery({
    queryKey: ["escola-cartoes-fotos", turmaId, daTurma.map((a) => a.id).join(",")],
    enabled: daTurma.length > 0,
    staleTime: 300_000,
    queryFn: async () => {
      const out: Record<number, string> = {};
      for (const a of daTurma.filter((x) => x.tem_foto)) {
        const r = await call<{ tipo: string; dados: string } | null>("escola.alunoFotoObter", { aluno_id: a.id }).catch(() => null);
        if (r) out[a.id] = `data:${r.tipo};base64,${r.dados}`;
      }
      return out;
    },
  });
  const [fora, setFora] = useState<Set<number>>(new Set());
  useEffect(() => setFora(new Set()), [turmaId]);
  const cartoes: Cartao[] = daTurma.filter((a) => !fora.has(a.id)).map((a) => ({ ...a, foto: fotos.data?.[a.id] ?? null }));
  const [aImprimir, setAImprimir] = useState(false);

  if (turmas.isLoading || alunos.isLoading) {
    return (
      <Card>
        <BlocoCarregando />
      </Card>
    );
  }
  if (!turmas.data?.length) {
    return (
      <Card>
        <Empty icon={<IdCard className="size-6" />} title="Ainda não há turmas" text="Os cartões fazem-se por turma, depois de matricular os alunos." />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <Field label="Turma" className="w-56">
          <Select value={turmaId} onChange={(e) => setTurmaId(e.target.value)} aria-label="Turma">
            {turmas.data.map((t) => (
              <option key={t.id} value={t.id}>
                {rotuloTurma(t)}
              </option>
            ))}
          </Select>
        </Field>
        <div className="pb-2 text-[12.5px] text-ink-3">
          {cartoes.length} de {daTurma.length} {daTurma.length === 1 ? "aluno" : "alunos"} · válidos até {validade(ano)}
        </div>
        <Button
          className="ml-auto"
          disabled={!cartoes.length || fotos.isFetching}
          onClick={() => {
            setAImprimir(true);
            imprimir(`Cartões de estudante ${turma ? rotuloTurma(turma) : ""} ${ano.designacao}`);
          }}
        >
          <Printer className="size-4" /> Imprimir {cartoes.length === 1 ? "o cartão" : `${cartoes.length} cartões`}
        </Button>
      </Card>

      {daTurma.length === 0 ? (
        <Card>
          <Empty icon={<IdCard className="size-6" />} title="A turma não tem alunos activos" text="Matricule os alunos em «Propinas → Matricular aluno» ou na ficha do aluno." />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {daTurma.map((a) => {
            const incluido = !fora.has(a.id);
            return (
              <label key={a.id} className="group block cursor-pointer">
                <div className="mb-1.5 flex items-center gap-2 text-[12.5px] text-ink-2">
                  <input
                    type="checkbox"
                    checked={incluido}
                    onChange={() =>
                      setFora((s) => {
                        const n = new Set(s);
                        if (n.has(a.id)) n.delete(a.id);
                        else n.add(a.id);
                        return n;
                      })
                    }
                  />
                  Imprimir
                </div>
                <div className={incluido ? "" : "opacity-40"}>
                  <CartaoEstudante c={{ ...a, foto: fotos.data?.[a.id] ?? null }} empresa={empresa} ano={ano} turma={turma ? rotuloTurma(turma) : ""} />
                </div>
              </label>
            );
          })}
        </div>
      )}

      {aImprimir && (
        <PrintPortal>
          <div className="grid grid-cols-2 gap-[4mm] p-[2mm]">
            {cartoes.map((c) => (
              <div key={c.id} className="break-inside-avoid">
                <CartaoEstudante c={c} empresa={empresa} ano={ano} turma={turma ? rotuloTurma(turma) : ""} impressao />
              </div>
            ))}
          </div>
        </PrintPortal>
      )}
    </div>
  );
}

/** Um cartão (no ecrã e na impressão: a mesma composição, em mm na folha). */
function CartaoEstudante({ c, empresa, ano, turma, impressao }: { c: Cartao; empresa?: Empresa; ano: Ano; turma: string; impressao?: boolean }) {
  const iniciais = c.nome
    .trim()
    .split(/\s+/)
    .filter((_, i, p) => i === 0 || i === p.length - 1)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
  return (
    <div
      className="relative flex flex-col overflow-hidden rounded-[3mm] border border-black/15 bg-white text-[#151b23] shadow-card"
      style={impressao ? { width: "85.6mm", height: "54mm" } : { aspectRatio: "85.6 / 54" }}
    >
      <div className="flex items-center gap-2 bg-[#0c4a44] px-3 py-1.5 text-white">
        {empresa?.logo ? <img src={empresa.logo} alt="" className="h-6 w-6 rounded bg-white object-contain p-0.5" /> : null}
        <div className="min-w-0 flex-1">
          <div className="truncate text-[10px] font-semibold uppercase leading-tight tracking-wide">{empresa?.designacao_comercial || empresa?.nome || "Escola"}</div>
          <div className="text-[8px] leading-tight text-white/75">Cartão de estudante · {ano.designacao}</div>
        </div>
      </div>
      <div className="flex flex-1 gap-3 px-3 py-2">
        <div className="grid aspect-[3/4] h-full max-h-[26mm] shrink-0 place-items-center overflow-hidden rounded-md bg-[#eef1f4] text-[14px] font-semibold text-[#465162]">
          {c.foto ? <img src={c.foto} alt="" className="h-full w-full object-cover" /> : iniciais}
        </div>
        <div className="min-w-0 flex-1 text-[9px] leading-snug">
          <div className="line-clamp-2 text-[11.5px] font-semibold leading-tight">{c.nome}</div>
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2">
            <dt className="text-[#606b7b]">Processo</dt>
            <dd className="font-medium">{c.processo}</dd>
            <dt className="text-[#606b7b]">Turma</dt>
            <dd className="truncate font-medium">
              {turma}
              {c.numero ? ` · n.º ${c.numero}` : ""}
            </dd>
            {c.encarregado_telefone && (
              <>
                <dt className="text-[#606b7b]">Encarregado</dt>
                <dd className="truncate">{c.encarregado_telefone}</dd>
              </>
            )}
          </dl>
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-black/10 px-3 py-1 text-[8px] text-[#606b7b]">
        <span>Válido até {validade(ano)}</span>
        <span className="truncate">{empresa?.telefone ?? ""}</span>
      </div>
    </div>
  );
}
