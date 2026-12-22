// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O livro de oferta por email (migração 20261222170000): a carta e o que o painel pode gravar. Sem nada de Deno, para os
// testes a correrem. Quem recebe e em que ordem decide-o a base de dados (`book_gift_start`, `book_gift_claim`).

import type { Brand, SuggestedBook } from "./emails.ts";
import type { Letter } from "./emailTemplates.ts";

export type Gift = { subject: string; message: string };
export type GiftBook = { title: string; author?: string; slug: string; cover?: string };

/** Quantos emails saem de cada vez que o agendador chama. Cada um demora perto de um segundo no fornecedor. */
export const GIFT_BATCH = 25;

/** As capas da loja podem vir só com o caminho; num email têm de levar o endereço todo. */
const absolute = (site: string, cover = "") => (/^\/(?!\/)/.test(cover) ? `${site}${cover}` : cover);

const firstName = (name: string) => String(name || "").trim().split(/\s+/)[0].slice(0, 40);

export function bookGiftLetter(brand: Brand, name: string, gift: Gift, book: GiftBook, unsubscribeUrl = "", others: GiftBook[] = []): Letter {
  const site = String(brand.siteUrl || "").replace(/\/+$/, "");
  const slug = encodeURIComponent(book.slug);
  // «Cliente» é o nome que a loja põe a quem não o deixou
  const nome = /^cliente$/i.test(firstName(name)) ? "" : firstName(name);
  return {
    subject: gift.subject,
    doc: {
      preheader: `«${book.title}», para ler no site ou descarregar. É oferta.`,
      cover: { title: book.title, author: book.author || "", url: site ? `${site}/ler/${slug}` : "" },
      title: nome ? `Um livro para si, ${nome}` : "Um livro para si",
      lead: String(gift.message || "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean),
      cta: site ? { label: "Ler agora no site", url: `${site}/ler/${slug}` } : undefined,
      secondaryCta: site ? { label: "Descarregar em PDF", url: `${site}/biblioteca/${slug}` } : undefined,
      // é um presente: em vez das sugestões de compra das outras campanhas (decorateLetter), mais livros grátis
      suggestions: {
        title: "Mais livros grátis em PDF", subtitle: "Para ler no site ou descarregar da Biblioteca.",
        books: site ? others.map((o): SuggestedBook => ({ title: o.title, author: o.author, imageUrl: absolute(site, o.cover), url: `${site}/biblioteca/${encodeURIComponent(o.slug)}` })) : [],
        moreUrl: site ? `${site}/biblioteca` : undefined, moreLabel: "Ver toda a Biblioteca",
      },
      reason: "Recebe esta mensagem porque comprou, tem conta ou pediu as novidades desta livraria.",
      ...(unsubscribeUrl ? { unsubscribeUrl } : {}),
    },
  };
}

const clip = (v: unknown, n: number) => String(v ?? "").replace(/\r\n?/g, "\n").trim().slice(0, n);

export type GiftRecord = Gift & { download_id: string; per_day: number; audience: "clientes" | "todos" };

/** O que o painel grava numa oferta, ou o que falta (em `erro`). */
export function cleanGift(body: Record<string, unknown> | null | undefined): { gift?: GiftRecord; erro?: string } {
  const download_id = String(body?.download_id || "");
  if (!/^[A-Za-z0-9]{6,40}$/.test(download_id)) return { erro: "Escolha o livro." };
  const subject = clip(body?.subject, 150).replace(/\s+/g, " ");
  if (subject.length < 3) return { erro: "Escreva o assunto do email." };
  const message = clip(body?.message, 3000);
  if (message.length < 10) return { erro: "Escreva a mensagem." };
  const per_day = Math.round(Number(body?.per_day) || 250);
  if (per_day < 1 || per_day > 20000) return { erro: "O limite por dia vai de 1 a 20000." };
  return { gift: { download_id, subject, message, per_day, audience: body?.audience === "todos" ? "todos" : "clientes" } };
}
