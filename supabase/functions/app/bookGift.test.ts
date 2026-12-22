// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from "vitest";
import { bookGiftLetter, cleanGift } from "./bookGift.ts";
import { brandFromSettings, emailDocument } from "./emails.ts";

const brand = brandFromSettings({ site_name: "Livraria Adventista" }, "https://loja.exemplo.ao/");
const livro = { title: "Caminho a Cristo", author: "Ellen G. White", slug: "caminho-a-cristo" };
const oferta = { subject: "Um livro para si, para ler hoje", message: "Queremos oferecer-lhe um livro.\n\nAbre logo no site." };
const outros = [
  { title: "O Desejado de Todas as Nações", author: "Ellen G. White", slug: "o-desejado", cover: "/images/capas/desejado.webp" },
  { title: "Educação", author: "Ellen G. White", slug: "educacao", cover: "https://capas.exemplo.ao/educacao.webp" },
  { title: "Profetas e Reis", author: "Ellen G. White", slug: "profetas-e-reis" },
];

describe("a carta do livro de oferta", () => {
  const sair = `https://loja.exemplo.ao/unsubscribe?t=${"a".repeat(64)}`;
  const carta = bookGiftLetter(brand, "Ana Domingos", oferta, livro, sair, outros);
  const { html, text } = emailDocument(brand, carta.doc);

  it("cumprimenta pelo nome, abre o livro no site e deixa descarregar", () => {
    expect(carta.doc.title).toBe("Um livro para si, Ana");
    expect(html).toContain('href="https://loja.exemplo.ao/ler/caminho-a-cristo"');
    expect(html).toContain('href="https://loja.exemplo.ao/biblioteca/caminho-a-cristo"');
    expect(html).toContain("Ellen G. White");
    for (const t of ["Um livro para si, Ana", "Caminho a Cristo, de Ellen G. White", "Ler agora no site: https://", "Descarregar em PDF: https://"]) expect(text).toContain(t);
  });
  it("mostra mais livros grátis, com a capa quando a há, e a ligação para a Biblioteca", () => {
    for (const o of outros) expect(html).toContain(`href="https://loja.exemplo.ao/biblioteca/${o.slug}"`);
    expect(html).toContain('src="https://loja.exemplo.ao/images/capas/desejado.webp"');
    expect(html).toContain('src="https://capas.exemplo.ao/educacao.webp"');
    expect(html).toContain('href="https://loja.exemplo.ao/biblioteca"');
    expect(text).toContain("Ver toda a Biblioteca: https://loja.exemplo.ao/biblioteca");
    expect(emailDocument(brand, bookGiftLetter(brand, "Ana", oferta, livro).doc).html).not.toContain("Mais livros grátis");
  });
  it("não fala de nenhuma época do ano", () => {
    expect(`${html} ${text}`).not.toMatch(/natal|boas festas|✦/i);
  });
  it("leva a saída, em HTML e em texto", () => {
    expect(html).toContain(sair);
    expect(text).toContain(sair);
  });
  it("sem nome não inventa um, e o texto do painel não mete HTML no email", () => {
    expect(bookGiftLetter(brand, "Cliente", oferta, livro).doc.title).toBe("Um livro para si");
    const mau = bookGiftLetter(brand, "<img src=x>", { subject: "x", message: "<script>alert(1)</script>" }, { title: "<b>T</b>", slug: "a/../b" });
    const doc = emailDocument(brand, mau.doc).html;
    expect(doc).not.toMatch(/<script|<img src=x|<b>T/);
    expect(doc).toContain("/ler/a%2F..%2Fb");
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
