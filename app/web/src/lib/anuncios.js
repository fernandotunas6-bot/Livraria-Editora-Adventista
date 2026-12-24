// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * A publicidade da livraria no site (docs/PUBLICIDADE.md; migrações 20261130150000 e 20261224090000). Aqui ficam as regras, sem React:
 * os modelos, os estilos de cores, as posições, os modelos prontos, a escolha do anúncio de cada espaço e as contas
 * do preço. Os desenhos estão em components/anuncios/Anuncio.jsx.
 */

/** Os modelos: o desenho de cada anúncio. `campos` são os textos que se trocam no painel. */
export const MODELOS = {
  livro: {
    nome: 'Livro em destaque',
    descricao: 'A capa de um livro do catálogo a flutuar, com o preço e a promoção de agora.',
    campos: ['etiqueta', 'titulo', 'texto', 'botao'],
  },
  rosto: {
    nome: 'Rosto',
    descricao: 'Uma pessoa real (um colportor que autorizou, ou uma fotografia carregada) com uma frase.',
    campos: ['etiqueta', 'titulo', 'texto', 'legenda', 'botao', 'link'],
  },
  campanha: {
    nome: 'Campanha',
    descricao: 'Um título grande sobre cores em movimento, com uma imagem se quiser.',
    campos: ['etiqueta', 'titulo', 'texto', 'botao', 'link'],
  },
  app: {
    nome: 'A aplicação',
    descricao: 'O telemóvel com a aplicação da livraria e as lojas onde se instala.',
    campos: ['etiqueta', 'titulo', 'texto', 'botao'],
  },
  faixa: {
    nome: 'Faixa',
    descricao: 'Uma linha com brilho, para um aviso rápido.',
    campos: ['etiqueta', 'titulo', 'botao', 'link'],
  },
};

/** Os nomes dos campos no painel, e o máximo de caracteres de cada um. */
export const CAMPOS = {
  etiqueta: { nome: 'Etiqueta', max: 32, exemplo: 'Novidade' },
  titulo: { nome: 'Título', max: 90, exemplo: 'O livro que muda famílias' },
  texto: { nome: 'Texto', max: 220, exemplo: 'Uma frase curta que convida a carregar.' },
  legenda: { nome: 'Legenda da pessoa', max: 80, exemplo: 'Ana, colportora no Huambo' },
  botao: { nome: 'Botão', max: 28, exemplo: 'Ver o livro' },
  link: { nome: 'Ligação do botão', max: 300, exemplo: '/colportor/candidatura' },
};

/**
 * Os estilos de cores. Cada um tem o fundo, a cor de destaque (o botão, a etiqueta, o brilho), o texto e as auroras
 * que se mexem por trás. Cores fortes, com contraste para o texto branco (o «ouro» e o «coral» usam texto escuro).
 */
export const ESTILOS = {
  noite: {
    nome: 'Noite dourada', fundo: 'linear-gradient(135deg,#090d24 0%,#18215a 52%,#3d1b63 100%)',
    destaque: '#f7c548', sobreDestaque: '#1a1033', texto: '#ffffff', suave: 'rgba(255,255,255,.76)',
    auroras: ['#6d5dfc', '#f7c548', '#e2559b'],
  },
  oceano: {
    nome: 'Oceano', fundo: 'linear-gradient(135deg,#02263f 0%,#05608a 50%,#00a3a3 100%)',
    destaque: '#7ff5e0', sobreDestaque: '#02263f', texto: '#ffffff', suave: 'rgba(255,255,255,.78)',
    auroras: ['#00e5ff', '#2f6bff', '#7ff5e0'],
  },
  coral: {
    nome: 'Coral', fundo: 'linear-gradient(135deg,#ff4d6d 0%,#ff7a59 50%,#ffc46b 100%)',
    destaque: '#2a0f3d', sobreDestaque: '#ffffff', texto: '#2a0f3d', suave: 'rgba(42,15,61,.78)',
    auroras: ['#ffe066', '#ff2e63', '#ffffff'],
  },
  esmeralda: {
    nome: 'Esmeralda', fundo: 'linear-gradient(135deg,#01261e 0%,#065f46 52%,#0fb981 100%)',
    destaque: '#fde68a', sobreDestaque: '#01261e', texto: '#ffffff', suave: 'rgba(255,255,255,.78)',
    auroras: ['#34d399', '#fde68a', '#0ea5e9'],
  },
  ouro: {
    nome: 'Ouro', fundo: 'linear-gradient(135deg,#fff3c4 0%,#f8c94a 48%,#d98a0b 100%)',
    destaque: '#3a1d00', sobreDestaque: '#fff3c4', texto: '#2b1600', suave: 'rgba(43,22,0,.78)',
    auroras: ['#ffffff', '#ff9f1c', '#ffe066'],
  },
  vinho: {
    nome: 'Vinho', fundo: 'linear-gradient(135deg,#22040f 0%,#7a1238 52%,#e0245e 100%)',
    destaque: '#ffd1dc', sobreDestaque: '#22040f', texto: '#ffffff', suave: 'rgba(255,255,255,.78)',
    auroras: ['#ff4d8d', '#ffb86b', '#9b5cff'],
  },
  marca: {
    nome: 'Cores da livraria', fundo: 'linear-gradient(135deg,#0a1f3a 0%,#1b355e 52%,#0e9cc8 100%)',
    destaque: '#f2b705', sobreDestaque: '#0a1f3a', texto: '#ffffff', suave: 'rgba(255,255,255,.78)',
    auroras: ['#0e9cc8', '#f2b705', '#5b8def'],
  },
};

/**
 * Os espaços do site, por página (`grupo`, no painel). `formato`: o desenho que o espaço pede.
 * - «bloco»: a banda grande do início;
 * - «compacto»: um cartão numa coluna, ou uma banda fina quando há largura (não empurra os livros para baixo);
 * - «lateral» e «flutuante»: a coluna das margens e o cartão no canto.
 */
export const POSICOES = {
  'inicio-topo': { nome: 'Por baixo do slider', formato: 'bloco', grupo: 'Início' },
  'inicio-meio': { nome: 'Entre os destaques e o catálogo', formato: 'bloco', grupo: 'Início' },
  'inicio-descoberta': { nome: 'Antes de «Mais para si»', formato: 'compacto', grupo: 'Início' },
  'inicio-fim': { nome: 'Antes do rodapé', formato: 'bloco', grupo: 'Início' },
  'loja-topo': { nome: 'Por cima dos livros', formato: 'compacto', grupo: 'Loja' },
  'loja-meio': { nome: 'Entre os livros', formato: 'compacto', grupo: 'Loja' },
  produto: { nome: 'Página do livro, por baixo da descrição', formato: 'compacto', grupo: 'Loja' },
  biblioteca: { nome: 'Biblioteca, a seguir às áreas', formato: 'compacto', grupo: 'Outras páginas' },
  coluna: { nome: 'Lojas, coleções, Comunidade, ajuda e políticas', formato: 'compacto', grupo: 'Outras páginas' },
  lateral: { nome: 'As margens vazias dos ecrãs largos', formato: 'lateral', grupo: 'Em todas as páginas' },
  flutuante: { nome: 'Cartão flutuante no canto do ecrã', formato: 'flutuante', grupo: 'Em todas as páginas' },
};

/** O nome de um espaço com a página («Início: antes do rodapé»), para as listas do painel. */
export function nomeDoEspaco(id) {
  const p = POSICOES[id];
  if (!p) return id;
  return ['Início', 'Loja'].includes(p.grupo) ? `${p.grupo}: ${p.nome.charAt(0).toLowerCase()}${p.nome.slice(1)}` : p.nome;
}

/** Os espaços agrupados pela página, pela ordem de POSICOES: [[grupo, [[id, espaço], …]], …]. */
export function espacosPorGrupo() {
  const grupos = new Map();
  for (const par of Object.entries(POSICOES)) {
    const { grupo } = par[1];
    if (!grupos.has(grupo)) grupos.set(grupo, []);
    grupos.get(grupo).push(par);
  }
  return [...grupos.entries()];
}

/** O que se pode escrever no `link`: um caminho do site («/loja») ou um endereço https. O resto fica de fora. */
export function linkSeguro(link) {
  const l = String(link || '').trim();
  if (/^\/(?!\/)[^\s]*$/.test(l)) return l;
  if (/^https:\/\/[^\s/$.?#].[^\s]*$/i.test(l)) return l;
  return '';
}

/** O destino do botão: o link escrito; no livro, a página do livro; na app, /app; senão, nada. */
export function destinoDoAnuncio(anuncio) {
  const c = anuncio?.conteudo || {};
  const proprio = linkSeguro(c.link);
  if (proprio) return proprio;
  if (anuncio?.modelo === 'livro' && c.livro?.id) return `/product/${encodeURIComponent(c.livro.id)}`;
  if (anuncio?.modelo === 'app') return '/app';
  if (anuncio?.modelo === 'rosto' && c.colportor_id) return '/colportor/candidatura';
  return '';
}

/** O preço do livro: { preco, promocao, desconto } (o desconto em %, inteiro; sem promoção, null). */
export function precoDoLivro(livro) {
  const preco = Number(livro?.price) || 0;
  const promo = Number(livro?.sale_price);
  const temPromocao = Number.isFinite(promo) && promo > 0 && promo < preco;
  return {
    preco,
    promocao: temPromocao ? promo : null,
    desconto: temPromocao ? Math.round((1 - promo / preco) * 100) : null,
  };
}

/** «Kz 12 000», como o resto do site. */
export function kz(valor) {
  const n = Math.round(Number(valor) || 0);
  return `Kz ${new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 0, useGrouping: 'always' }).format(n).replace(/\s/g, ' ')}`;
}

/** Um número de 0 a 1 a partir de um texto (sempre o mesmo para o mesmo texto), para rodar os anúncios. */
function sorteio(texto) {
  let h = 2166136261;
  for (const ch of String(texto)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

/**
 * O anúncio de um espaço: entre os que lá podem aparecer, os de mais prioridade; entre esses, um que roda com a
 * `semente` (o dia e a visita), para não ser sempre o mesmo. `excluir`: ids já mostrados nesta página. As sugestões
 * automáticas têm menos prioridade do que qualquer anúncio da equipa e rodam também com a `pagina`: cada página sugere
 * uma coisa diferente.
 */
export function escolherAnuncio(lista, posicao, { semente = '', excluir = [], semLivro = '', pagina = '' } = {}) {
  // `semLivro`: a página de um livro não anuncia esse mesmo livro
  const livroDe = (a) => (a?.modelo === 'livro' ? String(a.conteudo?.livro?.id ?? '') : '');
  // a promoção automática de um livro que a equipa já anunciou nesta página não o repete
  const livrosFora = new Set([semLivro && String(semLivro), ...(lista || []).filter((a) => excluir.includes(a?.id)).map(livroDe)].filter(Boolean));
  const ali = (lista || []).filter((a) => a?.posicoes?.includes(posicao) && !excluir.includes(a.id) && !(livroDe(a) && livrosFora.has(livroDe(a))));
  if (!ali.length) return null;
  const topo = Math.max(...ali.map((a) => Number(a.prioridade) || 0));
  const candidatos = ali.filter((a) => (Number(a.prioridade) || 0) === topo);
  const chave = candidatos[0].automatico ? `${semente}|${posicao}|${pagina}` : `${semente}|${posicao}`;
  return candidatos[Math.floor(sorteio(chave) * candidatos.length)] || candidatos[0];
}

/** Os espaços que ficam por cima de cada um, na mesma página. */
const ESPACOS_ACIMA = {
  'inicio-meio': ['inicio-topo'],
  'inicio-descoberta': ['inicio-topo', 'inicio-meio'],
  'inicio-fim': ['inicio-topo', 'inicio-meio', 'inicio-descoberta'],
  'loja-meio': ['loja-topo'],
};

/**
 * O anúncio de um espaço sem repetir o dos espaços de cima da mesma página. Cada espaço refaz a escolha dos de cima
 * (para a mesma semente, é sempre a mesma), sem precisar de saber o que os outros mostram. Um anúncio marcado nos
 * espaços do início aparece só no primeiro; os de baixo levam outro, ou ficam vazios.
 */
export function anuncioDoEspaco(lista, posicao, { excluir = [], ...resto } = {}) {
  const ja = [...excluir];
  for (const acima of ESPACOS_ACIMA[posicao] || []) {
    const a = escolherAnuncio(lista, acima, { ...resto, excluir: ja });
    if (a) ja.push(a.id);
  }
  return escolherAnuncio(lista, posicao, { ...resto, excluir: ja });
}

/** O estado de um anúncio no painel: 'activo', 'agendado', 'terminado', 'desligado' ou 'sem-espaco'. */
export function estadoDoAnuncio(a, agora = Date.now()) {
  if (!a?.activo) return 'desligado';
  if (!a.posicoes?.length) return 'sem-espaco';
  if (a.inicio && Date.parse(a.inicio) > agora) return 'agendado';
  if (a.fim && Date.parse(a.fim) <= agora) return 'terminado';
  return 'activo';
}

export const ESTADOS = {
  activo: { nome: 'No ar', tom: 'green' },
  agendado: { nome: 'Agendado', tom: 'blue' },
  terminado: { nome: 'Terminou', tom: 'muted' },
  desligado: { nome: 'Desligado', tom: 'muted' },
  'sem-espaco': { nome: 'Sem espaço escolhido', tom: 'amber' },
};

/**
 * O anúncio como a anuncios_publicos() o devolveria, para a pré-visualização do painel: com o livro escolhido e o
 * colportor escolhido (o primeiro nome, a fotografia e a província), sem gravar nada.
 */
export function previsaoDoAnuncio(anuncio, { livro = null, colportor = null } = {}) {
  const conteudo = { ...(anuncio?.conteudo || {}) };
  delete conteudo.livro;
  delete conteudo.colportor;
  if (anuncio?.modelo === 'livro' && livro) conteudo.livro = livro;
  if (conteudo.colportor_id && colportor) {
    const provincia = String(colportor.provincia || colportor.province_id || '').replace(/-/g, ' ');
    conteudo.colportor = {
      nome: String(colportor.full_name || colportor.nome || '').trim().split(/\s+/)[0] || '',
      foto: colportor.photo || colportor.foto || '',
      provincia: provincia ? provincia.charAt(0).toUpperCase() + provincia.slice(1) : '',
    };
  }
  return { ...anuncio, id: anuncio?.id || 'previsao', conteudo };
}

/** O que falta para gravar um anúncio. Devolve { campo: mensagem }. */
export function validarAnuncio(a) {
  const erros = {};
  if (!String(a?.nome || '').trim()) erros.nome = 'Dê um nome ao anúncio (só a equipa o vê).';
  if (!MODELOS[a?.modelo]) erros.modelo = 'Escolha um modelo.';
  if (!ESTILOS[a?.estilo]) erros.estilo = 'Escolha um estilo.';
  const c = a?.conteudo || {};
  if (a?.modelo === 'livro' && !c.produto_id) erros.produto_id = 'Escolha o livro.';
  if (a?.modelo === 'rosto' && !c.colportor_id && !c.imagem) erros.imagem = 'Escolha um colportor ou carregue uma fotografia.';
  if (['campanha', 'faixa', 'rosto'].includes(a?.modelo) && !String(c.titulo || '').trim()) erros.titulo = 'Escreva o título.';
  if (c.link && !linkSeguro(c.link)) erros.link = 'Use um caminho do site (/loja) ou um endereço https.';
  for (const [k, def] of Object.entries(CAMPOS)) {
    if (String(c[k] || '').length > def.max) erros[k] = `No máximo ${def.max} caracteres.`;
  }
  if (a?.inicio && a?.fim && Date.parse(a.fim) <= Date.parse(a.inicio)) erros.fim = 'O fim tem de ser depois do início.';
  return erros;
}

/**
 * Os modelos prontos: um modelo, um estilo e os textos de exemplo. No painel, escolhe-se um e trocam-se só os
 * elementos (o livro, a fotografia, os textos e as cores).
 */
export const MODELOS_PRONTOS = [
  {
    id: 'livro-do-mes', nome: 'Livro do mês', modelo: 'livro', estilo: 'noite', posicoes: ['inicio-meio', 'lateral'],
    conteudo: { etiqueta: 'Livro do mês', titulo: '', texto: 'Uma leitura para toda a família, escolhida pela livraria.', botao: 'Ver o livro' },
  },
  {
    id: 'promocao', nome: 'Promoção de um livro', modelo: 'livro', estilo: 'coral', posicoes: ['loja-topo', 'flutuante'],
    conteudo: { etiqueta: 'Promoção', titulo: '', texto: 'Só por pouco tempo, nas lojas e no site.', botao: 'Aproveitar' },
  },
  {
    id: 'seja-colportor', nome: 'Seja colportor', modelo: 'rosto', estilo: 'ouro', posicoes: ['inicio-fim', 'lateral'],
    conteudo: {
      etiqueta: 'Colportagem', titulo: 'Leve a esperança de casa em casa',
      texto: 'Junte-se aos colportores da livraria: formação, livros à consignação e a sua percentagem.',
      botao: 'Quero ser colportor', link: '/colportor/candidatura', tratamento: 'natural',
    },
  },
  {
    id: 'conheca-o-colportor', nome: 'O colportor da sua igreja', modelo: 'rosto', estilo: 'oceano', posicoes: ['produto', 'lateral'],
    conteudo: {
      etiqueta: 'Perto de si', titulo: 'Os livros chegam pelas mãos de quem conhece',
      texto: 'Os colportores entregam as encomendas na sua zona.', botao: 'Saber mais', link: '/colportor/candidatura',
      tratamento: 'duotom',
    },
  },
  {
    id: 'campanha', nome: 'Campanha do mês', modelo: 'campanha', estilo: 'esmeralda', posicoes: ['inicio-topo'],
    conteudo: { etiqueta: 'Este mês', titulo: 'Leia mais, viva melhor', texto: 'Livros para crescer na fé, na família e na saúde.', botao: 'Ver a loja', link: '/shop' },
  },
  {
    id: 'evento', nome: 'Evento na loja', modelo: 'campanha', estilo: 'vinho', posicoes: ['inicio-meio', 'flutuante'],
    conteudo: { etiqueta: 'Sábado à tarde', titulo: 'Feira do livro na loja do Huambo', texto: 'Autores, descontos e livros para as crianças.', botao: 'Ver as lojas', link: '/lojas' },
  },
  {
    id: 'app', nome: 'A aplicação', modelo: 'app', estilo: 'marca', posicoes: ['inicio-fim', 'lateral'],
    conteudo: { etiqueta: 'Grátis', titulo: 'A livraria no seu telemóvel', texto: 'Encomende em segundos e acompanhe as entregas.', botao: 'Instalar a aplicação' },
  },
  {
    id: 'aviso', nome: 'Aviso rápido', modelo: 'faixa', estilo: 'noite', posicoes: ['inicio-topo', 'loja-topo'],
    conteudo: { etiqueta: 'Novidade', titulo: 'Entregas ao domicílio pelos colportores', botao: 'Saber mais', link: '/faq' },
  },
];
