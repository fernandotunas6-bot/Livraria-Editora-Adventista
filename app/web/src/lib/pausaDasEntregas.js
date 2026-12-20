/**
 * A pausa nas entregas do colportor (migração 20261201160000, rota /colportores/entregas/pausa): as opções da área do
 * colportor e a hora em que cada uma acaba. No fim, volta a receber ofertas sozinho.
 */
export const PAUSAS = [
  { id: '2h', label: '2 horas' },
  { id: 'amanha', label: 'Até amanhã às 8h' },
  { id: '3dias', label: '3 dias' },
];

/** A hora (ISO) em que acaba a pausa `id`, a contar de `agora`. */
export function fimDaPausa(id, agora = new Date()) {
  const t = new Date(agora.getTime());
  if (id === '2h') return new Date(t.getTime() + 2 * 3600_000).toISOString();
  if (id === 'amanha') {
    t.setDate(t.getDate() + 1);
    t.setHours(8, 0, 0, 0);
    return t.toISOString();
  }
  if (id === '3dias') return new Date(t.getTime() + 3 * 24 * 3600_000).toISOString();
  throw new Error(`Pausa desconhecida: ${id}`);
}

/** O que se diz depois de pôr a pausa: até quando, e as ofertas à espera que passaram ao seguinte. */
export function mensagemDaPausa(r, quando) {
  if (!r?.paused_until) return 'Volta a receber entregas';
  const passadas = Number(r.passed) || 0;
  const resto = passadas === 1
    ? ' A oferta que tinha à espera passou ao colportor seguinte.'
    : passadas > 1 ? ` As ${passadas} ofertas que tinha à espera passaram ao colportor seguinte.` : '';
  return `Em pausa até ${quando(r.paused_until)}.${resto}`;
}
