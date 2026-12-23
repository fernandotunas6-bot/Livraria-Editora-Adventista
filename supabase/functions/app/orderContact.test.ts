// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from "vitest";
import { needsOrderEmail, orderContact, phoneKey, samePhone } from "./orderContact.ts";

describe("contacto da encomenda", () => {
  it("compara o telefone pelos últimos nove algarismos, escrito de qualquer maneira", () => {
    for (const t of ["923456789", "+244 923 456 789", "00244923456789", "0923-456-789"]) expect(phoneKey(t)).toBe("923456789");
    expect(samePhone({ phone: "+244 923 456 789" }, "923456789")).toBe(true);
    expect(samePhone({ phone: "+244 923 456 780" }, "923456789")).toBe(false);
  });

  it("aceita o email ou o telefone, e com os dois vale o email", () => {
    expect(orderContact({ email: " Ana@Exemplo.invalid " })).toEqual({ email: "ana@exemplo.invalid", phone: "" });
    expect(orderContact({ phone: "+244 923 456 789" })).toEqual({ email: "", phone: "923456789" });
    expect(orderContact({ email: "ana@exemplo.invalid", phone: "923456789" })).toEqual({ email: "ana@exemplo.invalid", phone: "" });
  });

  it("recusa um pedido sem contacto ou com um telefone a meio", () => {
    for (const b of [null, undefined, {}, { email: "  " }, { phone: "92345" }, { phone: "+244" }]) expect(orderContact(b)).toBeNull();
  });

  it("uma encomenda sem telefone não responde a telefone nenhum", () => {
    for (const phone of ["", null, undefined, "123"]) {
      expect(samePhone({ phone }, "")).toBe(false);
      expect(samePhone({ phone }, "923456789")).toBe(false);
    }
  });

  it("o telefone só chega para mudar uma encomenda feita sem email", () => {
    const peloTelefone = { email: "", phone: "923456789" };
    expect(needsOrderEmail({ customer_email: "ana@exemplo.invalid" }, peloTelefone)).toBe(true);
    expect(needsOrderEmail({ customer_email: "" }, peloTelefone)).toBe(false);
    expect(needsOrderEmail({ customer_email: null }, peloTelefone)).toBe(false);
    expect(needsOrderEmail({ customer_email: "ana@exemplo.invalid" }, { email: "ana@exemplo.invalid", phone: "" })).toBe(false);
  });
});
