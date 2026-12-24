// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { createHmac } from "node:crypto";
import { expect, it } from "vitest";
import { assinaturaMetaValida, dentroDoPrazo, erroDaMeta, lerWebhook, livroDaPublicacao, pedeParaSair, respostaEmTexto } from "./meta.ts";

it("a assinatura da Meta", async () => {
  const corpo = '{"object":"page"}';
  const certa = `sha256=${createHmac("sha256", "segredo").update(corpo).digest("hex")}`;
  expect(await assinaturaMetaValida(corpo, certa, "segredo")).toBe(true);
  expect(await assinaturaMetaValida(`${corpo} `, certa, "segredo")).toBe(false);
  expect(await assinaturaMetaValida(corpo, certa, "outro")).toBe(false);
  expect(await assinaturaMetaValida(corpo, null, "segredo")).toBe(false);
  expect(await assinaturaMetaValida(corpo, certa, "")).toBe(false);
});

const wa = (messages: unknown[]) => ({
  object: "whatsapp_business_account",
  entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "1234567" }, contacts: [{ wa_id: "244923111222", profile: { name: "Maria" } }], messages } }] }],
});

it("mensagens do WhatsApp: texto, botão e fotografia; reacções e recibos de entrega ficam de fora", () => {
  const e = lerWebhook(wa([
    { from: "244923111222", id: "wamid.1", type: "text", text: { body: " Têm «O Desejado»? " } },
    { from: "244923111222", id: "wamid.2", type: "interactive", interactive: { button_reply: { title: "Sim" } } },
    { from: "244923111222", id: "wamid.3", type: "image", image: { caption: "este livro" } },
    { from: "244923111222", id: "wamid.4", type: "audio", audio: {} },
    { from: "244923111222", id: "wamid.5", type: "reaction", reaction: { emoji: "👍" } },
    { from: "../../x", id: "wamid.6", type: "text", text: { body: "x" } },
  ]));
  expect(e.map((m) => m.tipo === "mensagem" && [m.texto, m.so_texto, m.nome])).toEqual([
    ["Têm «O Desejado»?", true, "Maria"], ["Sim", true, "Maria"], ["[Fotografia] este livro", true, "Maria"], ["[Mensagem de voz]", false, "Maria"],
  ]);
  expect(lerWebhook({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "1234567" }, statuses: [{ id: "wamid.1", status: "read" }] } }] }] })).toEqual([]);
});

it("Messenger e comentários da Página, sem o que a própria livraria escreve", () => {
  const e = lerWebhook({
    object: "page",
    entry: [
      { id: "555555", messaging: [
        { sender: { id: "777777" }, recipient: { id: "555555" }, message: { mid: "m_1", text: "Olá" } },
        { sender: { id: "555555" }, recipient: { id: "777777" }, message: { mid: "m_2", text: "eco", is_echo: true } },
        { sender: { id: "777777" }, recipient: { id: "555555" }, delivery: { mids: ["m_1"] } },
      ] },
      { id: "555555", changes: [
        { field: "feed", value: { item: "comment", verb: "add", comment_id: "9_1", post_id: "555555_9", from: { id: "888888", name: "Ana Silva" }, message: "Quanto custa?" } },
        { field: "feed", value: { item: "comment", verb: "add", comment_id: "9_2", post_id: "555555_9", from: { id: "555555", name: "Livraria" }, message: "3 000 Kz" } },
        { field: "feed", value: { item: "reaction", verb: "add", post_id: "555555_9" } },
      ] },
    ],
  });
  expect(e).toHaveLength(2);
  expect(e[0]).toMatchObject({ canal: "messenger", contacto: "777777", para: "555555", texto: "Olá" });
  expect(e[1]).toMatchObject({ tipo: "comentario", verbo: "add", id: "9_1", publicacao: "555555_9", autor: "Ana Silva" });
  for (const lixo of [null, {}, { object: "page", entry: "x" }, { object: "outra", entry: [{}] }]) expect(lerWebhook(lixo as never)).toEqual([]);
});

it("de que livro fala uma publicação", () => {
  expect(livroDaPublicacao({ message: "Já chegou: https://exemplo.ao/product/abc123def456ghi" })).toBe("abc123def456ghi");
  expect(livroDaPublicacao({ message: "Bom sábado", attachments: { data: [{ url: "https://l.facebook.com/l.php?u=https%3A%2F%2Fexemplo.ao%2Fproduct%2Fabc123def456ghi%3Fx%3D1" }] } })).toBe("abc123def456ghi");
  expect(livroDaPublicacao({ message: "Bom sábado %E0%A4%A" })).toBe("");
  expect(livroDaPublicacao(null)).toBe("");
});

it("sair, e só isso", () => {
  for (const s of ["SAIR", " parar. ", "stop"]) expect(pedeParaSair(s)).toBe(true);
  for (const s of ["quero sair de casa para ir à loja", "não vou parar de ler"]) expect(pedeParaSair(s)).toBe(false);
});

it("a resposta em texto leva os livros e as ligações por extenso, e só do site", () => {
  const t = respostaEmTexto({ reply: "Temos estes.", links: [{ label: "Loja", path: "/shop" }, { label: "Mau", path: "https://mau.example" }], suggestions: ["Entrega"] },
    [{ title: "O Desejado", price: "5.000,00 Kz", path: "/product/abc" }], "https://exemplo.ao/");
  expect(t).toBe("Temos estes.\n\n• O Desejado, 5.000,00 Kz\nhttps://exemplo.ao/product/abc\n\nLoja: https://exemplo.ao/shop\n\nPode perguntar: Entrega");
});

it("o prazo de 24 horas e os erros em português", () => {
  const agora = Date.parse("2026-12-24T12:00:00Z");
  expect(dentroDoPrazo("2026-12-23T12:30:00Z", agora)).toBe(true);
  expect(dentroDoPrazo("2026-12-23T11:30:00Z", agora)).toBe(false);
  expect(erroDaMeta(400, { error: { code: 190 } })).toMatch(/código de acesso/);
  expect(erroDaMeta(403, { error: { code: 200 } })).toMatch(/permissão/);
  expect(erroDaMeta(400, { error: { code: 131047 } })).toMatch(/24 horas/);
  expect(erroDaMeta(0, null)).toMatch(/Sem resposta/);
  expect(erroDaMeta(500, "x")).toBe("A Meta recusou (500).");
});
