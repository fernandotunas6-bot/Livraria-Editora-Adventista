// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Ponte com a Meta (WhatsApp, Messenger e comentários da Página): ler o que o webhook traz e escrever as respostas.
// Só funções puras; os pedidos e a base de dados estão em index.ts. Ver docs/REDES-SOCIAIS.md.

import type { EngineReply } from "./chatEngine.ts";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

export type MensagemMeta = { tipo: "mensagem"; canal: "whatsapp" | "messenger"; para: string; contacto: string; nome: string; id: string; texto: string; so_texto: boolean };
export type ComentarioMeta = { tipo: "comentario"; pagina: string; verbo: "add" | "edited" | "remove"; id: string; publicacao: string; autorId: string; autor: string; texto: string };
export type EventoMeta = MensagemMeta | ComentarioMeta;

const algarismos = (v: unknown) => (/^[0-9]{5,30}$/.test(String(v ?? "")) ? String(v) : "");
const identificador = (v: unknown) => (/^[0-9_]{3,120}$/.test(String(v ?? "")) ? String(v) : "");
const texto = (v: unknown, max = 4000) => String(v ?? "").replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "").trim().slice(0, max);

const SEM_TEXTO: Record<string, string> = {
  image: "[Fotografia]", audio: "[Mensagem de voz]", voice: "[Mensagem de voz]", video: "[Vídeo]", document: "[Documento]", sticker: "[Autocolante]",
  location: "[Localização]", contacts: "[Contacto]", file: "[Documento]",
};

/** Assinatura do pedido (cabeçalho `X-Hub-Signature-256: sha256=…`), em tempo constante. */
export async function assinaturaMetaValida(corpo: string, cabecalho: string | null, segredo: string): Promise<boolean> {
  const dada = /^sha256=([0-9a-f]{64})$/i.exec(String(cabecalho || "").trim())?.[1]?.toLowerCase();
  if (!dada || !segredo) return false;
  const chave = await crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const certa = [...new Uint8Array(await crypto.subtle.sign("HMAC", chave, new TextEncoder().encode(corpo)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  let dif = 0;
  for (let i = 0; i < 64; i++) dif |= certa.charCodeAt(i) ^ dada.charCodeAt(i);
  return dif === 0;
}

function lerWhatsApp(valor: Row): EventoMeta[] {
  const para = algarismos(valor?.metadata?.phone_number_id);
  const nomes = new Map<string, string>((Array.isArray(valor?.contacts) ? valor.contacts : []).map((c: Row) => [String(c?.wa_id || ""), texto(c?.profile?.name, 120)]));
  return (Array.isArray(valor?.messages) ? valor.messages : []).flatMap((m: Row): EventoMeta[] => {
    const contacto = algarismos(m?.from);
    const id = texto(m?.id, 300);
    // reacções, mudanças de número e avisos do sistema não são conversa
    if (!contacto || !id || !para || ["reaction", "system", "unsupported"].includes(m.type)) return [];
    const escrito = texto(m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title);
    const legenda = texto(m.image?.caption ?? m.video?.caption ?? m.document?.caption, 3900);
    const marca = SEM_TEXTO[String(m.type)] || "";
    const corpo = escrito || [marca, legenda].filter(Boolean).join(" ");
    if (!corpo) return [];
    return [{ tipo: "mensagem", canal: "whatsapp", para, contacto, nome: nomes.get(String(m.from)) || "", id, texto: corpo, so_texto: !!escrito || !!legenda }];
  });
}

function lerMessenger(entrada: Row): EventoMeta[] {
  return (Array.isArray(entrada?.messaging) ? entrada.messaging : []).flatMap((m: Row): EventoMeta[] => {
    const contacto = algarismos(m?.sender?.id);
    const para = algarismos(m?.recipient?.id);
    const id = texto(m?.message?.mid ?? m?.postback?.mid, 300);
    // `is_echo`: o que a própria Página mandou
    if (!contacto || !para || !id || m?.message?.is_echo) return [];
    const escrito = texto(m.message?.text ?? m.postback?.title);
    const marca = SEM_TEXTO[String(m.message?.attachments?.[0]?.type || "")] || "";
    if (!escrito && !marca) return [];
    return [{ tipo: "mensagem", canal: "messenger", para, contacto, nome: "", id, texto: escrito || marca, so_texto: !!escrito }];
  });
}

function lerPagina(entrada: Row): EventoMeta[] {
  const pagina = algarismos(entrada?.id);
  return (Array.isArray(entrada?.changes) ? entrada.changes : []).flatMap((c: Row): EventoMeta[] => {
    const v = c?.value as Row;
    if (c?.field !== "feed" || v?.item !== "comment" || !["add", "edited", "remove"].includes(v.verb)) return [];
    const id = identificador(v.comment_id);
    const publicacao = identificador(v.post_id);
    // o que a própria livraria comenta não volta para trás
    if (!pagina || !id || !publicacao || String(v.from?.id || "") === pagina) return [];
    return [{ tipo: "comentario", pagina, verbo: v.verb, id, publicacao, autorId: algarismos(v.from?.id), autor: texto(v.from?.name, 120), texto: texto(v.message) }];
  });
}

/** Os acontecimentos de um pedido do webhook. O que não se conhece fica de fora. */
export function lerWebhook(corpo: Row): EventoMeta[] {
  const entradas = Array.isArray(corpo?.entry) ? corpo.entry.slice(0, 50) : [];
  if (corpo?.object === "whatsapp_business_account") {
    return entradas.flatMap((e: Row) => (Array.isArray(e?.changes) ? e.changes : []).flatMap((c: Row) => (c?.field === "messages" ? lerWhatsApp(c.value) : [])));
  }
  if (corpo?.object === "page") return entradas.flatMap((e: Row) => [...lerMessenger(e), ...lerPagina(e)]);
  return [];
}

/** «SAIR», «PARAR», «STOP»: a pessoa não quer mais avisos por aqui. */
export const pedeParaSair = (t: string) => /^\s*(sair|parar|cancelar avisos|stop|unsubscribe)\s*[.!]?\s*$/i.test(t);

/** O livro de que uma publicação fala: a ligação `/product/<id>` no texto ou no anexo. */
export function livroDaPublicacao(post: Row | null): string {
  const partes = [post?.message, post?.link, ...(Array.isArray(post?.attachments?.data) ? post!.attachments.data : []).flatMap((a: Row) => [a?.unshimmed_url, a?.url])];
  for (const p of partes) {
    const achado = /\/product\/([a-z0-9]{10,40})\b/i.exec(decodeURIComponentSeguro(String(p || "")));
    if (achado) return achado[1];
  }
  return "";
}
function decodeURIComponentSeguro(v: string) {
  try { return decodeURIComponent(v); } catch { return v; }
}

/** A resposta do assistente em texto corrido: os livros e as ligações vão por extenso, porque ali não há botões. */
export function respostaEmTexto(r: Pick<EngineReply, "reply" | "links" | "suggestions">, livros: { title: string; price: string; path: string }[], site: string): string {
  const base = site.replace(/\/+$/, "");
  const linhas = [r.reply.trim()];
  if (livros.length) linhas.push(livros.slice(0, 5).map((l) => `• ${l.title}${l.price ? `, ${l.price}` : ""}\n${base}${l.path}`).join("\n"));
  const ligacoes = (r.links || []).filter((l) => /^\/(?!\/)/.test(l.path)).slice(0, 3);
  if (ligacoes.length) linhas.push(ligacoes.map((l) => `${l.label}: ${base}${l.path}`).join("\n"));
  if (r.suggestions?.length) linhas.push(`Pode perguntar: ${r.suggestions.slice(0, 3).join(" · ")}`);
  return linhas.filter(Boolean).join("\n\n").slice(0, 3900);
}

/** Ainda se pode responder à vontade? A Meta deixa até 24 horas depois da última mensagem da pessoa. */
export const dentroDoPrazo = (ultimaCliente: string, agora = Date.now()) => agora - new Date(ultimaCliente).getTime() < 24 * 3600_000;

/** O que a Meta disse, em português, para quem está no painel. */
export function erroDaMeta(status: number, corpo: unknown): string {
  const e = (corpo as Row)?.error || {};
  const codigo = Number(e.code) || 0;
  if (status === 0) return "Sem resposta da Meta. Tente outra vez daqui a pouco.";
  if (codigo === 190 || status === 401) return "O código de acesso acabou ou foi mudado. Ponha um novo em Integrações.";
  if (codigo === 10 || (codigo >= 200 && codigo <= 299)) return "Falta uma permissão da Meta para fazer isto. Veja docs/REDES-SOCIAIS.md, «Permissões».";
  if (codigo === 131047 || codigo === 2018278) return "Passaram mais de 24 horas desde a última mensagem da pessoa: a Meta já não deixa responder por aqui.";
  if (codigo === 4 || codigo === 17 || codigo === 32 || codigo === 613 || status === 429) return "Demasiados pedidos à Meta. Espere uns minutos.";
  return `A Meta recusou (${status || "?"}${codigo ? `, código ${codigo}` : ""}).`;
}
