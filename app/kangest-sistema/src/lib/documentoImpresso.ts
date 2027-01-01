// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O que vai escrito num documento, antes de se saber em que papel: as regras do talão e do A4 (components/DocumentoPrint.tsx)
// e do PDF que segue por email e por WhatsApp (lib/documentoPdf.ts). Num sítio só, para o PDF dizer sempre o mesmo que o papel.

import type { DocCompleto } from "@/lib/types";
import { data, kzNum } from "@/lib/format";

export function rodapeAgt(d: DocCompleto) {
  const ctrl = d.documento.hash_controlo;
  if (!ctrl) return null;
  // documentos importados foram processados pelo programa anterior (KIGEST)
  const cert = (d.documento.importado ? d.empresa.certificado_anterior : d.empresa.certificado)?.trim();
  if (d.documento.importado) return `${ctrl}-Processado por programa validado n.º ${cert || "(KIGEST)"}`;
  return `${ctrl}-Processado por programa validado n.º ${cert || "(por certificar)"}/AGT`;
}

export const MOTIVO_TXT: Record<string, string> = {
  M00: "Regime Transitório",
  M02: "Transmissão de bens e serviço não sujeita",
  M04: "IVA – Regime de Não Sujeição",
};

export const hora = (dh?: string | null) => (dh && dh.length >= 16 ? dh.slice(11, 16) : "");

/** O nome do ficheiro ao guardar o documento como PDF (lib/print.ts): «Factura-Recibo FR A2026-15 — Ana Silva». */
export function nomeDoDocumento(d: DocCompleto, extra = ""): string {
  const doc = d.documento;
  const consumidor = !doc.entidade_nif || doc.entidade_nif === "999999999";
  const cliente = !consumidor && doc.entidade_nome ? ` — ${doc.entidade_nome}` : "";
  return `${doc.tipo_desc} ${doc.numero_doc}${cliente}${extra}`;
}

export const nifTexto = (nif: string) => (nif === "999999999" ? "Consumidor Final" : nif);
/** Linha de localização como no KIGEST: «Luanda - Angola». */
export const local = (e: DocCompleto["empresa"]) => `${e.localidade || e.provincia || "Luanda"} - Angola`;
/** Parte do desconto que vem da percentagem de cada linha; o resto é o desconto global (repartido pelas linhas). */
export function descontosLinha(d: DocCompleto) {
  return d.linhas.reduce((s, l) => s + Math.round((l.quantidade * l.preco_unitario * (l.desconto_pct || 0)) / 100), 0);
}
export const ehRecibo = (classe: string) => classe === "RECIBO" || classe === "PAGAMENTO";
export const naoServeFactura = (classe: string) => classe === "PROFORMA" || ehRecibo(classe) || classe === "TRANSPORTE";

/**
 * Linhas «modo de pagamento» do talão com o que o cliente entregou: o numerário em kwanzas soma o troco; o recebido
 * noutra moeda aparece com o valor na moeda e o câmbio.
 */
export function pagamentosEntregues(d: DocCompleto): { chave: string; descricao: string; valor: number }[] {
  const doc = d.documento;
  const bruto = (p: DocCompleto["pagamentos"][number]) => Math.round((p.valor_moeda ?? 0) * (p.cambio ?? 0));
  const estrangeiros = d.pagamentos.filter((p) => p.moeda);
  if (!estrangeiros.length) return d.pagamentos.map((p) => ({ chave: p.modo_codigo, descricao: p.descricao, valor: p.valor + (p.modo_codigo === "NU" ? doc.troco : 0) }));
  const outros = d.pagamentos.filter((p) => !p.moeda && p.modo_codigo !== "NU").reduce((s, p) => s + p.valor, 0);
  const kzNotas = Math.max(0, doc.valor_entregue - outros - estrangeiros.reduce((s, p) => s + bruto(p), 0));
  return d.pagamentos.map((p, i) =>
    p.moeda
      ? { chave: `${p.moeda}-${i}`, descricao: `Numerário ${p.moeda} ${kzNum(p.valor_moeda ?? 0)} × ${(p.cambio ?? 0).toLocaleString("pt-PT", { minimumFractionDigits: 2 })}`, valor: bruto(p) }
      : { chave: `${p.modo_codigo}-${i}`, descricao: p.descricao, valor: p.modo_codigo === "NU" ? kzNotas : p.valor },
  );
}

export const OPCOES_PADRAO = { mostrar_bancos: true, valor_extenso: true, assinaturas: false, mostrar_operador: true };

/** A faixa de dados do A4: contribuinte, cliente, referência, datas, condição de pagamento, origem e moeda. */
export function faixaDoA4(d: DocCompleto): [string, string][] {
  const doc = d.documento;
  const compras = doc.grupo === "COMPRAS";
  const stock = doc.classe === "STOCK";
  const recibo = ehRecibo(doc.classe);
  const proforma = doc.classe === "PROFORMA";
  const moeda = doc.moeda || "AOA";
  const faixa: [string, string][] = [
    [compras ? "N/ Nº Contrib." : "V/ Nº Contrib.", nifTexto(doc.entidade_nif)],
    [compras ? "Fornecedor" : "Cliente", String(doc.entidade_id ?? "—")],
    [compras ? "V/ Documento" : "V/ Refª", doc.doc_externo || doc.referencia || "—"],
    ["Data de Emissão", data(doc.data_emissao)],
    ["Hora", hora(doc.data_hora)],
  ];
  // o vencimento só quando diz alguma coisa (numa factura-recibo é o próprio dia); a validade da proforma, sempre
  const vence = doc.data_vencimento && doc.data_vencimento.slice(0, 10) !== doc.data_emissao.slice(0, 10);
  if (!recibo && !stock && (proforma || vence)) faixa.push([proforma ? "Validade" : "Data de Vencimento", data(doc.data_vencimento || doc.data_emissao)]);
  if (!recibo && !stock && doc.prazo_desc) faixa.push(["Condição de Pagamento", doc.prazo_desc]);
  if (doc.doc_origem) faixa.push(["Documento de Origem", doc.doc_origem]);
  // como no KIGEST, o armazém só aparece nos documentos de stock (entradas, saídas, transferências)
  if (doc.armazem && stock) faixa.push(["Armazém", `${doc.armazem}${doc.armazem_destino ? ` → ${doc.armazem_destino}` : ""}`]);
  // a moeda só quando não é o kwanza (o total do documento já diz «AOA»)
  if (moeda !== "AOA") faixa.push(["Moeda", moeda]);
  return faixa;
}

/** As contas do A4, por cima do total do documento. */
export function totaisDoA4(d: DocCompleto): [string, number][] {
  const doc = d.documento;
  // só o que conta: o ilíquido e os descontos quando há desconto, a retenção quando há; o total com imposto é o
  // TOTAL DO DOCUMENTO por baixo
  if (ehRecibo(doc.classe)) return [];
  const porLinha = Math.min(descontosLinha(d), doc.total_desconto);
  return (
    [
      ["Total Ilíquido", doc.total_desconto > 0 ? doc.total_bruto : 0],
      ["Descontos por Linha", porLinha],
      ["Desconto Global", doc.total_desconto - porLinha],
      ["Total Líquido", doc.total_liquido],
      ["Imposto (IVA)", doc.total_iva],
      ["Retenção", doc.total_retencao],
    ] as [string, number][]
  ).filter(([k, v]) => v !== 0 || k === "Total Líquido" || k === "Imposto (IVA)");
}
