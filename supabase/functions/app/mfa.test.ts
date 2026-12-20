// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from "vitest";
import { deadlineFrom, jwtClaims, mfaPending, prazoDaConta, prazosDe } from "./mfa.ts";

const b64url = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString("base64url");
const token = (claims: Record<string, unknown>) => `${b64url({ alg: "HS256" })}.${b64url(claims)}.assinatura`;

describe("jwtClaims", () => {
  it("lê o aal e o resto das reivindicações", () => {
    expect(jwtClaims(token({ aal: "aal2", sub: "u1", nome: "José Ângelo" }))).toMatchObject({ aal: "aal2", sub: "u1", nome: "José Ângelo" });
  });
  it("não lança com lixo", () => {
    for (const t of ["", "abc", "a.b.c", "a.%%%.c", undefined as unknown as string]) expect(jwtClaims(t)).toEqual({});
  });
});

describe("mfaPending", () => {
  const verified = [{ status: "verified" }];
  it("sem factor verificado nunca exige o segundo passo (contas de hoje)", () => {
    expect(mfaPending([], token({ aal: "aal1" }))).toBe(false);
    expect(mfaPending(undefined, token({ aal: "aal1" }))).toBe(false);
    expect(mfaPending([{ status: "unverified" }], token({ aal: "aal1" }))).toBe(false);
  });
  it("com factor verificado, só a sessão aal2 passa", () => {
    expect(mfaPending(verified, token({ aal: "aal1" }))).toBe(true);
    expect(mfaPending(verified, token({}))).toBe(true);
    expect(mfaPending(verified, "token-estragado")).toBe(true);
    expect(mfaPending(verified, token({ aal: "aal2" }))).toBe(false);
  });
});

describe("mfaPending — equipa obrigada ao código depois do prazo", () => {
  const agora = Date.parse("2026-11-27T10:00:00Z");
  const antes = agora - 60_000;
  const depois = agora + 60_000;
  it("dentro do prazo, a equipa sem factor continua", () => {
    expect(mfaPending([], token({ aal: "aal1" }), { staff: true, enforceAfter: depois, now: agora })).toBe(false);
  });
  it("passado o prazo, a equipa sem factor fica como cliente", () => {
    expect(mfaPending([], token({ aal: "aal1" }), { staff: true, enforceAfter: antes, now: agora })).toBe(true);
    expect(mfaPending([{ status: "unverified" }], token({ aal: "aal1" }), { staff: true, enforceAfter: antes, now: agora })).toBe(true);
  });
  it("clientes nunca são obrigados", () => {
    expect(mfaPending([], token({ aal: "aal1" }), { staff: false, enforceAfter: antes, now: agora })).toBe(false);
  });
  it("sem prazo (migração por aplicar), nada muda", () => {
    expect(mfaPending([], token({ aal: "aal1" }), { staff: true, enforceAfter: null, now: agora })).toBe(false);
  });
  it("com factor, a regra de sempre: só aal2 passa", () => {
    expect(mfaPending([{ status: "verified" }], token({ aal: "aal2" }), { staff: true, enforceAfter: antes, now: agora })).toBe(false);
    expect(mfaPending([{ status: "verified" }], token({ aal: "aal1" }), { staff: true, enforceAfter: depois, now: agora })).toBe(true);
  });
});

describe("deadlineFrom", () => {
  it("lê a data da base de dados", () => {
    expect(deadlineFrom("2026-11-27T10:00:00+00:00")).toBe(Date.parse("2026-11-27T10:00:00Z"));
  });
  it("infinity e vazio = sem prazo; -infinity = já", () => {
    expect(deadlineFrom("infinity")).toBeNull();
    expect(deadlineFrom(null)).toBeNull();
    expect(deadlineFrom("")).toBeNull();
    expect(deadlineFrom("lixo")).toBeNull();
    expect(deadlineFrom("-infinity")).toBe(0);
  });
});

describe("prazoDaConta — os dois passos só dos administradores (20261130111000)", () => {
  const admin = Date.parse("2026-12-14T03:00:00Z");
  const equipa = Date.parse("2026-12-01T08:00:00Z");
  it("lê os dois prazos da base, com infinity = sem prazo", () => {
    expect(prazosDe({ equipa: "infinity", admin: "2026-12-14T03:00:00+00:00" })).toEqual({ equipa: null, admin });
    expect(prazosDe(null)).toEqual({ equipa: null, admin: null });
    expect(prazosDe({ equipa: "-infinity", admin: "-infinity" })).toEqual({ equipa: 0, admin: 0 });
  });
  it("com a equipa em opcional, só o administrador tem prazo", () => {
    expect(prazoDaConta("admin", { equipa: null, admin })).toBe(admin);
    expect(prazoDaConta("manager", { equipa: null, admin })).toBeNull();
  });
  it("com as duas ligadas, o administrador fica com o prazo que vier primeiro", () => {
    expect(prazoDaConta("admin", { equipa, admin })).toBe(equipa);
    expect(prazoDaConta("manager", { equipa, admin })).toBe(equipa);
  });
  it("sem nenhuma obrigação, ninguém tem prazo", () => {
    expect(prazoDaConta("admin", { equipa: null, admin: null })).toBeNull();
  });
  it("passado o prazo do administrador, a sessão dele sem código vale como cliente", () => {
    const depois = admin + 60_000;
    expect(mfaPending([], token({ aal: "aal1" }), { staff: true, enforceAfter: prazoDaConta("admin", { equipa: null, admin }), now: depois })).toBe(true);
    expect(mfaPending([], token({ aal: "aal1" }), { staff: true, enforceAfter: prazoDaConta("manager", { equipa: null, admin }), now: depois })).toBe(false);
  });
});
