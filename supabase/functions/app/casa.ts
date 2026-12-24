// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Cliente da casa: por onde sai cada mensagem e como fica no email (docs/CLIENTE-DA-CASA.md).
//
// O aviso no sino já foi escrito pela base de dados (customer_notifications, tipo «casa»), que também decide se a pessoa o quer
// receber e não o repete. Aqui só se escolhem os outros canais: o que o dono ligou no painel E o que a pessoa escolheu na conta.

import type { Brand } from "./emails.ts";
import type { Letter } from "./emailTemplates.ts";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

export type Canais = { push: boolean; email: boolean; sms: boolean; whatsapp: boolean };

/** Uma mensagem com mais de dois dias já não sai: o servidor esteve parado, e fora do seu dia só confunde. */
export const CASA_PRAZO_MS = 2 * 24 * 3600_000;

/**
 * Os canais de uma mensagem. As de relação (carrinho, opinião, «sentimos a sua falta») não saem a quem desligou as mensagens de
 * relação nem a quem está como «não contactar»; as que a pessoa pediu (compra contínua, livro procurado, vale) saem sempre.
 */
export function canaisDaCasa(momento: Row | null, preferencias: Row | null, opcoes: { semContacto?: boolean; lida?: boolean; idadeMs?: number } = {}): Canais {
  const nenhum = { push: false, email: false, sms: false, whatsapp: false };
  if (!momento?.ligado || opcoes.lida || (opcoes.idadeMs || 0) > CASA_PRAZO_MS) return nenhum;
  if (momento.tipo === "relacao" && (preferencias?.relacao === false || opcoes.semContacto)) return nenhum;
  return {
    push: true,
    email: !!momento.email && preferencias?.email !== false,
    sms: !!momento.sms && preferencias?.sms === true,
    whatsapp: !!momento.whatsapp && preferencias?.whatsapp === true,
  };
}

/** Só caminhos do próprio site. */
export const caminhoDaCasa = (href: unknown) => (/^\/(?!\/)[^\s\\]*$/.test(String(href || "")) ? String(href) : "/profile?tab=casa");

const BOTAO: Record<string, string> = {
  continua: "Abrir o carrinho pronto", desejos: "Ver a promoção", seguidos: "Ver o que chegou", procurado: "Ver a resposta", vale: "Ver os meus vales",
  "vale-caduca": "Usar o vale", carrinho: "Voltar ao carrinho", entregue: "Dar a minha opinião", regresso: "Ver as novidades", aniversario: "Ver os livros",
};

export function casaLetter(brand: Brand, aviso: { momento: string; tipo: string; title: string; body: string; url: string; preferencias: string; unsubscribeUrl?: string }): Letter {
  const relacao = aviso.tipo === "relacao";
  return {
    subject: aviso.title,
    doc: {
      preheader: aviso.body.slice(0, 140),
      symbol: "✦",
      tone: "brand",
      title: aviso.title,
      lead: aviso.body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean),
      cta: aviso.url ? { label: BOTAO[aviso.momento] || "Abrir", url: aviso.url } : undefined,
      reason: relacao
        ? `Recebe esta mensagem porque é cliente ${brand.siteName ? `da ${brand.siteName}` : "desta loja"}. Escolha o que quer receber na sua conta, em «Cliente da casa»${aviso.preferencias ? `: ${aviso.preferencias}` : "."}`
        : `Recebe esta mensagem porque a pediu na sua conta, em «Cliente da casa»${aviso.preferencias ? `: ${aviso.preferencias}` : "."}`,
      ...(relacao && aviso.unsubscribeUrl ? { unsubscribeUrl: aviso.unsubscribeUrl } : {}),
    },
  };
}

/** A linha do vale nos recibos e nos emails: o desconto já está no preço de cada livro. */
export const linhaDoVale = (order: Row, money: (v: unknown) => string) => (Number(order?.vale_valor) > 0 ? `Vale da casa, já descontado: ${money(order.vale_valor)}` : "");
