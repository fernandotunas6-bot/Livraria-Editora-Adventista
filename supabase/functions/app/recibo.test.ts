// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from "vitest";
import { brevoRequest, cloudflareRequest } from "./emailProviders.ts";
import { emailDocument } from "./emails.ts";
import { paymentConfirmedLetter, receiptLetter } from "./emailTemplates.ts";
import { anexosPorApi, anexosSmtp, encomendaDoAnexo, reciboEmPdf } from "./recibo.ts";

const ORDER = {
  id: "abc123", order_number: "ENC-7", created: "2026-12-22T10:00:00Z", customer_name: "Ana Conceição", customer_email: "ana@exemplo.ao", phone: "923456789",
  items: [{ title: "O Desejado", quantity: 2, price: 5500 }], shipping_cost: 1000, total: 12000, amount_paid: 12000, payment_status: "paid",
  payment_method_code: "transferencia", delivery_address_full: "Rua 12, Talatona, Luanda", checkout_signature_data: "data:image/png;base64,estragada",
};
const texto = (bytes: Uint8Array) => [...Array.from(bytes, (b) => String.fromCharCode(b)).join("").matchAll(/<([0-9a-f]*)> Tj/g)]
  .map(([, h]) => (h.match(/../g) || []).map((x) => String.fromCharCode(parseInt(x, 16))).join("").replace(/\u00a0/g, " "));

describe("o recibo que segue por email e por WhatsApp", () => {
  it("sai da encomenda da base de dados, mesmo com uma assinatura ilegível", async () => {
    const r = await reciboEmPdf(ORDER, { site_name: "Livraria Adventista", company_nif: "5417000000" });
    expect(r).toMatchObject({ titulo: "Recibo", nome: "Recibo ENC-7.pdf", tipo: "application/pdf" });
    const t = texto(r.bytes);
    for (const x of ["Pago", "Ana Conceição", "O Desejado", "11 000,00 Kz", "12 000,00 Kz", "Rua 12, Talatona, Luanda", "Transferência bancária", "NIF 5417000000"]) expect(t).toContain(x);
  });

  it("por pagar é uma nota de encomenda; sem produtos nem configurações também sai", async () => {
    expect((await reciboEmPdf({ ...ORDER, payment_status: "pending", amount_paid: 0 }, null)).nome).toBe("Nota de encomenda ENC-7.pdf");
    expect((await reciboEmPdf({ id: "x", total: 0 }, null)).nome).toBe("Nota de encomenda x.pdf");
  });

  it("só as mensagens do pagamento e do recibo o levam", () => {
    expect(encomendaDoAnexo("order:paid:abc123")).toBe("abc123");
    expect(encomendaDoAnexo("order:receipt:abc123:1766400000000")).toBe("abc123");
    expect(encomendaDoAnexo("order:paid:abc123:1766400000000")).toBe("abc123");
    for (const k of ["order:created:abc123", "order:thanks:abc123", "order:status:abc123:shipped", "", "x:order:paid:1"]) expect(encomendaDoAnexo(k)).toBe("");
  });

  it("vai na forma de cada fornecedor, e sem anexo o pedido fica como era", async () => {
    const anexo = await reciboEmPdf(ORDER, null);
    const m = { to: "ana@exemplo.ao", fromEmail: "loja@x.ao", fromName: "Loja", subject: "S", html: "<p>", text: "t", headers: {} };
    const brevo = JSON.parse(String(brevoRequest("k", { ...m, anexos: [anexo] }).init.body));
    expect(brevo.attachment).toHaveLength(1);
    expect(brevo.attachment[0].name).toBe("Recibo ENC-7.pdf");
    expect(atob(brevo.attachment[0].content).startsWith("%PDF-1.4")).toBe(true);
    const cf = JSON.parse(String(cloudflareRequest("c", "t", { ...m, anexos: [anexo] }).init.body));
    expect(cf.attachments[0]).toMatchObject({ filename: "Recibo ENC-7.pdf", type: "application/pdf", disposition: "attachment" });
    expect(anexosPorApi([anexo])).toEqual(cf.attachments);
    expect(anexosSmtp([anexo])[0]).toMatchObject({ filename: "Recibo ENC-7.pdf", encoding: "base64", contentType: "application/pdf" });
    expect(JSON.parse(String(brevoRequest("k", m).init.body))).not.toHaveProperty("attachment");
    expect(JSON.parse(String(cloudflareRequest("c", "t", { ...m, anexos: [] }).init.body))).not.toHaveProperty("attachments");
  });

  it("os emails dizem que o PDF vai em anexo", () => {
    const brand = { siteName: "Livraria Adventista", siteUrl: "https://livrariaadventista.ao" } as never;
    expect(emailDocument(brand, paymentConfirmedLetter(brand, ORDER).doc).text).toContain("O recibo vai em anexo, em PDF.");
    const l = receiptLetter(brand, ORDER, "Recibo");
    expect(l.subject).toContain("ENC-7");
    expect(emailDocument(brand, l.doc).text).toContain("em anexo");
    expect(receiptLetter(brand, ORDER, "Nota de encomenda").doc.lead?.join(" ")).toContain("quando o pagamento for confirmado");
  });
});
