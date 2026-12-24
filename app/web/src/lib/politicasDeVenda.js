// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * As políticas de venda (/shipping-returns): entrega, preços, pagamento, cancelamento, devoluções e edições digitais, em
 * poucas linhas. Nenhum valor é escrito à mão: os portes são os do checkout (lib/shipping.js), os prazos e as devoluções
 * vêm das Configurações, as cidades das lojas activas e o pagamento dos métodos ligados (lib/informacaoDaLoja.js).
 *
 * As regras são as dos termos (lib/termsPolicy.js), que são a versão completa: quem mudar uma regra de encomendas,
 * pagamentos ou entregas, muda-a nos dois sítios, e actualiza as datas.
 *
 * Os blocos são os do LegalDocument: { p }, { list }, { table: { head, rows } } e { steps }.
 */

import { calcShippingCents, shippingRules } from '@/lib/shipping';
import { comoSePaga, listaOu, listaPt, prazosDeEntrega } from '@/lib/informacaoDaLoja';
import { formatCurrency } from '@/api/EcommerceApi';

export const SALES_POLICY_UPDATED = '24 de Dezembro de 2026';
export const SALES_POLICY_PATH = '/shipping-returns';

/** O preço sem quebra de linha entre «Kz» e o número. */
const kz = (cents) => formatCurrency(cents).replace(/\s/g, '\u00a0');

/** Os portes em texto. O subtotal zero lê a tabela abaixo do mínimo do envio grátis. */
export function portesEmTexto(settings = {}) {
  const custo = (metodo) => {
    const cents = calcShippingCents(metodo, 0, settings);
    return cents > 0 ? kz(cents) : 'Grátis';
  };
  const { freeThresholdCents, standardCents } = shippingRules(settings);
  return {
    normal: custo('delivery'),
    expressa: custo('express'),
    // null quando não há mínimo a dizer: o envio normal já é grátis para todos
    gratisDesde: freeThresholdCents > 0 && standardCents > 0 ? kz(freeThresholdCents) : null,
  };
}

/** O essencial, no topo da página: quatro respostas curtas, cada uma com a sua ressalva. */
export function resumoDasPoliticas(settings = {}, ctx = {}) {
  const portes = portesEmTexto(settings);
  const prazos = ctx.prazos || prazosDeEntrega(settings);
  const [primeira, ...outras] = ctx.comoSePaga || comoSePaga([]);
  return [
    { id: 'portes', titulo: 'Portes', valor: portes.normal, nota: portes.gratisDesde ? `grátis a partir de ${portes.gratisDesde}` : 'em todo o país' },
    { id: 'prazo', titulo: 'Chega em', valor: prazos.local.texto, nota: `${prazos.outras.texto} fora das cidades com loja` },
    { id: 'pagar', titulo: 'Paga', valor: primeira || 'No checkout', nota: outras.length ? `${outras.length === 1 ? 'ou ' : ''}${listaOu(outras)}` : 'como aparece no checkout' },
    { id: 'devolver', titulo: 'Devolve em', valor: prazos.devolucao, nota: 'a contar da entrega' },
  ];
}

export function salesPolicySections(settings = {}, ctx = {}) {
  const portes = portesEmTexto(settings);
  const prazos = ctx.prazos || prazosDeEntrega(settings);
  const cidades = ctx.cidades || [];
  const pagamentos = ctx.pagamentos || [];

  return [
    {
      id: 'entrega',
      title: 'Entrega e levantamento',
      blocks: [
        { table: {
          head: ['Como recebe', 'Custo', 'Prazo'],
          rows: [
            ['Em casa, nas cidades com loja', portes.normal, prazos.local.texto],
            ['Em casa, nas outras províncias', portes.normal, prazos.outras.texto],
            ['Expressa, nas cidades com loja', portes.expressa, prazos.expressa.texto],
            ['Levantar na loja', 'Grátis', 'Avisamos quando estiver pronta'],
          ],
        } },
        { list: [
          portes.gratisDesde && `**A entrega normal é grátis a partir de ${portes.gratisDesde}.** As edições digitais não contam para este valor.`,
          cidades.length > 0 && `Temos loja em [${listaPt(cidades)}](/lojas).`,
          'Os prazos são estimativas e contam a partir da confirmação da encomenda. Acompanhe-a em [Rastrear encomenda](/track), com o número e o email ou telefone da compra.',
          'Verifique a embalagem quando a receber e diga-nos logo se vier danificada.',
        ].filter(Boolean) },
      ],
    },
    {
      id: 'precos',
      title: 'Preços, promoções e stock',
      blocks: [
        { list: [
          'Os preços estão em kwanzas. Os portes aparecem à parte, e o total é sempre mostrado antes de confirmar.',
          '**Promoções:** o preço promocional aparece com o preço normal riscado ao lado. Paga o preço que estiver em vigor quando confirma a compra.',
          '**Reserva:** ao encomendar, os livros impressos ficam reservados para si. Se mesmo assim algum não estiver disponível, avisamo-lo e devolvemos o que tiver pago por ele.',
          '**Esgotado:** peça «Avise-me» na página do livro e recebe um aviso na sua conta quando voltar.',
        ] },
      ],
    },
    {
      id: 'vales',
      title: 'Vales da casa',
      blocks: [
        { p: 'Um vale é um desconto em kwanzas que fica na sua conta. Quando há regras para os ganhar, estão em [Cliente da casa](/cliente-da-casa).' },
        { list: [
          'Usa-se no carrinho, com a conta aberta, um por compra. O valor, a compra mínima e a validade aparecem em cada um.',
          'Desconta no preço dos livros, não nos portes, e nunca lhe tira a entrega grátis. O que sobrar do vale não passa para outra compra.',
          'Não se troca por dinheiro nem se passa a outra pessoa.',
          '**Se cancelar a encomenda**, o vale volta à conta com pelo menos 15 dias para o usar. Um vale ganho com essa encomenda e ainda por usar deixa de valer.',
          '**Se devolver um livro**, recebe o que pagou por ele, já com o desconto.',
        ] },
      ],
    },
    {
      id: 'pagamento',
      title: 'Pagamento',
      blocks: [
        pagamentos.length > 0
          ? { list: pagamentos.map((m) => `**${m.nome}${m.soLevantamento ? ' (no levantamento na loja)' : ''}.** ${m.instrucoes}`.trim()) }
          : { p: 'As formas de pagamento disponíveis aparecem no checkout, conforme a entrega que escolher.' },
        { p: '**Numa transferência, envie-nos o comprovativo** (a fotografia do talão ou o PDF do banco) no fim da compra ou em [Rastrear encomenda](/track). O pagamento só fica confirmado depois de verificarmos que o valor entrou na conta. Se pagar a mais ou em duplicado, devolvemos a diferença.' },
        { p: 'Uma encomenda já paga não se paga outra vez na entrega. Se lhe pedirem dinheiro, não pague e [fale connosco](/contact).' },
      ],
    },
    {
      id: 'cancelar',
      title: 'Cancelar uma encomenda',
      blocks: [
        { list: [
          '**Ainda não pagou e não está em preparação:** cancela sozinho em [Perfil → Encomendas](/profile?tab=orders) ou, sem conta, em [Rastrear encomenda](/track).',
          '**Já pagou, indicou um pagamento ou está em preparação:** [fale connosco](/contact). Tratamos do cancelamento e, se for o caso, do reembolso.',
        ] },
      ],
    },
    {
      id: 'devolver',
      title: 'Devoluções e reembolsos',
      blocks: [
        { p: `Tem **${prazos.devolucao}** a contar da entrega para devolver um livro em bom estado e na embalagem original.` },
        { steps: [
          'Escreva-nos em [Falar connosco](/contact), com o número da encomenda.',
          'Combinamos consigo a recolha ou a entrega numa das lojas.',
          'Conferimos o livro e fazemos o reembolso, sempre que possível pelo mesmo meio de pagamento.',
        ] },
        { p: 'Se o livro chegou danificado, incompleto ou não é o que encomendou, o reenvio é por nossa conta. Nas restantes devoluções, combinamos consigo no momento do pedido.' },
      ],
    },
    {
      id: 'digital',
      title: 'Edições digitais',
      blocks: [
        { list: [
          'Compram-se com conta, não têm portes e abrem em [Perfil → Biblioteca](/profile?tab=biblioteca) quando o pagamento da encomenda estiver confirmado.',
          'São para seu uso pessoal. Se o ficheiro não abrir ou não for o que comprou, [fale connosco](/contact).',
        ] },
      ],
    },
  ];
}
