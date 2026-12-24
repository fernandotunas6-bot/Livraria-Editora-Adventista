// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { capaGerada, linhas } from '@/lib/capaGerada';

const svg = (url) => decodeURIComponent(url.replace(/^data:image\/svg\+xml;charset=utf-8,/, ''));

describe('a capa gerada dos livros sem fotografia', () => {
  it('é um SVG com o título, o autor e o nome da livraria', () => {
    const s = svg(capaGerada({ title: 'O Desejado de Todas as Nações', author: 'Ellen G. White', genre: 'Ellen G. White' }));
    expect(s.startsWith('<svg')).toBe(true);
    expect(s).toContain('O Desejado');
    expect(s).toContain('Ellen G. White');
    expect(s).toContain('Livraria Adventista');
    expect(s).not.toContain('No Image');
  });

  it('o mesmo livro dá sempre a mesma capa, e o género escolhe a cor', () => {
    const a = capaGerada({ title: 'A', genre: 'Bíblias' });
    expect(capaGerada({ title: 'A', genre: 'Bíblias' })).toBe(a);
    expect(svg(capaGerada({ title: 'B', genre: 'Bíblias' })).match(/stop-color="(#[0-9a-f]+)"/)[1]).toBe(svg(a).match(/stop-color="(#[0-9a-f]+)"/)[1]);
  });

  it('num produto da loja, o género vem em `type.value`: os da mesma prateleira levam a mesma cor', () => {
    const cor = (p) => svg(capaGerada(p)).match(/stop-color="(#[0-9a-f]+)"/)[1];
    expect(cor({ title: 'Bíblia Leão', type: { value: 'Bíblias' } })).toBe(cor({ title: 'Bíblia Rosa', type: { value: 'Bíblias' } }));
    expect(cor({ title: 'Bíblia Leão', type: { value: 'Bíblias' } })).toBe(cor({ title: 'Outra', genre: 'Bíblias' }));
    expect(cor({ title: 'X', type: { value: 'Saúde & Estilo de Vida' } })).not.toBe(cor({ title: 'X', type: { value: 'Bíblias' } }));
  });

  it('o desenho é o do tipo de produto, e nenhuma palavra sai da capa', () => {
    const desenho = (p) => svg(capaGerada(p)).match(/<path d="([^"]+)" transform/)[1];
    expect(desenho({ title: 'Lenço', product_type: 'desbravadores' })).not.toBe(desenho({ title: 'Lenço', product_type: 'livro' }));
    expect(desenho({ title: 'A Bíblia fala', product_type: 'livro', genre: 'Bíblias' })).toBe(desenho({ title: 'Outro', product_type: 'livro' }));
    const letra = (t) => Number(svg(capaGerada({ title: t })).match(/font-weight="700" font-size="(\d+)"/)[1]);
    expect(letra('Responsabilidades')).toBeLessThan(letra('Fé e Obras'));
  });

  it('escapa o que podia partir o SVG', () => {
    const s = svg(capaGerada({ title: 'Fé & <Doutrina> "nova"' }));
    expect(s).toContain('Fé &amp;');
    expect(s).toContain('&lt;Doutrina&gt;');
    expect(s).not.toContain('<Doutrina>');
  });

  it('parte o título em linhas sem cortar palavras, e põe «…» no que não cabe', () => {
    expect(linhas('Patriarcas e Profetas', 16)).toEqual(['Patriarcas e', 'Profetas']);
    const l = linhas('um dois três quatro cinco seis sete oito nove dez onze doze treze', 8, 3);
    expect(l).toHaveLength(3);
    expect(l[2].endsWith('…')).toBe(true);
    expect(linhas('', 16)).toEqual([]);
  });
});
