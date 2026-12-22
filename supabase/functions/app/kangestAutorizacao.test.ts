// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from "vitest";
import {
  empresaParaOKanGest, lojasPermitidas, nomeDoPosto, perfilNoKanGest, porqueNaoInstala, primeiroNome, regraDeAutorizar, saudacaoDaHora, versaoLimpa,
} from "./kangestAutorizacao.ts";
import type { Auth } from "./permissions.ts";

const gestor = (permissions: Record<string, unknown> = {}): Auth => ({ id: "2", email: "g@x.ao", role: "manager", permissions });

describe("o papel no KanGest", () => {
  it("é o mesmo que a base de dados dá (kangest_eu)", () => {
    expect(perfilNoKanGest(null)).toBeNull();
    expect(perfilNoKanGest({ id: "1", email: "", role: "admin", permissions: {} })).toBe("ADMIN");
    expect(perfilNoKanGest(gestor({ kangest_gestor: true, kangest_caixa: true }))).toBe("GESTOR");
    expect(perfilNoKanGest(gestor({ kangest_caixa: true }))).toBe("CAIXA");
    expect(perfilNoKanGest(gestor())).toBe("GESTOR");
    // um cliente nunca, nem com a chave escrita no perfil
    expect(perfilNoKanGest({ id: "3", email: "", role: "member", permissions: { kangest_gestor: true } })).toBeNull();
  });
});

describe("quem liga um computador novo", () => {
  const base = { gereConfiguracoes: false, lojas: [] as string[], loja: "", regra: "equipa" as const };
  it("uma conta de fora da equipa, nunca", () => {
    expect(porqueNaoInstala({ ...base, perfil: null, gereConfiguracoes: true, loja: "l1" })).toMatch(/peça acesso/);
    expect(lojasPermitidas({ ...base, perfil: null })).toEqual([]);
  });
  it("o administrador e quem gere as configurações, em qualquer loja e com qualquer regra", () => {
    for (const regra of ["equipa", "gestores", "administradores"] as const) {
      expect(porqueNaoInstala({ ...base, perfil: "ADMIN", loja: "l9", regra })).toBeNull();
      expect(porqueNaoInstala({ ...base, perfil: "GESTOR", gereConfiguracoes: true, lojas: ["l1"], loja: "l9", regra })).toBeNull();
      expect(lojasPermitidas({ ...base, perfil: "ADMIN", regra })).toBeNull();
    }
  });
  it("o gestor com ficha, só nas suas lojas; sem ficha, em qualquer", () => {
    expect(porqueNaoInstala({ ...base, perfil: "GESTOR", lojas: ["l1"], loja: "l1" })).toBeNull();
    expect(porqueNaoInstala({ ...base, perfil: "GESTOR", lojas: ["l1"], loja: "l2" })).toMatch(/outra loja/);
    expect(porqueNaoInstala({ ...base, perfil: "GESTOR", lojas: ["l1"], loja: "" })).toMatch(/Escolha a sua loja/);
    expect(porqueNaoInstala({ ...base, perfil: "GESTOR", loja: "l2" })).toBeNull();
    expect(lojasPermitidas({ ...base, perfil: "GESTOR", lojas: ["l1"] })).toEqual(["l1"]);
    expect(lojasPermitidas({ ...base, perfil: "GESTOR" })).toBeNull();
  });
  it("o caixa, só na loja da ficha", () => {
    expect(porqueNaoInstala({ ...base, perfil: "CAIXA", lojas: ["l1"], loja: "l1" })).toBeNull();
    expect(porqueNaoInstala({ ...base, perfil: "CAIXA", lojas: ["l1"], loja: "l2" })).toMatch(/outra loja/);
    expect(porqueNaoInstala({ ...base, perfil: "CAIXA", loja: "l1" })).toMatch(/não tem loja/);
    expect(lojasPermitidas({ ...base, perfil: "CAIXA" })).toEqual([]);
  });
  it("a regra do painel aperta", () => {
    expect(porqueNaoInstala({ ...base, perfil: "CAIXA", lojas: ["l1"], loja: "l1", regra: "gestores" })).toMatch(/Só os gestores/);
    expect(porqueNaoInstala({ ...base, perfil: "GESTOR", lojas: ["l1"], loja: "l1", regra: "gestores" })).toBeNull();
    expect(porqueNaoInstala({ ...base, perfil: "GESTOR", lojas: ["l1"], loja: "l1", regra: "administradores" })).toMatch(/Só os administradores/);
    expect(lojasPermitidas({ ...base, perfil: "GESTOR", lojas: ["l1"], regra: "administradores" })).toEqual([]);
    expect(regraDeAutorizar("outra")).toBe("equipa");
    expect(regraDeAutorizar("gestores")).toBe("gestores");
  });
});

describe("o que vai para o KanGest novo", () => {
  it("a versão e o nome do posto, limpos", () => {
    expect(versaoLimpa("1.4.17 Livraria")).toBe("1.4.17");
    expect(versaoLimpa("<b>1.4")).toBe("");
    expect(nomeDoPosto("CAIXA-01", "Livraria — Huambo")).toBe("Livraria — Huambo — CAIXA-01");
    expect(nomeDoPosto("  a\u0000\n b ", "")).toBe("Livraria — a b");
    expect(nomeDoPosto("x".repeat(200), "Loja").length).toBeLessThanOrEqual(80);
  });
  it("a empresa: a da fotografia de outro posto, e o que falta das definições do site", () => {
    const e = empresaParaOKanGest(
      { nome: "Livraria Editora Adventista", nif: "5125004375", regime_iva: "GERAL", bancos: '[{"banco":"BAI","iban":"AO06"}]', logo: "(logótipo grande)", senha: "x" },
      { company_legal_name: "Outra", site_name: "Livraria", contact_phone: "923 000 000", contact_email: "geral@x.ao", company_nif: "1" },
    );
    expect(e).toMatchObject({ nome: "Livraria Editora Adventista", nif: "5125004375", telefone: "923 000 000", email: "geral@x.ao", logo: null });
    expect(e.bancos).toEqual([{ banco: "BAI", iban: "AO06" }]);
    expect(e).not.toHaveProperty("senha");
  });
  it("sem fotografia, as definições; sem nada, vazio (o KanGest completa)", () => {
    expect(empresaParaOKanGest(null, { company_legal_name: "Livraria, Lda", company_nif: "5125004375" })).toMatchObject({ nome: "Livraria, Lda", nif: "5125004375" });
    expect(empresaParaOKanGest("lixo", null)).toMatchObject({ nome: null, nif: null, bancos: null });
    expect(empresaParaOKanGest({ bancos: "{", logo: "data:image/svg+xml;base64,AA==" }, null)).toMatchObject({ bancos: null, logo: null });
    expect(empresaParaOKanGest({ logo: "data:image/png;base64,iVBORw0=" }, null).logo).toBe("data:image/png;base64,iVBORw0=");
  });
  it("a saudação, pela hora de Luanda", () => {
    expect(saudacaoDaHora(new Date("2026-12-22T06:00:00Z"))).toBe("Bom dia");
    expect(saudacaoDaHora(new Date("2026-12-22T11:00:00Z"))).toBe("Boa tarde");
    expect(saudacaoDaHora(new Date("2026-12-22T17:00:00Z"))).toBe("Boa noite");
    expect(saudacaoDaHora(new Date("2026-12-22T23:30:00Z"))).toBe("Boa noite");
    expect(primeiroNome("  Ana Maria Caixa ")).toBe("Ana");
  });
});
