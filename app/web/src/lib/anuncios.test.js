// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ESTILOS, MODELOS, MODELOS_PRONTOS, POSICOES, anuncioDoEspaco, destinoDoAnuncio, escolherAnuncio, estadoDoAnuncio, kz, linkSeguro, precoDoLivro,
  previsaoDoAnuncio, validarAnuncio,
} from '@/lib/anuncios';

const ad = (id, posicoes, prioridade = 0, extra = {}) => ({ id, modelo: 'campanha', estilo: 'noite', posicoes, prioridade, conteudo: {}, ...extra });

describe('a escolha do anúncio de cada espaço', () => {
  const lista = [ad('a', ['inicio-meio'], 5), ad('b', ['inicio-meio'], 5), ad('c', ['inicio-meio'], 1), ad('d', ['lateral'], 9)];

  it('só os do espaço, e entre esses os de mais prioridade', () => {
    for (const semente of ['1', '2', '3', '4', '5']) {
      expect(['a', 'b']).toContain(escolherAnuncio(lista, 'inicio-meio', { semente }).id);
    }
    expect(escolherAnuncio(lista, 'lateral').id).toBe('d');
    expect(escolherAnuncio(lista, 'produto')).toBeNull();
  });

  it('roda entre os da mesma prioridade, e é sempre o mesmo para a mesma semente', () => {
    const vistos = new Set(Array.from({ length: 40 }, (_, i) => escolherAnuncio(lista, 'inicio-meio', { semente: `dia-${i}` }).id));
    expect([...vistos].sort()).toEqual(['a', 'b']);
    expect(escolherAnuncio(lista, 'inicio-meio', { semente: 'x' }).id).toBe(escolherAnuncio(lista, 'inicio-meio', { semente: 'x' }).id);
  });

  it('não repete o que já está na página', () => {
    expect(escolherAnuncio(lista, 'inicio-meio', { excluir: ['a', 'b'] }).id).toBe('c');
  });

  it('no início, o anúncio de um espaço não volta nos espaços de baixo', () => {
    const todos = [ad('x', ['inicio-topo', 'inicio-meio', 'inicio-fim'], 5), ad('y', ['inicio-meio', 'inicio-fim'], 1)];
    for (const semente of ['1', '2', '3']) {
      expect(anuncioDoEspaco(todos, 'inicio-topo', { semente }).id).toBe('x');
      expect(anuncioDoEspaco(todos, 'inicio-meio', { semente }).id).toBe('y');
      expect(anuncioDoEspaco(todos, 'inicio-fim', { semente })).toBeNull();
    }
    // com a rotação, o de baixo nunca é o que saiu em cima
    const roda = [ad('a', ['inicio-topo', 'inicio-meio']), ad('b', ['inicio-topo', 'inicio-meio'])];
    for (let i = 0; i < 20; i += 1) {
      const semente = `v${i}`;
      expect(anuncioDoEspaco(roda, 'inicio-meio', { semente }).id).not.toBe(anuncioDoEspaco(roda, 'inicio-topo', { semente }).id);
    }
    // noutras páginas, o mesmo anúncio pode voltar
    expect(anuncioDoEspaco([ad('x', ['loja-topo', 'produto'])], 'produto').id).toBe('x');
  });
});

describe('ligações e preços', () => {
  it('só caminhos do site e endereços https', () => {
    expect(linkSeguro('/colportor/candidatura')).toBe('/colportor/candidatura');
    expect(linkSeguro('https://livrariaadventista.ao/app')).toBe('https://livrariaadventista.ao/app');
    expect(linkSeguro('//outro.com')).toBe('');
    expect(linkSeguro('javascript:alert(1)')).toBe('');
    expect(linkSeguro('http://inseguro.ao')).toBe('');
  });

  it('o destino do botão: o link, a página do livro, a app', () => {
    expect(destinoDoAnuncio({ modelo: 'livro', conteudo: { livro: { id: 'abc 1' } } })).toBe('/product/abc%201');
    expect(destinoDoAnuncio({ modelo: 'livro', conteudo: { link: '/shop', livro: { id: 'x' } } })).toBe('/shop');
    expect(destinoDoAnuncio({ modelo: 'app', conteudo: {} })).toBe('/app');
    expect(destinoDoAnuncio({ modelo: 'campanha', conteudo: { link: 'javascript:x' } })).toBe('');
  });

  it('o preço com a promoção e o desconto', () => {
    expect(precoDoLivro({ price: 12000, sale_price: 9600 })).toEqual({ preco: 12000, promocao: 9600, desconto: 20 });
    expect(precoDoLivro({ price: 12000, sale_price: null })).toEqual({ preco: 12000, promocao: null, desconto: null });
    expect(precoDoLivro({ price: 12000, sale_price: 15000 }).promocao).toBeNull();
    expect(kz(12000)).toBe('Kz 12 000');
  });
});

describe('a página de um livro', () => {
  it('não anuncia esse mesmo livro, mas anuncia os outros', () => {
    const doLivro = { id: 'a', modelo: 'livro', posicoes: ['produto'], prioridade: 9, conteudo: { livro: { id: 7 } } };
    const outro = { id: 'b', modelo: 'campanha', posicoes: ['produto'], prioridade: 0, conteudo: { titulo: 'x' } };
    expect(anuncioDoEspaco([doLivro, outro], 'produto', { semLivro: '7' }).id).toBe('b');
    expect(anuncioDoEspaco([doLivro, outro], 'produto', { semLivro: '8' }).id).toBe('a');
    expect(anuncioDoEspaco([doLivro], 'produto', { semLivro: '7' })).toBeNull();
  });
});

describe('o painel', () => {
  const agora = Date.parse('2026-12-01T12:00:00Z');
  it('o estado de cada anúncio', () => {
    expect(estadoDoAnuncio({ activo: true, posicoes: ['lateral'] }, agora)).toBe('activo');
    expect(estadoDoAnuncio({ activo: false, posicoes: ['lateral'] }, agora)).toBe('desligado');
    expect(estadoDoAnuncio({ activo: true, posicoes: [] }, agora)).toBe('sem-espaco');
    expect(estadoDoAnuncio({ activo: true, posicoes: ['lateral'], inicio: '2026-12-24' }, agora)).toBe('agendado');
    expect(estadoDoAnuncio({ activo: true, posicoes: ['lateral'], fim: '2026-11-30' }, agora)).toBe('terminado');
  });

  it('diz o que falta antes de gravar', () => {
    const e = validarAnuncio({ nome: '', modelo: 'livro', estilo: 'noite', conteudo: { link: 'ftp://x', titulo: 'x'.repeat(91) } });
    expect(Object.keys(e).sort()).toEqual(['link', 'nome', 'produto_id', 'titulo']);
    expect(validarAnuncio({ nome: 'Rosto', modelo: 'rosto', estilo: 'ouro', conteudo: { titulo: 'Olá' } }).imagem).toMatch(/colportor/);
    expect(validarAnuncio({ nome: 'Ok', modelo: 'faixa', estilo: 'marca', conteudo: { titulo: 'Aviso' }, inicio: '2026-12-10', fim: '2026-12-01' }).fim).toBeTruthy();
    expect(validarAnuncio({ nome: 'Ok', modelo: 'faixa', estilo: 'marca', conteudo: { titulo: 'Aviso' } })).toEqual({});
  });

  it('a pré-visualização junta o livro e o colportor escolhidos, como a base', () => {
    const livro = { id: 'l1', title: 'Caminho a Cristo', price: 3000 };
    const p = previsaoDoAnuncio({ modelo: 'livro', conteudo: { produto_id: 'l1', livro: { title: 'velho' } } }, { livro });
    expect(p.conteudo.livro).toBe(livro);
    expect(p.id).toBe('previsao');
    const r = previsaoDoAnuncio({ id: 'x', modelo: 'rosto', conteudo: { colportor_id: 'c1' } },
      { colportor: { full_name: 'Ana Maria Colportora', photo: 'https://a/f.jpg', province_id: 'huambo' } });
    expect(r.conteudo.colportor).toEqual({ nome: 'Ana', foto: 'https://a/f.jpg', provincia: 'Huambo' });
    expect(previsaoDoAnuncio({ modelo: 'rosto', conteudo: {} }, { colportor: { full_name: 'Ana' } }).conteudo.colportor).toBeUndefined();
  });

  it('os modelos prontos usam modelos, estilos e espaços que existem', () => {
    expect(MODELOS_PRONTOS.length).toBeGreaterThanOrEqual(8);
    for (const p of MODELOS_PRONTOS) {
      expect(MODELOS[p.modelo], p.id).toBeTruthy();
      expect(ESTILOS[p.estilo], p.id).toBeTruthy();
      for (const pos of p.posicoes) expect(POSICOES[pos], `${p.id} ${pos}`).toBeTruthy();
    }
  });

  it('os espaços e os estilos batem com a migração', () => {
    // a mesma lista do check da tabela anuncios (20261224090000)
    const sql = readFileSync(resolve(process.cwd(), '../../supabase/migrations/20261224090000_publicidade_nos_espacos_vazios.sql'), 'utf8');
    const lista = sql.match(/anuncios_posicoes_check[^;]*?array\s*\[([^\]]+)\]/i)[1].match(/'([^']+)'/g).map((x) => x.slice(1, -1));
    expect(Object.keys(POSICOES).sort()).toEqual([...lista].sort());
    expect(Object.keys(POSICOES)).toHaveLength(11);
    expect(Object.keys(ESTILOS).sort()).toEqual(['coral', 'esmeralda', 'marca', 'noite', 'oceano', 'ouro', 'vinho']);
    expect(Object.keys(MODELOS).sort()).toEqual(['app', 'campanha', 'faixa', 'livro', 'rosto']);
  });
});
