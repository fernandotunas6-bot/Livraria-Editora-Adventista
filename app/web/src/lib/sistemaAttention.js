// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { accountHref } from '@/lib/siteAreas';

export const ADIADO = 'livraria:segundo-passo-adiado';
export const DIAS_ADIADO = 30;

/**
 * O que falta ligar no próprio sistema, para o «Precisa de atenção» do Início (a forma de lib/editoraAttention.js):
 * - o email da loja desligado, a quem gere as configurações;
 * - a conta de administrador só com a palavra-passe, ao próprio. O segundo passo é opcional (decisão do dono a 30/11): é uma
 *   sugestão, que se adia por 30 dias, e nunca impede de entrar.
 * `mensagens` é o GET /messaging/status; `mfa`, o staff_mfa_status(). O que não se sabe (null) não se diz.
 */
export function sistemaAttention({ podeConfigurar = false, isAdmin = false, mensagens = null, mfa = null, adiadoEm = 0, agora = Date.now() } = {}) {
  const items = [];
  if (podeConfigurar && mensagens?.email && !(mensagens.email.enabled && mensagens.email.ready !== false)) {
    items.push({
      id: 'sistema-email-desligado',
      severity: 'warning',
      title: 'Os clientes não recebem emails da loja',
      detail: 'As confirmações, os avisos da encomenda e os recibos não saem. Liga-se passo a passo.',
      action: { section: 'settings', view: 'messaging' },
    });
  }
  const adiado = agora - (Number(adiadoEm) || 0) < DIAS_ADIADO * 86400000;
  if (isAdmin && mfa?.staff === true && mfa.has_factor === false && mfa.obrigatoria === false && !adiado) {
    items.push({
      id: 'sistema-segundo-passo',
      severity: 'info',
      title: 'A sua conta de administrador abre só com a palavra-passe',
      detail: 'Com o código do telemóvel, uma palavra-passe roubada não chega para entrar. Leva um minuto.',
      action: { href: accountHref('security') },
      adiavel: true,
    });
  }
  return items;
}
