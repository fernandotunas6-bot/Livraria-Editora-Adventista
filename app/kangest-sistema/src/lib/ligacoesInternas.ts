// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Os mesmos endereços do painel do site, abertos dentro do KanGest (pedido do dono de 28/11: «integrar totalmente com
 * o banco de dados sem depender do livrariaadventista.ao, usar os mesmos links internos»).
 *
 * Uma só tabela: um endereço do painel (`/admin?tab=orders&encomenda=…`) leva ao ecrã do KanGest que faz o mesmo com a
 * mesma base de dados. Serve:
 * - os avisos e os atalhos da ajuda (components/Ajuda.tsx, `abrirLigacao` em lib/site.ts);
 * - a rota `/painel?tab=…` (components/RotaDoPainel.tsx), que é por onde chegam as ligações `kangest://painel?…` do
 *   painel do site (src-tauri/src/ligacoes.rs) e as do modo web pelo servidor da loja (lib/ligacoesWeb.ts).
 *
 * O que o KanGest não tem (as secções da sede: a comunidade, a colportagem, a editora, as campanhas…) dá `null`, e
 * abre-se no painel do site, como antes. Uma ligação só leva a um ecrã: nunca faz nada sozinha.
 */

/** Para onde vai: um ecrã do KanGest, ou um separador da ajuda (que abre por cima do ecrã onde se está). */
export type DestinoInterno = { rota: string } | { ajuda: "avisos" | "atendimento" };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const VISTA = /^[a-z-]{1,40}$/;
/** Os filtros das encomendas que a Loja online conhece (os mesmos de lib/ligacoesWeb.ts). */
export const FILTROS_DA_LOJA = ["por_confirmar", "em_curso", "levantamentos", "concluidas", "canceladas"];

const id = (v: string | null) => (v && ID.test(v) ? v : null);
/** Um texto de pesquisa (o título de um produto): curto, sem caracteres de controlo (como em src-tauri/src/ligacoes.rs). */
const pesquisa = (v: string | null) => {
  const t = (v ?? "").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 120).trim();
  return t || null;
};

type Regra = (p: URLSearchParams) => DestinoInterno | null;

/** Cada secção do painel (lib/adminSections.js do site) e o ecrã do KanGest que faz o mesmo. */
const TABELA: Record<string, Regra> = {
  inicio: () => ({ rota: "/" }),
  // Vendas
  orders: (p) => {
    const e = id(p.get("encomenda"));
    if (e) return { rota: `/loja-online?encomenda=${e}` };
    const f = p.get("filtro");
    return { rota: f && FILTROS_DA_LOJA.includes(f) ? `/loja-online?filtro=${f}` : "/loja-online" };
  },
  acompanhamento: () => ({ rota: "/loja-online?filtro=em_curso" }),
  "pagamentos-caixa": () => ({ rota: "/loja-online?aba=pagamentos" }),
  // Catálogo
  books: (p) => {
    const t = pesquisa(p.get("produto"));
    return { rota: t ? `/loja-online?aba=produtos&produto=${encodeURIComponent(t)}` : "/loja-online?aba=produtos" };
  },
  collections: () => ({ rota: "/loja-online?aba=produtos" }),
  disponibilidade: () => ({ rota: "/stock" }),
  // Clientes
  support: () => ({ ajuda: "atendimento" }),
  users: (p) => (p.get("vista") === "customers" ? { rota: "/loja-online?aba=clientes" } : null),
  "fichas-kangest": (p) => ({ rota: ({ artigos: "/artigos", utilizadores: "/utilizadores" } as Record<string, string>)[p.get("vista") ?? ""] ?? "/clientes" }),
  // Relatórios: o balcão das lojas é o que este KanGest guarda
  "documentos-kangest": (p) =>
    ({ rota: ({ fechos: "/caixa", dividas: "/contas/receber", dinheiro: "/tesouraria" } as Record<string, string>)[p.get("vista") ?? ""] ?? "/documentos" }),
  "relatorios-lojas": () => ({ rota: "/relatorios" }),
  "vendas-huambo": () => ({ rota: "/relatorios" }),
  "painel-gestao": () => ({ rota: "/" }),
  // Colportagem: as guias emitem-se na loja (Loja online → Colportores); o resto fica no painel do site
  colportagem: (p) => (p.get("vista") === "guias" ? { rota: "/loja-online?aba=colportores" } : null),
  // Igreja
  igreja: () => ({ rota: "/loja-online?aba=igrejas" }),
  // Sistema
  kangest: () => ({ rota: "/ligacao-site" }),
  saude: () => ({ rota: "/centro-integracoes" }),
};

/** As secções que abrem dentro do KanGest (para a documentação e para o modo web). */
export const SECCOES_INTERNAS = Object.keys(TABELA);

/**
 * O destino no KanGest de um endereço do painel do site: completo (`https://livrariaadventista.ao/admin?tab=…`) ou só o
 * caminho (`/admin?tab=…`). Só o caminho `/admin` conta, de qualquer origem: o que importa é a secção. `null` se o
 * KanGest não tiver aquele ecrã, ou se o endereço não for do painel.
 */
export function rotaInterna(endereco: string): DestinoInterno | null {
  let u: URL;
  try {
    u = new URL(endereco, "https://kangest.invalid");
  } catch {
    return null;
  }
  if (!/^\/admin\/?$/.test(u.pathname)) return null;
  const p = u.searchParams;
  const tab = p.get("tab") ?? "inicio";
  const vista = p.get("vista");
  if (vista !== null && !VISTA.test(vista)) return null;
  const regra = Object.prototype.hasOwnProperty.call(TABELA, tab) ? TABELA[tab] : undefined;
  return regra ? regra(p) : null;
}

/**
 * A pergunta segura de uma ligação `/painel?…` (do painel do site ou do modo web): só as chaves que a tabela usa, com
 * os valores conferidos. Uma chave a mais, ou um valor estranho, sai; uma secção desconhecida fica (dá «não existe
 * aqui» e o botão para o painel do site).
 */
export function perguntaDoPainel(pergunta: string): string {
  const p = new URLSearchParams(pergunta.startsWith("?") ? pergunta.slice(1) : pergunta);
  const fora = new URLSearchParams();
  const tab = p.get("tab");
  if (tab && /^[a-z-]{1,40}$/.test(tab)) fora.set("tab", tab);
  const vista = p.get("vista");
  if (vista && VISTA.test(vista)) fora.set("vista", vista);
  for (const k of ["encomenda", "conversa"]) {
    const v = id(p.get(k));
    if (v) fora.set(k, v);
  }
  const f = p.get("filtro");
  if (f && FILTROS_DA_LOJA.includes(f)) fora.set("filtro", f);
  const t = pesquisa(p.get("produto"));
  if (t) fora.set("produto", t);
  return fora.toString();
}
