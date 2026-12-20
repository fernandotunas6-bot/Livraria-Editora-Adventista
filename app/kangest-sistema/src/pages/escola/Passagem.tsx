// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// A passagem de ano (services/escola_secretaria.rs): quem transita vai para a turma da classe seguinte e quem não
// transita repete. O KanGest sugere as turmas (a mesma letra) e quem passa decide.
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { call } from "@/lib/api";
import { BlocoCarregando, Button, Field, Input, Modal, Select, Table, Td, Th } from "@/components/ui";
import type { Ano } from "./comum";

interface TurmaDe {
  id: number;
  classe: string;
  turma: string;
  alunos: number;
  transitam: number;
  ficam: number;
  por_decidir: number;
  para_turma_id: number | null;
  repetir_turma_id: number | null;
  concluem: boolean;
}
interface Sugestao {
  de: TurmaDe[];
  para: { id: number; classe: string; turma: string }[];
}
interface Resultado {
  matriculados: number;
  concluiram: number;
  ignorados: { aluno: string; motivo: string }[];
}

export function PassagemDeAno({ anos, de, onClose, onFeito }: { anos: Ano[]; de: Ano; onClose: () => void; onFeito: () => void }) {
  const outros = anos.filter((a) => a.id !== de.id);
  const [para, setPara] = useState(String(outros.find((a) => a.inicio > de.inicio)?.id ?? outros[0]?.id ?? ""));
  const [mapa, setMapa] = useState<TurmaDe[]>([]);
  const [porDecidir, setPorDecidir] = useState("TRANSITA");
  const [primeiro, setPrimeiro] = useState("");
  const [busy, setBusy] = useState(false);
  const [feito, setFeito] = useState<Resultado | null>(null);
  const s = useQuery({ queryKey: ["escola-passagem", de.id, para], queryFn: () => call<Sugestao>("escola.passagemSugestao", { de_ano_id: de.id, para_ano_id: Number(para) }), enabled: !!para });
  useEffect(() => {
    if (s.data) setMapa(s.data.de.filter((t) => t.alunos > 0));
  }, [s.data]);
  const anoPara = anos.find((a) => String(a.id) === para);
  const mudar = (id: number, x: Partial<TurmaDe>) => setMapa(mapa.map((t) => (t.id === id ? { ...t, ...x } : t)));

  async function passar() {
    setBusy(true);
    try {
      const r = await call<Resultado>("escola.passagemAno", {
        de_ano_id: de.id,
        para_ano_id: Number(para),
        primeiro_mes: primeiro || null,
        por_decidir: porDecidir,
        mapa: mapa.map((t) => ({ de_turma_id: t.id, para_turma_id: t.para_turma_id, repetir_turma_id: t.repetir_turma_id, concluem: t.concluem })),
      });
      setFeito(r);
      toast.success(`${r.matriculados} aluno(s) matriculado(s) em ${anoPara?.designacao ?? "o ano novo"}.`);
      onFeito();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const opcoes = (
    <>
      <option value="">—</option>
      {s.data?.para.map((t) => (
        <option key={t.id} value={t.id}>
          {t.classe} {t.turma}
        </option>
      ))}
    </>
  );
  return (
    <Modal open onClose={onClose} title={`Passagem de ano — de ${de.designacao}`} width="max-w-3xl">
      {!outros.length ? (
        <p className="text-[13.5px] text-ink-2">Crie primeiro o ano lectivo novo e as turmas dele.</p>
      ) : feito ? (
        <div className="space-y-3 text-[13.5px]">
          <p>
            <b>{feito.matriculados}</b> aluno(s) matriculado(s) no ano novo
            {feito.concluiram ? `, ${feito.concluiram} concluíram o curso` : ""}.
          </p>
          {!!feito.ignorados.length && (
            <>
              <p className="font-semibold">Por tratar à mão ({feito.ignorados.length}):</p>
              <ul className="max-h-64 list-disc space-y-0.5 overflow-y-auto pl-5">
                {feito.ignorados.map((i, n) => (
                  <li key={n}>
                    {i.aluno}: {i.motivo}
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="flex justify-end">
            <Button onClick={onClose}>Fechar</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="Para o ano lectivo">
              <Select value={para} onChange={(e) => setPara(e.target.value)}>
                {outros.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.designacao}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Quem ainda não tem resultado">
              <Select value={porDecidir} onChange={(e) => setPorDecidir(e.target.value)}>
                <option value="TRANSITA">Transita</option>
                <option value="FICA">Repete</option>
              </Select>
            </Field>
            <Field label="Primeira propina" hint="Vazio: o primeiro mês do ano">
              <Input type="month" min={anoPara?.inicio.slice(0, 7)} max={anoPara?.fim.slice(0, 7)} value={primeiro} onChange={(e) => setPrimeiro(e.target.value)} />
            </Field>
          </div>
          {!s.data ? (
            <BlocoCarregando />
          ) : !s.data.para.length ? (
            <p className="text-[13.5px] text-accent-ink">O ano {anoPara?.designacao} ainda não tem turmas: crie-as primeiro.</p>
          ) : (
            <Table titulo="Passagem de ano" expandir={false}>
              <thead>
                <tr>
                  <Th>Turma</Th>
                  <Th className="text-right">Transitam</Th>
                  <Th className="text-right">Repetem</Th>
                  <Th className="text-right">Por decidir</Th>
                  <Th>Quem transita vai para</Th>
                  <Th>Quem repete fica em</Th>
                </tr>
              </thead>
              <tbody>
                {mapa.map((t) => (
                  <tr key={t.id} className="border-t border-line">
                    <Td className="font-medium">
                      {t.classe} {t.turma}
                      <span className="block text-[12px] font-normal text-ink-3">{t.alunos} alunos</span>
                    </Td>
                    <Td className="num text-right">{t.transitam}</Td>
                    <Td className="num text-right">{t.ficam}</Td>
                    <Td className="num text-right">{t.por_decidir}</Td>
                    <Td>
                      <Select className="h-8 w-40 py-0 text-[12.5px]" value={t.para_turma_id ?? ""} onChange={(e) => mudar(t.id, { para_turma_id: e.target.value ? Number(e.target.value) : null })}>
                        {opcoes}
                      </Select>
                      <label className="mt-1 flex items-center gap-1 text-[12px]">
                        <input type="checkbox" checked={t.concluem} onChange={(e) => mudar(t.id, { concluem: e.target.checked })} /> sem turma: concluem o curso
                      </label>
                    </Td>
                    <Td>
                      <Select className="h-8 w-40 py-0 text-[12.5px]" value={t.repetir_turma_id ?? ""} onChange={(e) => mudar(t.id, { repetir_turma_id: e.target.value ? Number(e.target.value) : null })}>
                        {opcoes}
                      </Select>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <p className="text-[12.5px] text-ink-3">
            Os resultados vêm das pautas finais («Gravar os resultados»). As matrículas novas levam a propina das turmas do ano novo; o desconto de irmãos volta a calcular-se e as bolsas mantêm-se.
            Um aluno que já está matriculado no ano novo fica como está.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button loading={busy} disabled={!mapa.length || !s.data?.para.length} onClick={passar}>
              Fazer a passagem de ano
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
