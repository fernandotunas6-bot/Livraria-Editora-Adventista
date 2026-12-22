// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O recibo em PDF que segue por email e por WhatsApp (o dono, 22/12). O desenho é o de packages/pdf (cópia em ./pdf), o mesmo
// que o site dá a guardar: o que o cliente recebe e o que a loja vê são o mesmo documento.

import { deliveryAddressLine, paymentLabel, pickupStoreName } from "./orderFields.ts";
import { emBase64 } from "./pdf/base64.js";
import { lerImagem } from "./pdf/pdf.js";
import { dadosDaEncomenda, nomeDoRecibo, reciboPdf } from "./pdf/recibo.js";

type Row = Record<string, any>;

export type Anexo = { nome: string; tipo: string; bytes: Uint8Array };

/** O recibo (ou a nota de encomenda, enquanto não está paga) de uma encomenda da base de dados. */
export async function reciboEmPdf(order: Row, settings: Row | null, paymentLink = ""): Promise<Anexo & { titulo: string }> {
  const items: Row[] = Array.isArray(order.items) ? order.items : [];
  const imagem = order.checkout_signature_data ? await lerImagem(order.checkout_signature_data) : null;
  const dados = dadosDaEncomenda({
    orderNumber: order.order_number || order.id,
    createdAt: order.created,
    customerName: order.customer_name,
    email: order.customer_email,
    phone: order.phone,
    address: deliveryAddressLine(order),
    city: "",
    deliveryRelativeName: order.delivery_relative_name || "",
    deliveryRelativePhone: order.delivery_relative_phone || "",
    shippingMethod: order.shipping_method,
    pickupStore: pickupStoreName(order),
    items,
    subtotal: items.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.quantity) || 1), 0),
    shippingCost: Number(order.shipping_cost) || 0,
    total: Number(order.total) || 0,
    paymentMethod: paymentLabel(order),
    paymentReference: order.payment_reference || "",
    paymentStatus: order.payment_status || "",
    amountPaid: Number(order.amount_paid) || 0,
    amountRefunded: Number(order.amount_refunded) || 0,
    paymentLink,
  }, {
    nome: settings?.site_name, telefone: settings?.contact_phone, email: settings?.contact_email,
    morada: settings?.contact_address, empresa: settings?.company_legal_name, nif: settings?.company_nif,
  }, imagem && { imagem, nome: order.customer_name, data: order.checkout_signature_at || order.created });
  return { titulo: dados.titulo, nome: nomeDoRecibo(dados.titulo, dados.numero), tipo: "application/pdf", bytes: reciboPdf(dados) };
}

/** A encomenda de que uma mensagem leva o recibo, pela sua chave (`order:paid:<id>`, `order:receipt:<id>:…`), ou "". */
export const encomendaDoAnexo = (dedupe: string) => /^order:(?:paid|receipt):([^:]+)/.exec(dedupe || "")?.[1] || "";

/** Os anexos na forma da Brevo. */
export const anexosBrevo = (anexos: Anexo[] = []) => anexos.map((a) => ({ name: a.nome, content: emBase64(a.bytes) }));
/** Os anexos na forma do Cloudflare Email Sending e do SendGrid, que é a mesma. */
export const anexosPorApi = (anexos: Anexo[] = []) =>
  anexos.map((a) => ({ content: emBase64(a.bytes), filename: a.nome, type: a.tipo, disposition: "attachment" }));
/** Os anexos na forma do nodemailer (SMTP). */
export const anexosSmtp = (anexos: Anexo[] = []) =>
  anexos.map((a) => ({ filename: a.nome, content: emBase64(a.bytes), encoding: "base64", contentType: a.tipo }));
