// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { toLocalInput } from '@/lib/pricing';
import pb from '@/lib/dataClient';

/** O que se põe num livro antes de alguém lhe escolher um género. Não é uma prateleira: quem lá entra quer ver tudo. */
/** O nome da loja no lugar da editora: é o que o formulário põe quando não se escreve nenhuma. */
export const ehNomeDaLoja = (v) => /^livraria (e editora )?adventista$/i.test(String(v || '').trim());

export const GENERO_GERAL = 'Catálogo Geral';

export const BOOK_GENRES = [
  'Ellen G. White',
  'Fé & Doutrina',
  'Vida Cristã & Crescimento',
  'Família & Relacionamentos',
  'Saúde & Estilo de Vida',
  'Apocalipse & Profecia',
  'Infantil & Juvenil',
  'Histórias de Vida',
  'Pregação & Liderança',
  'Colportagem',
  GENERO_GERAL,
];

const semAcentos = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** «Catálogo Geral», «catalogo-geral»: o catálogo inteiro, e não um género. */
export const ehGeneroGeral = (genero) => semAcentos(genero) === semAcentos(GENERO_GERAL);

/**
 * Os géneros para mostrar a quem compra: as bíblias e as prateleiras dos livros pela ordem da casa, e o resto (hinários,
 * desbravadores, material de igreja) por ordem alfabética. «Catálogo Geral» não aparece: era a pílula maior e não dizia nada.
 */
export function ordenarGeneros(generos) {
  const ordem = ['Bíblias', ...BOOK_GENRES];
  const lugar = (g) => { const i = ordem.indexOf(g); return i < 0 ? ordem.length : i; };
  return [...new Set(generos)].filter((g) => g && !ehGeneroGeral(g))
    .sort((a, b) => lugar(a) - lugar(b) || a.localeCompare(b, 'pt'));
}

export const BOOK_LANGUAGES = ['Português', 'Inglês', 'Francês', 'Espanhol'];

export const emptyBookForm = {
  product_type: 'livro',
  title: '',
  author: '',
  genre: GENERO_GERAL,
  price: '',
  stock: '',
  cover: '',
  description: '',
  featured: false,
  isbn: '',
  book_code: '',
  sku: '',
  publisher: 'Livraria Adventista',
  language: 'Português',
  pages: '',
  year: new Date().getFullYear(),
  collection_id: '',
  marketing_hook: '',
  urgency_text: '',
  social_proof: '',
  benefit_bullets: [],
  seo_keywords: '',
  target_audience: '',
  preview_enabled: false,
  author_bio: '',
  author_photo: '',
  sample_pages: [],
  versions: [],
  video_url: '',
  active: true,
  sale_price: '',
  sale_starts_at: '',
  sale_ends_at: '',
};

export function bookToForm(record) {
  const cover = record.cover || (record.cover_image ? pb.files.getURL(record, record.cover_image) : '');
  return {
    product_type: record.product_type || 'livro',
    title: record.title || '',
    author: record.author || '',
    genre: record.genre || GENERO_GERAL,
    price: record.price ?? '',
    stock: record.stock ?? '',
    cover,
    description: record.description || '',
    featured: !!record.featured,
    isbn: record.isbn || '',
    book_code: record.book_code || '',
    sku: record.sku || '',
    publisher: record.publisher || 'Livraria Adventista',
    language: record.language || 'Português',
    pages: record.pages ?? '',
    year: record.year ?? new Date().getFullYear(),
    collection_id: record.collection_id || '',
    marketing_hook: record.marketing_hook || '',
    urgency_text: record.urgency_text || '',
    social_proof: record.social_proof || '',
    benefit_bullets: record.benefit_bullets || [],
    seo_keywords: record.seo_keywords || '',
    target_audience: record.target_audience || '',
    preview_enabled: !!record.preview_enabled,
    author_bio: record.author_bio || '',
    author_photo: record.author_photo || '',
    sample_pages: record.sample_pages || [],
    versions: record.versions || [],
    // Produto digital sem variantes (migração edicoes_digitais).
    digital: record.digital === true,
    video_url: record.video_url || '',
    active: record.active !== false,
    sale_price: record.sale_price ?? '',
    sale_starts_at: toLocalInput(record.sale_starts_at),
    sale_ends_at: toLocalInput(record.sale_ends_at),
  };
}
