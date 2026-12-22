// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from "vitest";
import { brevoProblem, mailHealth, readBrevoAccount, readBrevoDomain, readDnsJson, sendingDomain } from "./brevoSetup.ts";

describe("o domínio de onde a loja envia", () => {
  it("é o do remetente; com correio pessoal, o do site", () => {
    expect(sendingDomain("loja@livrariaadventista.ao", "https://x.ao")).toBe("livrariaadventista.ao");
    expect(sendingDomain("alguem@gmail.com", "https://www.livrariaadventista.ao/")).toBe("livrariaadventista.ao");
    expect(sendingDomain("", "https://livraria-adventista.pages.dev")).toBe("");
    expect(sendingDomain("", "")).toBe("");
  });
});

describe("as respostas da Brevo", () => {
  it("o bloqueio por IP não se confunde com uma chave errada", () => {
    expect(brevoProblem(401, { code: "unauthorized", message: "We have detected you are using an unrecognised IP address 1.2.3.4." })).toContain("Deactivate blocking");
    expect(brevoProblem(401, { code: "unauthorized", message: "Key not found" })).toContain("não reconhece esta chave");
    expect(brevoProblem(0, null)).toContain("Tente outra vez");
    expect(brevoProblem(400, { message: "Domain already exists" })).toContain("Domain already exists");
  });

  it("a conta: de quem é e quantos emails dá", () => {
    expect(readBrevoAccount({ email: "loja@x.ao", companyName: "Livraria", plan: [{ type: "free", creditsType: "sendLimit", credits: 300 }] }))
      .toEqual({ email: "loja@x.ao", name: "Livraria", free: true, credits: 300 });
    expect(readBrevoAccount(null)).toEqual({ email: "", name: "", free: false, credits: null });
  });

  it("os registos DNS, por ordem, com o que falta", () => {
    const d = readBrevoDomain({
      domain: "x.ao", verified: false, authenticated: false,
      dns_records: {
        dmarc_record: { type: "TXT", host_name: "_dmarc", value: "v=DMARC1; p=none", status: false },
        dkim_record: { type: "TXT", host_name: "mail._domainkey", value: "k=rsa;p=MIG", status: false },
        brevo_code: { type: "TXT", host_name: "@", value: "brevo-code:abc", status: true },
      },
    });
    expect(d.records.map((r) => [r.id, r.name, r.ok])).toEqual([["brevo_code", "@", true], ["dkim_record", "mail._domainkey", false], ["dmarc_record", "_dmarc", false]]);
    expect(readBrevoDomain(null)).toEqual({ verified: false, authenticated: false, records: [] });
  });
});

describe("o correio do domínio pelo DNS", () => {
  it("lê os TXT em bocados e só o tipo pedido", () => {
    const body = { Answer: [{ type: 16, data: "\"v=spf1 \" \"~all\"" }, { type: 5, data: "x." }, { type: 15, data: "10 route1.mx.cloudflare.net." }] };
    expect(readDnsJson(body, 16)).toEqual(["v=spf1 ~all"]);
    expect(readDnsJson(body, 15)).toEqual(["10 route1.mx.cloudflare.net."]);
    expect(readDnsJson(null, 16)).toEqual([]);
  });

  it("sem MX, ninguém recebe as respostas; dois SPF anulam-se", () => {
    expect(mailHealth({ mx: [], txt: [], dmarc: [] })).toEqual({ receives: false, by: "", warnings: [] });
    const h = mailHealth({ mx: ["10 route1.mx.cloudflare.net."], txt: ["v=spf1 a ~all", "v=spf1 b ~all", "outro"], dmarc: ["v=DMARC1; p=none"] });
    expect(h).toMatchObject({ receives: true, by: "Cloudflare" });
    expect(h.warnings).toHaveLength(1);
    expect(mailHealth({ mx: ["1 ASPMX.L.GOOGLE.COM."], txt: [], dmarc: [] }).by).toBe("Google");
  });
});
