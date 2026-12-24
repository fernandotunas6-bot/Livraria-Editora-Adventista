// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { expect, it } from "vitest";
import { canaisDaCasa, caminhoDaCasa, casaLetter, linhaDoVale } from "./casa.ts";

const relacao = { ligado: true, tipo: "relacao", email: true, sms: true, whatsapp: true };
const pedido = { ...relacao, tipo: "pedido" };
const nenhum = { push: false, email: false, sms: false, whatsapp: false };

it("SMS e WhatsApp só para quem os escolheu; o email, salvo se o desligou", () => {
  expect(canaisDaCasa(relacao, null)).toEqual({ push: true, email: true, sms: false, whatsapp: false });
  expect(canaisDaCasa(relacao, { relacao: true, email: false, sms: true, whatsapp: true })).toEqual({ push: true, email: false, sms: true, whatsapp: true });
  expect(canaisDaCasa({ ...pedido, sms: false, whatsapp: false }, { sms: true, whatsapp: true })).toEqual({ push: true, email: true, sms: false, whatsapp: false });
});

it("quem não quer mensagens de relação, ou está como «não contactar», não as recebe; as que pediu, sim", () => {
  expect(canaisDaCasa(relacao, { relacao: false })).toEqual(nenhum);
  expect(canaisDaCasa(relacao, null, { semContacto: true })).toEqual(nenhum);
  expect(canaisDaCasa(pedido, { relacao: false }, { semContacto: true }).email).toBe(true);
});

it("desligada, já lida ou com mais de dois dias: não sai", () => {
  expect(canaisDaCasa({ ...pedido, ligado: false }, null)).toEqual(nenhum);
  expect(canaisDaCasa(null, null)).toEqual(nenhum);
  expect(canaisDaCasa(pedido, null, { lida: true })).toEqual(nenhum);
  expect(canaisDaCasa(pedido, null, { idadeMs: 3 * 86400_000 })).toEqual(nenhum);
});

it("só caminhos do próprio site", () => {
  expect(caminhoDaCasa("/repor?livros=abc:2")).toBe("/repor?livros=abc:2");
  for (const mau of ["https://mau.example", "//mau.example", "/\\mau.example", "javascript:x", null]) expect(caminhoDaCasa(mau)).toBe("/profile?tab=casa");
});

it("o email diz porque chega, e as de relação levam o cancelamento", () => {
  const marca = { siteName: "Livraria", siteUrl: "https://exemplo.ao" } as never;
  const base = { momento: "carrinho", title: "O seu carrinho ficou guardado", body: "Olá, Ana. Um.\n\nDois.", url: "https://exemplo.ao/repor", preferencias: "https://exemplo.ao/profile?tab=casa", unsubscribeUrl: "https://exemplo.ao/unsubscribe?t=x" };
  const r = casaLetter(marca, { ...base, tipo: "relacao" });
  expect(r.doc.lead).toEqual(["Olá, Ana. Um.", "Dois."]);
  expect(r.doc.unsubscribeUrl).toBe(base.unsubscribeUrl);
  expect(r.doc.reason).toMatch(/Escolha o que quer receber/);
  const p = casaLetter(marca, { ...base, momento: "continua", tipo: "pedido" });
  expect(p.doc.unsubscribeUrl).toBeUndefined();
  expect(p.doc.reason).toMatch(/porque a pediu/);
  expect(p.doc.cta?.label).toBe("Abrir o carrinho pronto");
});

it("a linha do vale só quando houve vale", () => {
  const kz = (v: unknown) => `${v} Kz`;
  expect(linhaDoVale({ vale_valor: 1000 }, kz)).toBe("Vale da casa, já descontado: 1000 Kz");
  expect(linhaDoVale({ vale_valor: null }, kz)).toBe("");
});
