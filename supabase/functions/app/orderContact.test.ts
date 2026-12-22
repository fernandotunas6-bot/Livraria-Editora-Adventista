// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from "vitest";
import { orderContact, phoneKey, samePhone } from "./orderContact.ts";

describe("o contacto do rastreio", () => {
  it("lê o email ou o telefone, escrito de qualquer maneira", () => {
    expect(orderContact({ email: " Maria@Exemplo.AO " })).toEqual({ email: "maria@exemplo.ao", phone: "" });
    expect(orderContact({ phone: "+244 923 456 789" })).toEqual({ email: "", phone: "923456789" });
    expect(orderContact({ phone: "0923456789" })).toEqual({ email: "", phone: "923456789" });
    expect(orderContact({ email: "923 456 789" })).toEqual({ email: "", phone: "923456789" });
  });

  it("com email, o telefone não conta: tem de bater certo o que se indicou", () => {
    expect(orderContact({ email: "maria@exemplo.ao", phone: "923456789" })).toEqual({ email: "maria@exemplo.ao", phone: "" });
  });

  it("sem nada que sirva, fica vazio", () => {
    for (const body of [{}, null, { email: "maria" }, { phone: "+244 " }, { phone: "12345" }]) {
      expect(orderContact(body)).toEqual({ email: "", phone: "" });
    }
  });

  it("um número em falta nunca é igual a outro número em falta", () => {
    expect(samePhone("", phoneKey(""))).toBe(false);
    expect(samePhone("+244 923 456 789", "923456789")).toBe(true);
    expect(samePhone("+244 923 456 780", "923456789")).toBe(false);
  });
});
