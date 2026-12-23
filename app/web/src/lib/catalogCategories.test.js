// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { BOOK_GENRES, ehGeneroGeral, ordenarGeneros } from '@/lib/bookConstants';
import { SHOWCASE_CATEGORIES, buildShowcaseCategories, categoryShopLink } from '@/lib/catalogCategories';

const livro = (id, title, genero, author = '') => ({ id, title, author, type: { value: genero }, variants: [] });

describe('os géneros da loja', () => {
  it('as bíblias e as prateleiras da casa primeiro, o resto por ordem alfabética', () => {
    expect(ordenarGeneros(['Vestuário', 'Hinários', 'Fé & Doutrina', 'Bíblias', 'Ellen G. White']))
      .toEqual(['Bíblias', 'Ellen G. White', 'Fé & Doutrina', 'Hinários', 'Vestuário']);
  });

  it('«Catálogo Geral» é o catálogo inteiro, e não uma prateleira', () => {
    expect(ordenarGeneros(['Catálogo Geral', 'Bíblias'])).toEqual(['Bíblias']);
    expect(ehGeneroGeral('catalogo-geral')).toBe(true);
    expect(ehGeneroGeral('Fé & Doutrina')).toBe(false);
    expect(ehGeneroGeral('')).toBe(false);
    expect(BOOK_GENRES).toContain('Catálogo Geral'); // continua a poder escolher-se no painel
  });
});

describe('as categorias da montra', () => {
  const catalogo = [
    livro('1', 'Esperança para a Família', 'Colportagem'),
    livro('2', 'O Lar Adventista', 'Família & Relacionamentos', 'Ellen G. White'),
    livro('3', 'Felizes no Amor', 'Família & Relacionamentos'),
    livro('4', 'Ser Pai', 'Família & Relacionamentos'),
    livro('5', 'O Desejado de Todas as Nações', 'Ellen G. White', 'Ellen G. White'),
  ];
  const por = Object.fromEntries(buildShowcaseCategories(catalogo).map((c) => [c.id, c.books.map((b) => b.id).sort()]));

  it('vão pelo género, e não pelas palavras do título', () => {
    expect(por.familia).toEqual(['2', '3', '4']);
    expect(por.colportagem).toEqual(['1']);
    expect(por.saude).toBeUndefined(); // «Esperança» já não é um livro de saúde
  });

  it('a autora traz os livros dela, estejam em que prateleira estiverem', () => {
    expect(por.ellen).toEqual(['2', '5']);
  });

  it('cada ligação mostra a mesma lista na loja', () => {
    const link = (id) => decodeURIComponent(categoryShopLink(SHOWCASE_CATEGORIES.find((c) => c.id === id)));
    expect(link('catalogo')).toBe('/shop');
    expect(link('familia')).toBe('/shop?category=Família & Relacionamentos');
    expect(link('saude')).toBe('/shop?category=Saúde & Estilo de Vida');
    expect(link('ellen')).toBe('/shop?author=Ellen G. White');
    expect(link('stock')).toBe('/shop?inStockOnly=true');
  });
});
