// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O aviso que a equipa manda ao cliente pelo WhatsApp, já escrito conforme o ponto da encomenda. O email é opcional na compra e
// pode estar desligado na loja: sem isto, quem só deu o telefone não sabia que os livros já estavam prontos a levantar. É a
// pessoa da equipa que envia, no WhatsApp dela; aqui só se escreve o texto. As frases seguem as do servidor
// (STATUS_COPY em supabase/functions/app/emailTemplates.ts).

import { CANONICAL_ORIGIN } from '@/lib/canonicalHost';
import { kwanza } from '@/lib/money';
import { formatOrderNumber, isDigitalOrder, isPickupOrder, orderPaymentLabel, orderPickupStore } from '@/lib/orderUtils';
import { deliveryNeedsPayment, isCancelledOrder, netReceived, outstanding } from '@/lib/payments';

/** Como começa a nota que fica no histórico; com o título do aviso a seguir, sabe-se se este passo já foi avisado. */
const NOTA = 'Aviso ao cliente pelo WhatsApp: ';
export const notaDoAviso = (titulo) => `${NOTA}${titulo}.`;

/** A última vez que alguém avisou o cliente deste mesmo passo (as linhas vêm de public.encomenda_historico), ou null. */
export function jaAvisado(linhas, titulo) {
  const nota = notaDoAviso(titulo);
  return (linhas || []).filter((l) => l.resumo === nota).sort((a, b) => new Date(b.at) - new Date(a.at))[0] || null;
}

const dataLonga = (v) => {
  const d = v ? new Date(`${String(v).slice(0, 10)}T12:00:00`) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' }) : '';
};

/** Em que ponto está: o título (curto, para a equipa) e a frase para o cliente. */
function ponto(o, { upfront }) {
  const levantar = isPickupOrder(o);
  const entrega = String(o.delivery_status || 'received');
  const numero = formatOrderNumber(o);
  if (isCancelledOrder(o)) return ['Encomenda cancelada', `A sua encomenda ${numero} foi cancelada.`];
  if (isDigitalOrder(o)) {
    return o.payment_status === 'paid'
      ? ['Livro na biblioteca', `O pagamento da encomenda ${numero} está confirmado: o livro já abre na sua conta, em Biblioteca.`]
      : ['Falta pagar', `Recebemos a sua encomenda ${numero}. O livro abre na sua conta assim que o pagamento for confirmado.`];
  }
  if (o.status === 'delivered' || entrega === 'delivered') {
    return levantar
      ? ['Levantada', `A sua encomenda ${numero} foi levantada. Obrigado pela sua compra, e boa leitura!`]
      : ['Entregue', `A sua encomenda ${numero} foi entregue. Obrigado pela sua compra, e boa leitura!`];
  }
  if (['shipped', 'in_transit', 'out_for_delivery'].includes(entrega)) {
    if (levantar) {
      const loja = orderPickupStore(o);
      return ['Pronta a levantar', `A sua encomenda ${numero} está pronta. Já a pode levantar${loja ? ` em: ${loja}` : ' na loja'}. Basta dizer o número da encomenda.`];
    }
    return entrega === 'out_for_delivery'
      ? ['Saiu para entrega', `A sua encomenda ${numero} saiu para entrega e deve chegar hoje. Tenha o telefone por perto, por favor.`]
      : ['A caminho', `A sua encomenda ${numero} já saiu da nossa loja e vai a caminho.`];
  }
  if (upfront && o.payment_status !== 'awaiting_confirmation' && deliveryNeedsPayment(o)) {
    return ['Falta pagar', `Recebemos a sua encomenda ${numero}. Assim que o pagamento for confirmado, preparamos os seus livros.`];
  }
  if (entrega === 'preparing') return ['A preparar', `Estamos a separar e a embalar os livros da sua encomenda ${numero}.`];
  if (o.payment_status === 'paid') return ['Pagamento confirmado', `Recebemos o pagamento da sua encomenda ${numero}. Vamos preparar os seus livros.`];
  if (entrega === 'confirmed' || o.status === 'confirmed') return ['Encomenda confirmada', `A sua encomenda ${numero} está confirmada e vai para preparação.`];
  return ['Encomenda recebida', `Recebemos a sua encomenda ${numero}. Confirmamos em breve.`];
}

/** A linha do dinheiro, só quando o cliente tem alguma coisa a pagar ou a receber de volta. */
function dinheiro(o, { upfront }) {
  if (isCancelledOrder(o)) {
    const devolver = netReceived(o);
    return devolver > 0 ? `Vamos tratar da devolução de ${kwanza(devolver)}.` : '';
  }
  if (!deliveryNeedsPayment(o)) return '';
  if (o.payment_status === 'awaiting_confirmation') return 'Estamos a confirmar o pagamento que nos indicou.';
  const falta = kwanza(outstanding(o));
  if (upfront) return `Valor a pagar: ${falta}${orderPaymentLabel(o) ? ` (${orderPaymentLabel(o)})` : ''}. Depois de pagar, envie o comprovativo na página da encomenda.`;
  if (o.status === 'delivered' || o.delivery_status === 'delivered') return `Falta pagar: ${falta}.`;
  return `A pagar ${isPickupOrder(o) ? 'quando levantar' : 'na entrega'}: ${falta}.`;
}

/**
 * O aviso para o ponto em que a encomenda está: `titulo`, para a equipa saber o que vai dizer, e `texto`, a mensagem inteira.
 * `upfront`: o método paga-se antes do envio (transferência, Multicaixa), como em customerOrderStage.
 */
export function avisoDaEncomenda(o, { upfront = false, assinatura = 'Livraria Adventista', site = CANONICAL_ORIGIN } = {}) {
  const [titulo, frase] = ponto(o, { upfront });
  const nome = String(o.customer_name || '').trim().split(/\s+/)[0];
  const emCaminho = !isPickupOrder(o) && ['confirmed', 'preparing', 'shipped', 'in_transit'].includes(String(o.delivery_status || ''));
  const previsao = emCaminho && !isCancelledOrder(o) ? dataLonga(o.estimated_delivery) : '';
  const texto = [
    `Olá${nome ? `, ${nome}` : ''}! ${frase}`,
    previsao ? `Chegada prevista: ${previsao}.` : '',
    dinheiro(o, { upfront }),
    // Só o número vai no endereço: o contacto pede-o a página (TrackOrderPage.jsx).
    isCancelledOrder(o) ? 'Se tiver alguma dúvida, responda a esta mensagem.' : `Acompanhe aqui: ${site}/track?encomenda=${encodeURIComponent(formatOrderNumber(o))}`,
    assinatura,
  ].filter(Boolean).join('\n\n');
  return { titulo, texto };
}
