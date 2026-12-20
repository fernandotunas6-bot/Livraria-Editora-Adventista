// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O processo dos alunos (services/escola_secretaria.rs): a lista, a ficha, a foto, as declarações, a transferência e
// os emolumentos fora da matrícula.
import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Camera, FileText, FolderOpen, LogOut, Plus, Printer, Search, UserRound } from "lucide-react";
import { call } from "@/lib/api";
import { data, hojeISO, kz } from "@/lib/format";
import { imprimir } from "@/lib/print";
import type { Entidade } from "@/lib/types";
import { Badge, BlocoCarregando, Button, Card, Confirmar, Empty, Field, Input, Modal, Segmentado, Select, Table, Td, Th, cn } from "@/components/ui";
import { EntidadePicker } from "@/components/Pickers";
import { PrintPortal } from "@/components/DocumentoPrint";
import { CabecalhoEmpresa, useEmpresa } from "@/components/PrintCabecalho";
import { DECLARACOES, RESULTADO, idade, nota, reduzirFoto, type Ano, type ConfigEscola } from "./comum";

interface AlunoLinha {
  id: number;
  processo: string;
  nome: string;
  sexo: string | null;
  data_nascimento: string | null;
  documento_numero: string | null;
  estado: string;
  encarregado_id: number | null;
  encarregado: string | null;
  encarregado_telefone: string | null;
  matricula_id: number | null;
  numero: number | null;
  turma: string | null;
  tem_foto: number;
}
interface Ficha {
  id: number;
  processo: string;
  nome: string;
  sexo: string | null;
  data_nascimento: string | null;
  naturalidade: string | null;
  provincia: string | null;
  nacionalidade: string;
  documento_tipo: string;
  documento_numero: string | null;
  pai: string | null;
  mae: string | null;
  morada: string | null;
  telefone: string | null;
  email: string | null;
  encarregado_id: number | null;
  parentesco: string | null;
  necessidades: string | null;
  observacoes: string | null;
  escola_anterior: string | null;
  estado: string;
  escola_destino: string | null;
  data_saida: string | null;
  tem_foto: number;
  encarregado: { id: number; nome: string; nif: string; telefone: string | null; email: string | null } | null;
  irmaos: { id: number; processo: string; nome: string; estado: string }[];
  matriculas: { id: number; estado: string; motivo_fim: string | null; ano: string; classe: string; turma: string; turno: string; desconto: number; numero: number | null; resultado: string | null; pagador: string }[];
  documentos: { id: number; numero_doc: string; data_emissao: string; total: number; valor_pendente: number; estado: string; tipo: string }[];
  divida: number;
  declaracoes: { id: number; ano: number; numero: number; tipo: string; finalidade: string | null; emitida_em: string }[];
}
interface Declaracao {
  id: number;
  ano: number;
  numero: number;
  tipo: string;
  finalidade: string | null;
  emitida_em: string;
  aluno: { nome: string; processo: string; sexo: string | null; data_nascimento: string | null; naturalidade: string | null; provincia: string | null; documento_tipo: string; documento_numero: string | null; pai: string | null; mae: string | null; encarregado: string | null; escola_destino: string | null };
  matricula?: { ano: string; classe: string; turma: string; turno: string; estado: string; motivo_fim: string | null; data: string; data_fim: string | null; numero: number | null; resultado: string | null };
  classificacoes?: { disciplinas: { disciplina: string; cf: number | null; mfd: number | null }[]; resultado: string | null; escala_max: number };
  director: string;
  director_cargo: string;
}

const ESTADOS: Record<string, { label: string; tom: "ok" | "neutral" | "accent" | "danger" }> = {
  ACTIVO: { label: "Activo", tom: "ok" },
  TRANSFERIDO: { label: "Transferido", tom: "accent" },
  DESISTENTE: { label: "Desistiu", tom: "danger" },
  CONCLUIU: { label: "Concluiu", tom: "neutral" },
};

export function Alunos({ ano }: { ano: Ano | null }) {
  const [q, setQ] = useState("");
  const [estado, setEstado] = useState("ACTIVO");
  const [aberto, setAberto] = useState<number | "novo" | null>(null);
  const lista = useQuery({ queryKey: ["escola-alunos", q, estado, ano?.id], queryFn: () => call<AlunoLinha[]>("escola.alunos", { q: q.trim() || null, estado: estado || null, ano_lectivo_id: ano?.id }) });
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <Input className="pl-9" placeholder="Nome, n.º de processo, documento ou encarregado" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select className="w-40" aria-label="Estado" value={estado} onChange={(e) => setEstado(e.target.value)}>
            <option value="">Todos</option>
            {Object.entries(ESTADOS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
          <Button onClick={() => setAberto("novo")}>
            <Plus className="size-4" /> Novo processo
          </Button>
        </div>
        {!lista.data ? (
          <BlocoCarregando />
        ) : !lista.data.length ? (
          <Empty icon={<FolderOpen className="size-6" />} title="Nenhum aluno" text="Os processos nascem com a matrícula, com «Novo processo» ou ao importar a lista da turma (Sistema › Importar)." />
        ) : (
          <Table titulo="Alunos">
            <thead>
              <tr>
                <Th>Processo</Th>
                <Th>Aluno</Th>
                <Th>Idade</Th>
                <Th>Turma {ano ? `(${ano.designacao})` : ""}</Th>
                <Th>Encarregado</Th>
                <Th>Estado</Th>
              </tr>
            </thead>
            <tbody>
              {lista.data.map((a) => (
                <tr key={a.id} onClick={() => setAberto(a.id)} className="cursor-pointer border-t border-line hover:bg-sunken/50">
                  <Td className="num">{a.processo}</Td>
                  <Td className="font-medium">
                    {a.nome}
                    {a.sexo && <span className="ml-1 text-[12px] font-normal text-ink-3">({a.sexo})</span>}
                  </Td>
                  <Td>{idade(a.data_nascimento) ?? <span className="text-ink-3">—</span>}</Td>
                  <Td>{a.turma ?? <span className="text-ink-3">—</span>}</Td>
                  <Td>
                    {a.encarregado ?? <span className="text-accent-ink">por indicar</span>}
                    {a.encarregado_telefone && <span className="block text-[12px] text-ink-3">{a.encarregado_telefone}</span>}
                  </Td>
                  <Td>
                    <Badge tone={ESTADOS[a.estado]?.tom ?? "neutral"}>{ESTADOS[a.estado]?.label ?? a.estado}</Badge>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {aberto !== null && <FichaAluno id={aberto === "novo" ? null : aberto} onClose={() => setAberto(null)} onCriado={(id) => setAberto(id)} />}
    </div>
  );
}

type Aba = "dados" | "historico" | "declaracoes";

function FichaAluno({ id, onClose, onCriado }: { id: number | null; onClose: () => void; onCriado: (id: number) => void }) {
  const qc = useQueryClient();
  const [aba, setAba] = useState<Aba>("dados");
  const ficha = useQuery({ queryKey: ["escola-aluno", id], queryFn: () => call<Ficha>("escola.aluno", { id }), enabled: id !== null });
  const actualizar = () => qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith("escola-") });
  const f = ficha.data;
  return (
    <Modal open onClose={onClose} title={f ? `${f.nome} — processo n.º ${f.processo}` : "Novo processo"} width="max-w-3xl">
      {id !== null && !f ? (
        <BlocoCarregando />
      ) : (
        <div className="space-y-4">
          {f && (
            <Segmentado<Aba>
              className="w-fit"
              valor={aba}
              onChange={setAba}
              opcoes={[
                { id: "dados", label: "Dados" },
                { id: "historico", label: "Matrículas e facturas" },
                { id: "declaracoes", label: "Declarações" },
              ]}
            />
          )}
          {aba === "dados" || !f ? (
            <DadosAluno ficha={f ?? null} onGuardado={(novo) => (actualizar(), novo !== id && onCriado(novo))} />
          ) : aba === "historico" ? (
            <Historico ficha={f} onFeito={actualizar} />
          ) : (
            <Declaracoes ficha={f} onFeito={actualizar} />
          )}
        </div>
      )}
    </Modal>
  );
}

function DadosAluno({ ficha, onGuardado }: { ficha: Ficha | null; onGuardado: (id: number) => void }) {
  const vazio = {
    processo: "", nome: "", sexo: "", data_nascimento: "", naturalidade: "", provincia: "", nacionalidade: "Angolana", documento_tipo: "BI", documento_numero: "",
    pai: "", mae: "", morada: "", telefone: "", email: "", parentesco: "", necessidades: "", observacoes: "", escola_anterior: "",
  };
  const de = (x: Ficha | null) => (x ? Object.fromEntries(Object.keys(vazio).map((k) => [k, String((x as unknown as Record<string, unknown>)[k] ?? "")])) : vazio) as typeof vazio;
  const [f, setF] = useState(de(ficha));
  const [enc, setEnc] = useState<Entidade | null>(ficha?.encarregado ? ({ id: ficha.encarregado.id, nome: ficha.encarregado.nome } as Entidade) : null);
  const [novoEnc, setNovoEnc] = useState({ nome: "", telefone: "", nif: "" });
  const [modoEnc, setModoEnc] = useState<"cliente" | "novo">("cliente");
  const [busy, setBusy] = useState(false);
  const [foto, setFoto] = useState<string | null>(null);
  useEffect(() => {
    if (!ficha?.tem_foto) return;
    call<{ tipo: string; dados: string } | null>("escola.alunoFotoObter", { aluno_id: ficha.id }).then((r) => r && setFoto(`data:${r.tipo};base64,${r.dados}`)).catch(() => {});
  }, [ficha?.id, ficha?.tem_foto]);
  const campo = (k: keyof typeof vazio) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await call<{ id: number; processo: string }>("escola.alunoGuardar", {
        id: ficha?.id,
        ...f,
        processo: f.processo || null,
        sexo: f.sexo || null,
        data_nascimento: f.data_nascimento || null,
        encarregado_id: modoEnc === "cliente" ? enc?.id : undefined,
        encarregado: modoEnc === "novo" && novoEnc.nome.trim() ? novoEnc : undefined,
      });
      toast.success(ficha ? "Processo guardado." : `Processo n.º ${r.processo} criado.`);
      onGuardado(r.id);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function escolherFoto(ficheiro: File | undefined) {
    if (!ficheiro || !ficha) return;
    try {
      const r = await reduzirFoto(ficheiro);
      await call("escola.alunoFoto", { aluno_id: ficha.id, ...r });
      setFoto(`data:${r.tipo};base64,${r.dados}`);
      toast.success("Fotografia guardada no processo.");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <form onSubmit={guardar} className="space-y-4">
      <div className="flex gap-4">
        <div className="shrink-0">
          <div className="grid size-24 place-items-center overflow-hidden rounded-xl border border-line bg-sunken">
            {foto ? <img src={foto} alt="Fotografia do aluno" className="size-full object-cover" /> : <UserRound className="size-10 text-ink-3" />}
          </div>
          {ficha && (
            <label className="mt-2 flex cursor-pointer items-center justify-center gap-1 text-[12px] text-brand hover:underline">
              <Camera className="size-3.5" /> Fotografia
              <input type="file" accept="image/*" className="hidden" onChange={(e) => escolherFoto(e.target.files?.[0])} />
            </label>
          )}
        </div>
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
          <Field label="Nome completo" className="col-span-2">
            <Input required autoFocus {...campo("nome")} />
          </Field>
          <Field label="N.º de processo" hint={ficha ? undefined : "Vazio: o seguinte"}>
            <Input {...campo("processo")} />
          </Field>
          <Field label="Sexo">
            <Select {...campo("sexo")}>
              <option value="">—</option>
              <option value="M">Masculino</option>
              <option value="F">Feminino</option>
            </Select>
          </Field>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Field label="Data de nascimento" hint={f.data_nascimento ? `${idade(f.data_nascimento)} anos` : undefined}>
          <Input type="date" max={hojeISO()} {...campo("data_nascimento")} />
        </Field>
        <Field label="Naturalidade">
          <Input {...campo("naturalidade")} />
        </Field>
        <Field label="Província">
          <Input {...campo("provincia")} />
        </Field>
        <Field label="Documento">
          <Select {...campo("documento_tipo")}>
            <option value="BI">Bilhete de identidade</option>
            <option value="CEDULA">Cédula</option>
            <option value="PASSAPORTE">Passaporte</option>
            <option value="OUTRO">Outro</option>
          </Select>
        </Field>
        <Field label="N.º do documento">
          <Input {...campo("documento_numero")} />
        </Field>
        <Field label="Nacionalidade">
          <Input {...campo("nacionalidade")} />
        </Field>
        <Field label="Pai">
          <Input {...campo("pai")} />
        </Field>
        <Field label="Mãe">
          <Input {...campo("mae")} />
        </Field>
        <Field label="Telefone do aluno">
          <Input {...campo("telefone")} />
        </Field>
        <Field label="Morada" className="md:col-span-2">
          <Input {...campo("morada")} />
        </Field>
        <Field label="Email">
          <Input type="email" {...campo("email")} />
        </Field>
        <Field label="Escola anterior">
          <Input {...campo("escola_anterior")} />
        </Field>
        <Field label="Saúde e necessidades educativas" className="md:col-span-2">
          <Input {...campo("necessidades")} />
        </Field>
      </div>
      <div className="space-y-3 rounded-xl border border-line p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[13px] font-semibold">Encarregado de educação (quem paga)</span>
          <Segmentado<"cliente" | "novo">
            valor={modoEnc}
            onChange={setModoEnc}
            opcoes={[
              { id: "cliente", label: "Cliente" },
              { id: "novo", label: "Novo" },
            ]}
          />
        </div>
        {modoEnc === "cliente" ? (
          <EntidadePicker tipo="C" valor={enc} onChange={setEnc} label="Encarregado" />
        ) : (
          <div className="grid grid-cols-3 gap-3">
            <Field label="Nome" className="col-span-3 md:col-span-1">
              <Input value={novoEnc.nome} onChange={(e) => setNovoEnc({ ...novoEnc, nome: e.target.value })} />
            </Field>
            <Field label="Telefone">
              <Input value={novoEnc.telefone} onChange={(e) => setNovoEnc({ ...novoEnc, telefone: e.target.value })} />
            </Field>
            <Field label="NIF">
              <Input value={novoEnc.nif} onChange={(e) => setNovoEnc({ ...novoEnc, nif: e.target.value })} />
            </Field>
          </div>
        )}
        <Field label="Parentesco">
          <Input placeholder="Pai, Mãe, Tio…" {...campo("parentesco")} />
        </Field>
        {ficha?.encarregado && <p className="text-[12.5px] text-ink-3">Mudar o encarregado passa-lhe as propinas que ainda vão sair; as facturas emitidas ficam com quem as recebeu.</p>}
        {!!ficha?.irmaos.length && <p className="text-[12.5px] text-ink-2">Irmãos: {ficha.irmaos.map((i) => i.nome).join(", ")}</p>}
      </div>
      <Field label="Observações">
        <Input {...campo("observacoes")} />
      </Field>
      <div className="flex justify-end">
        <Button loading={busy}>{ficha ? "Guardar o processo" : "Criar o processo"}</Button>
      </div>
    </form>
  );
}

function Historico({ ficha, onFeito }: { ficha: Ficha; onFeito: () => void }) {
  const [sair, setSair] = useState<{ id: number; motivo: "TRANSFERIDO" | "DESISTIU" } | null>(null);
  const [destino, setDestino] = useState("");
  const [dataSaida, setDataSaida] = useState(hojeISO());
  const [emolumento, setEmolumento] = useState("");
  const cfg = useQuery({ queryKey: ["escola-config"], queryFn: () => call<ConfigEscola>("escola.config") });
  const activa = ficha.matriculas.find((m) => m.estado === "ACTIVA");

  async function facturar() {
    try {
      const r = await call<{ numero: string }>("escola.emolumentosFacturar", { aluno_id: ficha.id, linhas: [{ artigo_id: Number(emolumento), quantidade: 1 }] });
      toast.success(`Facturado: ${r.numero}.`);
      setEmolumento("");
      onFeito();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={cn("text-[14px] font-semibold", ficha.divida > 0 ? "text-danger" : "text-ok")}>{ficha.divida > 0 ? `Em dívida: ${kz(ficha.divida)}` : "Sem dívidas"}</span>
        <div className="flex flex-wrap gap-2">
          {ficha.estado !== "ACTIVO" ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={async () => {
                await call("escola.readmitir", { aluno_id: ficha.id });
                toast.success(`${ficha.nome} readmitido: pode matricular-se de novo.`);
                onFeito();
              }}
            >
              Readmitir
            </Button>
          ) : (
            activa && (
              <>
                <Button size="sm" variant="secondary" onClick={() => setSair({ id: activa.id, motivo: "TRANSFERIDO" })}>
                  <LogOut className="size-4" /> Transferir
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSair({ id: activa.id, motivo: "DESISTIU" })}>
                  Desistência
                </Button>
              </>
            )
          )}
        </div>
      </div>
      {ficha.estado !== "ACTIVO" && (
        <p className="rounded-lg bg-accent-50 px-3 py-2 text-[13px] text-accent-ink">
          {ESTADOS[ficha.estado]?.label ?? ficha.estado}
          {ficha.data_saida ? ` a ${data(ficha.data_saida)}` : ""}
          {ficha.escola_destino ? ` para ${ficha.escola_destino}` : ""}.
        </p>
      )}
      <Table titulo="Matrículas" expandir={false}>
        <thead>
          <tr>
            <Th>Ano</Th>
            <Th>Turma</Th>
            <Th>Paga</Th>
            <Th className="text-right">Desconto</Th>
            <Th>Resultado</Th>
            <Th>Estado</Th>
          </tr>
        </thead>
        <tbody>
          {ficha.matriculas.map((m) => (
            <tr key={m.id} className="border-t border-line">
              <Td>{m.ano}</Td>
              <Td>
                {m.classe} {m.turma}
                {m.numero ? <span className="text-ink-3"> · n.º {m.numero}</span> : null}
              </Td>
              <Td>{m.pagador}</Td>
              <Td className="num text-right">{m.desconto ? `${m.desconto}%` : "—"}</Td>
              <Td>{m.resultado ? RESULTADO[m.resultado] : "—"}</Td>
              <Td>{m.estado === "ACTIVA" ? <Badge tone="ok">Activa</Badge> : <Badge>{m.motivo_fim === "TRANSFERIDO" ? "Transferido" : m.motivo_fim === "DESISTIU" ? "Desistiu" : "Anulada"}</Badge>}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Table titulo="Facturas do aluno" expandir={false}>
        <thead>
          <tr>
            <Th>Documento</Th>
            <Th>Data</Th>
            <Th>Tipo</Th>
            <Th className="text-right">Total</Th>
            <Th className="text-right">Por pagar</Th>
          </tr>
        </thead>
        <tbody>
          {ficha.documentos.map((d) => (
            <tr key={`${d.tipo}-${d.id}`} className={cn("border-t border-line", d.estado === "A" && "opacity-50")}>
              <Td>{d.numero_doc}</Td>
              <Td>{data(d.data_emissao)}</Td>
              <Td>{d.tipo === "PROPINA" ? "Propina" : d.tipo === "MULTA" ? "Multa" : "Emolumento"}</Td>
              <Td className="num text-right">{kz(d.total)}</Td>
              <Td className={cn("num text-right", d.valor_pendente > 0 && "text-danger")}>{kz(d.valor_pendente)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {!!cfg.data?.emolumentos.length && ficha.estado === "ACTIVO" && (
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Facturar um emolumento (ao encarregado)" className="min-w-[240px] flex-1">
            <Select value={emolumento} onChange={(e) => setEmolumento(e.target.value)}>
              <option value="">—</option>
              {cfg.data.emolumentos.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.descricao} — {kz(a.preco)}
                </option>
              ))}
            </Select>
          </Field>
          <Button variant="secondary" disabled={!emolumento} onClick={facturar}>
            Facturar
          </Button>
        </div>
      )}
      {sair && (
        <Confirmar
          titulo={sair.motivo === "TRANSFERIDO" ? `Transferir ${ficha.nome}?` : `Registar a desistência de ${ficha.nome}?`}
          confirmar={sair.motivo === "TRANSFERIDO" ? "Transferir" : "Registar"}
          onClose={() => setSair(null)}
          onConfirmar={async () => {
            await call("escola.transferir", { matricula_id: sair.id, motivo: sair.motivo, escola_destino: destino || null, data: dataSaida });
            toast.success("Feito: as propinas deixam de sair. Emita a declaração na aba «Declarações».");
            setSair(null);
            onFeito();
          }}
        >
          <p>A matrícula acaba e as propinas deixam de se facturar. As facturas emitidas ficam na conta corrente.</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {sair.motivo === "TRANSFERIDO" && (
              <Field label="Escola de destino" className="col-span-2">
                <Input value={destino} onChange={(e) => setDestino(e.target.value)} />
              </Field>
            )}
            <Field label="Data">
              <Input type="date" value={dataSaida} onChange={(e) => setDataSaida(e.target.value)} />
            </Field>
          </div>
        </Confirmar>
      )}
    </div>
  );
}

function Declaracoes({ ficha, onFeito }: { ficha: Ficha; onFeito: () => void }) {
  const [tipo, setTipo] = useState("FREQUENCIA");
  const [finalidade, setFinalidade] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [aImprimir, setAImprimir] = useState<Declaracao | null>(null);
  const [busy, setBusy] = useState(false);

  async function emitir(confirmar: boolean) {
    setBusy(true);
    try {
      const r = await call<Declaracao & { aviso_divida?: number; mensagem?: string }>("escola.declaracao", { aluno_id: ficha.id, tipo, finalidade: finalidade || null, confirmar_divida: confirmar });
      if (r.aviso_divida) {
        setAviso(r.mensagem ?? "O aluno tem propinas em dívida.");
        return;
      }
      setAviso(null);
      toast.success(`Declaração n.º ${r.numero}/${r.ano} emitida.`);
      onFeito();
      mostrar(r);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function mostrar(d: Declaracao) {
    setAImprimir(d);
    imprimir(`${DECLARACOES.find((x) => x.id === d.tipo)?.label ?? "Declaração"} ${d.numero}-${d.ano} ${d.aluno.nome}`);
    setTimeout(() => setAImprimir(null), 20000);
  }
  async function reimprimir(id: number) {
    try {
      mostrar(await call<Declaracao>("escola.declaracaoObter", { id }));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <Field label="Declaração">
          <Select value={tipo} onChange={(e) => setTipo(e.target.value)}>
            {DECLARACOES.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Para efeitos de (opcional)">
          <Input value={finalidade} onChange={(e) => setFinalidade(e.target.value)} placeholder="Ex.: abono de família" />
        </Field>
        <Button loading={busy} onClick={() => emitir(false)}>
          <FileText className="size-4" /> Emitir
        </Button>
      </div>
      {aviso && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-accent-50 px-3 py-2 text-[13px] text-accent-ink">
          <span>{aviso}</span>
          <Button size="sm" variant="accent" loading={busy} onClick={() => emitir(true)}>
            Emitir mesmo assim
          </Button>
        </div>
      )}
      {!ficha.declaracoes.length ? (
        <p className="text-[13px] text-ink-3">Ainda não há declarações deste aluno.</p>
      ) : (
        <Table titulo="Declarações" expandir={false}>
          <thead>
            <tr>
              <Th>N.º</Th>
              <Th>Declaração</Th>
              <Th>Para efeitos de</Th>
              <Th>Emitida</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {ficha.declaracoes.map((d) => (
              <tr key={d.id} className="border-t border-line">
                <Td className="num">
                  {d.numero}/{d.ano}
                </Td>
                <Td>{DECLARACOES.find((x) => x.id === d.tipo)?.label ?? d.tipo}</Td>
                <Td>{d.finalidade ?? "—"}</Td>
                <Td>{data(d.emitida_em)}</Td>
                <Td className="text-right">
                  <Button size="sm" variant="ghost" onClick={() => reimprimir(d.id)}>
                    <Printer className="size-4" /> Imprimir
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {aImprimir && <ImpressoDeclaracao d={aImprimir} />}
    </div>
  );
}

/** O texto e a folha da declaração (A4), como se entrega ao encarregado. */
function ImpressoDeclaracao({ d }: { d: Declaracao }) {
  const empresa = useEmpresa();
  const a = d.aluno;
  const m = d.matricula;
  const titulo = DECLARACOES.find((x) => x.id === d.tipo)?.label ?? "Declaração";
  const filho = a.sexo === "F" ? "filha" : "filho";
  const nascido = a.sexo === "F" ? "nascida" : "nascido";
  const portador = a.sexo === "F" ? "portadora" : "portador";
  const docNome = a.documento_tipo === "CEDULA" ? "da cédula" : a.documento_tipo === "PASSAPORTE" ? "do passaporte" : "do bilhete de identidade";
  const identificacao = [
    a.pai || a.mae ? `${filho} de ${[a.pai, a.mae].filter(Boolean).join(" e de ")}` : "",
    a.data_nascimento ? `${nascido} a ${data(a.data_nascimento)}${a.naturalidade ? `, em ${a.naturalidade}` : ""}${a.provincia ? `, província de ${a.provincia}` : ""}` : "",
    a.documento_numero ? `${portador} ${docNome} n.º ${a.documento_numero}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  const turma = m ? `${m.classe}, turma ${m.turma}${m.turno ? `, turno da ${m.turno.toLowerCase()}` : ""}, no ano lectivo ${m.ano}` : "";
  let corpo = "";
  switch (d.tipo) {
    case "MATRICULA":
      corpo = `está matriculad${a.sexo === "F" ? "a" : "o"} nesta instituição na ${turma}, com o processo individual n.º ${a.processo}.`;
      break;
    case "FREQUENCIA":
      corpo = `frequenta esta instituição na ${turma}, com o processo individual n.º ${a.processo}.`;
      break;
    case "TRANSFERENCIA":
      corpo = `frequentou esta instituição na ${turma}, com o processo individual n.º ${a.processo}, e pediu a transferência${a.escola_destino ? ` para ${a.escola_destino}` : ""}${m?.data_fim ? ` a ${data(m.data_fim)}` : ""}.`;
      break;
    case "HABILITACOES":
      corpo = `frequentou esta instituição na ${turma}, com o processo individual n.º ${a.processo}, com as classificações finais que se seguem.`;
      break;
    default:
      corpo = `concluiu nesta instituição a ${turma}, com o processo individual n.º ${a.processo}${d.classificacoes?.resultado ? `, com o resultado «${RESULTADO[d.classificacoes.resultado] ?? d.classificacoes.resultado}»` : ""}.`;
  }
  return (
    <PrintPortal>
      <div className="p-6 text-[13px] leading-relaxed text-black">
        <CabecalhoEmpresa empresa={empresa} titulo={titulo} numero={`N.º ${d.numero}/${d.ano}`} />
        <h1 className="mt-8 text-center text-[17px] font-bold uppercase tracking-wide">{titulo}</h1>
        <p className="mt-6 text-justify">
          Para os devidos efeitos{d.finalidade ? `, nomeadamente ${d.finalidade}` : ""}, declara-se que <b>{a.nome}</b>
          {identificacao ? `, ${identificacao},` : ""} {corpo}
        </p>
        {(d.tipo === "HABILITACOES" || d.tipo === "CONCLUSAO" || d.tipo === "TRANSFERENCIA") && !!d.classificacoes?.disciplinas.length && (
          <table className="mt-5 w-full border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-black">
                <th>Disciplina</th>
                <th className="text-right">Classificação final (0 a {d.classificacoes.escala_max})</th>
              </tr>
            </thead>
            <tbody>
              {d.classificacoes.disciplinas.map((c) => (
                <tr key={c.disciplina} className="border-b border-black/20">
                  <td>{c.disciplina}</td>
                  <td className="text-right">{c.cf !== null ? nota(c.cf) : c.mfd !== null ? `${nota(c.mfd)} (média, sem exame)` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-6">Por ser verdade e me ter sido pedida, passa-se a presente declaração, que vai assinada e autenticada com o carimbo em uso nesta instituição.</p>
        <p className="mt-4">{[empresa?.localidade, data(d.emitida_em)].filter(Boolean).join(", ")}</p>
        <div className="mt-16 text-center">
          <div className="mx-auto w-72 border-t border-black pt-1">{d.director_cargo || "O Director"}</div>
          <div>{d.director}</div>
        </div>
      </div>
    </PrintPortal>
  );
}
