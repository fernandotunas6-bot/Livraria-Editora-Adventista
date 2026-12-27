// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Anular um documento num passo (pedido do dono a 27/12): a mesma janela na lista dos documentos, no documento aberto,
// no fim da venda do POS e em Vendas › Anular Factura. Diz o que vai acontecer antes de se confirmar (o stock que volta,
// o dinheiro a devolver, os recibos que se anulam com ela), traz os motivos do costume e, no fim, refaz a factura já
// preenchida para se corrigir o que estava errado. Quando não se pode anular, diz porquê e abre a nota de crédito.

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, Ban, Banknote, Boxes, CheckCircle2, Copy, Receipt, Undo2, type IconeTipo } from "@/icones";
import { call } from "@/lib/api";
import { dataHora, kz, qtd } from "@/lib/format";
import type { DocResumo } from "@/lib/types";
import { useSession } from "@/store/session";
import { BlocoCarregando, Button, Field, Input, Modal, cn } from "./ui";

interface Anulacao {
  documento: { numero_doc: string; tipo_codigo: string; tipo_desc: string; grupo: string; entidade_nome: string; data_hora: string; total: number; caixa_fechado_em: string | null };
  pode: boolean;
  impedimento: string | null;
  /** o que resta é uma nota de crédito (mês fechado, comunicada à AGT, importada…) */
  nota_credito: boolean;
  recibos: { id: number; numero_doc: string; outros: { numero_doc: string; valor: number }[] }[];
  volta_a_divida: { numero_doc: string; valor: number }[];
  /** o que se move: positivo volta ao stock, negativo sai */
  stock: { descricao: string; quantidade: number }[];
  dinheiro: { descricao: string; valor: number }[];
}

const MOTIVOS = ["Erro no artigo ou na quantidade", "Erro no preço", "Erro nos dados do cliente", "Venda em duplicado", "O cliente desistiu", "Forma de pagamento errada"];

/** Facturas, notas de crédito ou de débito e recibos de clientes: anula-os o administrador e quem ele autorizar. */
const fiscal = (d: Pick<DocResumo, "grupo" | "classe">) => d.grupo === "VENDAS" && ["VENDA", "RECIBO"].includes(d.classe);

/** Quem pode anular o quê, como no servidor (documentos.rs, `conferir_anulacao`). */
export function usePodeAnular() {
  const tem = useSession((s) => s.tem);
  const pode = useSession((s) => s.pode);
  return (d: Pick<DocResumo, "grupo" | "classe" | "estado" | "importado">) =>
    d.estado === "N" && !d.importado && (fiscal(d) ? pode("ADMIN") || tem("documentos.anular_facturas") : tem("documentos.anular"));
}

/** Pode carregar em «Anular»: também quem só anula os outros documentos, para a janela lhe dizer a quem pedir. */
export function useVeAnular() {
  const tem = useSession((s) => s.tem);
  const pode = usePodeAnular();
  return (d: Pick<DocResumo, "grupo" | "classe" | "estado" | "importado">) => pode(d) || (d.estado === "N" && !d.importado && tem("documentos.anular"));
}

function Efeito({ icone: Icone, children }: { icone: IconeTipo; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <Icone className="mt-0.5 size-4 shrink-0 text-ink-3" />
      <span className="min-w-0">{children}</span>
    </li>
  );
}

const lista = (v: string[]) => (v.length > 1 ? `${v.slice(0, -1).join(", ")} e ${v[v.length - 1]}` : (v[0] ?? ""));

export default function AnularDocumento({
  id,
  onClose,
  onAnulado,
  onRefazer,
}: {
  id: number;
  onClose: () => void;
  onAnulado?: () => void;
  /** refazer a venda noutro sítio (o POS volta a pôr os artigos no carrinho); sem isto, abre o documento novo preenchido */
  onRefazer?: (id: number) => void;
}) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const tem = useSession((s) => s.tem);
  const [motivo, setMotivo] = useState("");
  const [busy, setBusy] = useState(false);
  // o que se mostrou antes de anular: depois de anulado, o servidor já só diz que está anulado
  const [feito, setFeito] = useState<Anulacao | null>(null);
  const q = useQuery({ queryKey: ["anulacao", id], queryFn: () => call<Anulacao>("documentos.anulacao", { id }), enabled: !feito, staleTime: 0, gcTime: 0, retry: false });
  const a = feito ?? q.data;
  const d = a?.documento;
  const dinheiro = lista((a?.dinheiro ?? []).map((x) => `${kz(Math.abs(x.valor))} em ${x.descricao}`));
  const deVendas = d?.grupo === "VENDAS";
  const refazivel = !!d && ((d.tipo_codigo === "FT" && tem("vendas.fatura")) || (d.tipo_codigo === "FR" && tem("vendas.fatura_recibo")));

  async function confirmar() {
    if (!a) return;
    setBusy(true);
    try {
      await call("documentos.anular", { id, motivo: motivo.trim(), com_recibos: a.recibos.length > 0 });
      setFeito(a);
      toast.success(`${a.documento.numero_doc} anulado.`);
      qc.invalidateQueries();
      onAnulado?.();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function refazer() {
    onClose();
    if (onRefazer) onRefazer(id);
    else if (d) nav(`/documentos/novo/${d.tipo_codigo}?copiar=${id}`);
  }

  const rodape = feito ? (
    <>
      <Button variant="secondary" onClick={onClose}>
        Fechar
      </Button>
      {refazivel && (
        <Button autoFocus onClick={refazer}>
          <Copy className="size-4" /> Fazer de novo, corrigida
        </Button>
      )}
    </>
  ) : (
    <>
      <Button variant="secondary" onClick={onClose}>
        {a && !a.pode ? "Fechar" : "Cancelar"}
      </Button>
      {a && !a.pode && a.nota_credito && tem("vendas.nota_credito") && (
        <Button
          onClick={() => {
            onClose();
            nav(`/documentos/novo/NC?origem=${id}`);
          }}
        >
          <Undo2 className="size-4" /> Fazer nota de crédito
        </Button>
      )}
      {a?.pode && (
        <Button variant="danger" loading={busy} disabled={motivo.trim().length < 5} onClick={confirmar}>
          <Ban className="size-4" /> Anular {a.documento.numero_doc}
        </Button>
      )}
    </>
  );

  return (
    <Modal open onClose={onClose} title={feito ? "Documento anulado" : d ? `Anular ${d.numero_doc}` : "Anular documento"} width="max-w-lg" footer={rodape}>
      {q.isError && !feito ? (
        <p role="alert" className="text-danger">
          {(q.error as Error).message}
        </p>
      ) : !a || !d ? (
        <BlocoCarregando linhas={4} />
      ) : feito ? (
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-ok" />
          <div className="space-y-2">
            <p>
              <b>{d.numero_doc}</b> ficou anulado{a.recibos.length > 0 && <>, com {lista(a.recibos.map((r) => r.numero_doc))}</>}.
            </p>
            {deVendas && dinheiro && (
              <p>
                Devolva ao cliente <b>{dinheiro}</b>, se já o tinha recebido.
              </p>
            )}
            {refazivel && <p className="text-ink-2">Era um engano? «Fazer de novo» abre outra com os mesmos artigos e o mesmo cliente, para corrigir só o que estava errado.</p>}
          </div>
        </div>
      ) : (
        <>
          <div className="mb-4 flex items-baseline justify-between gap-4 rounded-xl bg-sunken px-4 py-3">
            <div className="min-w-0">
              <div className="truncate font-medium">{d.entidade_nome}</div>
              <div className="text-[12.5px] text-ink-3">
                {d.tipo_desc} · {dataHora(d.data_hora)}
              </div>
            </div>
            <div className="num shrink-0 text-[17px] font-semibold">{kz(d.total)}</div>
          </div>
          {!a.pode ? (
            <div role="alert" className="flex items-start gap-3 rounded-xl bg-accent-50 px-4 py-3 text-accent-ink">
              <AlertTriangle className="mt-0.5 size-5 shrink-0" />
              <p>{a.impedimento}</p>
            </div>
          ) : (
            <>
              <div className="mb-1.5 text-[13px] font-medium text-ink-2">Porque se anula?</div>
              <div className="mb-3 flex flex-wrap gap-2">
                {MOTIVOS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={motivo === m}
                    onClick={() => setMotivo(m)}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-[13px] transition-colors",
                      motivo === m ? "border-brand bg-brand-50 font-medium text-brand-700" : "border-line-strong bg-surface text-ink-2 hover:bg-sunken",
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <Field label="Motivo" hint="Toque num dos de cima ou escreva outro. Fica no documento e na auditoria.">
                <Input value={motivo} maxLength={200} placeholder="Ex.: factura passada ao cliente errado" onChange={(e) => setMotivo(e.target.value)} />
              </Field>
              <div className="mt-5 mb-1.5 text-[13px] font-medium text-ink-2">O que acontece</div>
              <ul className="space-y-1.5 text-[13.5px]">
                {a.recibos.map((r) => (
                  <Efeito key={r.id} icone={Receipt}>
                    <b>{r.numero_doc}</b>, que a pagou, anula-se também.
                    {r.outros.length > 0 && <> Volta a ficar em dívida: {lista(r.outros.map((o) => `${o.numero_doc} (${kz(o.valor)})`))}.</>}
                  </Efeito>
                ))}
                {a.volta_a_divida.length > 0 && <Efeito icone={Receipt}>Volta a ficar em dívida: {lista(a.volta_a_divida.map((o) => `${o.numero_doc} (${kz(o.valor)})`))}.</Efeito>}
                {a.stock.length > 0 && (
                  <Efeito icone={Boxes}>
                    {a.stock[0].quantidade > 0 ? "Volta ao stock: " : "Sai do stock: "}
                    {a.stock.slice(0, 3).map((s) => `${qtd(Math.abs(s.quantidade))} × ${s.descricao}`).join(", ")}
                    {a.stock.length > 3 && ` e mais ${a.stock.length - 3} ${a.stock.length === 4 ? "artigo" : "artigos"}`}.
                  </Efeito>
                )}
                {dinheiro && (
                  <Efeito icone={Banknote}>
                    {deVendas ? "Sai do caixa" : "Volta às contas"}: {dinheiro}.{deVendas && " Se o cliente já pagou, devolva-lhe o valor."}
                    {d.caixa_fechado_em && ` O caixa dessa venda fechou em ${dataHora(d.caixa_fechado_em)}: esse fecho guardado não muda.`}
                  </Efeito>
                )}
                <Efeito icone={Ban}>O número não se apaga nem se repete: o documento fica marcado como anulado, também no SAF-T.</Efeito>
              </ul>
            </>
          )}
        </>
      )}
    </Modal>
  );
}
