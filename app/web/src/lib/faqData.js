// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os marcadores ({prazo_local}, {cidades_com_loja}, {metodos_pagamento}, {devolucao_dias}…) enchem-se com a
// configuração (lib/informacaoDaLoja.js), e {free_threshold} com o mínimo do envio grátis. O assistente tem uma cópia
// igual em supabase/functions/app/chatKnowledge.ts.
export const FAQ_SECTIONS = [
  {
    category: 'Encomendas e Envios',
    questions: [
      { question: 'Quanto tempo demora a entrega?', answer: 'A entrega ao domicílio demora {prazo_local} {cidades_com_loja} e {prazo_outras} nas outras províncias. A entrega expressa demora {prazo_expressa}, nas mesmas cidades. A contagem começa depois de a encomenda ser confirmada.' },
      { question: 'Oferecem envio grátis?', answer: 'Sim, a entrega ao domicílio é grátis para compras a partir de {free_threshold}, em todo o território nacional. O levantamento na loja é sempre grátis.' },
      { question: 'Posso acompanhar a minha encomenda?', answer: 'Sim! Use a página Rastrear Encomenda com o número e o email ou telefone da compra.' },
      { question: 'Preciso de conta para comprar?', answer: 'Não, para os livros impressos basta indicar quem recebe e como falar consigo. As edições digitais precisam de conta, porque é nela que ficam.' },
      { question: 'Posso cancelar uma encomenda?', answer: 'Sim. Enquanto não houver um pagamento e a encomenda não estiver em preparação, cancela em Perfil → Encomendas ou em Rastrear Encomenda. Nos outros casos, fale connosco.' },
      { question: 'O livro que quero está esgotado. E agora?', answer: 'Na página do livro, peça «Avise-me» e recebe um aviso na sua conta quando voltar a estar à venda.' },
    ],
  },
  {
    category: 'Devoluções',
    questions: [
      { question: 'Qual é a política de devolução?', answer: 'Aceitamos devoluções em até {devolucao_dias} a contar da entrega, desde que o livro esteja em bom estado e na embalagem original.' },
      { question: 'Como inicio uma devolução?', answer: 'Use o formulário da página de Contacto e indique o número da encomenda.' },
      { question: 'Quem paga o reenvio de uma devolução?', answer: 'Se o livro chegou danificado, incompleto ou não é o que encomendou, somos nós. Nos outros casos, combinamos consigo no momento do pedido.' },
    ],
  },
  {
    category: 'Pagamentos',
    questions: [
      { question: 'Que métodos de pagamento aceitam?', answer: 'Neste momento: {metodos_pagamento}. No checkout aparecem os que servem para a forma de entrega escolhida.' },
      { question: 'Quando é que o meu pagamento fica confirmado?', answer: 'Quando a nossa equipa ou o serviço de pagamentos o verifica. Numa transferência, envie-nos o comprovativo: sem ele não conseguimos confirmar.' },
      { question: 'Paguei por transferência. Como envio o comprovativo?', answer: 'Abra Rastrear encomenda com o número da encomenda e o email ou telefone da compra, e escolha a fotografia do talão ou o PDF do banco (até 5 MB). Só a equipa o vê: confirma o pagamento com o valor que entrou e avisa-o.' },
      { question: 'Os meus dados estão seguros?', answer: 'Sim, utilizamos ligações encriptadas e não armazenamos dados de cartão nos nossos servidores.' },
    ],
  },
  {
    category: 'Cliente da casa',
    questions: [
      { question: 'O que é ser cliente da casa?', answer: 'É ter conta e deixar a livraria trabalhar por si: lembramos os livros que recebe sempre, avisamos quando chega um do autor que segue, procuramos o que não encontra e guardamos o carrinho entre aparelhos. É grátis, e está em Cliente da casa.' },
      { question: '«Receber sempre» encomenda sozinho?', answer: 'Não. Na altura que escolheu, avisamos e deixamos o carrinho pronto. Só há encomenda se a confirmar, com o preço desse dia.' },
      { question: 'Como uso um vale?', answer: 'Com a conta aberta, escolha «Usar o vale» no carrinho. Usa-se um por compra, desconta no preço dos livros e não se troca por dinheiro. Os seus vales estão em Perfil → Cliente da casa.' },
      { question: 'Não encontro um livro. Podem procurá-lo?', answer: 'Sim. Em Cliente da casa, escreva o título em «Procuramos por si». A equipa procura e responde na sua conta.' },
      { question: 'Como deixo de receber mensagens?', answer: 'Em Perfil → Cliente da casa escolhe o que recebe e por onde. No WhatsApp, basta responder SAIR. Os avisos das suas encomendas continuam a chegar à conta.' },
    ],
  },
];

/** Onde se faz o que a resposta diz: a página das perguntas põe a ligação a seguir ao texto. */
export const FAQ_LINKS = {
  'Quanto tempo demora a entrega?': { to: '/shipping-returns#entrega', label: 'Ver os prazos e os custos' },
  'Posso acompanhar a minha encomenda?': { to: '/track', label: 'Rastrear encomenda' },
  'Posso cancelar uma encomenda?': { to: '/track', label: 'Abrir a encomenda' },
  'Qual é a política de devolução?': { to: '/shipping-returns#devolver', label: 'Ver como se devolve' },
  'Como inicio uma devolução?': { to: '/contact', label: 'Falar connosco' },
  'O que é ser cliente da casa?': { to: '/cliente-da-casa', label: 'Ver os serviços' },
  'Como uso um vale?': { to: '/shipping-returns#vales', label: 'Ver as regras dos vales' },
  'Não encontro um livro. Podem procurá-lo?': { to: '/cliente-da-casa', label: 'Pedir um livro' },
  'Como deixo de receber mensagens?': { to: '/profile?tab=casa', label: 'Escolher o que recebo' },
  'Que métodos de pagamento aceitam?': { to: '/shipping-returns#pagamento', label: 'Ver como se paga' },
};

export const FAQ_QUICK_REPLIES = FAQ_SECTIONS.flatMap((s) => s.questions);
