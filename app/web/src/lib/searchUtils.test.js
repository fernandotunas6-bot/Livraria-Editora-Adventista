// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import {
  maisProximos,
  MAX_SUGGESTIONS,
  buildSearchSuggestions,
  searchSitePages,
  getSearchRelevance,
  matchesTokenizedSearch,
  normalizeForSearch,
} from '@/lib/searchUtils';

const CATALOGO = [
  { id: '1', title: 'Educação e Instrução', author: 'Ellen G. White', publisher: 'Casa Publicadora' },
  { id: '2', title: 'O Grande Conflito', author: 'Ellen G. White', publisher: 'Casa Publicadora' },
  { id: '3', title: 'Profecias de Daniel', author: 'Clifford Goldstein', publisher: 'Pacific Press' },
  { id: '4', title: 'Fé que Transforma', author: 'Morris Venden', publisher: 'Pacific Press' },
];

describe('normalizeForSearch', () => {
  it('tira maiúsculas e acentos', () => {
    expect(normalizeForSearch('Educação')).toBe('educacao');
    expect(normalizeForSearch('Fé')).toBe('fe');
    expect(normalizeForSearch('PROFECÍA')).toBe('profecia');
    expect(normalizeForSearch('João Gonçalves')).toBe('joao goncalves');
    expect(normalizeForSearch('LIV-101 / ISBN 978-1')).toBe('liv 101 isbn 978 1');
  });

  it('aguenta valores em falta', () => {
    expect(normalizeForSearch(null)).toBe('');
    expect(normalizeForSearch(undefined)).toBe('');
    expect(normalizeForSearch(42)).toBe('42');
  });
});

describe('matchesTokenizedSearch', () => {
  it('encontra sem os acentos estarem escritos', () => {
    // Quem escreve no telemóvel raramente põe acentos. Antes desta correcção, procurar
    // "educacao" não devolvia "Educação e Instrução".
    expect(matchesTokenizedSearch('Educação e Instrução', 'educacao')).toBe(true);
    expect(matchesTokenizedSearch('Fé que Transforma', 'fe')).toBe(true);
    expect(matchesTokenizedSearch('Profecias de Daniel', 'profecias')).toBe(true);
  });

  it('encontra com os acentos escritos', () => {
    expect(matchesTokenizedSearch('Educação e Instrução', 'educação')).toBe(true);
  });

  it('exige todas as palavras', () => {
    expect(matchesTokenizedSearch('O Grande Conflito', 'grande conflito')).toBe(true);
    expect(matchesTokenizedSearch('O Grande Conflito', 'grande daniel')).toBe(false);
  });

  it('aceita prefixos e corrige um erro simples em palavras longas', () => {
    expect(matchesTokenizedSearch('O Grande Conflito', 'grand conf')).toBe(true);
    expect(matchesTokenizedSearch('Profecias de Daniel', 'profecia')).toBe(true);
    expect(matchesTokenizedSearch('Profecias de Daniel', 'profeciaz')).toBe(true);
    expect(matchesTokenizedSearch('Fé que Transforma', 'fez')).toBe(false);
  });

  it('sem termo, deixa passar tudo', () => {
    expect(matchesTokenizedSearch('qualquer coisa', '')).toBe(true);
    expect(matchesTokenizedSearch('qualquer coisa', '   ')).toBe(true);
  });
});

describe('buildSearchSuggestions', () => {
  it('cala-se com menos de duas letras', () => {
    // Com uma letra, metade do catálogo corresponde: a lista não ajudaria a decidir nada.
    expect(buildSearchSuggestions(CATALOGO, '')).toEqual([]);
    expect(buildSearchSuggestions(CATALOGO, 'e')).toEqual([]);
  });

  it('sugere títulos primeiro', () => {
    const s = buildSearchSuggestions(CATALOGO, 'profec');
    expect(s[0]).toMatchObject({ tipo: 'livro', texto: 'Profecias de Daniel', id: '3' });
  });

  it('encontra sem acentos', () => {
    const s = buildSearchSuggestions(CATALOGO, 'educacao');
    expect(s.map((x) => x.texto)).toContain('Educação e Instrução');
  });

  it('sugere autores e editoras depois dos títulos', () => {
    const s = buildSearchSuggestions(CATALOGO, 'pacific');
    expect(s.every((x) => x.tipo !== 'livro')).toBe(true);
    expect(s.map((x) => x.texto)).toContain('Pacific Press');
  });

  it('usa subtitle como autor, como vem mapeado no catálogo da loja', () => {
    const s = buildSearchSuggestions([{ id: '5', title: 'Novo livro', subtitle: 'Autor Exemplo' }], 'autor');
    expect(s).toContainEqual({ tipo: 'autor', texto: 'Autor Exemplo' });
  });

  it('ordena sugestões de livro pela relevância do título', () => {
    const s = buildSearchSuggestions([
      { id: '1', title: 'Uma história', description: 'Grande conflito em detalhe' },
      { id: '2', title: 'O Grande Conflito' },
    ], 'grande conflito');
    expect(s[0]).toMatchObject({ tipo: 'livro', id: '2', texto: 'O Grande Conflito' });
  });

  it('não repete o mesmo autor por cada livro dele', () => {
    // "Ellen G. White" assina dois títulos do catálogo; a lista mostra o nome uma vez.
    const s = buildSearchSuggestions(CATALOGO, 'ellen');
    const autores = s.filter((x) => x.tipo === 'autor');
    expect(autores).toHaveLength(1);
    expect(autores[0].texto).toBe('Ellen G. White');
  });

  describe('getSearchRelevance', () => {
    it('prefere título a descrição quando ambos correspondem', () => {
      const titleMatch = getSearchRelevance({ title: 'Educação cristã' }, 'educacao');
      const descriptionMatch = getSearchRelevance({ title: 'Outro livro', description: 'Educação cristã' }, 'educacao');
      expect(titleMatch).toBeGreaterThan(descriptionMatch);
    });

    it('pontua autor, código e correspondência exacta do título', () => {
      expect(getSearchRelevance({ title: 'Livro', subtitle: 'Ellen White' }, 'ellen')).toBeGreaterThan(0);
      expect(getSearchRelevance({ title: 'Livro', book_code: 'LIV-101' }, 'liv 101')).toBeGreaterThan(0);
      expect(getSearchRelevance({ title: 'Grande Conflito' }, 'grande conflito'))
        .toBeGreaterThan(getSearchRelevance({ title: 'O Grande Conflito' }, 'grande'));
    });

    it('não dá relevância a um resultado que falha um dos termos', () => {
      expect(getSearchRelevance({ title: 'O Grande Conflito' }, 'grande daniel')).toBe(0);
    });
  });

  it('respeita o limite', () => {
    const muitos = Array.from({ length: 40 }, (_, i) => ({
      id: String(i), title: `Profecia número ${i}`, author: `Autor ${i}`, publisher: 'Editora',
    }));
    expect(buildSearchSuggestions(muitos, 'profecia')).toHaveLength(MAX_SUGGESTIONS);
    expect(buildSearchSuggestions(muitos, 'profecia', 3)).toHaveLength(3);
  });

  it('devolve vazio quando nada corresponde', () => {
    // Uma sugestão que não dá resultados manda a pessoa a uma página vazia.
    expect(buildSearchSuggestions(CATALOGO, 'astrofisica')).toEqual([]);
  });

  it('aguenta catálogo em falta ou com buracos', () => {
    expect(buildSearchSuggestions(null, 'profecia')).toEqual([]);
    expect(buildSearchSuggestions([null, undefined, {}], 'profecia')).toEqual([]);
    expect(() => buildSearchSuggestions([{ id: '1' }], 'profecia')).not.toThrow();
  });
});

describe('a pesquisa de tudo do site (27/11)', () => {
  it('encontra as páginas pelas palavras com que se procuram', () => {
    expect(searchSitePages('rastrear').map((p) => p.rota)).toContain('/track');
    expect(searchSitePages('huambo').map((p) => p.rota)).toEqual(['/lojas']);
    expect(searchSitePages('autenticador').map((p) => p.rota)).toEqual(['/profile']);
    expect(searchSitePages('x')).toEqual([]);
  });

  it('sugere o género e guarda lugar às páginas no fim', () => {
    const catalogo = [
      { id: 'b1', title: 'Saúde em Família', genre: 'Saúde & Estilo de Vida', author: 'A' },
      { id: 'b2', title: 'Outro', genre: 'Saúde & Estilo de Vida', author: 'B' },
    ];
    const s = buildSearchSuggestions(catalogo, 'saude');
    expect(s.some((x) => x.tipo === 'genero' && x.texto === 'Saúde & Estilo de Vida')).toBe(true);
    const lojas = buildSearchSuggestions(catalogo, 'lojas');
    expect(lojas[lojas.length - 1]).toEqual({ tipo: 'pagina', texto: 'Lojas físicas', rota: '/lojas' });
  });
});

describe('a pesquisa conta palavras, e não pedaços delas (22/12)', () => {
  it('«fé» não aparece em «oferta» nem em «diferente»', () => {
    expect(matchesTokenizedSearch('Uma oferta diferente', 'fé')).toBe(false);
    expect(matchesTokenizedSearch('A Lógica da Fé', 'fe')).toBe(true);
    expect(matchesTokenizedSearch('Fé & Doutrina', 'fé')).toBe(true);
  });

  it('a partir de três letras, o princípio da palavra chega; o meio não', () => {
    expect(matchesTokenizedSearch('Cartas a Jovens Namorados', 'namor')).toBe(true);
    expect(matchesTokenizedSearch('Medicamentos', 'mente')).toBe(false);
    expect(matchesTokenizedSearch('Somos gente', 'mente')).toBe(false);
  });

  it('as duas grafias do português são a mesma palavra', () => {
    expect(matchesTokenizedSearch('Certificado de Batismo', 'baptismo')).toBe(true);
    expect(matchesTokenizedSearch('Caderno de Actividade', 'atividade')).toBe(true);
    expect(matchesTokenizedSearch('Lição da Escola Sabatina', 'lições')).toBe(true);
    expect(matchesTokenizedSearch('Orações', 'oração')).toBe(true);
  });

  it('as palavras de ligação não contam, a não ser que só haja essas', () => {
    expect(matchesTokenizedSearch('Vida de Jesus', 'a vida do Jesus')).toBe(true);
    expect(matchesTokenizedSearch('Livro de Actas', 'de')).toBe(true);
    expect(matchesTokenizedSearch('Hinário', 'de')).toBe(false);
  });

  it('um pedaço de ISBN ou de referência encontra o livro', () => {
    expect(matchesTokenizedSearch('9788534510943', '10943')).toBe(true);
    expect(matchesTokenizedSearch('LIV-077 LIV077', 'liv077')).toBe(true);
  });
});

describe('as sugestões guardam lugar à autora', () => {
  it('«white» traz livros e quem mais livros tem com esse nome, sem repetir o género', () => {
    const livros = Array.from({ length: 9 }, (_, i) => ({ id: `w${i}`, title: `White ${i}`, author: 'Ellen G. White', genre: 'Ellen G. White' }));
    const s = buildSearchSuggestions([{ id: 'a', title: 'Mulher de Visão', author: 'Arthur L. White' }, ...livros], 'white');
    expect(s).toHaveLength(6);
    expect(s.filter((x) => x.tipo === 'autor').map((x) => x.texto)).toEqual(['Ellen G. White', 'Arthur L. White']);
    expect(s.some((x) => x.tipo === 'genero')).toBe(false);
  });
});

describe('os parecidos, quando não há resultado nenhum', () => {
  const livro = (id, title, extra = {}) => ({ id, title, purchasable: true, ...extra });
  const catalogo = [
    livro('1', 'Ouvir a Deus', { description: 'Sobre a criação dos filhos e outras coisas' }),
    livro('2', 'Como Formar Filhos Vencedores', { purchasable: false }),
    livro('3', 'Conecte-se com Seu Filho'),
    livro('4', 'Maravilhas da Criação'),
    livro('5', 'Orando Como Nunca por Seus Filhos'),
    livro('6', 'Educação', { author: 'Ellen G. White', type: { value: 'Ellen G. White' } }),
  ];

  it('traz os que têm alguma das palavras no título, os que estão à venda primeiro', () => {
    expect(maisProximos(catalogo, 'criação de filhos').map((p) => p.id)).toEqual(['3', '4', '5', '2']);
  });

  it('o autor e o género contam menos do que o título', () => {
    expect(maisProximos(catalogo, 'white educação').map((p) => p.id)[0]).toBe('6');
    expect(maisProximos(catalogo, 'ellen quimica').map((p) => p.id)).toEqual(['6']);
  });

  it('sem nada em comum, não inventa', () => {
    expect(maisProximos(catalogo, 'xadrez')).toEqual([]);
    expect(maisProximos(catalogo, 'de a')).toEqual([]);
    expect(maisProximos(null, 'filhos')).toEqual([]);
  });
});
