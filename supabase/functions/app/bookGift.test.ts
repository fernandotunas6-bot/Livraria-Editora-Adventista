// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from "vitest";
import { epocaDeNatal } from "../../../packages/marca/natal.mjs";
import { bookGiftLetter, cleanGift, giftGreeting } from "./bookGift.ts";
import { brandFromSettings, emailDocument } from "./emails.ts";

const brand = brandFromSettings({ site_name: "Livraria Adventista" }, "https://loja.exemplo.ao/");
const livro = { title: "Caminho a Cristo", author: "Ellen G. White", slug: "caminho-a-cristo" };
const oferta = { subject: "Um livro para si, neste Natal", message: "Queremos oferecer-lhe um livro.\n\nAbre logo no site." };
const natal = new Date("2026-12-22T10:00:00Z");

describe("a carta do livro de oferta", () => {
  const sair = `https://loja.exemplo.ao/unsubscribe?t=${"a".repeat(64)}`;
  const carta = bookGiftLetter(brand, "Ana Domingos", oferta, livro, sair, natal);
  const { html, text } = emailDocument(brand, carta.doc);

  it("cumprimenta pelo nome, abre o livro no site e deixa descarregar", () => {
    expect(carta.doc.title).toBe("Feliz Natal, Ana");
    expect(html).toContain('href="https://loja.exemplo.ao/ler/caminho-a-cristo"');
    expect(html).toContain('href="https://loja.exemplo.ao/biblioteca/caminho-a-cristo"');
    expect(html).toContain("Ellen G. White");
    for (const t of ["Feliz Natal, Ana", "Caminho a Cristo, de Ellen G. White", "Ler agora no site: https://", "Descarregar em PDF: https://"]) expect(text).toContain(t);
  });
  it("leva a saída, em HTML e em texto", () => {
    expect(html).toContain(sair);
    expect(text).toContain(sair);
  });
  it("sem nome não inventa um, e o texto do painel não mete HTML no email", () => {
    expect(bookGiftLetter(brand, "Cliente", oferta, livro, "", natal).doc.title).toBe("Feliz Natal");
    const mau = bookGiftLetter(brand, "<img src=x>", { subject: "x", message: "<script>alert(1)</script>" }, { title: "<b>T</b>", slug: "a/../b" }, "", natal);
    const doc = emailDocument(brand, mau.doc).html;
    expect(doc).not.toMatch(/<script|<img src=x|<b>T/);
    expect(doc).toContain("/ler/a%2F..%2Fb");
  });
});

describe("a saudação", () => {
  it("segue o ambiente de Natal, dia a dia", () => {
    for (let d = Date.UTC(2026, 10, 25, 12); d < Date.UTC(2027, 0, 15); d += 86_400_000) {
      const dia = new Date(d);
      expect([dia.toISOString(), giftGreeting(dia)]).toEqual([dia.toISOString(), epocaDeNatal({}, dia)?.saudacao || "Um livro para si"]);
    }
  });
});

describe("o que o painel pode gravar", () => {
  const boa = { download_id: "abcdefghijklmno", subject: " Um  livro ", message: "Uma mensagem boa.", per_day: 100, audience: "todos" };
  it("limpa e aceita", () => {
    expect(cleanGift(boa).gift).toEqual({ download_id: "abcdefghijklmno", subject: "Um livro", message: "Uma mensagem boa.", per_day: 100, audience: "todos" });
    expect(cleanGift({ ...boa, audience: "toda a gente", per_day: "" }).gift).toMatchObject({ audience: "clientes", per_day: 250 });
  });
  it("diz o que falta", () => {
    expect(cleanGift({ ...boa, download_id: "" }).erro).toMatch(/livro/);
    expect(cleanGift({ ...boa, subject: "" }).erro).toMatch(/assunto/);
    expect(cleanGift({ ...boa, message: "olá" }).erro).toMatch(/mensagem/);
    expect(cleanGift({ ...boa, per_day: 999999 }).erro).toMatch(/limite/);
    expect(cleanGift(null).erro).toBeTruthy();
  });
});
