// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, Printer } from "@/icones";
import { call } from "@/lib/api";
import { data, dataHora, kz } from "@/lib/format";
import { imprimir } from "@/lib/print";
import type { Empresa, ResumoFechos } from "@/lib/types";
import { Badge, Button, Modal } from "@/components/ui";
import { PrintPortal } from "@/components/DocumentoPrint";
import { useEmpresa } from "@/components/PrintCabecalho";
import { Assinaturas, Grelha, Seccao, Tabela, type Linha } from "@/components/FechoA4";

/** Os filtros do histórico dos fechos (services/caixa.rs, `SessoesIn`). */
export interface FiltrosFechos {
  de?: string;
  ate?: string;
  posto_id?: number;
}

const periodo = (r: ResumoFechos) =>
  r.de && r.ate ? `de ${data(r.de)} a ${data(r.ate)}` : r.de ? `desde ${data(r.de)}` : r.ate ? `até ${data(r.ate)}` : "todos os fechos";

/** Cêntimos em kwanzas para o CSV, com a vírgula decimal (o Excel em português). */
const csvKz = (c: number | null | undefined) => (c === null || c === undefined ? "" : ((c ?? 0) / 100).toFixed(2).replace(".", ","));
/** Texto para o CSV. As explicações e os nomes são escritos à mão: um texto começado por = + - @ viraria fórmula no
 * Excel, por isso leva um apóstrofo à frente (como recomenda a OWASP). */
const csvTexto = (t: string | null | undefined) => {
  const s = String(t ?? "");
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/** O resumo em CSV, um Z por linha, para abrir no Excel (separador «;» e a marca UTF-8, para os acentos). */
export function csvDoResumo(r: ResumoFechos): string {
  const cab = ["Z", "Posto", "Quem fechou", "Abertura", "Fecho", "Vendido", "Esperado", "Contado", "Diferença", "Online", "Explicação"];
  const linhas = r.lista.map((z) =>
    [
      z.numero_z ?? "",
      csvTexto(z.posto),
      csvTexto(z.operador),
      z.aberta_em,
      z.fechada_em,
      csvKz(z.vendido),
      csvKz(z.esperado),
      csvKz(z.contado),
      csvKz(z.diferenca),
      csvKz(z.online),
      csvTexto(z.observacoes),
    ].join(";"),
  );
  const total = ["Total", "", "", "", "", csvKz(r.total_vendido), csvKz(r.gaveta.esperado), csvKz(r.gaveta.contado), csvKz(r.gaveta.diferenca), csvKz(r.online.total), ""];
  return `﻿${[cab.join(";"), ...linhas, total.join(";")].join("\r\n")}\r\n`;
}

/**
 * O resumo de vários fechos em A4 (o dono, 1/12: «melhorar os relatórios de fecho de caixa»): os Z do período somados a
 * partir do arquivo de cada um, com a gaveta (as sobras e as faltas à parte), por dia, por quem fechou e a lista dos Z
 * com a explicação de cada diferença.
 */
export function ResumoFechosA4({ r, e }: { r: ResumoFechos; e?: Empresa | null }) {
  const g = r.gaveta;
  const morada = [e?.endereco, e?.localidade || e?.provincia].filter(Boolean).join(", ");
  return (
    <div className="mx-auto w-[190mm] bg-white p-1 text-[10.5px] leading-snug text-black" style={{ fontFamily: "Arial, Helvetica, sans-serif" }}>
      <div className="flex items-start justify-between gap-6">
        <div>
          <div className="text-[13px] font-bold">{e?.designacao_comercial || e?.nome}</div>
          {morada && <div>{morada}</div>}
          {e?.nif && <div>NIF: {e.nif}</div>}
        </div>
        <div className="text-right">
          <div className="text-[15px] font-bold">RESUMO DOS FECHOS DE CAIXA</div>
          <div>{periodo(r)}</div>
          {r.postos.length > 0 && <div>{r.postos.join(" · ")}</div>}
        </div>
      </div>

      <div className="mt-1 grid grid-cols-2 gap-6">
        <Seccao titulo="Vendas">
          <Tabela
            linhas={[
              ["Fechos (Z)", String(r.fechos)],
              ["Documentos", String(r.documentos)],
              ["Total vendido", kz(r.total_vendido), true],
              ...(r.vendas.devolucoes > 0 ? [[`Devoluções (${r.vendas.devolucoes})`, kz(r.vendas.devolvido)] as Linha] : []),
              ...(r.vendas.descontos > 0 ? [["Descontos", kz(r.vendas.descontos)] as Linha] : []),
              ...(r.online.total !== 0 ? [[`Vendas online, fora da gaveta (${r.online.quantidade})`, kz(r.online.total)] as Linha] : []),
            ]}
          />
        </Seccao>
        <Seccao titulo="Recebimentos por forma de pagamento">
          <Tabela linhas={r.por_modo.map((m): Linha => [m.descricao, kz(m.total)])} />
        </Seccao>
      </div>

      <Seccao titulo="Gaveta (numerário)">
        <Tabela
          linhas={[
            ["Fundos de maneio", kz(g.fundo)],
            ["Entradas", kz(g.entradas)],
            ["Saídas", kz(g.saidas)],
            ["Esperado", kz(g.esperado), true],
            ["Contado", kz(g.contado), true],
            ["Sobras", kz(g.sobras)],
            ["Faltas", kz(-g.faltas)],
            [g.diferenca < 0 ? "Diferença (falta)" : g.diferenca > 0 ? "Diferença (sobra)" : "Diferença", kz(g.diferenca), true],
          ]}
        />
        {g.com_diferenca > 0 && (
          <div className="mt-1">
            {g.com_diferenca} fecho(s) com diferença
            {g.sem_explicacao > 0 ? `, ${g.sem_explicacao} sem explicação.` : ", todos explicados."}
          </div>
        )}
      </Seccao>

      <div className="grid grid-cols-2 gap-6">
        <Grelha titulo="Por dia" cab={["Dia", "Fechos", "Vendido", "Diferença"]} linhas={r.por_dia.map((d) => [data(d.dia), String(d.fechos), kz(d.vendido), kz(d.diferenca)])} />
        <Grelha
          titulo="Por quem fechou"
          cab={["Nome", "Fechos", "Vendido", "Sobras", "Faltas"]}
          linhas={r.por_operador.map((o) => [o.nome, String(o.fechos), kz(o.vendido), kz(o.sobras), kz(-o.faltas)])}
        />
      </div>

      <Grelha
        titulo="Os fechos"
        cab={["Z", "Posto", "Quem fechou", "Fecho", "Vendido", "Esperado", "Contado", "Diferença", "Explicação"]}
        numeros={[0, 4, 5, 6, 7]}
        linhas={r.lista.map((z) => [
          String(z.numero_z ?? "—"),
          z.posto,
          z.operador,
          dataHora(z.fechada_em),
          kz(z.vendido),
          kz(z.esperado),
          z.contado === null ? "—" : kz(z.contado),
          kz(z.diferenca),
          z.observacoes ?? (z.diferenca !== 0 ? "(sem explicação)" : ""),
        ])}
      />

      <Assinaturas rotulos={["Preparado por", "Conferido por"]} />
      <div className="mt-4 border-t border-black pt-1 text-[9px]">
        Somado a partir do arquivo selado de cada fecho (o Z tal como ficou no fecho) · {dataHora(new Date().toISOString())}
      </div>
    </div>
  );
}

/** O resumo dos fechos do histórico, com os mesmos filtros: para ver, imprimir em A4 ou guardar em CSV. */
export function ResumoDoPeriodo({ filtros, onClose }: { filtros: FiltrosFechos; onClose: () => void }) {
  const { data: r, error, isLoading } = useQuery({ queryKey: ["caixa-resumo-periodo", filtros], queryFn: () => call<ResumoFechos>("caixa.resumoPeriodo", filtros) });
  const e = useEmpresa();
  const nome = r ? `Resumo dos fechos ${r.de ?? "início"} a ${r.ate ?? "hoje"}` : "Resumo dos fechos";

  async function exportar() {
    if (!r) return;
    try {
      await call("sistema.exportar", { nome: `${nome}.csv`, conteudo: csvDoResumo(r), pasta: "fechos" });
      toast.success(`Guardado em «Fechos de caixa»: ${nome}.csv`);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Resumo dos fechos"
      width="max-w-4xl"
      footer={
        <>
          <Button variant="secondary" onClick={exportar} disabled={!r?.fechos}>
            <Download className="size-4" /> Guardar em CSV (Excel)
          </Button>
          <Button onClick={() => imprimir(nome)} disabled={!r?.fechos}>
            <Printer className="size-4" /> Imprimir
          </Button>
        </>
      }
    >
      {isLoading && <p className="py-8 text-center text-ink-3">A somar os fechos…</p>}
      {error && <p className="py-8 text-center text-danger">{(error as Error).message}</p>}
      {r && !r.fechos && <p className="py-8 text-center text-ink-3">Não há fechos neste período.</p>}
      {r && r.fechos > 0 && (
        <>
          {r.gaveta.sem_explicacao > 0 && (
            <div className="mb-3">
              <Badge tone="accent">{r.gaveta.sem_explicacao} fecho(s) com diferença sem explicação</Badge>
            </div>
          )}
          <div className="flex max-h-[62vh] items-start justify-center overflow-auto rounded-xl bg-sunken p-4">
            <ResumoFechosA4 r={r} e={e} />
          </div>
          <PrintPortal>
            <ResumoFechosA4 r={r} e={e} />
          </PrintPortal>
        </>
      )}
    </Modal>
  );
}
