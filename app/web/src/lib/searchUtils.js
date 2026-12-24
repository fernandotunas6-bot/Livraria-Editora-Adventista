// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { looksLikeProductCode, normalizeProductCode, productTypeLabel } from '@/lib/productTypes';
/**
 * Texto comparável: sem maiúsculas e sem acentos.
 *
 * Num catálogo português isto não é um extra. Quem escreve no telemóvel raramente põe
 * acentos, e sem esta normalização "educacao" não encontrava "Educação", "fe" não encontrava
 * "Fé" e "profecia" não encontrava "Profecía". A decomposição separa a letra do acento, e o
 * intervalo `\u0300-\u036f` apanha os sinais soltos que ficam.
 */
export function normalizeForSearch(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function editDistanceAtMostOne(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + Number(i < a.length || j < b.length) <= 1;
}

/**
 * A mesma palavra em todas as grafias do português que se vêem no catálogo e na boca de quem procura: «actividade» e
 * «atividade», «baptismo» e «batismo», «lições» e «lição». Serve só para comparar; nunca aparece a ninguém.
 */
const raiz = (palavra) => palavra
  .replace(/c([ct])(?=[aeiou])/g, '$1').replace(/p([ct])(?=[aeiou])/g, '$1')
  .replace(/oes$/, 'ao').replace(/aes$/, 'ao');

/** Palavras que não dizem o que se procura: em «livros sobre a fé» conta «livros» e «fé». */
const LIGACOES = new Set(['a', 'o', 'e', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'em', 'na', 'no', 'nas', 'nos', 'um', 'uma', 'com', 'por', 'para', 'sobre', 'que']);

/** As palavras de um termo de pesquisa que contam. Só ligações («de»)? Então contam elas. */
function palavrasDoTermo(termo) {
  const todas = normalizeForSearch(termo).split(' ').filter(Boolean);
  const uteis = todas.filter((t) => !LIGACOES.has(t));
  return uteis.length ? uteis : todas;
}

/**
 * A palavra procurada está no texto? Conta o início das palavras, e não o meio: «fé» aparecia em «oferta» e «diferente»,
 * e a pesquisa devolvia metade do catálogo. Com uma ou duas letras, só a palavra inteira. Os números continuam a contar em
 * qualquer sítio (o fim de um ISBN, de um telefone ou de uma referência). A partir de cinco letras, perdoa-se uma trocada
 * ou a mais, desde que a primeira bata certo: «mente» não é «gente».
 */
function tokenMatches(text, token) {
  if (/\d/.test(token) && text.includes(token)) return true;
  const procurada = raiz(token);
  return text.split(' ').some((palavra) => {
    if (palavra === token) return true;
    const w = raiz(palavra);
    if (token.length < 3) return w === procurada;
    return w.startsWith(procurada) || palavra.startsWith(token)
      || (procurada.length >= 5 && w.length >= 5 && w[0] === procurada[0] && editDistanceAtMostOne(w, procurada));
  });
}

/** Pesquisa por palavras sem acentos, tolerando prefixos e um erro simples de escrita. */
export function matchesTokenizedSearch(haystack, query) {
  if (!query?.trim()) return true;
  const text = normalizeForSearch(haystack);
  return palavrasDoTermo(query).every((token) => tokenMatches(text, token));
}

export function buildProductSearchHaystack(product) {
  return [
    product.title,
    product.book_code ? product.book_code.replace('-', '') : '',
    productTypeLabel(product.product_type),
    product.subtitle,
    product.description,
    product.book_code,
    product.isbn,
    product.sku,
    product.seo_keywords,
    product.publisher,
    product.collection_title,
    product.language,
    product.type?.value,
  ].filter(Boolean).join(' ');
}

const SEARCH_FIELDS = [
  { get: (p) => p.title, weight: 100 },
  { get: (p) => p.book_code, weight: 95 },
  { get: (p) => p.isbn, weight: 95 },
  { get: (p) => p.sku, weight: 90 },
  { get: (p) => p.author || p.subtitle, weight: 80 },
  { get: (p) => p.publisher, weight: 55 },
  { get: (p) => p.collection_title, weight: 45 },
  { get: (p) => p.type?.value, weight: 40 },
  { get: (p) => p.language, weight: 30 },
  { get: (p) => p.seo_keywords, weight: 25 },
  { get: (p) => p.description, weight: 10 },
];

/** Pontua correspondências nos campos mais úteis antes dos detalhes menos específicos. */
export function getSearchRelevance(product, query) {
  const normalizedQuery = normalizeForSearch(query);
  if (!normalizedQuery) return 0;
  // Um código de produto ("liv-63", "UNI004") encontra exactamente esse produto, à frente de tudo.
  if (looksLikeProductCode(query) && product.book_code) {
    return normalizeProductCode(query) === normalizeProductCode(product.book_code) ? 1000 : 0;
  }
  const tokens = palavrasDoTermo(query);
  const fields = SEARCH_FIELDS.map(({ get, weight }) => ({
    text: normalizeForSearch(get(product) || ''),
    weight,
  })).filter((field) => field.text);

  if (!tokens.every((token) => fields.some(({ text }) => tokenMatches(text, token)))) return 0;

  let score = 0;
  for (const token of tokens) {
    const best = fields.reduce((highest, { text, weight }) => (
      tokenMatches(text, token) ? Math.max(highest, weight) : highest
    ), 0);
    score += best;
  }

  const title = normalizeForSearch(product.title || '');
  if (title.includes(normalizedQuery)) score += 100;
  else if (tokens.every((token) => tokenMatches(title, token))) score += 40;
  return score;
}

/**
 * Os livros mais parecidos com um termo que não deu resultado nenhum: «criação de filhos» não existe, mas há oito livros
 * sobre filhos. Basta uma das palavras no título, no autor ou no género (a descrição não chega: fala de tudo um pouco); quem
 * tem mais palavras do termo vem primeiro, e depois quem está à venda. Sem nenhuma palavra em comum, não se inventa nada.
 */
export function maisProximos(products, query, max = 8) {
  const palavras = palavrasDoTermo(query).filter((p) => p.length > 2);
  if (!palavras.length) return [];
  return (products || [])
    .map((product) => {
      const titulo = normalizeForSearch(product.title);
      const resto = normalizeForSearch([product.author || product.subtitle, product.type?.value].filter(Boolean).join(' '));
      const pontos = palavras.reduce((soma, p) => soma + (tokenMatches(titulo, p) ? 3 : tokenMatches(resto, p) ? 2 : 0), 0);
      return { product, pontos };
    })
    .filter(({ pontos }) => pontos > 0)
    .sort((a, b) => b.pontos - a.pontos || Number(!!b.product.purchasable) - Number(!!a.product.purchasable)
      || String(a.product.title).localeCompare(String(b.product.title), 'pt'))
    .slice(0, max)
    .map(({ product }) => product);
}

/** Quantas sugestões mostrar. Mais do que isto tapa a página em vez de ajudar. */
export const MAX_SUGGESTIONS = 6;

const MIN_QUERY = 2;

/**
 * Sugestões para o que está a ser escrito na pesquisa.
 *
 * Só do catálogo que está carregado — nada é inventado nem pedido ao servidor. Uma sugestão
 * que não dá resultados é pior do que nenhuma: manda a pessoa a uma página vazia e ensina-a
 * a desconfiar da caixa de pesquisa.
 *
 * Os títulos vêm primeiro porque é o que se procura quase sempre; autores e editoras a
 * seguir, para quem anda à procura de tudo o que há de alguém.
 */
/**
 * As páginas do site que a pesquisa também encontra (pedido do dono a 27/11: «que se pesquise tudo do sistema»), com
 * as palavras por que alguém as procura. Só rotas que existem (App.jsx).
 */
export const PAGINAS_DO_SITE = [
  { texto: 'Lojas físicas', rota: '/lojas', palavras: 'lojas loja morada horário levantar levantamento luanda benguela huambo lubango bié mapa direcções' },
  { texto: 'Rastrear encomenda', rota: '/track', palavras: 'rastrear rastreio encomenda pedido estado entrega onde está' },
  { texto: 'Políticas de venda', rota: '/shipping-returns', palavras: 'políticas venda envio envios entrega portes prazo pagamento pagar transferência cancelar cancelamento devolução devoluções troca reembolso promoção' },
  { texto: 'Perguntas frequentes', rota: '/faq', palavras: 'perguntas frequentes ajuda dúvidas pagamento como comprar' },
  { texto: 'Contacto', rota: '/contacto', palavras: 'contacto contactos telefone whatsapp email falar apoio' },
  { texto: 'Colecções', rota: '/colecoes', palavras: 'colecções coleções categorias séries' },
  { texto: 'Novidades', rota: '/novidades', palavras: 'novidades novos lançamentos chegou' },
  { texto: 'Comunidade', rota: '/comunidade', palavras: 'comunidade leitores publicações partilhar' },
  { texto: 'Biblioteca', rota: '/biblioteca', palavras: 'biblioteca materiais descarregar download pdf gratuitos livros gratis ellen white licao escola sabatina' },
  { texto: 'Cliente da casa', rota: '/cliente-da-casa', palavras: 'cliente casa fidelidade vale vales desconto pontos lembrete repor assinatura seguir autor convidar amigo procurar livro' },
  { texto: 'Planos de leitura', rota: '/leitura', palavras: 'planos leitura calendario ano biblico habito' },
  { texto: 'Sugestões', rota: '/sugestoes', palavras: 'sugestões sugerir pedir livro ideia' },
  { texto: 'A minha conta', rota: '/profile', palavras: 'conta perfil minhas encomendas palavra-passe segurança dois passos autenticador' },
  { texto: 'Ser colportor', rota: '/ser-colportor', palavras: 'colportor colportagem vender livros candidatura' },
  { texto: 'Descarregar a aplicação', rota: '/app', palavras: 'aplicação app telemóvel android iphone instalar' },
  { texto: 'Sobre a livraria', rota: '/sobre', palavras: 'sobre quem somos história editora' },
  { texto: 'Termos e condições', rota: '/termos', palavras: 'termos condições regras' },
  { texto: 'Política de privacidade', rota: '/privacidade', palavras: 'privacidade dados pessoais' },
];

/** As páginas do site que respondem a uma pesquisa (no máximo `max`). */
export function searchSitePages(query, max = 3) {
  const termo = normalizeForSearch(query).trim();
  if (termo.length < MIN_QUERY) return [];
  return PAGINAS_DO_SITE
    .filter((p) => matchesTokenizedSearch(`${p.texto} ${p.palavras}`, termo))
    .slice(0, max)
    .map((p) => ({ tipo: 'pagina', texto: p.texto, rota: p.rota }));
}

export function buildSearchSuggestions(products, query, limit = MAX_SUGGESTIONS) {
  const termo = normalizeForSearch(query).trim();
  if (termo.length < MIN_QUERY) return [];

  const livros = [];
  const autores = new Map();
  const editoras = new Map();
  const generos = new Map();

  for (const p of products || []) {
    if (!p) continue;

    const relevance = getSearchRelevance({
      title: p.title,
      book_code: p.book_code,
      isbn: p.isbn,
      sku: p.sku,
      author: p.author || p.subtitle,
    }, termo);
    if (relevance > 0 && p.id && p.title) {
      livros.push({
        tipo: 'livro',
        texto: String(p.title),
        id: String(p.id),
        autor: String(p.author || p.subtitle || ''),
        relevance,
      });
    }

    const author = String(p.author || p.subtitle || '').trim();
    if (author && matchesTokenizedSearch(author, termo)) {
      const key = normalizeForSearch(author);
      if (!autores.has(key)) autores.set(key, { tipo: 'autor', texto: author, livros: 0, relevance: getSearchRelevance({ title: '', author }, termo) });
      autores.get(key).livros += 1;
    }

    // o género (a categoria da Loja): leva à Loja filtrada por ele
    const genre = String(p.genre || p.type?.value || '').trim();
    if (genre && matchesTokenizedSearch(genre, termo)) {
      const key = normalizeForSearch(genre);
      if (!generos.has(key)) generos.set(key, { tipo: 'genero', texto: genre, relevance: getSearchRelevance({ title: genre }, termo) });
    }

    const publisher = String(p.publisher || '').trim();
    if (publisher && matchesTokenizedSearch(publisher, termo)) {
      const key = normalizeForSearch(publisher);
      if (!editoras.has(key)) editoras.set(key, { tipo: 'editora', texto: publisher, relevance: getSearchRelevance({ publisher }, termo) });
    }
  }

  livros.sort((a, b) => b.relevance - a.relevance || a.texto.localeCompare(b.texto));
  // «Ellen G. White» é autora e é género: basta a autora. Entre autores, primeiro quem tem mais livros.
  for (const chave of autores.keys()) generos.delete(chave);
  const extras = [...generos.values(), ...autores.values(), ...editoras.values()]
    .sort((a, b) => b.relevance - a.relevance || (b.livros || 0) - (a.livros || 0) || a.texto.localeCompare(b.texto));
  // as páginas do site têm sempre lugar no fim (até 2), para a pesquisa servir também para encontrar o site
  const paginas = searchSitePages(query, 2);
  const lugares = Math.max(0, limit - paginas.length);
  // e os autores e géneros também (até 2): quem escreve «white» quer muitas vezes a autora, e não cinco livros sobre ela
  const reservados = Math.min(2, extras.length, Math.max(0, lugares - 1));
  return [...livros.slice(0, lugares - reservados), ...extras].slice(0, lugares)
    .map(({ relevance: _relevance, livros: _livros, ...suggestion }) => suggestion)
    .concat(paginas);
}
