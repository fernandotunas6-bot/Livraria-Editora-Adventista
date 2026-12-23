// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { sugestoesDoCarrinho } from './sugestoesDoCarrinho';

const livro = (id, kz, extra = {}) => ({
  id, title: id, author: 'A', purchasable: true, price_in_cents: kz * 100, type: { value: 'Família' },
  variants: [{ id: `${id}-default`, price_in_cents: kz * 100, inventory_quantity: 5 }], ...extra,
});
const noCarrinho = (id, variante = 'default') => ({ variant: { id: `${id}-${variante}` }, quantity: 1 });
const ids = (l) => l.map((x) => x.produto.id);

describe('«Leve também», no carrinho', () => {
  const catalogo = [
    livro('a', 5000), livro('b', 3000), livro('c', 9000), livro('d', 16000), livro('e', 40000),
    livro('esgotado', 100, { purchasable: false }),
    livro('tamanhos', 100, { variants: [{ id: 'tamanhos-v0', price_in_cents: 1, inventory_quantity: 3 }, { id: 'tamanhos-v1', price_in_cents: 1, inventory_quantity: 3 }] }),
    livro('outro', 100, { author: 'Z', type: { value: 'Uniformes' } }),
  ];

  it('três, parecidos, sem o que já lá está nem o que não se junta com um toque', () => {
    const l = sugestoesDoCarrinho([noCarrinho('a')], catalogo);
    expect(l).toHaveLength(3);
    for (const fora of ['a', 'esgotado', 'tamanhos', 'outro']) expect(ids(l)).not.toContain(fora);
    expect(l.every((x) => !x.portesGratis)).toBe(true);
  });

  it('quando faltam portes, vem à frente o mais barato que lá chega, e diz-se', () => {
    const l = sugestoesDoCarrinho([noCarrinho('a')], catalogo, { falta: 15000 * 100 });
    expect(l[0]).toEqual({ produto: catalogo[3], portesGratis: true });
    // o que não chega não o diz
    expect(l.filter((x) => ['b', 'c'].includes(x.produto.id)).every((x) => x.portesGratis === false)).toBe(true);
  });

  it('conta também a variante escolhida, e o último a entrar manda', () => {
    const cat = [...catalogo, livro('u1', 900, { author: 'U', type: { value: 'Uniformes' } })];
    const l = sugestoesDoCarrinho([noCarrinho('a'), noCarrinho('outro', 'v2')], cat);
    expect(ids(l)[0]).toBe('u1');
    expect(ids(l)).not.toContain('outro');
  });

  it('sem carrinho, sem catálogo ou com um produto que já não existe, nada', () => {
    expect(sugestoesDoCarrinho([], catalogo)).toEqual([]);
    expect(sugestoesDoCarrinho([noCarrinho('a')], [])).toEqual([]);
    expect(sugestoesDoCarrinho([noCarrinho('apagado')], catalogo)).toEqual([]);
  });
});
