// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Os serviços da livraria que preenchem um espaço de publicidade quando a equipa não tem um anúncio para ele
 * (docs/PUBLICIDADE.md, «Sugestões automáticas»). Ficam ao lado das promoções do catálogo, que vêm da base de dados com a
 * mesma marca `automatico`. Só entram aqui páginas que existem e o que elas fazem mesmo.
 *
 * `nas`: as páginas onde não faz sentido sugerir isto (a própria, e as que já falam do mesmo).
 */
export const ESPACOS_COM_SUGESTOES = ['inicio-descoberta', 'loja-meio', 'biblioteca', 'coluna'];

const SERVICOS = [
  {
    id: 'servico-biblioteca', estilo: 'oceano', nas: /^\/(biblioteca|ler)(\/|$)/,
    conteudo: {
      icone: 'biblioteca', etiqueta: 'Grátis', titulo: 'Leia na Biblioteca',
      texto: 'Ellen G. White, Bíblia, profecia, saúde e a lição da Escola Sabatina, em PDF.', botao: 'Abrir a Biblioteca', link: '/biblioteca',
    },
  },
  {
    id: 'servico-planos', estilo: 'esmeralda', nas: /^\/leitura(\/|$)/,
    conteudo: {
      icone: 'plano', etiqueta: 'Planos de leitura', titulo: 'Um livro por partes, ao seu ritmo',
      texto: 'Escolha o livro, os dias e a hora. O plano divide-o e lembra-lhe a parte de hoje.', botao: 'Começar um plano', link: '/leitura',
    },
  },
  {
    id: 'servico-lojas', estilo: 'marca', nas: /^\/(lojas|contact)(\/|$)/,
    conteudo: {
      icone: 'loja', etiqueta: 'Levantar na loja', titulo: 'Encomende aqui, levante perto de si',
      texto: 'Veja as lojas, os horários e os livros que cada uma tem.', botao: 'Ver as lojas', link: '/lojas',
    },
  },
  {
    id: 'servico-colportor', estilo: 'ouro', nas: /^\/colportor(\/|$)/,
    conteudo: {
      icone: 'colportor', etiqueta: 'Colportagem', titulo: 'Quer ser colportor?',
      texto: 'Leve livros às famílias da sua zona e ganhe uma percentagem de cada venda.', botao: 'Candidatar-me', link: '/colportor/candidatura',
    },
  },
  {
    id: 'servico-comunidade', estilo: 'noite', nas: /^\/comunidade(\/|$)/,
    conteudo: {
      icone: 'comunidade', etiqueta: 'Comunidade', titulo: 'Converse sobre o que está a ler',
      texto: 'Cite uma passagem, faça uma pergunta ou recomende um livro.', botao: 'Entrar na conversa', link: '/comunidade',
    },
  },
];

/** As sugestões de serviços para a página `pathname`, na forma dos anúncios (lib/anuncios.js). */
export function sugestoesDeServicos(pathname = '') {
  return SERVICOS.filter((s) => !s.nas.test(String(pathname || ''))).map((s) => ({
    id: s.id, modelo: 'campanha', estilo: s.estilo, automatico: true, prioridade: -1000, posicoes: ESPACOS_COM_SUGESTOES, conteudo: s.conteudo,
  }));
}
