// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from "vitest";
import {
  cleanPaymentReference, isPaidUpfront, isPngSignature, linkDePagamentoValido, pagamentoProprio, paymentAllowedForShipping,
  saleChannelFrom, settingNumber, shippingPhrase, successPath, unconfirmedOrdersToCancel, unpaidOrdersToCancel,
} from "./checkoutRules.ts";

describe("settingNumber", () => {
  it("aceita 0 (portes grátis) em vez de cair no valor por omissão", () => {
    expect(settingNumber(0, 1500)).toBe(0);
    expect(settingNumber("0", 1500)).toBe(0);
  });
  it("usa o valor por omissão quando vazio ou inválido", () => {
    expect(settingNumber(null, 1500)).toBe(1500);
    expect(settingNumber(undefined, 1500)).toBe(1500);
    expect(settingNumber("", 1500)).toBe(1500);
    expect(settingNumber("abc", 1500)).toBe(1500);
    expect(settingNumber(-10, 1500)).toBe(1500);
  });
  it("mantém valores configurados", () => {
    expect(settingNumber(2500, 1500)).toBe(2500);
    expect(settingNumber("30000", 20000)).toBe(30000);
  });
});

describe("saleChannelFrom", () => {
  it("só aceita os canais conhecidos", () => {
    expect(saleChannelFrom("whatsapp")).toBe("whatsapp");
    expect(saleChannelFrom("web_purchase")).toBe("web_purchase");
    expect(saleChannelFrom("loja_huambo")).toBe("web_purchase");
    expect(saleChannelFrom(undefined)).toBe("web_purchase");
  });
});

describe("paymentAllowedForShipping", () => {
  it("sem lista serve para todos os envios", () => {
    expect(paymentAllowedForShipping({ shipping_methods: null }, "delivery")).toBe(true);
    expect(paymentAllowedForShipping({}, "express")).toBe(true);
    expect(paymentAllowedForShipping({ shipping_methods: [] }, "pickup")).toBe(true);
    expect(paymentAllowedForShipping(null, "pickup")).toBe(true);
  });
  it("com lista, só os envios indicados", () => {
    const balcao = { shipping_methods: ["pickup"] };
    expect(paymentAllowedForShipping(balcao, "pickup")).toBe(true);
    expect(paymentAllowedForShipping(balcao, "delivery")).toBe(false);
    expect(paymentAllowedForShipping(balcao, "express")).toBe(false);
    expect(paymentAllowedForShipping(balcao, "digital")).toBe(false);
  });
  it("edição digital sem lista: só o que se paga antes ou pelo gateway", () => {
    expect(paymentAllowedForShipping({ type: "transfer" }, "digital")).toBe(true);
    expect(paymentAllowedForShipping({ type: "p2p", shipping_methods: [] }, "digital")).toBe(true);
    expect(paymentAllowedForShipping({ type: "offline", gateway_provider: "proxypay" }, "digital")).toBe(true);
    // "Pagamento na entrega" não tem entrega; o livro só abre com o pagamento confirmado.
    expect(paymentAllowedForShipping({ type: "offline" }, "digital")).toBe(false);
    expect(paymentAllowedForShipping({ type: "offline", gateway_provider: "  " }, "digital")).toBe(false);
    expect(paymentAllowedForShipping(null, "digital")).toBe(false);
  });
  it("edição digital com 'digital' marcado: o método escolhido pela loja, mesmo no balcão", () => {
    expect(paymentAllowedForShipping({ type: "offline", shipping_methods: ["pickup", "digital"] }, "digital")).toBe(true);
    expect(paymentAllowedForShipping({ type: "transfer", shipping_methods: ["delivery"] }, "digital")).toBe(false);
  });
});

describe("shippingPhrase", () => {
  it("diz o envio como o cliente o lê", () => {
    expect(shippingPhrase("pickup")).toBe("levantamento na loja");
    expect(shippingPhrase("digital")).toBe("a edição digital");
    expect(shippingPhrase("express")).toBe("entrega expressa");
    expect(shippingPhrase("delivery")).toBe("entrega ao domicílio");
  });
});

describe("isPaidUpfront", () => {
  it("transferência e P2P são pagos antes do envio", () => {
    expect(isPaidUpfront("transfer")).toBe(true);
    expect(isPaidUpfront("p2p")).toBe(true);
    expect(isPaidUpfront("offline")).toBe(false);
    expect(isPaidUpfront(undefined)).toBe(false);
  });
});

describe("isPngSignature", () => {
  it("aceita PNG dentro do limite e recusa SVG, outros tipos e excessos", () => {
    const png = "data:image/png;base64,iVBORw0KGgo=";
    expect(isPngSignature(png, 1000)).toBe(true);
    expect(isPngSignature("data:image/svg+xml;base64,PHN2Zz4=", 1000)).toBe(false);
    expect(isPngSignature("data:text/html,<script>", 1000)).toBe(false);
    expect(isPngSignature(png + "A".repeat(2000), 1000)).toBe(false);
    expect(isPngSignature(42, 1000)).toBe(false);
  });
});

describe("cleanPaymentReference", () => {
  it("fica numa linha, sem espaços a mais, até 120 caracteres", () => {
    expect(cleanPaymentReference("  REF  123\n456 ")).toBe("REF 123 456");
    expect(cleanPaymentReference("x".repeat(200))).toHaveLength(120);
    expect(cleanPaymentReference(null)).toBe("");
  });
});

describe("unpaidOrdersToCancel", () => {
  const agora = Date.parse("2026-11-10T12:00:00Z");
  const dia = 24 * 3600_000;
  const base = {
    status: "pending", delivery_status: "received", payment_status: "pending", payment_reference: "",
    payment_method_code: "transferencia", created: new Date(agora - 4 * dia).toISOString(),
  };
  const upfront = new Set(["transferencia", "multicaixa"]);

  it("com 0 dias não cancela nada", () => {
    expect(unpaidOrdersToCancel([{ ...base, id: "a" }], upfront, 0, agora)).toEqual([]);
  });
  it("cancela a transferência por pagar mais velha que o prazo", () => {
    expect(unpaidOrdersToCancel([{ ...base, id: "a" }], upfront, 3, agora).map((o) => o.id)).toEqual(["a"]);
  });
  it("não cancela dentro do prazo, com referência, já paga, a pagar na entrega, preparada ou cancelada", () => {
    const fora = [
      { ...base, id: "novo", created: new Date(agora - 1 * dia).toISOString() },
      { ...base, id: "com-ref", payment_reference: "REF123" },
      { ...base, id: "a-confirmar", payment_status: "awaiting_confirmation" },
      { ...base, id: "paga", payment_status: "paid" },
      { ...base, id: "na-entrega", payment_method_code: "entrega" },
      { ...base, id: "preparada", delivery_status: "preparing" },
      { ...base, id: "cancelada", status: "cancelled" },
      { ...base, id: "sem-data", created: "" },
    ];
    expect(unpaidOrdersToCancel(fora, upfront, 3, agora)).toEqual([]);
  });
  it("pagamento rejeitado: conta o prazo desde a rejeição", () => {
    const rejeitada = { ...base, id: "rej", payment_status: "failed", updated: new Date(agora - 1 * dia).toISOString() };
    expect(unpaidOrdersToCancel([rejeitada], upfront, 3, agora)).toEqual([]);
    const antiga = { ...rejeitada, updated: new Date(agora - 4 * dia).toISOString() };
    expect(unpaidOrdersToCancel([antiga], upfront, 3, agora).map((o) => o.id)).toEqual(["rej"]);
  });
  it("com uma parte paga nunca cancela pelo relógio", () => {
    expect(unpaidOrdersToCancel([{ ...base, id: "parte", payment_status: "partially_paid", amount_paid: 500 }], upfront, 3, agora)).toEqual([]);
    expect(unpaidOrdersToCancel([{ ...base, id: "parte2", payment_status: "failed", amount_paid: 500 }], upfront, 3, agora)).toEqual([]);
  });
});

describe("unconfirmedOrdersToCancel", () => {
  const agora = Date.parse("2026-11-20T12:00:00Z");
  const dia = 24 * 3600_000;
  const base = {
    status: "pending", delivery_status: "received", payment_status: "pending", payment_method_code: "entrega",
    shipping_method: "delivery", acknowledged_at: null, created: new Date(agora - 8 * dia).toISOString(),
  };
  const upfront = new Set(["transferencia", "multicaixa"]);

  it("com 0 dias (o valor por omissão) não cancela nada", () => {
    expect(unconfirmedOrdersToCancel([{ ...base, id: "a" }], upfront, 0, agora)).toEqual([]);
  });
  it("cancela a encomenda na entrega que ninguém confirmou, passado o prazo", () => {
    expect(unconfirmedOrdersToCancel([{ ...base, id: "a" }, { ...base, id: "b", payment_method_code: "balcao", shipping_method: "pickup" }], upfront, 7, agora)
      .map((o) => o.id)).toEqual(["a", "b"]);
  });
  it("não toca nas vistas pela equipa, recentes, preparadas, pagas, digitais ou de transferência", () => {
    const fora = [
      { ...base, id: "vista", acknowledged_at: new Date(agora - 7 * dia).toISOString() },
      { ...base, id: "recente", created: new Date(agora - 2 * dia).toISOString() },
      { ...base, id: "confirmada", status: "confirmed" },
      { ...base, id: "preparada", delivery_status: "preparing" },
      { ...base, id: "parte-paga", payment_status: "partially_paid", amount_paid: 1000 },
      { ...base, id: "digital", shipping_method: "digital" },
      { ...base, id: "transferencia", payment_method_code: "transferencia" },
      { ...base, id: "cancelada", status: "cancelled" },
      { ...base, id: "sem-data", created: "" },
    ];
    expect(unconfirmedOrdersToCancel(fora, upfront, 7, agora)).toEqual([]);
  });
});

describe("successPath", () => {
  it("fica só com o caminho e a busca, nunca com o domínio", () => {
    expect(successPath("https://livrariaadventista.com/success")).toBe("/success");
    expect(successPath("https://evil.com/success?x=1")).toBe("/success?x=1");
    expect(successPath("/success?order=ENC-1")).toBe("/success?order=ENC-1");
  });

  // O caso que passava: um `pathname` com `//` no início é um URL relativo ao protocolo, que o
  // browser abre noutro domínio. É o mesmo que o `safeInternalPath` do site recusa.
  it("colapsa as barras do início, para não sair do site", () => {
    expect(successPath("https://x.ao//evil.com")).toBe("/evil.com");
    expect(successPath("https://x.ao///evil.com/a")).toBe("/evil.com/a");
    expect(successPath("//evil.com/x")).toBe("/x");
    expect(successPath("/\\evil.com")).toBe("/");
    for (const v of ["https://x.ao//evil.com", "//evil.com", "/\\evil.com", "https://a.b//c//d"]) {
      expect(successPath(v).startsWith("//")).toBe(false);
    }
  });

  it("vazio, inválido ou de outro tipo dá /success", () => {
    expect(successPath("")).toBe("/success");
    expect(successPath("   ")).toBe("/success");
    expect(successPath(42)).toBe("/success");
    expect(successPath({ href: "https://evil.com" })).toBe("/success");
  });

  it("corta caminhos compridos", () => {
    expect(successPath("/" + "a".repeat(500)).length).toBe(200);
  });
});

describe("pagamentoProprio (o livro com o seu link de Multicaixa Express)", () => {
  const LINK = "https://pagamento.exemplo.ao/c/hinario";
  const hinario = { id: "hin", title: "Hinário Umbundu", pagamento_link: LINK };
  const desejado = { id: "des", title: "O Desejado", pagamento_link: "" };

  it("sem nenhum livro com link, paga-se como sempre", () => {
    expect(pagamentoProprio(["des"], [desejado])).toBeNull();
    expect(pagamentoProprio(["des"], [{ id: "des" }])).toBeNull();
  });

  it("só o livro com link (uma ou várias linhas dele): esse link", () => {
    expect(pagamentoProprio(["hin"], [hinario])).toEqual({ link: LINK, titulos: ["Hinário Umbundu"] });
    expect(pagamentoProprio(["hin", "hin"], [hinario])).toEqual({ link: LINK, titulos: ["Hinário Umbundu"] });
  });

  it("misturado com outros livros, ou com outro link, paga-se à parte", () => {
    const misto = pagamentoProprio(["hin", "des"], [hinario, desejado]);
    expect(misto).toEqual({ erro: "Hinário Umbundu paga-se à parte, pelo Multicaixa Express: faça uma encomenda só com ele." });
    const outro = { id: "out", title: "Outro hinário", pagamento_link: "https://pagamento.exemplo.ao/c/outro" };
    expect(pagamentoProprio(["hin", "out"], [hinario, outro])).toHaveProperty("erro");
  });

  it("um link que não é https não conta", () => {
    expect(pagamentoProprio(["hin"], [{ ...hinario, pagamento_link: "http://pagamento.exemplo.ao/c/1" }])).toBeNull();
    expect(linkDePagamentoValido("https://a.ao/x y")).toBe(false);
    expect(linkDePagamentoValido(LINK)).toBe(true);
  });
});
