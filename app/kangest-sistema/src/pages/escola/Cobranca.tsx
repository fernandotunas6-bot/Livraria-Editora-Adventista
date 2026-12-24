// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// A cobrança da escola (services/escola_cobranca.rs): o mapa de cobrança do mês, as multas por atraso e os avisos aos
// encarregados por WhatsApp e por email.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Mail, MessageCircle, Printer } from "@/icones";
import { call } from "@/lib/api";
import { data, hojeISO, kz } from "@/lib/format";
import { imprimir } from "@/lib/print";
import { Badge, BlocoCarregando, Button, Card, Empty, Field, Input, Modal, Stat, Table, Td, Th } from "@/components/ui";
import { PrintPortal } from "@/components/DocumentoPrint";
import { CabecalhoEmpresa, useEmpresa } from "@/components/PrintCabecalho";
import { mesLongo, type Ano } from "./comum";

interface LinhaCobranca {
  turma: string;
  alunos: number;
  facturas: number;
  facturado: number;
  recebido: number;
  em_divida: number;
  bolsas: number;
  cobrado_pct: number;
}
interface MapaCobranca {
  mes: string;
  turmas: LinhaCobranca[];
  extras: { tipo: string; facturas: number; total: number; recebido: number }[];
  totais: Omit<LinhaCobranca, "turma">;
}
interface MultaPorAplicar {
  documento_id: number;
  numero_doc: string;
  data_vencimento: string;
  total: number;
  valor_pendente: number;
  encarregado: string;
  aluno: string;
  turma: string;
  mes: string;
  valor_multa: number;
}
interface MultaFeita {
  propina_documento_id: number;
  estado: "APLICADA" | "DISPENSADA";
  propina: string;
  multa: string | null;
  valor: number;
  motivo: string | null;
  aluno: string | null;
  em: string;
  utilizador: string | null;
}
interface Multas {
  por_aplicar: MultaPorAplicar[];
  feitas: MultaFeita[];
  config: { dia_limite: number; multa_tipo: string; multa_valor: number; multa_carencia: number; multa_automatica: boolean };
}
interface Aviso {
  entidade_id: number;
  encarregado: string;
  telefone: string | null;
  email: string | null;
  alunos: string[];
  valor: number;
  meses: number;
  mensagem: string;
  whatsapp: string | null;
}

export function Cobranca({ ano }: { ano: Ano }) {
  const qc = useQueryClient();
  const empresa = useEmpresa();
  const [mes, setMes] = useState(hojeISO().slice(0, 7));
  const [dispensar, setDispensar] = useState<MultaPorAplicar | null>(null);
  const [motivo, setMotivo] = useState("");
  const [busy, setBusy] = useState("");
  const [aImprimir, setAImprimir] = useState(false);
  const mapa = useQuery({ queryKey: ["escola-cobranca", ano.id, mes], queryFn: () => call<MapaCobranca>("escola.cobranca", { ano_lectivo_id: ano.id, mes }) });
  const multas = useQuery({ queryKey: ["escola-multas"], queryFn: () => call<Multas>("escola.multas") });
  const avisos = useQuery({ queryKey: ["escola-avisos", ano.id], queryFn: () => call<Aviso[]>("escola.avisos", { ano_lectivo_id: ano.id }) });
  const actualizar = () => qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith("escola-") });

  async function aplicar(ids: number[]) {
    setBusy("aplicar");
    try {
      const r = await call<{ aplicadas: unknown[]; erros: { propina: string; erro: string }[] }>("escola.multasAplicar", { ids });
      if (r.aplicadas.length) toast.success(`${r.aplicadas.length} ${r.aplicadas.length === 1 ? "multa facturada" : "multas facturadas"}.`);
      for (const e of r.erros) toast.error(`${e.propina}: ${e.erro}`);
      actualizar();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  async function confirmarDispensa() {
    if (!dispensar) return;
    setBusy("dispensar");
    try {
      await call("escola.multaDispensar", { documento_id: dispensar.documento_id, motivo });
      toast.success("Multa dispensada (fica no registo, com o motivo).");
      setDispensar(null);
      setMotivo("");
      actualizar();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  async function email(a: Aviso) {
    setBusy(`email-${a.entidade_id}`);
    try {
      const r = await call<{ enviado: string }>("escola.avisoEmail", { entidade_id: a.entidade_id, ano_lectivo_id: ano.id });
      toast.success(`Aviso enviado para ${r.enviado}.`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  const cfg = multas.data?.config;
  const t = mapa.data?.totais;
  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Field label="Mês">
            <Input type="month" className="w-44" value={mes} min={ano.inicio.slice(0, 7)} max={ano.fim.slice(0, 7)} onChange={(e) => setMes(e.target.value || hojeISO().slice(0, 7))} />
          </Field>
          <Button
            variant="secondary"
            disabled={!mapa.data}
            onClick={() => {
              setAImprimir(true);
              imprimir(`Mapa de cobrança ${mes}`);
              setTimeout(() => setAImprimir(false), 20000);
            }}
          >
            <Printer className="size-4" /> Imprimir o mapa
          </Button>
        </div>
      </Card>
      {!mapa.data ? (
        <Card>
          <BlocoCarregando />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label={`Facturado em ${mesLongo(mes)}`} value={kz(t?.facturado)} hint={`${t?.facturas ?? 0} ${t?.facturas === 1 ? "propina" : "propinas"}`} />
            <Stat label="Recebido" value={kz(t?.recebido)} tone="ok" />
            <Stat label="Em dívida" value={kz(t?.em_divida)} tone="danger" />
            <Stat label="Cobrado" value={`${(t?.cobrado_pct ?? 0).toLocaleString("pt-PT")}%`} tone="accent" hint={t?.bolsas ? `${t.bolsas} ${t.bolsas === 1 ? "bolsa integral" : "bolsas integrais"}` : undefined} />
          </div>
          <Card>
            <div className="border-b border-line p-3 font-semibold">Mapa de cobrança por turma — {mesLongo(mes)}</div>
            {!mapa.data.turmas.length ? (
              <Empty icon={<AlertTriangle className="size-6" />} title="Sem propinas neste mês" text="Ainda não há propinas facturadas para este mês." />
            ) : (
              <Table titulo="Mapa de cobrança">
                <thead>
                  <tr>
                    <Th>Turma</Th>
                    <Th className="text-right">Alunos</Th>
                    <Th className="text-right">Facturado</Th>
                    <Th className="text-right">Recebido</Th>
                    <Th className="text-right">Em dívida</Th>
                    <Th className="text-right">Cobrado</Th>
                  </tr>
                </thead>
                <tbody>
                  {mapa.data.turmas.map((l) => (
                    <tr key={l.turma} className="border-t border-line">
                      <Td className="font-medium">{l.turma}</Td>
                      <Td className="num text-right">{l.alunos}</Td>
                      <Td className="num text-right">{kz(l.facturado)}</Td>
                      <Td className="num text-right text-ok">{kz(l.recebido)}</Td>
                      <Td className="num text-right text-danger">{kz(l.em_divida)}</Td>
                      <Td className="num text-right">{l.cobrado_pct.toLocaleString("pt-PT")}%</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
            {mapa.data.extras.length > 0 && (
              <div className="flex flex-wrap gap-4 border-t border-line p-3 text-[13px] text-ink-2">
                {mapa.data.extras.map((x) => (
                  <span key={x.tipo}>
                    {x.tipo === "MULTA" ? "Multas" : "Emolumentos"} do mês: <b>{kz(x.total)}</b> ({x.facturas}), recebido {kz(x.recebido)}
                  </span>
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-3">
          <div>
            <div className="font-semibold">Multas por atraso</div>
            <div className="text-[12.5px] text-ink-3">
              {cfg && cfg.multa_valor > 0
                ? `${cfg.multa_tipo === "PERCENTAGEM" ? `${cfg.multa_valor}% da propina` : kz(cfg.multa_valor)} depois do dia ${cfg.dia_limite}${cfg.multa_carencia ? ` (+${cfg.multa_carencia} dias de tolerância)` : ""}; ${cfg.multa_automatica ? "aplicam-se sozinhas uma vez por dia" : "aplicam-se à mão"}.`
                : "Sem multa: defina-a na Configuração da escola."}
            </div>
          </div>
          {!!multas.data?.por_aplicar.length && (
            <Button loading={busy === "aplicar"} onClick={() => aplicar([])}>
              Aplicar as {multas.data.por_aplicar.length} multas
            </Button>
          )}
        </div>
        {!multas.data ? (
          <BlocoCarregando />
        ) : !multas.data.por_aplicar.length ? (
          <p className="p-4 text-[13px] text-ink-3">Nenhuma propina vencida à espera de multa.</p>
        ) : (
          <Table titulo="Multas por aplicar">
            <thead>
              <tr>
                <Th>Aluno</Th>
                <Th>Propina</Th>
                <Th>Venceu</Th>
                <Th className="text-right">Por pagar</Th>
                <Th className="text-right">Multa</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {multas.data.por_aplicar.map((m) => (
                <tr key={m.documento_id} className="border-t border-line">
                  <Td>
                    <div className="font-medium">{m.aluno}</div>
                    <div className="text-[12px] text-ink-3">
                      {m.turma} · {m.encarregado}
                    </div>
                  </Td>
                  <Td>
                    {m.numero_doc}
                    <span className="block text-[12px] text-ink-3">{mesLongo(m.mes)}</span>
                  </Td>
                  <Td>{data(m.data_vencimento)}</Td>
                  <Td className="num text-right">{kz(m.valor_pendente)}</Td>
                  <Td className="num text-right font-semibold">{kz(m.valor_multa)}</Td>
                  <Td className="whitespace-nowrap text-right">
                    <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => aplicar([m.documento_id])}>
                      Aplicar
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setDispensar(m)}>
                      Dispensar
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {!!multas.data?.feitas.length && (
          <details className="border-t border-line p-3 text-[13px]">
            <summary className="cursor-pointer text-ink-2">Multas aplicadas e dispensadas ({multas.data.feitas.length})</summary>
            <ul className="mt-2 space-y-1">
              {multas.data.feitas.map((f) => (
                <li key={f.propina_documento_id} className="flex flex-wrap gap-2">
                  <Badge tone={f.estado === "APLICADA" ? "danger" : "neutral"}>{f.estado === "APLICADA" ? "Aplicada" : "Dispensada"}</Badge>
                  <span>
                    {f.aluno} · {f.propina}
                    {f.multa ? ` → ${f.multa} (${kz(f.valor)})` : ""}
                    {f.motivo ? ` · «${f.motivo}»` : ""} · {data(f.em)}
                    {f.utilizador ? ` · ${f.utilizador}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>

      <Card>
        <div className="border-b border-line p-3">
          <div className="font-semibold">Avisos aos encarregados</div>
          <div className="text-[12.5px] text-ink-3">Quem tem propinas vencidas. O WhatsApp abre no telemóvel ou no computador com a mensagem escrita; o email sai pelo servidor da empresa (Configurações › Email).</div>
        </div>
        {!avisos.data ? (
          <BlocoCarregando />
        ) : !avisos.data.length ? (
          <p className="p-4 text-[13px] text-ink-3">Nenhum encarregado com propinas vencidas.</p>
        ) : (
          <Table titulo="Avisos">
            <thead>
              <tr>
                <Th>Encarregado</Th>
                <Th>Alunos</Th>
                <Th className="text-right">Vencido</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {avisos.data.map((a) => (
                <tr key={a.entidade_id} className="border-t border-line">
                  <Td>
                    <div className="font-medium">{a.encarregado}</div>
                    <div className="text-[12px] text-ink-3">{[a.telefone, a.email].filter(Boolean).join(" · ") || "sem contactos na ficha"}</div>
                  </Td>
                  <Td className="max-w-[260px]">{a.alunos.join(", ")}</Td>
                  <Td className="num text-right font-semibold text-danger">
                    {kz(a.valor)}
                    <span className="block text-[11.5px] font-normal">
                      {a.meses} {a.meses === 1 ? "mês" : "meses"}
                    </span>
                  </Td>
                  <Td className="whitespace-nowrap text-right">
                    <Button size="sm" variant="secondary" disabled={!a.whatsapp} title={a.whatsapp ? a.mensagem : "Sem telemóvel válido na ficha"} onClick={() => a.whatsapp && call("partilha.abrir", { url: a.whatsapp }).catch((e) => toast.error((e as Error).message))}>
                      <MessageCircle className="size-4" /> WhatsApp
                    </Button>
                    <Button size="sm" variant="ghost" disabled={!a.email} loading={busy === `email-${a.entidade_id}`} onClick={() => email(a)}>
                      <Mail className="size-4" /> Email
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {dispensar && (
        <Modal
          open
          onClose={() => setDispensar(null)}
          title="Dispensar a multa"
          width="max-w-md"
          footer={
            <>
              <Button variant="secondary" onClick={() => setDispensar(null)}>
                Voltar
              </Button>
              <Button loading={busy === "dispensar"} disabled={motivo.trim().length < 3} onClick={confirmarDispensa}>
                Dispensar
              </Button>
            </>
          }
        >
          <p className="mb-3 text-[13.5px] text-ink-2">
            A propina {dispensar.numero_doc} de {dispensar.aluno} não leva multa. Fica no registo, com o motivo e quem dispensou.
          </p>
          <Field label="Motivo">
            <Input autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: pagou no banco dentro do prazo" />
          </Field>
        </Modal>
      )}
      {aImprimir && mapa.data && (
        <PrintPortal>
          <div className="p-2 text-[11px] text-black">
            <CabecalhoEmpresa empresa={empresa} titulo={`Mapa de cobrança — ${mesLongo(mes)}`} numero={ano.designacao} />
            <table className="mt-3 w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-black">
                  <th>Turma</th>
                  <th className="text-right">Alunos</th>
                  <th className="text-right">Facturado</th>
                  <th className="text-right">Recebido</th>
                  <th className="text-right">Em dívida</th>
                  <th className="text-right">Cobrado</th>
                </tr>
              </thead>
              <tbody>
                {mapa.data.turmas.map((l) => (
                  <tr key={l.turma} className="border-b border-black/20">
                    <td>{l.turma}</td>
                    <td className="text-right">{l.alunos}</td>
                    <td className="text-right">{kz(l.facturado)}</td>
                    <td className="text-right">{kz(l.recebido)}</td>
                    <td className="text-right">{kz(l.em_divida)}</td>
                    <td className="text-right">{l.cobrado_pct}%</td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <td>Total</td>
                  <td className="text-right">{t?.alunos}</td>
                  <td className="text-right">{kz(t?.facturado)}</td>
                  <td className="text-right">{kz(t?.recebido)}</td>
                  <td className="text-right">{kz(t?.em_divida)}</td>
                  <td className="text-right">{t?.cobrado_pct}%</td>
                </tr>
              </tbody>
            </table>
          </div>
        </PrintPortal>
      )}
    </div>
  );
}
