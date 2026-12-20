// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import {
  contagens, estadoDe, filtrarProdutos, haQuantosDias, itensParaLevantar, lerQuantidade, levantamentoPorLoja,
  lojasComProduto, produtoComStock, temVariantes, textoDaContagem,
} from './storeStock';

const marcas = new Map([['a', true], ['b', false]]);
const produtos = [
  { id: 'a', title: 'O Grande Conflito', author: 'Ellen G. White', book_code: 'LIV-001', product_type: 'livro' },
  { id: 'b', title: 'Bíblia de Estudo Andrews', book_code: 'BIB-002', product_type: 'biblia' },
  { id: 'c', title: 'Caminho a Cristo', author: 'Ellen G. White', book_code: 'LIV-003' },
];

describe('estadoDe e contagens', () => {
  it('temos, não temos, e sem marca é por marcar', () => {
    expect(estadoDe(marcas, 'a')).toBe('temos');
    expect(estadoDe(marcas, 'b')).toBe('nao-temos');
    expect(estadoDe(marcas, 'c')).toBe('por-marcar');
    expect(estadoDe(undefined, 'a')).toBe('por-marcar');
  });

  it('conta cada estado', () => {
    expect(contagens(produtos, marcas)).toEqual({ temos: 1, 'nao-temos': 1, 'por-marcar': 1, total: 3 });
  });
});

describe('produtoComStock', () => {
  it('deixa de fora o que é só digital', () => {
    expect(produtoComStock({ id: 'x', digital: true })).toBe(false);
    expect(produtoComStock({ id: 'x', versions: [{ name: 'PDF', digital: true }] })).toBe(false);
    expect(produtoComStock({ id: 'x', versions: [{ name: 'Impresso' }, { name: 'PDF', digital: true }] })).toBe(true);
    expect(produtoComStock({ id: 'x' })).toBe(true);
  });
});

describe('filtrarProdutos', () => {
  it('procura no título, no autor e no código, sem acentos e com todas as palavras', () => {
    expect(filtrarProdutos(produtos, marcas, { procura: 'biblia' }).map((p) => p.id)).toEqual(['b']);
    expect(filtrarProdutos(produtos, marcas, { procura: 'white cristo' }).map((p) => p.id)).toEqual(['c']);
    expect(filtrarProdutos(produtos, marcas, { procura: 'liv-001' }).map((p) => p.id)).toEqual(['a']);
  });

  it('filtra pelo estado e pelo tipo (sem tipo conta como livro)', () => {
    expect(filtrarProdutos(produtos, marcas, { estado: 'por-marcar' }).map((p) => p.id)).toEqual(['c']);
    expect(filtrarProdutos(produtos, marcas, { estado: 'nao-temos' }).map((p) => p.id)).toEqual(['b']);
    expect(filtrarProdutos(produtos, marcas, { tipo: 'livro' }).map((p) => p.id)).toEqual(['a', 'c']);
    expect(filtrarProdutos(produtos, marcas).length).toBe(3);
  });
});

describe('lojasComProduto', () => {
  const lojas = [{ id: 'hua', name: 'Huambo' }, { id: 'lub', name: 'Lubango' }, { id: 'cat', name: 'Catumbela' }];
  it('só as que marcaram «temos», pela ordem das lojas', () => {
    const m = [{ store_id: 'cat', available: true }, { store_id: 'hua', available: true }, { store_id: 'lub', available: false }];
    expect(lojasComProduto(m, lojas).map((l) => l.name)).toEqual(['Huambo', 'Catumbela']);
  });

  it('uma loja que já não está na lista não aparece', () => {
    expect(lojasComProduto([{ store_id: 'fechada', available: true }], lojas)).toEqual([]);
    expect(lojasComProduto(undefined, lojas)).toEqual([]);
  });
});

describe('levantamentoPorLoja', () => {
  const lojas = [{ id: 'hua' }, { id: 'lub' }, { id: 'cat' }];
  const itens = [{ bookId: 'a', title: 'Livro A' }, { bookId: 'b', title: 'Livro B' }];
  const m = [
    { store_id: 'hua', book_id: 'a', available: true }, { store_id: 'hua', book_id: 'b', available: true },
    { store_id: 'lub', book_id: 'a', available: true }, { store_id: 'lub', book_id: 'b', available: false },
  ];

  it('a loja com tudo marcado «temos» tem tudo', () => {
    expect(levantamentoPorLoja(lojas, m, itens).get('hua')).toEqual({ faltam: [], curtos: [], temTudo: true, podeEscolher: true });
  });

  it('a loja que disse «não temos» a um livro não se pode escolher, e diz qual', () => {
    expect(levantamentoPorLoja(lojas, m, itens).get('lub')).toEqual({ faltam: ['Livro B'], curtos: [], temTudo: false, podeEscolher: false });
  });

  it('a loja que ainda não marcou continua a poder escolher-se, como antes', () => {
    expect(levantamentoPorLoja(lojas, m, itens).get('cat')).toEqual({ faltam: [], curtos: [], temTudo: false, podeEscolher: true });
  });

  it('sem marcas nenhumas, todas se podem escolher', () => {
    const r = levantamentoPorLoja(lojas, [], itens);
    expect([...r.values()].every((x) => x.podeEscolher && !x.temTudo)).toBe(true);
  });

  // o exemplo do dono de 28/11: O Grande Conflito com 23 na Catumbela, 12 no Lubango e 3 no Huambo
  describe('com as quantidades de cada loja', () => {
    const gc = [{ bookId: 'gc', title: 'O Grande Conflito', quantity: 5 }];
    const q = [
      { store_id: 'cat', book_id: 'gc', quantidade: 20, mais_de_20: true },
      { store_id: 'lub', book_id: 'gc', quantidade: 12, mais_de_20: false },
      { store_id: 'hua', book_id: 'gc', quantidade: 3, mais_de_20: false },
    ];
    it('a loja com 3 não serve sozinha um levantamento de 5: os 2 que faltam vêm por transferência', () => {
      expect(levantamentoPorLoja(lojas, [], gc, q).get('hua')).toEqual({
        faltam: [], curtos: [{ title: 'O Grande Conflito', tem: 3, pedido: 5 }], temTudo: false, podeEscolher: true,
        porTransferencia: [{ title: 'O Grande Conflito', quantidade: 2 }],
      });
    });
    it('quando nem as lojas juntas chegam, não se pode escolher', () => {
      const muitos = [{ bookId: 'gc', title: 'O Grande Conflito', quantity: 40 }];
      const semMais = q.map((d) => ({ ...d, quantidade: d.store_id === 'cat' ? 20 : d.quantidade, mais_de_20: false }));
      expect(levantamentoPorLoja(lojas, [], muitos, semMais).get('hua')).toMatchObject({ podeEscolher: false });
    });
    it('as que têm o suficiente (12, e «mais de 20») têm tudo', () => {
      const r = levantamentoPorLoja(lojas, [], gc, q);
      expect([r.get('lub').temTudo, r.get('cat').temTudo]).toEqual([true, true]);
    });
    it('a quantidade conhecida vale por cima da marca, e 0 é «não tem» (sem outra loja que o tenha)', () => {
      const r = levantamentoPorLoja(lojas, [{ store_id: 'hua', book_id: 'gc', available: true }], gc,
        [{ store_id: 'hua', book_id: 'gc', quantidade: 0, mais_de_20: false }]);
      expect(r.get('hua')).toMatchObject({ faltam: ['O Grande Conflito'], podeEscolher: false });
    });
    it('sem quantidade (null), fica a marca, como antes', () => {
      const r = levantamentoPorLoja(lojas, m, itens, [{ store_id: 'cat', book_id: 'a', quantidade: null, mais_de_20: false }]);
      expect(r.get('cat').podeEscolher).toBe(true);
    });
  });
});

describe('itensParaLevantar', () => {
  it('um por produto, sem as edições digitais', () => {
    const cart = [
      { product: { id: 'a', title: 'Livro A' }, variant: { id: 'a-default' } },
      { product: { id: 't', title: 'T-shirt' }, variant: { id: 't-v0' } },
      { product: { id: 't', title: 'T-shirt' }, variant: { id: 't-v1' } },
      { product: { id: 'd', title: 'Revista em PDF' }, variant: { id: 'd-default', digital: true } },
    ];
    const itens = itensParaLevantar(cart, { isDigital: (i) => i.variant.digital === true });
    expect(itens).toEqual([{ bookId: 'a', title: 'Livro A', quantity: 1 }, { bookId: 't', title: 'T-shirt', quantity: 2 }]);
  });
});

describe('a quantidade à mão', () => {
  it('lê o que se escreve: vazio apaga, um inteiro grava, o resto não', () => {
    expect(lerQuantidade('')).toBeNull();
    expect(lerQuantidade('  ')).toBeNull();
    expect(lerQuantidade('12')).toBe(12);
    expect(lerQuantidade(' 0 ')).toBe(0);
    expect(lerQuantidade('1 200')).toBe(1200);
    expect(lerQuantidade('-1')).toBeUndefined();
    expect(lerQuantidade('2,5')).toBeUndefined();
    expect(lerQuantidade('muitos')).toBeUndefined();
    expect(lerQuantidade('100001')).toBeUndefined();
  });

  it('os produtos com tamanhos ou edições não a levam', () => {
    expect(temVariantes({ versions: [{ name: 'M' }] })).toBe(true);
    expect(temVariantes({ versions: [] })).toBe(false);
    expect(temVariantes({})).toBe(false);
  });

  const agora = new Date('2026-11-28T12:00:00Z').getTime();
  it('diz há quantos dias', () => {
    expect(haQuantosDias('2026-11-28T08:00:00Z', agora)).toBe('hoje');
    expect(haQuantosDias('2026-11-27T08:00:00Z', agora)).toBe('ontem');
    expect(haQuantosDias('2026-11-25T08:00:00Z', agora)).toBe('há 3 dias');
    expect(haQuantosDias('não é data', agora)).toBe('');
  });

  it('o texto do painel: do KanGest, contados, o que fica à venda e o prazo', () => {
    expect(textoDaContagem(null)).toBe('');
    expect(textoDaContagem({ origem: 'kangest', aVenda: 12, contado: 3 }, agora)).toBe('Do KanGest: 12 à venda no site');
    expect(textoDaContagem({ origem: 'contagem', aVenda: 5, contado: 5, contadoEm: '2026-11-28T08:00:00Z', valida: true }, agora))
      .toBe('Contados 5 hoje');
    expect(textoDaContagem({ origem: 'contagem', aVenda: 3, contado: 5, contadoEm: '2026-11-25T08:00:00Z', valida: true }, agora))
      .toBe('Contados 5 há 3 dias · 3 à venda no site');
    expect(textoDaContagem({ origem: null, aVenda: null, contado: 1, contadoEm: '2026-11-10T08:00:00Z', valida: false }, agora))
      .toBe('Contado 1 há 18 dias: já não conta (passou o prazo). Conte de novo.');
    expect(textoDaContagem({ origem: 'marca', aVenda: 0, contado: null }, agora)).toBe('');
  });
});
