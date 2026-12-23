// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O assistente «Ligar o email da loja» (painel → Configurações → Comunicações): o que a Brevo e o DNS dizem, lido para o
// painel mostrar o que já está feito e o que falta. Antes, era uma lista de instruções para seguir na Brevo, em inglês, sem
// forma de saber em que passo se parou.
//
// Só funções puras (leitura das respostas), testadas em brevoSetup.test.ts; os pedidos ficam em index.ts. A chave da API
// nunca sai daqui para o painel.
// API: https://developers.brevo.com/reference/get-domain-configuration

type Row = Record<string, any>;

/** Correio pessoal: ninguém verifica o domínio da Google por nós, e a mensagem falhava o DMARC. */
const CORREIO_PESSOAL = /(^|\.)(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|proton|protonmail)\.[a-z.]+$/;

/** O domínio de onde a loja envia: o do email remetente ou, com correio pessoal ou sem remetente, o do site. */
export function sendingDomain(fromEmail: string, siteUrl: string): string {
  const doEmail = String(fromEmail || "").split("@")[1]?.trim().toLowerCase() || "";
  if (doEmail && !CORREIO_PESSOAL.test(doEmail)) return doEmail;
  try {
    const host = new URL(String(siteUrl || "")).hostname.toLowerCase().replace(/^www\./, "");
    return /\.(pages\.dev|supabase\.co|workers\.dev)$|^localhost$/.test(host) ? "" : host;
  } catch {
    return "";
  }
}

/** Porque é que a Brevo recusou, em português e com o que fazer. */
export function brevoProblem(status: number, body: Row | null): string {
  const why = String(body?.message || body?.code || "");
  // A Brevo passa a recusar endereços novos 30 dias depois do primeiro uso, e os do nosso servidor mudam: não é a chave.
  if (/\bip\b|ip address|unrecogni[sz]ed/i.test(why)) {
    return "A Brevo bloqueou o pedido por vir de um endereço (IP) que não conhece. Na Brevo: Settings → Security → Authorized IPs → linha «API keys» → Deactivate blocking.";
  }
  if (status === 401) return "A Brevo não reconhece esta chave. Confirme que copiou a chave inteira (começa por xkeysib-).";
  if (status === 403) return "A conta da Brevo ainda não pode enviar: veja se há alguma coisa por confirmar ao entrar em brevo.com.";
  if (status === 402) return "A conta da Brevo não tem envios disponíveis no plano.";
  if (status === 0) return "Não foi possível falar com a Brevo. Tente outra vez dentro de um minuto.";
  return why ? `A Brevo respondeu: ${why}` : `A Brevo respondeu com o erro ${status}.`;
}

/** GET /v3/account: de quem é a chave e quantos emails por dia dá o plano. */
export function readBrevoAccount(body: Row | null): { email: string; name: string; free: boolean; credits: number | null } {
  const plans: Row[] = Array.isArray(body?.plan) ? body!.plan : [];
  const plan = plans.find((p) => p?.creditsType === "sendLimit") || plans[0] || {};
  return {
    email: String(body?.email || ""), name: String(body?.companyName || ""),
    free: plan.type === "free", credits: Number.isFinite(Number(plan.credits)) && plan.credits !== undefined ? Number(plan.credits) : null,
  };
}

export type DnsRecord = { id: string; type: string; name: string; value: string; ok: boolean };
const NOMES: Record<string, number> = { brevo_code: 0, dkim_record: 1, dmarc_record: 9 };

/** Os registos DNS que a Brevo pede para o domínio, os que faltam e os que já encontrou. Serve o POST e o GET. */
export function readBrevoDomain(body: Row | null): { verified: boolean; authenticated: boolean; records: DnsRecord[] } {
  const records = Object.entries((body?.dns_records || {}) as Row)
    .filter(([, r]) => r && typeof r === "object" && r.value)
    .map(([id, r]) => ({ id, type: String(r.type || "TXT").toUpperCase(), name: String(r.host_name || "@"), value: String(r.value), ok: r.status === true }))
    .sort((a, b) => (NOMES[a.id] ?? 5) - (NOMES[b.id] ?? 5));
  return { verified: body?.verified === true, authenticated: body?.authenticated === true, records };
}

/** Uma resposta DNS em JSON (DNS over HTTPS): os valores do tipo pedido. Um TXT comprido vem em bocados entre aspas. */
export function readDnsJson(body: Row | null, type: number): string[] {
  return (Array.isArray(body?.Answer) ? body!.Answer : [])
    .filter((a: Row) => Number(a?.type) === type)
    .map((a: Row) => String(a.data || "").replace(/"\s+"/g, "").replace(/^"|"$/g, "").trim());
}

/**
 * O correio do domínio, pelo DNS: se há quem receba as respostas dos clientes, e os enganos que fazem os emails da loja ir
 * para o lixo (dois SPF ou dois DMARC anulam-se um ao outro).
 */
export function mailHealth({ mx, txt, dmarc }: { mx: string[]; txt: string[]; dmarc: string[] }): { receives: boolean; by: string; warnings: string[] } {
  const servidores = mx.map((m) => m.toLowerCase());
  const by = servidores.some((m) => m.includes("mx.cloudflare.net")) ? "Cloudflare"
    : servidores.some((m) => /google(mail)?\.com/.test(m)) ? "Google" : servidores.length ? "outro" : "";
  const warnings: string[] = [];
  if (txt.filter((t) => /^v=spf1\b/i.test(t)).length > 1) warnings.push("Há dois registos SPF (começam por v=spf1). Só pode haver um: junte os «include» num só e apague o outro.");
  if (dmarc.filter((t) => /^v=DMARC1\b/i.test(t)).length > 1) warnings.push("Há dois registos DMARC em _dmarc. Só pode haver um: apague o mais antigo.");
  return { receives: servidores.length > 0, by, warnings };
}
