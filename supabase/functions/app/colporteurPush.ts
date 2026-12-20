/**
 * Os avisos aos colportores no telemóvel (dispatchColporteurNotifications em index.ts).
 *
 * - **A oferta de uma entrega e o lembrete dela** vão pelo canal «Ofertas de entrega» do Android
 *   (`entregas`, criado na área do colportor por lib/pushNotifications.js): em destaque, com som e
 *   vibração, porque têm prazo para aceitar. Os outros avisos vão pelo canal de sempre.
 * - **Os avisos da mesma encomenda** levam a mesma etiqueta (`entrega-<encomenda>`): o lembrete
 *   substitui a oferta, e «Oferta passada a outro» tira-a, em vez de ficarem os dois no telemóvel.
 *
 * Sem nada de Deno nem de Supabase: testado no `npm test` (colporteurPush.test.ts).
 */

export type AvisoDoColportor = { channel?: "entregas"; tag?: string };

const OFERTA = /^Entrega para si\b/;
const LEMBRETE = /^Faltam \d+ min para aceitar\b/;

/** O canal e a etiqueta do aviso `n` (o título e a ligação de customer_notifications). */
export function avisoDoColportor(n: { title?: unknown; href?: unknown }): AvisoDoColportor {
  const titulo = String(n.title ?? "");
  const m = /[?&]encomenda=([A-Za-z0-9_-]{1,60})/.exec(String(n.href ?? ""));
  return {
    ...(OFERTA.test(titulo) || LEMBRETE.test(titulo) ? { channel: "entregas" as const } : {}),
    ...(m ? { tag: `entrega-${m[1]}` } : {}),
  };
}
