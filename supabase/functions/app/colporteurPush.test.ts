import { describe, expect, it } from "vitest";
import { avisoDoColportor } from "./colporteurPush.ts";

describe("avisos aos colportores no telemóvel", () => {
  it("a oferta e o lembrete vão pelo canal das entregas, com a etiqueta da encomenda", () => {
    expect(avisoDoColportor({ title: "Entrega para si — ENC-0042", href: "/colportor?tab=entregas&encomenda=abc123" }))
      .toEqual({ channel: "entregas", tag: "entrega-abc123" });
    expect(avisoDoColportor({ title: "Faltam 25 min para aceitar — ENC-0042", href: "/colportor?tab=entregas&encomenda=abc123" }))
      .toEqual({ channel: "entregas", tag: "entrega-abc123" });
  });

  it("os outros avisos da encomenda vão pelo canal de sempre, com a mesma etiqueta (tiram a oferta)", () => {
    expect(avisoDoColportor({ title: "Oferta passada a outro — ENC-0042", href: "/colportor?tab=entregas&encomenda=abc123" }))
      .toEqual({ tag: "entrega-abc123" });
    expect(avisoDoColportor({ title: "Entrega confirmada — ENC-0042", href: "/colportor?encomenda=abc123&tab=entregas" }))
      .toEqual({ tag: "entrega-abc123" });
  });

  it("sem encomenda na ligação, nem etiqueta; uma ligação estranha não entra na etiqueta", () => {
    expect(avisoDoColportor({ title: "Relatório aprovado", href: "/colportor?tab=relatorios" })).toEqual({});
    expect(avisoDoColportor({ title: "Entrega para si — X", href: "/colportor?encomenda=%3Cscript%3E" })).toEqual({ channel: "entregas" });
    expect(avisoDoColportor({})).toEqual({});
  });
});
