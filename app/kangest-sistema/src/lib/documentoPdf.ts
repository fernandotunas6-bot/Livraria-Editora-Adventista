// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O documento em PDF, para seguir por email e por WhatsApp (o dono, 22/12). É a folha A4 de components/DocumentoPrint.tsx,
// desenhada pelo gerador de packages/pdf: as mesmas regras (lib/documentoImpresso.ts), as mesmas secções, e o rodapé fiscal
// no fundo da última página. O programa não consegue «imprimir para PDF» sem abrir a janela do sistema.

import type { DocCompleto } from "@/lib/types";
import { data, extenso, kzNum, pct, qtd } from "@/lib/format";
import { MOTIVO_TXT, OPCOES_PADRAO, ehRecibo, faixaDoA4, hora, local, naoServeFactura, nomeDoDocumento, rodapeAgt, totaisDoA4 } from "@/lib/documentoImpresso";
import { nomeDeFicheiro } from "@/lib/print";
import { qrcode, urlFacturaAgt } from "@/lib/qrcode";
import { A4, A5, criarPdf, larguraDoTexto, lerImagem, partirTexto, type Imagem, type Letra, type Pdf } from "../../../../packages/pdf/pdf.js";

const MM = 72 / 25.4;
const ESQ = 10 * MM;
const DIR = A4.largura - 10 * MM;
const LARGURA = DIR - ESQ;
const TOPO = 11 * MM;
const FUNDO = A4.altura - 10 * MM;
const PRETO = "#000000";
const NEGRO: Letra = { negrito: true, cor: PRETO };

interface Coluna { titulo: string; largura: number; direita?: boolean }

/** O logótipo pronto a desenhar. O gerador lê PNG e JPEG; os outros (SVG, WebP) passam primeiro para PNG no ecrã. */
async function logotipo(endereco: string | null): Promise<Imagem | null> {
  if (!endereco) return null;
  const directo = await lerImagem(endereco);
  if (directo) return directo;
  try {
    const im = new Image();
    im.src = endereco;
    await im.decode();
    const maior = 900 / Math.max(im.naturalWidth || 300, im.naturalHeight || 150);
    const tela = document.createElement("canvas");
    tela.width = Math.max(1, Math.round((im.naturalWidth || 300) * Math.min(maior, 3)));
    tela.height = Math.max(1, Math.round((im.naturalHeight || 150) * Math.min(maior, 3)));
    tela.getContext("2d")?.drawImage(im, 0, 0, tela.width, tela.height);
    return await lerImagem(tela.toDataURL("image/png"));
  } catch {
    return null; // sai sem o logótipo, nunca deixa de sair
  }
}

/** O texto em linhas dentro da largura; devolve o y a seguir. */
function paragrafo(pdf: Pdf, x: number, y: number, texto: string, largura: number, letra: Letra = {}, entre = 1.28): number {
  const t = letra.tamanho ?? 8;
  for (const l of partirTexto(texto, largura, t, letra.negrito)) {
    pdf.texto(letra.alinhar === "direita" ? x + largura : x, y, l, { cor: PRETO, ...letra, tamanho: t });
    y += t * entre;
  }
  return y;
}

/** O nome do ficheiro: o mesmo do «Guardar como PDF». */
export const nomeDoPdf = (d: DocCompleto) => `${nomeDeFicheiro(nomeDoDocumento(d))}.pdf`;

/** O documento em PDF. `via`: o que diz ao canto; o que segue para o cliente é uma cópia digital. */
export async function documentoPdf(d: DocCompleto, via = "Cópia digital"): Promise<Uint8Array> {
  const doc = d.documento;
  const e = d.empresa;
  const o = d.opcoes ?? OPCOES_PADRAO;
  const recibo = ehRecibo(doc.classe);
  const compras = doc.grupo === "COMPRAS";
  const stock = doc.classe === "STOCK";
  const moeda = doc.moeda || "AOA";
  const logo = await logotipo(e.logo);
  const a5 = doc.formato === "A5";
  const pdf = criarPdf({ formato: a5 ? A5 : A4, escala: a5 ? A5.largura / A4.largura : 1, titulo: nomeDoDocumento(d), autor: e.designacao_comercial || e.nome });
  const meio = ESQ + LARGURA / 2 + 12;
  const metade = DIR - meio;

  // ---------- cabeçalho: a empresa à esquerda, o documento e o cliente à direita ----------
  let ye = TOPO;
  if (logo) {
    const k = Math.min((68 * MM) / logo.largura, (30 * MM) / logo.altura);
    pdf.imagem(logo, ESQ, ye, logo.largura * k, logo.altura * k);
    ye += logo.altura * k + 6;
  }
  ye += 8;
  const largE = LARGURA / 2 - 12;
  ye = paragrafo(pdf, ESQ, ye, e.nome, largE, { ...NEGRO, tamanho: 9.5 });
  for (const l of [
    e.designacao_comercial && e.designacao_comercial !== e.nome ? e.designacao_comercial : "", `NIF: ${e.nif}`, e.endereco || "",
    e.telefone ? `Tel. : ${e.telefone}` : "", e.email ? `Email: ${e.email}` : "", local(e),
  ]) if (l) ye = paragrafo(pdf, ESQ, ye, l, largE);

  let yd = TOPO + 8;
  yd = paragrafo(pdf, meio, yd, via, metade, { ...NEGRO, tamanho: 9.5, alinhar: "direita" });
  yd = paragrafo(pdf, meio, yd, `Emitido em ${data(doc.data_emissao)} ${hora(doc.data_hora)}${o.mostrar_operador && doc.utilizador ? ` por ${doc.utilizador}` : ""}`, metade, { tamanho: 7, alinhar: "direita" });
  yd += 10;
  yd = paragrafo(pdf, meio, yd, doc.tipo_desc.toUpperCase(), metade, { ...NEGRO, tamanho: 9 });
  yd = paragrafo(pdf, meio, yd + 4, doc.numero_doc, metade, { ...NEGRO, tamanho: 13.5 });
  if (naoServeFactura(doc.classe)) yd = paragrafo(pdf, meio, yd, "Este documento não serve de factura", metade, { tamanho: 7.5 });
  if (doc.estado === "A") yd = paragrafo(pdf, meio, yd + 2, "DOCUMENTO ANULADO", metade, { ...NEGRO, tamanho: 10 });
  yd += 8;
  if (!stock) {
    yd = paragrafo(pdf, meio, yd, "Exmo(s) Senhor(es)", metade);
    yd = paragrafo(pdf, meio, yd, doc.entidade_nome || "", metade, NEGRO);
    for (const l of [doc.entidade_endereco, doc.entidade_localidade]) if (l) yd = paragrafo(pdf, meio, yd, l, metade);
  }
  if (doc.observacoes) yd = paragrafo(pdf, meio, yd + 5, doc.observacoes, metade, { tamanho: 7.5 });
  let y = Math.max(ye, yd) + 12;

  // ---------- faixa de dados ----------
  const faixa = faixaDoA4(d);
  const pedidas = faixa.map(([k, v]) => Math.max(larguraDoTexto(k.toUpperCase(), 6.2, true), Math.min(larguraDoTexto(v, 7.5), 130)) + 9);
  const soma = pedidas.reduce((s, x) => s + x, 0);
  const larguras = pedidas.map((l) => (soma > LARGURA ? (l * LARGURA) / soma : l + (LARGURA - soma) / pedidas.length));
  let x = ESQ;
  let fundoK = y;
  faixa.forEach(([k], i) => { fundoK = Math.max(fundoK, paragrafo(pdf, x, y, k.toUpperCase(), larguras[i] - 5, { ...NEGRO, tamanho: 6.2 }, 1.15)); x += larguras[i]; });
  y = fundoK - 4;
  pdf.linha(ESQ, y, DIR, y, { cor: PRETO });
  x = ESQ;
  let fundoV = y;
  faixa.forEach(([, v], i) => { fundoV = Math.max(fundoV, paragrafo(pdf, x, y + 9, v, larguras[i] - 5, { tamanho: 7.5 }, 1.2)); x += larguras[i]; });
  y = fundoV + 4;

  if (doc.motivo) y = paragrafo(pdf, ESQ, y + 6, `Motivo de emissão: ${doc.motivo}`, LARGURA) + 2;
  if (doc.transporte) {
    const t = doc.transporte;
    const quando = (v?: string | null) => (v ? ` · ${v.replace("T", " ")}` : "");
    y += 2;
    pdf.linha(ESQ, y, DIR, y, { cor: PRETO });
    y += 10;
    const a = paragrafo(pdf, ESQ, y, `Local de carga: ${t.carga_local || "—"}${quando(t.carga_data)}`, LARGURA / 2 - 10, { tamanho: 7.5 });
    const b = paragrafo(pdf, meio, y, `Local de descarga: ${t.descarga_local || "—"}${quando(t.descarga_data)}`, metade, { tamanho: 7.5 });
    y = Math.max(a, b);
    pdf.texto(ESQ, y, `Viatura: ${t.matricula || "—"}`, { tamanho: 7.5, cor: PRETO });
    pdf.texto(meio, y, `Motorista: ${t.motorista || "—"}`, { tamanho: 7.5, cor: PRETO });
    y += 4;
    pdf.linha(ESQ, y, DIR, y, { cor: PRETO });
  }
  y += 12;

  // ---------- linhas ----------
  const colunas: Coluna[] = recibo
    ? [{ titulo: "Doc. de Referência", largura: LARGURA - 3 * 95 }, { titulo: "Data de Emissão", largura: 95 }, { titulo: "Total", largura: 95, direita: true }, { titulo: "Liquidado", largura: 95, direita: true }]
    : [
        { titulo: "Referência", largura: 62 }, { titulo: "Descrição", largura: LARGURA - 332 }, { titulo: "Qtd", largura: 34, direita: true }, { titulo: "Un", largura: 26 },
        { titulo: "Preço Unit.", largura: 66, direita: true }, { titulo: "Desc.(%)", largura: 40, direita: true }, { titulo: "Taxa(%)", largura: 40, direita: true }, { titulo: "Total", largura: 64, direita: true },
      ];
  const inicioDe = colunas.map((_, i) => ESQ + colunas.slice(0, i).reduce((s, c) => s + c.largura, 0));
  const celula = (i: number, yc: number, texto: string, letra: Letra) => {
    const c = colunas[i];
    // um espaço entre uma coluna encostada à direita e a seguinte
    const dir = inicioDe[i] + c.largura - (i < colunas.length - 1 ? 5 : 0);
    pdf.texto(c.direita ? dir : inicioDe[i], yc, texto, { cor: PRETO, ...letra, alinhar: c.direita ? "direita" : "esquerda" });
  };
  const cabecalho = () => {
    pdf.linha(ESQ, y, DIR, y, { cor: PRETO });
    colunas.forEach((c, i) => celula(i, y + 8, c.titulo.toUpperCase(), { ...NEGRO, tamanho: 6.5 }));
    y += 11;
    pdf.linha(ESQ, y, DIR, y, { cor: PRETO });
    y += 9;
  };
  const novaPagina = () => {
    pdf.novaPagina();
    pdf.texto(ESQ, TOPO + 4, `${doc.tipo_desc} ${doc.numero_doc}`, { ...NEGRO, tamanho: 8 });
    pdf.texto(DIR, TOPO + 4, via, { ...NEGRO, tamanho: 8, alinhar: "direita" });
    y = TOPO + 16;
  };
  const linhas: { celulas: string[]; nota: string }[] = recibo
    ? d.liquidacoes.map((l) => ({ celulas: [l.numero_doc, data(l.data_emissao), kzNum(l.total), kzNum(l.valor)], nota: "" }))
    : d.linhas.map((l) => ({
        celulas: [
          l.referencia ?? "", l.descricao, qtd(l.quantidade), l.unidade ?? "un", kzNum(l.preco_unitario), l.desconto_pct ? pct(l.desconto_pct) : "0,00", pct(l.taxa_iva_pct),
          kzNum(l.valor_liquido),
        ],
        nota: [l.motivo_isencao ? `${l.motivo_isencao} ${MOTIVO_TXT[l.motivo_isencao] ?? "Isento"}` : "", l.lote ? `Lote ${l.lote}${l.validade ? ` · validade ${data(l.validade)}` : ""}` : ""].filter(Boolean).join(" · "),
      }));
  if (linhas.length) cabecalho();
  for (const l of linhas) {
    // só o texto parte em linhas; os números cabem nas colunas
    const partes = l.celulas.map((t, i) => (colunas[i].direita ? [t] : partirTexto(t, colunas[i].largura - 5, 7.5)));
    const altura = Math.max(...partes.map((p) => p.length)) * 9.2 + (l.nota ? 8 : 0);
    if (y + altura > FUNDO - 14) { novaPagina(); cabecalho(); }
    partes.forEach((p, i) => p.forEach((t, n) => celula(i, y + n * 9.2, t, { tamanho: 7.5 })));
    y += altura;
    if (l.nota) pdf.texto(inicioDe[1], y - 8, l.nota, { tamanho: 6.5, cor: PRETO });
    y += 1.5;
  }

  // ---------- rodapé, no fundo da última página ----------
  const seccao = (p: Pdf, xs: number, ys: number, l: number, titulo: string) => {
    p.texto(xs, ys, titulo.toUpperCase(), { ...NEGRO, tamanho: 6.5 });
    p.linha(xs, ys + 2.5, xs + l, ys + 2.5, { cor: PRETO });
    return ys + 11;
  };
  /** Uma tabela pequena: as colunas por fracções da largura, encostadas à direita a partir da segunda (ou como `esquerda` diz). */
  const tabela = (p: Pdf, xs: number, ys: number, l: number, cab: string[], fr: number[], corpo: string[][], esquerda = false) => {
    const xi = fr.map((_, i) => xs + l * fr.slice(0, i).reduce((s, f) => s + f, 0));
    const por = (i: number, yy: number, t: string, letra: Letra) => {
      const aDireita = i > 0 && !esquerda;
      p.texto(aDireita ? xi[i] + l * fr[i] : xi[i], yy, t, { cor: PRETO, ...letra, alinhar: aDireita ? "direita" : "esquerda" });
    };
    cab.forEach((t, i) => por(i, ys, t.toUpperCase(), { ...NEGRO, tamanho: 6 }));
    ys += 9;
    for (const linha of corpo) {
      const partes = linha.map((t, i) => partirTexto(t, l * fr[i] - 4, 6.8));
      partes.forEach((pt, i) => pt.forEach((t, n) => por(i, ys + n * 8, t, { tamanho: 6.8 })));
      ys += Math.max(...partes.map((pt) => pt.length)) * 8 + 0.5;
    }
    return ys + 4;
  };
  const qr = d.fe ? qrcode(urlFacturaAgt(d.fe.nif, doc.numero_doc), "M") : null;
  /** Desenha o rodapé a partir de `yi` e devolve onde acaba. Corre duas vezes: numa folha de ensaio, para o medir, e na certa. */
  const rodape = (p: Pdf, yi: number): number => {
    p.texto(ESQ, yi, rodapeAgt(d) ?? "", { tamanho: 7.2, cor: PRETO });
    if (o.mostrar_operador && doc.utilizador) p.texto(DIR, yi, `Operador : ${doc.utilizador}`, { tamanho: 7.2, cor: PRETO, alinhar: "direita" });
    p.linha(ESQ, yi + 3, DIR, yi + 3, { cor: PRETO });
    const larg = LARGURA / 2 - 12;
    let a = yi + 16;
    if (!recibo && d.resumo_iva.length > 0) {
      a = tabela(p, ESQ, seccao(p, ESQ, a, larg, "Resumo de imposto"), larg, ["Descrição", "Taxa", "Incidência", "Imposto"], [0.4, 0.14, 0.24, 0.22],
        d.resumo_iva.map((r) => [r.motivo_isencao ? `${r.motivo_isencao} ${MOTIVO_TXT[r.motivo_isencao] ?? "Isento"}` : "IVA", pct(r.taxa), kzNum(r.base), kzNum(r.iva)]));
    }
    if (d.retencoes?.length > 0) {
      a = tabela(p, ESQ, seccao(p, ESQ, a, larg, "Retenções"), larg, ["Tipo", "Percent.(%)", "Retenção"], [0.5, 0.25, 0.25], d.retencoes.map((r) => [r.descricao || r.codigo, pct(r.percentagem), kzNum(r.valor)]));
    }
    if (d.pagamentos.length > 0) {
      a = seccao(p, ESQ, a, larg, "Método de pagamento");
      for (const g of d.pagamentos) {
        const nome = `${g.descricao}${g.moeda ? ` (${g.moeda} ${kzNum(g.valor_moeda ?? 0)} ao câmbio ${(g.cambio ?? 0).toLocaleString("pt-PT", { minimumFractionDigits: 2 })})` : ""}`;
        p.texto(ESQ + larg, a, kzNum(g.valor), { tamanho: 6.8, cor: PRETO, alinhar: "direita" });
        a = paragrafo(p, ESQ, a, nome, larg - 70, { tamanho: 6.8 }, 1.2);
      }
      a += 4;
    }
    if (o.mostrar_bancos && e.bancos && e.bancos.length > 0 && !recibo && !stock && !compras) {
      a = tabela(p, ESQ, seccao(p, ESQ, a, larg, "Coordenadas bancárias"), larg, ["Banco", "Conta", "IBAN"], [0.24, 0.27, 0.49], e.bancos.map((b) => [b.banco, b.conta ?? "", b.iban]), true);
    }

    let b = yi + 16;
    for (const [k, v] of totaisDoA4(d)) {
      p.texto(meio, b, k.toUpperCase(), { ...NEGRO, tamanho: 6.8 });
      p.texto(DIR, b, kzNum(v), { tamanho: 6.8, cor: PRETO, alinhar: "direita" });
      p.linha(meio, b + 2.5, DIR, b + 2.5, { cor: "#999999", espessura: 0.4 });
      b += 10.5;
    }
    b += 9;
    p.texto(meio, b, recibo ? "LIQUIDADO" : "TOTAL DO DOCUMENTO", { ...NEGRO, tamanho: 9 });
    p.texto(meio, b + 11, `(${moeda})`, { ...NEGRO, tamanho: 9 });
    p.texto(DIR, b, kzNum(doc.total), { ...NEGRO, tamanho: 11, alinhar: "direita" });
    b += 23;
    if (d.retencoes?.length > 0) {
      p.texto(meio, b, "Total a pagar", { ...NEGRO, tamanho: 7.5 });
      p.texto(DIR, b, kzNum(doc.total - doc.total_retencao), { ...NEGRO, tamanho: 7.5, alinhar: "direita" });
      b += 11;
    }
    if (doc.moeda && doc.moeda !== "AOA" && doc.total_moeda !== null) {
      b = paragrafo(p, meio, b, `Total em ${doc.moeda}: ${kzNum(doc.total_moeda)} · câmbio ${String(doc.cambio).replace(".", ",")} Kz`, metade, { tamanho: 7.2, alinhar: "direita" });
    }
    if (d.custos?.length) b = paragrafo(p, meio, b, `Custos adicionais (no custo dos artigos): ${kzNum(d.custos.reduce((s, c) => s + c.valor, 0))}`, metade, { tamanho: 6.8, alinhar: "direita" });
    if ((o.valor_extenso || recibo) && !stock) b = paragrafo(p, meio, b + 1, `${doc.prefixo_extenso || "São"}: ${extenso(doc.total)}`, metade, { tamanho: 7.2 });

    let f = Math.max(a, b);
    if (o.assinaturas || doc.tipo_codigo === "NC") {
      f += 32;
      p.linha(ESQ, f, ESQ + larg, f, { cor: PRETO });
      p.linha(meio, f, DIR, f, { cor: PRETO });
      p.texto(ESQ + larg / 2, f + 9, (recibo && doc.classe === "PAGAMENTO" ? "Recebi" : "Assinatura do cliente").toUpperCase(), { ...NEGRO, tamanho: 7, alinhar: "centro" });
      if (o.assinaturas) p.texto(meio + metade / 2, f + 9, e.designacao_comercial || e.nome, { tamanho: 7, cor: PRETO, alinhar: "centro" });
      f += 18;
    }
    if (qr && d.fe) {
      const lado = (28 * MM) / (qr.tamanho + 8);
      const xq = (ESQ + DIR) / 2 - 14 * MM;
      qr.modulos.forEach((linha, n) => {
        // os quadrados seguidos numa só barra: menos ficheiro e sem riscos brancos entre eles
        for (let i = 0; i < linha.length; i += 1) {
          if (!linha[i]) continue;
          let fim = i;
          while (linha[fim + 1]) fim += 1;
          p.rectangulo(xq + (i + 4) * lado, f + (n + 4) * lado, (fim - i + 1) * lado, lado + 0.05, { cor: PRETO });
          i = fim;
        }
      });
      p.ligacao(xq, f, 28 * MM, 28 * MM, urlFacturaAgt(d.fe.nif, doc.numero_doc));
      f += 28 * MM + 4;
      p.texto((ESQ + DIR) / 2, f, d.fe.estado === "VALIDO" ? "Documento validado pela AGT (facturação electrónica)" : "Documento comunicado à AGT (facturação electrónica)", { tamanho: 7.2, cor: PRETO, alinhar: "centro" });
      f += 6;
    }
    f += 8;
    for (const t of [doc.texto_rodape, doc.classe === "VENDA" ? "Os bens e/ou serviços foram colocados à disposição do adquirente na data e local do documento." : "", e.rodape]) {
      if (t) f = paragrafo(p, ESQ, f, t, LARGURA - 100, { tamanho: 6.8 });
    }
    p.texto(DIR, f, "Processado por KanGest", { tamanho: 6, cor: PRETO, alinhar: "direita" });
    return f;
  };
  const alturaDoRodape = rodape(criarPdf(), 0);
  if (y + 14 + alturaDoRodape > FUNDO) novaPagina();
  rodape(pdf, Math.max(y + 14, FUNDO - alturaDoRodape));

  if (pdf.paginas > 1) {
    for (let i = 0; i < pdf.paginas; i += 1) pdf.irParaPagina(i).texto(DIR, A4.altura - 5 * MM, `Página ${i + 1} de ${pdf.paginas}`, { tamanho: 6.5, cor: PRETO, alinhar: "direita" });
  }
  return pdf.bytes();
}
