// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * O que acontece a seguir, conforme a compra: quem vai buscar os livros à loja lia que lhos íamos levar a casa, e quem comprou
 * a edição digital esperava por uma entrega.
 */
export function proximosPassos({ isWhatsApp = false, payLater = false, envio = 'delivery', loja = '' }) {
  const fim = envio === 'pickup'
    ? { title: 'Levantamento', desc: `Avisamos quando estiver pronta. Levante-a em ${loja || 'loja'} com o número da encomenda.` }
    : envio === 'digital'
      ? { title: 'Na sua biblioteca', desc: 'Com o pagamento confirmado, o livro abre em Perfil → Biblioteca.' }
      : { title: 'Entrega', desc: 'Ligamos para combinar a entrega na sua morada.' };
  const passos = isWhatsApp
    ? [
        { title: 'WhatsApp', desc: 'A equipa confirma a disponibilidade e a forma de pagamento na conversa.' },
        { title: 'Pagamento', desc: 'Pague como combinado (Multicaixa, transferência ou outro).' },
      ]
    : [
        ...(payLater ? [{ title: 'Pagamento', desc: 'Pague como indicado em cima. Os livros ficam reservados.' }] : []),
        { title: 'Confirmação', desc: envio === 'digital' ? 'Confirmamos o pagamento.' : 'Verificamos a encomenda e o stock em 1 a 2 dias úteis.' },
        ...(envio === 'digital' ? [] : [{ title: 'Preparação', desc: envio === 'pickup' ? 'Os livros são separados para si.' : 'Os livros são embalados para envio.' }]),
      ];
  return [...passos, fim].map((p, i) => ({ step: i + 1, ...p }));
}
