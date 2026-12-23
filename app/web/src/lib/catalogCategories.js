// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { inStock } from '@/lib/productSort';

const doGenero = (genero) => (p) => (p.type?.value || '') === genero;

/**
 * Categorias da montra. Cada uma é um género do catálogo: antes adivinhavam-se pelas palavras do título («esperança» era
 * saúde, qualquer título com «Deus» era doutrina), e a loja a que o «Ver todos» levava mostrava outra lista.
 */
export const SHOWCASE_CATEGORIES = [
  {
    id: 'catalogo',
    title: 'Catálogo Geral',
    description: 'O acervo completo da livraria',
    accent: '#0ea5c9',
    minBooks: 1,
    filter: () => true,
  },
  {
    id: 'colportagem',
    title: 'Colportagem',
    description: 'Livros e folhetos para oferecer e evangelizar',
    accent: '#8b5cf6',
    minBooks: 1,
    filter: doGenero('Colportagem'),
  },
  {
    id: 'ellen',
    title: 'Ellen G. White',
    description: 'Todos os livros da autora',
    accent: '#f59e0b',
    minBooks: 2,
    filter: (p) => /ellen\s*g?\.?\s*white/i.test(p.author || ''),
  },
  {
    id: 'apocalipse',
    title: 'Apocalipse & Profecia',
    description: 'Daniel, Apocalipse e o tempo do fim',
    accent: '#6366f1',
    minBooks: 3,
    filter: doGenero('Apocalipse & Profecia'),
  },
  {
    id: 'familia',
    title: 'Família & Relacionamentos',
    description: 'Namoro, casamento e educação dos filhos',
    accent: '#ec4899',
    minBooks: 3,
    filter: doGenero('Família & Relacionamentos'),
  },
  {
    id: 'saude',
    title: 'Saúde & Bem-estar',
    description: 'Corpo, mente e estilo de vida',
    accent: '#10b981',
    minBooks: 3,
    filter: doGenero('Saúde & Estilo de Vida'),
  },
  {
    id: 'vida',
    title: 'Vida Cristã',
    description: 'Oração, meditações e crescimento pessoal',
    accent: '#0891b2',
    minBooks: 3,
    filter: doGenero('Vida Cristã & Crescimento'),
  },
  {
    id: 'infantil',
    title: 'Infantil & Juvenil',
    description: 'Para ler dos 7 aos 16 anos',
    accent: '#f97316',
    minBooks: 3,
    filter: doGenero('Infantil & Juvenil'),
  },
  {
    id: 'pregacao',
    title: 'Pregação & Liderança',
    description: 'Sermões, liderança e missão',
    accent: '#0c4a6e',
    minBooks: 3,
    filter: doGenero('Pregação & Liderança'),
  },
  {
    id: 'fe',
    title: 'Fé & Doutrina',
    description: 'Fundamentos e apologética',
    accent: '#14b8a6',
    minBooks: 3,
    filter: doGenero('Fé & Doutrina'),
  },
  {
    id: 'stock',
    title: 'Disponíveis Agora',
    description: 'Prontos para envio imediato',
    accent: '#22c55e',
    minBooks: 3,
    // `inStock` olha para todas as variantes: um uniforme com o tamanho S esgotado mas o M
    // disponível vende-se, e com `variants[0]` ficava de fora dos "Disponíveis Agora".
    filter: inStock,
  },
  {
    id: 'destaques',
    title: 'Destaques',
    description: 'Seleccionados pela equipa',
    accent: '#eab308',
    minBooks: 1,
    filter: (p) => !!p.featured,
  },
];

/** Parâmetros da loja (/shop?...) que mostram cada categoria: a mesma lista que a montra. */
export const CATEGORY_SHOP_FILTERS = {
  catalogo: '',
  ellen: `author=${encodeURIComponent('Ellen G. White')}`,
  saude: `category=${encodeURIComponent('Saúde & Estilo de Vida')}`,
  vida: `category=${encodeURIComponent('Vida Cristã & Crescimento')}`,
  stock: 'inStockOnly=true',
  destaques: 'featuredOnly=true',
};

/** Ligação da loja para uma categoria (a mesma no menu do cabeçalho, na página inicial e no telemóvel). */
export function categoryShopLink(cat) {
  const filtro = CATEGORY_SHOP_FILTERS[cat.id] ?? `category=${encodeURIComponent(cat.title)}`;
  return filtro ? `/shop?${filtro}` : '/shop';
}

export function buildShowcaseCategories(products) {
  return SHOWCASE_CATEGORIES
    .map((cat) => {
      const books = products
        .filter(cat.filter)
        .sort((a, b) => (a.title || '').localeCompare(b.title || '', 'pt'));
      return { ...cat, books };
    })
    .filter((cat) => cat.books.length >= cat.minBooks);
}
