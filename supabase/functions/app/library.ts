// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * A Biblioteca que se actualiza sozinha (docs/BIBLIOTECA.md): lê os catálogos das revistas adventistas (OAI-PMH) e a pesquisa
 * do Internet Archive, arruma cada título por área e língua e prepara o que entra por `library_add`. Também confirma os PDF
 * que se podem guardar na loja. Só funções puras: a rede e a base de dados ficam em index.ts.
 */
export type Item = {
  title: string; author: string; area: string; language: string; year: number | null; url: string; license: string; edition: string;
};
export type Source = {
  id: string; kind: string; url: string; language: string; area: string; only_adventist: boolean; since: string;
};

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export function decodeEntities(t: string): string {
  return t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return ENTIDADES[e.toLowerCase()] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(n) && n > 31 && n < 0x110000 ? String.fromCodePoint(n) : " ";
  });
}
export const plain = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const limpo = (t: string) => decodeEntities(decodeEntities(t)).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

// A primeira regra que servir dá a área. As mesmas que arrumaram os primeiros seis mil títulos.
const REGRAS: [string, RegExp][] = [
  ["adoracao", /music|musica|hymn|hinario|worship|liturg|adoracao|louvor/],
  ["saude", /health|saude|salud\b|temperance|temperanca|disease|medical|enfermidade|alimenta|dietet|tobacco/],
  ["liberdade", /sunday law|religious liberty|liberdade religiosa|libertad religiosa|church and state|igreja e estado|iglesia y estado|national reform|civil gov/],
  ["educacao", /educat|educac|teach|school|college|escola|escuela|docent|academy/],
  ["biografias", /life of|life sketch|memoir|biograph|biograf|autobiog|vida e obra|vida y obra|pioneiro .* vida/],
  ["sabado", /sabbath|sabado|seventh day(?! adventis)|sunday|domingo|\blaw\b|commandments?\b|da lei|de la ley|law of god|covenant/],
  ["profecia", /prophe|profec|profet|\bdaniel\b|\brevelation\b|apocal|second advent|second coming|2300|judgment|juicio|juizo|beast|millenn|eschat|escatol|babylon|armageddon/],
  ["salvacao", /faith|righteous|justif|gospel|grace|graca|gracia|atone|sanctuary|santuari|expia|priest|sacerd|salvation|salva|christ|cristo|cross|cruz|sanctif|santific|holy spirit|espirito santo|espiritu santo|redemption|redenc|pecado|soteriolog|sacrifice|incarnat|encarn|cordeiro|cordero/],
  ["historia", /histor|movement|pioneer|pioneir|pionero|adventism|adventists? in|minneapolis|reformation|reforma/],
  ["missao", /mission|missio|mision|evangel|church growth|ministry|minister|pastor|discip|leader|lider|crescimento|crecimiento|colport|urban|membros|witness/],
  ["biblia", /bible|biblic|exeget|exegese|exegesis|genes|exod|levit|deut|psalm|salmo|proverb|isai|jerem|ezek|ezequ|hebrew|greek|testament|matthew|mateo|mateus|lucas|luke|marcos|corint|efes|ephes|roman|scriptur|escritur|hermeneut|intertext|qumran|manuscript|\bjob\b|samuel|septuagint|versicul|commentary/],
  ["vida", /famil|marriage|divorc|home|prayer|oracao|oracion|christian life|youth|jovens|mulher|mujer|tithe|dizimo/],
];
export function areaOf(title: string, fallback = "doutrina"): string {
  const t = plain(title);
  for (const [a, r] of REGRAS) if (r.test(t)) return a;
  return fallback;
}

const NAO_E_ESTUDO = /^(expediente|editorial|resen|rese as|book review|resumos?\b|indice|sumario|normas|apresentacao|presentacion|politica|chamada|diretrizes|instruc|errata|in memoriam|informacion|carta al|nota editorial|critical review|review of|recension|abstract|palavra do|agradec|contents|table of|autores|notas? de|relatorio)|isbn|editorial\b|expediente|teses e dissert|resenha|resena|trabalhos de conclus|bookreview|summar/;
const ADVENTISTA = /adventis|bibl|crist|christ|ellen|white|\bfe\b|espirit|relig|teolog|igreja|iglesia|valores|integral|missao|capel/;
const LICENCAS = new Set(["cc-by", "cc-by-sa", "cc-by-nc", "cc-by-nd", "cc-by-nc-sa", "cc-by-nc-nd"]);

/** «Apelido, Nome» → «Nome Apelido»; tudo em maiúsculas passa a letra normal. */
export function personName(a: string): string {
  const p = limpo(a).split(",").map((x) => x.trim()).filter(Boolean);
  const n = p.length > 1 ? `${p[1]} ${p[0]}` : p[0] || "";
  if (/[a-zà-ÿ]/.test(n)) return n;
  return n.toLowerCase().split(" ").map((w) => (/^(de|da|do|dos|das|e|del|la|y)$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
}

/** A língua em que um título está escrito, pelas palavras pequenas. */
export function languageOf(title: string, fallback: string): string {
  const n = ` ${plain(title)} `;
  const conta = (ws: string) => ws.split(" ").reduce((s, w) => s + (n.split(` ${w} `).length - 1), 0);
  const t = title.toLowerCase();
  const pontos: [number, string][] = [
    [conta("the of and in to for from is an its on"), "en"],
    [conta("o do da dos das em na no uma um os as para sobre ao com nos nas pelo entre") + 2 * (t.match(/[ãõ]|ção/g) || []).length, "pt"],
    [conta("el la los las del en y una un para sobre con al segun por entre su") + 2 * (t.match(/ñ|ción/g) || []).length, "es"],
  ];
  pontos.sort((a, b) => b[0] - a[0]);
  return pontos[0][0] > pontos[1][0] ? pontos[0][1] : fallback;
}

const LINGUAS: Record<string, string> = { por: "pt", pt: "pt", spa: "es", es: "es", eng: "en", en: "en" };

/** Os artigos com PDF de uma página do catálogo OAI, e a marca da página seguinte. */
export function parseOai(xml: string, source: Source): { items: Item[]; next: string } {
  const items: Item[] = [];
  const host = new URL(source.url).hostname;
  for (const m of xml.matchAll(/<record>([\s\S]*?)<\/record>/g)) {
    const r = m[1];
    if (/status="deleted"/.test(r)) continue;
    const g = (t: string) => [...r.matchAll(new RegExp(`<dc:${t}[^>]*>([\\s\\S]*?)</dc:${t}>`, "g"))].map((x) => limpo(x[1])).filter(Boolean);
    const titulos = g("title");
    const autores = g("creator");
    const ligacao = g("relation").find((u) => /\/article\/view\/\d+\/[^/]+$/.test(u));
    if (!titulos.length || !autores.length || !ligacao || !g("format").some((f) => /pdf|octet/.test(f))) continue;
    const declarada = LINGUAS[g("language")[0] || ""] || source.language;
    const titulo = (titulos.find((t) => languageOf(t, "") === declarada) || titulos[0]).replace(/[\s.]+$/, "");
    const nt = plain(titulo);
    if (nt.length < 8 || titulo.length > 200 || NAO_E_ESTUDO.test(nt) || (source.only_adventist && !ADVENTISTA.test(nt))) continue;
    const url = ligacao.replace(/^http:/, "https:").replace(/\/article\/view\/(\d+)\/([^/]+)$/, "/article/download/$1/$2");
    if (new URL(url).hostname !== host) continue;
    const cc = g("rights").map((x) => /creativecommons\.org\/licenses\/([a-z-]+)\//.exec(x)?.[1]).find(Boolean);
    const lic = cc ? `cc-${cc}` : "";
    const fonte = g("source").join(" ");
    const ano = Number(/\((\d{4})\)/.exec(fonte)?.[1] || (g("date")[0] || "").slice(0, 4)) || null;
    const numero = /;\s*((?:v|vol)\.[^;(]{1,30})/i.exec(fonte)?.[1]?.trim() || "";
    items.push({
      title: titulo.charAt(0).toUpperCase() + titulo.slice(1),
      author: (autores.slice(0, 3).map(personName).join(", ") + (autores.length > 3 ? " e outros" : "")).slice(0, 160),
      area: source.area || areaOf(titulo, "biblia"),
      language: languageOf(titulo, declarada), year: ano, url, license: LICENCAS.has(lic) ? lic : "", edition: numero,
    });
  }
  const next = /<resumptionToken[^>]*>([^<]+)<\/resumptionToken>/.exec(xml)?.[1] || "";
  return { items, next: decodeEntities(next).trim() };
}

/** Os livros novos da pesquisa do Internet Archive (entram por publicar: a equipa confirma cada um). */
export function parseArchive(body: any, source: Source): Item[] {
  const items: Item[] = [];
  for (const d of Array.isArray(body?.response?.docs) ? body.response.docs : []) {
    const id = String(d?.identifier || "");
    const lingua = LINGUAS[String(Array.isArray(d?.language) ? d.language[0] : d?.language || "").toLowerCase().slice(0, 3)];
    const titulo = limpo(String(d?.title || "")).replace(/\s*[:;/]\s*$/, "").slice(0, 200);
    if (!/^[A-Za-z0-9._-]{3,100}$/.test(id) || !lingua || titulo.length < 4) continue;
    if (String(d?.addeddate || "").slice(0, 10) < source.since) continue;
    const autor = String(Array.isArray(d?.creator) ? d.creator[0] : d?.creator || "").replace(/,?\s*\d{4}\s*-\s*(\d{4})?.*$/, "").replace(/\([^)]*\)/g, "");
    items.push({
      title: titulo, author: personName(autor).slice(0, 160), area: areaOf(titulo, source.area || "doutrina"), language: lingua,
      year: Number(d?.year) || null, url: `https://archive.org/download/${id}/${id}.pdf`, license: "", edition: "",
    });
  }
  return items;
}

/** O endereço da primeira página (ou da seguinte) de uma fonte. */
export function sourceUrl(source: Source, token = ""): string {
  if (source.kind === "arquivo") {
    return `${source.url}&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=year&fl[]=language&fl[]=addeddate&sort[]=addeddate+desc&rows=60&output=json`;
  }
  return token
    ? `${source.url}?verb=ListRecords&resumptionToken=${encodeURIComponent(token)}`
    : `${source.url}?verb=ListRecords&metadataPrefix=oai_dc&from=${encodeURIComponent(source.since)}`;
}

/** Uma resposta OAI sem registos é «nada de novo», não uma falha. */
export const oaiEmpty = (xml: string) => /<error[^>]*code="noRecordsMatch"/.test(xml);
export const oaiError = (xml: string) => (oaiEmpty(xml) ? "" : /<error[^>]*>([\s\S]*?)<\/error>/.exec(xml)?.[1]?.trim() || (/<OAI-PMH/.test(xml) ? "" : "A fonte não devolveu um catálogo."));

// ── Cópias ───────────────────────────────────────────────────────────────────────
export const COPY_HOSTS = ["www.aplib.org", "revistas.unasp.edu.br", "adventista.emnuvens.com.br", "publicaciones.uap.edu.ar", "revistas.upeu.edu.pe"];
export const COPY_MAX_BYTES = 40 * 1024 * 1024;

/** Só https, sem porta nem credenciais, e só das casas da lista (vale também para os redireccionamentos). */
export function copyAllowed(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.port && !u.username && !u.password && COPY_HOSTS.includes(u.hostname);
  } catch {
    return false;
  }
}
export const isPdf = (b: Uint8Array) => b.length > 1000 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;
export const copyPath = (id: string) => `files/biblioteca-${id}.pdf`;
