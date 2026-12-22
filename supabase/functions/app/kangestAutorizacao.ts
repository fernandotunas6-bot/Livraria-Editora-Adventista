// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O KanGest e o site como um só (pedido do dono a 22/12; docs/KANGEST-AUTORIZACAO.md): quem descarrega o KanGest no site
// escolhe a organização, entra com a sua conta e o KanGest fica ligado à loja, com a autorização em seu nome. Aqui estão
// as regras, sem base de dados nem rede: quem liga um computador, a que loja, e a empresa que vai para o KanGest novo.

import { type Auth, can } from "./permissions.ts";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

export type PerfilKanGest = "ADMIN" | "GESTOR" | "CAIXA";
/** Quem liga um KanGest novo só com a sua conta (site_settings.kangest_autorizar). */
export type RegraDeAutorizar = "equipa" | "gestores" | "administradores";

export const regraDeAutorizar = (v: unknown): RegraDeAutorizar =>
  v === "gestores" || v === "administradores" ? v : "equipa";

/** O papel da conta no KanGest: o mesmo que `public.kangest_eu` dá na base de dados. `null` sem acesso. */
export function perfilNoKanGest(auth: Auth): PerfilKanGest | null {
  if (!auth) return null;
  if (auth.role === "admin") return "ADMIN";
  if (can(auth, "kangest_gestor")) return "GESTOR";
  if (can(auth, "kangest_caixa")) return "CAIXA";
  return auth.role === "manager" ? "GESTOR" : null;
}

export interface PedidoDeInstalar {
  perfil: PerfilKanGest | null;
  /** tem «Gerir configurações» (já podia criar postos no painel) */
  gereConfiguracoes: boolean;
  /** as lojas da ficha de funcionário */
  lojas: string[];
  /** a loja escolhida; vazio é «sem loja» (a sede) */
  loja: string;
  regra: RegraDeAutorizar;
}

/**
 * Pode ligar um computador novo a esta loja, sem pedir a ninguém? Quem gere as configurações, a qualquer; um Gestor com
 * lojas na ficha, a essas, e sem lojas na ficha a qualquer; um Caixa, só às da sua ficha. Devolve porque não, em
 * palavras para o ecrã, ou `null` se pode.
 */
export function porqueNaoInstala(p: PedidoDeInstalar): string | null {
  if (!p.perfil) return "Esta conta ainda não faz parte da equipa da livraria: peça acesso, ou use o KanGest na sua empresa ou escola.";
  if (p.perfil === "ADMIN" || p.gereConfiguracoes) return null;
  if (p.regra === "administradores") return "Só os administradores ligam computadores novos: peça a um administrador para entrar aqui com a conta dele.";
  if (p.perfil === "CAIXA") {
    if (p.regra === "gestores") return "Só os gestores e os administradores ligam computadores novos: peça ao gestor da loja para entrar aqui com a conta dele.";
    if (!p.lojas.length) return "A sua ficha de funcionário ainda não tem loja: peça a quem gere o pessoal para a indicar.";
  }
  if (!p.loja) return p.lojas.length ? "Escolha a sua loja." : null;
  if (p.lojas.length && !p.lojas.includes(p.loja)) return "A sua ficha de funcionário é de outra loja: escolha a sua.";
  return null;
}

/** As lojas que a pessoa pode escolher (para o ecrã mostrar só essas); `null` são todas. */
export function lojasPermitidas(p: Omit<PedidoDeInstalar, "loja">): string[] | null {
  if (!p.perfil) return [];
  if (p.perfil === "ADMIN" || p.gereConfiguracoes) return null;
  if (p.regra === "administradores" || (p.regra === "gestores" && p.perfil === "CAIXA")) return [];
  if (p.perfil === "CAIXA") return p.lojas;
  return p.lojas.length ? p.lojas : null;
}

const texto = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** A versão que o KanGest diz ter: «1.4.17» (o que vem a mais, «1.4.17 Livraria», fica de fora). */
export function versaoLimpa(v: unknown): string {
  return /^\s*(\d{1,3}(?:\.\d{1,4}){1,3})\b/.exec(String(v ?? ""))?.[1] ?? "";
}

/** O nome do posto novo: o do computador, se veio, com o da loja. */
export function nomeDoPosto(computador: unknown, loja: string): string {
  const pc = texto(computador, 40);
  return [loja || "Livraria", pc].filter(Boolean).join(" — ").slice(0, 80);
}

const LOGO = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;

/**
 * A empresa que vai para um KanGest novo (os campos da tabela `empresa` do programa): a que outro posto já tem na sua
 * fotografia das configurações; o que faltar, das definições do site. Só campos conhecidos, e o logótipo só se for uma
 * imagem (na fotografia, um logótipo grande segue como uma marca de texto).
 */
export function empresaParaOKanGest(fotografia: unknown, definicoes: Row | null): Row {
  const e = (fotografia && typeof fotografia === "object" ? fotografia : {}) as Row;
  const de = (campo: string, max: number, ...recuos: unknown[]) => {
    for (const v of [e[campo], ...recuos]) {
      const t = texto(v, max);
      if (t) return t;
    }
    return null;
  };
  const s = definicoes || {};
  let bancos: unknown = null;
  try {
    const b = typeof e.bancos === "string" ? JSON.parse(e.bancos) : e.bancos;
    if (Array.isArray(b) && JSON.stringify(b).length <= 4000) bancos = b;
  } catch { /* sem bancos */ }
  const logo = String(e.logo ?? "");
  return {
    nome: de("nome", 120, s.company_legal_name, s.site_name),
    designacao_comercial: de("designacao_comercial", 120, s.site_name),
    nif: de("nif", 20, s.company_nif),
    endereco: de("endereco", 200, s.contact_address),
    localidade: de("localidade", 80),
    provincia: de("provincia", 80),
    telefone: de("telefone", 40, s.contact_phone),
    email: de("email", 120, s.contact_email),
    regime_iva: de("regime_iva", 40),
    rodape: de("rodape", 400),
    bancos,
    logo: LOGO.test(logo) && logo.length <= 1_400_000 ? logo : null,
  };
}

/** O primeiro nome, para cumprimentar. */
export const primeiroNome = (nome: unknown) => texto(nome, 120).split(" ")[0] || "";

/** «Bom dia», «Boa tarde» ou «Boa noite» em Luanda (UTC+1, sem hora de Verão). */
export function saudacaoDaHora(agora = new Date()): string {
  const h = (agora.getUTCHours() + 1) % 24;
  if (h >= 5 && h < 12) return "Bom dia";
  return h >= 12 && h < 18 ? "Boa tarde" : "Boa noite";
}
