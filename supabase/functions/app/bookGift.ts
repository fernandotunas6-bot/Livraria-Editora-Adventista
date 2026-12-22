// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O livro de oferta por email (migração 20261222170000): a carta e o que o painel pode gravar. Sem nada de Deno, para os
// testes a correrem. Quem recebe e em que ordem decide-o a base de dados (`book_gift_start`, `book_gift_claim`).

import type { Brand } from "./emails.ts";
import type { Letter } from "./emailTemplates.ts";

export type Gift = { subject: string; message: string };
export type GiftBook = { title: string; author?: string; slug: string };

/** Quantos emails saem de cada vez que o agendador chama. Cada um demora perto de um segundo no fornecedor. */
export const GIFT_BATCH = 25;

/**
 * A saudação da época, com as datas do ambiente de Natal (packages/marca/natal.mjs; um teste compara as duas). Fora
 * dela, um livro é um livro.
 */
export function giftGreeting(now = new Date()): string {
  const d = new Date(now.getTime() + 3_600_000); // Luanda: UTC+1, sem hora de Verão
  const dia = d.getUTCDate();
  const mes = d.getUTCMonth() + 1;
  if (mes === 12) return dia <= 25 ? "Feliz Natal" : "Boas Festas";
  if (mes === 1 && dia <= 6) return `Feliz ${d.getUTCFullYear()}`;
  return "Um livro para si";
}

const firstName = (name: string) => String(name || "").trim().split(/\s+/)[0].slice(0, 40);

export function bookGiftLetter(brand: Brand, name: string, gift: Gift, book: GiftBook, unsubscribeUrl = "", now = new Date()): Letter {
  const site = String(brand.siteUrl || "").replace(/\/+$/, "");
  const slug = encodeURIComponent(book.slug);
  // «Cliente» é o nome que a loja põe a quem não o deixou
  const nome = /^cliente$/i.test(firstName(name)) ? "" : firstName(name);
  const saudacao = giftGreeting(now);
  return {
    subject: gift.subject,
    doc: {
      preheader: `«${book.title}», para ler no site ou descarregar. É oferta.`,
      cover: { title: book.title, author: book.author || "", url: site ? `${site}/ler/${slug}` : "" },
      title: nome ? `${saudacao}, ${nome}` : saudacao,
      lead: String(gift.message || "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean),
      cta: site ? { label: "Ler agora no site", url: `${site}/ler/${slug}` } : undefined,
      secondaryCta: site ? { label: "Descarregar em PDF", url: `${site}/biblioteca/${slug}` } : undefined,
      // é um presente: vai sem as sugestões de compra que as outras campanhas levam (decorateLetter)
      suggestions: { title: "", books: [] },
      reason: "Recebe esta mensagem porque é cliente desta livraria.",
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
