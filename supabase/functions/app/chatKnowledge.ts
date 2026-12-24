// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O que o assistente sabe da loja.
//
// Duas origens, e só estas: o texto aprovado (as perguntas frequentes e a política de envios e
// devoluções, iguais às páginas do site) e os dados vivos da base de dados (valores dos
// portes, contactos, métodos de pagamento activos, lojas). O assistente não responde com
// mais nada sobre a loja: se a resposta não está aqui, diz que não sabe e oferece a equipa.
//
// As perguntas frequentes repetem app/web/src/lib/faqData.js porque a Edge Function só é
// publicada quando muda `supabase/` (deploy-supabase.yml) e não pode importar o site. O
// chatKnowledge.test.ts falha se as duas deixarem de dizer o mesmo.

import { settingNumber } from "./checkoutRules.ts";

type Row = Record<string, any>;

export const FAQ_SECTIONS = [
  {
    category: "Encomendas e Envios",
    questions: [
      { question: "Quanto tempo demora a entrega?", answer: "A entrega ao domicílio demora {prazo_local} {cidades_com_loja} e {prazo_outras} nas outras províncias. A entrega expressa demora {prazo_expressa}, nas mesmas cidades. A contagem começa depois de a encomenda ser confirmada." },
      { question: "Oferecem envio grátis?", answer: "Sim, a entrega ao domicílio é grátis para compras a partir de {free_threshold}, em todo o território nacional. O levantamento na loja é sempre grátis." },
      { question: "Posso acompanhar a minha encomenda?", answer: "Sim! Use a página Rastrear Encomenda com o número e o email ou telefone da compra." },
      { question: "Preciso de conta para comprar?", answer: "Não, para os livros impressos basta indicar quem recebe e como falar consigo. As edições digitais precisam de conta, porque é nela que ficam." },
      { question: "Posso cancelar uma encomenda?", answer: "Sim. Enquanto não houver um pagamento e a encomenda não estiver em preparação, cancela em Perfil → Encomendas ou em Rastrear Encomenda. Nos outros casos, fale connosco." },
      { question: "O livro que quero está esgotado. E agora?", answer: "Na página do livro, peça «Avise-me» e recebe um aviso na sua conta quando voltar a estar à venda." },
    ],
  },
  {
    category: "Devoluções",
    questions: [
      { question: "Qual é a política de devolução?", answer: "Aceitamos devoluções em até {devolucao_dias} a contar da entrega, desde que o livro esteja em bom estado e na embalagem original." },
      { question: "Como inicio uma devolução?", answer: "Use o formulário da página de Contacto e indique o número da encomenda." },
      { question: "Quem paga o reenvio de uma devolução?", answer: "Se o livro chegou danificado, incompleto ou não é o que encomendou, somos nós. Nos outros casos, combinamos consigo no momento do pedido." },
    ],
  },
  {
    category: "Pagamentos",
    questions: [
      { question: "Que métodos de pagamento aceitam?", answer: "Neste momento: {metodos_pagamento}. No checkout aparecem os que servem para a forma de entrega escolhida." },
      { question: "Quando é que o meu pagamento fica confirmado?", answer: "Quando a nossa equipa ou o serviço de pagamentos o verifica. Numa transferência, envie-nos o comprovativo: sem ele não conseguimos confirmar." },
      { question: "Paguei por transferência. Como envio o comprovativo?", answer: "Abra Rastrear encomenda com o número da encomenda e o email ou telefone da compra, e escolha a fotografia do talão ou o PDF do banco (até 5 MB). Só a equipa o vê: confirma o pagamento com o valor que entrou e avisa-o." },
      { question: "Os meus dados estão seguros?", answer: "Sim, utilizamos ligações encriptadas e não armazenamos dados de cartão nos nossos servidores." },
    ],
  },
  {
    category: "Cliente da casa",
    questions: [
      { question: "O que é ser cliente da casa?", answer: "É ter conta e deixar a livraria trabalhar por si: lembramos os livros que recebe sempre, avisamos quando chega um do autor que segue, procuramos o que não encontra e guardamos o carrinho entre aparelhos. É grátis, e está em Cliente da casa." },
      { question: "«Receber sempre» encomenda sozinho?", answer: "Não. Na altura que escolheu, avisamos e deixamos o carrinho pronto. Só há encomenda se a confirmar, com o preço desse dia." },
      { question: "Como uso um vale?", answer: "Com a conta aberta, escolha «Usar o vale» no carrinho. Usa-se um por compra, desconta no preço dos livros e não se troca por dinheiro. Os seus vales estão em Perfil → Cliente da casa." },
      { question: "Não encontro um livro. Podem procurá-lo?", answer: "Sim. Em Cliente da casa, escreva o título em «Procuramos por si». A equipa procura e responde na sua conta." },
      { question: "Como deixo de receber mensagens?", answer: "Em Perfil → Cliente da casa escolhe o que recebe e por onde. No WhatsApp, basta responder SAIR. Os avisos das suas encomendas continuam a chegar à conta." },
    ],
  },
];

/** As políticas de venda (app/web/src/lib/politicasDeVenda.js, a página /shipping-returns), em frases. */
export const SHIPPING_POLICY = [
  "Entrega ao domicílio: {shipping_cost} por encomenda, em todo o território nacional; grátis a partir de {free_threshold}.",
  "Entrega expressa: {express_cost}, com prioridade, {prazo_expressa} {cidades_com_loja}.",
  "Levantamento na loja: grátis; o cliente escolhe a loja no checkout.",
  "Prazos: {prazo_local} {cidades_com_loja}; {prazo_outras} nas outras províncias; expressa {prazo_expressa}, nas cidades com loja. A contagem começa depois de a encomenda ser confirmada.",
  "Devoluções: até {devolucao_dias} a contar da entrega, com o livro em bom estado e na embalagem original.",
  "Métodos de pagamento: {metodos_pagamento}.",
  "Promoções: paga-se o preço em vigor quando o cliente confirma a compra.",
  "Vales da casa: um por compra, no carrinho e com a conta aberta; descontam no preço dos livros e não nos portes; não se trocam por dinheiro; se a encomenda for cancelada, o vale volta à conta.",
  "Cancelar: enquanto a encomenda não estiver paga nem em preparação, o cliente cancela sozinho no Perfil ou em Rastrear Encomenda; depois disso, fala com a loja.",
  "Como devolver: escrever pela página de Contacto com o número da encomenda; a recolha ou a entrega numa das lojas físicas é combinada com o cliente; o reembolso é feito depois de a loja receber e conferir o livro.",
];

/** As mesmas regras do place_order: normal 1500 Kz se vazia; expressa, o dobro da normal se vazia. */
const DEFAULTS = { free: 20000, shipping: 1500 };

/**
 * Os prazos (Configurações → Envio, em dias úteis) e o texto que dão: as mesmas regras de
 * app/web/src/lib/informacaoDaLoja.js (o chatKnowledge.test.ts compara os dois).
 */
export const PRAZOS_POR_OMISSAO = { local: [5, 7], outras: [7, 14], expressa: [1, 2], devolucaoDias: 30 } as const;

type Prazo = { dias: [number, number]; texto: string };

function intervalo(v: unknown, omissao: readonly number[]): [number, number] {
  const par = Array.isArray(v) ? v : null;
  const a = Number.parseInt(String(par?.[0] ?? ""), 10);
  const b = Number.parseInt(String(par?.[1] ?? par?.[0] ?? ""), 10);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 1 || b > 90 || a > b) return [omissao[0], omissao[1]];
  return [a, b];
}

export function textoDoPrazo([min, max]: [number, number], horas = false): string {
  if (horas && max <= 3) {
    const [h1, h2] = [min * 24, max * 24];
    if (h1 === h2) return `${h2} horas`;
    return h1 ? `${h1} a ${h2} horas` : `até ${h2} horas`;
  }
  if (min === max) return `${max} ${max === 1 ? "dia útil" : "dias úteis"}`;
  return min ? `${min} a ${max} dias úteis` : `até ${max} ${max === 1 ? "dia útil" : "dias úteis"}`;
}

export function prazosDeEntrega(settings: Row | null) {
  const g = settings?.shipping_days && typeof settings.shipping_days === "object" ? settings.shipping_days : {};
  const local = intervalo(g.local, PRAZOS_POR_OMISSAO.local);
  const outras = intervalo(g.outras, PRAZOS_POR_OMISSAO.outras);
  const expressa = intervalo(g.expressa, PRAZOS_POR_OMISSAO.expressa);
  const dias = Number.parseInt(String(settings?.returns_days ?? ""), 10);
  const devolucaoDias = Number.isFinite(dias) && dias >= 1 && dias <= 365 ? dias : PRAZOS_POR_OMISSAO.devolucaoDias;
  return {
    local: { dias: local, texto: textoDoPrazo(local) } as Prazo,
    outras: { dias: outras, texto: textoDoPrazo(outras) } as Prazo,
    expressa: { dias: expressa, texto: textoDoPrazo(expressa, true) } as Prazo,
    devolucaoDias,
    devolucao: `${devolucaoDias} ${devolucaoDias === 1 ? "dia" : "dias"}`,
  };
}

/** «a», «a e b», «a, b e c». */
export function listaPt(itens: string[]) {
  const l = itens.filter(Boolean);
  if (l.length <= 1) return l.join("");
  return `${l.slice(0, -1).join(", ")} e ${l[l.length - 1]}`;
}

/** «nas cidades com loja (Huambo, Catumbela e Lubango)», ou só «nas cidades com loja». */
export const nasCidadesComLoja = (cidades: string[]) => (cidades.length ? `nas cidades com loja (${listaPt(cidades)})` : "nas cidades com loja");

export type Knowledge = {
  siteName: string;
  freeThreshold: number;
  shippingCost: number;
  expressCost: number;
  whatsapp: string;
  phone: string;
  email: string;
  address: string;
  paymentMethods: { name: string; instructions: string; onlyPickup: boolean }[];
  stores: { name: string; province: string; address: string; phone: string; hours: string }[];
  prazos: ReturnType<typeof prazosDeEntrega>;
  cidades: string[];
};

const str = (value: unknown, max = 300) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Kz com espaço como separador de milhares (como no site), igual em qualquer runtime. */
export function kz(value: number) {
  const n = Math.round(value);
  return `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} Kz`;
}

export function buildKnowledge(settings: Row | null, paymentMethods: Row[] = [], stores: Row[] = []): Knowledge {
  // As mesmas regras do checkout (checkoutRules.settingNumber e place_order): 0 é um valor válido
  // (entrega grátis); só o campo vazio usa o valor por omissão. Expressa por configurar = dobro.
  const shippingCost = settingNumber(settings?.shipping_cost, DEFAULTS.shipping);
  const express = settingNumber(settings?.shipping_express_cost, 0);
  const lojas = stores.filter((s) => s && s.active !== false && str(s.name));
  const cidades: string[] = [];
  for (const l of lojas) {
    const partes = String(l.name || "").split(/\s+[—–-]\s+/);
    const cidade = str(partes.length > 1 ? partes[partes.length - 1] : l.province, 40);
    if (cidade && !cidades.includes(cidade)) cidades.push(cidade);
  }
  return {
    siteName: str(settings?.site_name, 80) || "Livraria Adventista",
    freeThreshold: settingNumber(settings?.shipping_free_threshold, DEFAULTS.free),
    shippingCost,
    expressCost: express > 0 ? express : shippingCost * 2,
    whatsapp: str(settings?.whatsapp, 40),
    phone: str(settings?.contact_phone, 40),
    email: str(settings?.contact_email, 120),
    address: str(settings?.contact_address, 200),
    paymentMethods: paymentMethods
      .filter((m) => m && m.enabled !== false && str(m.name))
      .map((m) => ({
        name: str(m.name, 80), instructions: str(m.instructions, 300),
        onlyPickup: Array.isArray(m.shipping_methods) && m.shipping_methods.length === 1 && m.shipping_methods[0] === "pickup",
      })),
    prazos: prazosDeEntrega(settings),
    cidades,
    stores: lojas
      .map((s) => ({
        name: str(s.name, 100), province: str(s.province, 60), address: str(s.address, 200),
        phone: str(s.phone, 40), hours: str(s.hours, 120),
      })),
  };
}

/** Valor dos portes em texto: 0 é "grátis", não "0 Kz". */
export const shippingText = (value: number) => (value > 0 ? kz(value) : "grátis");

function fill(text: string, k: Knowledge) {
  const metodos = k.paymentMethods.map((m) => (m.onlyPickup ? `${m.name} (no levantamento na loja)` : m.name));
  return text
    .replaceAll("{prazo_local}", k.prazos.local.texto)
    .replaceAll("{prazo_outras}", k.prazos.outras.texto)
    .replaceAll("{prazo_expressa}", k.prazos.expressa.texto)
    .replaceAll("{devolucao_dias}", k.prazos.devolucao)
    .replaceAll("{cidades_com_loja}", nasCidadesComLoja(k.cidades))
    .replaceAll("{metodos_pagamento}", metodos.length ? listaPt(metodos) : "os que aparecem no checkout")
    .replaceAll("{free_threshold}", kz(k.freeThreshold))
    .replaceAll("{shipping_cost}", shippingText(k.shippingCost))
    .replaceAll("{express_cost}", shippingText(k.expressCost));
}

export const faqAnswers = (k: Knowledge) =>
  FAQ_SECTIONS.flatMap((s) => s.questions.map((q) => ({ category: s.category, question: q.question, answer: fill(q.answer, k) })));

export const shippingPolicy = (k: Knowledge) => SHIPPING_POLICY.map((line) => fill(line, k));

/** O conhecimento em texto, para o pedido à IA. */
export function knowledgeText(k: Knowledge): string {
  const lines: string[] = [];
  lines.push(`Loja: ${k.siteName} (livraria adventista em Angola; preços em kwanzas, Kz).`);
  const contacts = [
    k.whatsapp && `WhatsApp ${k.whatsapp}`,
    k.phone && `telefone ${k.phone}`,
    k.email && `email ${k.email}`,
    k.address && `morada ${k.address}`,
  ].filter(Boolean);
  if (contacts.length) lines.push(`Contactos: ${contacts.join("; ")}.`);
  lines.push("", "Políticas de venda:", ...shippingPolicy(k).map((l) => `- ${l}`));
  if (k.paymentMethods.length) {
    lines.push("", "Métodos de pagamento activos no checkout:");
    for (const m of k.paymentMethods) lines.push(`- ${m.name}${m.instructions ? `: ${m.instructions}` : ""}`);
  }
  if (k.stores.length) {
    lines.push("", "Lojas físicas:");
    for (const s of k.stores) {
      lines.push(`- ${s.name} — ${[s.address, s.province].filter(Boolean).join(", ")}${s.hours ? `; horário: ${s.hours}` : ""}${s.phone ? `; telefone ${s.phone}` : ""}`);
    }
  }
  lines.push("", "Perguntas frequentes:");
  for (const f of faqAnswers(k)) lines.push(`- ${f.question} ${f.answer}`);
  return lines.join("\n");
}
