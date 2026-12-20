// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * A hora do computador ou do telemóvel, comparada com a do servidor.
 *
 * Com a hora errada, a sessão parece expirada (ou válida quando já não é), cai sem aviso, e o site continua a pedir
 * dados sem conta: o painel fica vazio e ninguém percebe porquê. Aconteceu a 2/12 (registos da base: 70 pedidos
 * recusados em 25 minutos de um painel aberto num computador com o relógio a saltar). Em Angola há muitos
 * computadores com a pilha do relógio gasta. O KanGest já avisa («Data do computador atrasada»); o site passa a avisar
 * também.
 *
 * A hora do servidor vem do cabeçalho Date da resposta ao /version.json (lib/appVersion.js), que o site já pede ao
 * abrir e de 30 em 30 minutos: do mesmo domínio e nunca da cache (sw.js deixa-o passar).
 */

/** A partir de quanto a diferença é um problema: as sessões e os códigos contam em minutos. */
export const DESVIO_MAXIMO_MS = 2 * 60_000;

let ultimo = null;
const ouvintes = new Set();

/**
 * A diferença entre este aparelho e o servidor, em ms (positiva: o aparelho está adiantado), ou null.
 * `inicio` e `fim` são as horas locais antes e depois do pedido: conta-se a partir do meio, e o cabeçalho Date só tem
 * segundos (meio segundo de folga).
 */
export function desvioDoRelogio(cabecalhoDate, inicio, fim) {
  const servidor = Date.parse(String(cabecalhoDate || ''));
  if (!Number.isFinite(servidor) || !Number.isFinite(inicio) || !Number.isFinite(fim) || fim < inicio) return null;
  // um pedido muito lento não serve para medir
  if (fim - inicio > 30_000) return null;
  return Math.round((inicio + fim) / 2 - (servidor + 500));
}

/** Guarda a medição e avisa quem ouve (AvisoDoRelogio). */
export function registarDesvio(ms) {
  if (ms == null || !Number.isFinite(ms)) return;
  ultimo = ms;
  for (const f of ouvintes) {
    try { f(ms); } catch { /* um ouvinte que falha não pára os outros */ }
  }
}

export const desvioActual = () => ultimo;

export function aoMedirODesvio(f) {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
}

/** Para os testes. */
export function esquecerDesvio() { ultimo = null; ouvintes.clear(); }

export const relogioErrado = (ms) => ms != null && Math.abs(ms) >= DESVIO_MAXIMO_MS;

/** «3 minutos», «1 hora e 5 minutos», «2 dias», «3 anos». */
export function duracaoEmPalavras(ms) {
  const m = Math.round(Math.abs(ms) / 60_000);
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  if (m < 60) return plural(Math.max(m, 1), 'minuto', 'minutos');
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${plural(h, 'hora', 'horas')} e ${plural(m % 60, 'minuto', 'minutos')}` : plural(h, 'hora', 'horas');
  const d = Math.round(h / 24);
  if (d < 365) return plural(d, 'dia', 'dias');
  return plural(Math.round(d / 365), 'ano', 'anos');
}

/** «A hora deste aparelho está 1 hora e 5 minutos adiantada.» */
export function textoDoDesvio(ms) {
  return `A hora deste aparelho está ${duracaoEmPalavras(ms)} ${ms > 0 ? 'adiantada' : 'atrasada'}.`;
}
