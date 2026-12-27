// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { linkDePagamentoValido, metodosDoCarrinho, pagamentoProprio } from './paymentMethods';
import { sanitizeBookPayload } from './bookSave';

// O livro pago pelo seu próprio link de Multicaixa Express (começou como teste com o Hinário
// Umbundu). As regras são as do servidor (supabase/functions/app/checkoutRules.ts), que é quem
// decide: aqui só se mostra ao cliente o que o servidor vai aceitar.

const LINK = 'https://pagamento.exemplo.ao/c/hinario';
const item = (id, title, pagamento_link = '') => ({ product: { id, title, pagamento_link }, variant: { id: `${id}-default` }, quantity: 1 });
const hinario = item('hin', 'Hinário Umbundu', LINK);
const desejado = item('des', 'O Desejado');

const METODOS = [
  { code: 'entrega', name: 'Pagamento na entrega', type: 'offline' },
  { code: 'transferencia', name: 'Transferência', type: 'transfer' },
  { code: 'balcao', name: 'Pagar no Balcão', type: 'offline', shipping_methods: ['pickup'] },
];

describe('pagamentoProprio', () => {
  it('sem livro com link, nada muda', () => {
    expect(pagamentoProprio([desejado])).toBeNull();
    expect(pagamentoProprio([])).toBeNull();
  });
  it('só o livro com link: esse link', () => {
    expect(pagamentoProprio([hinario, { ...hinario, variant: { id: 'hin-v0' } }])).toEqual({ link: LINK, titulos: ['Hinário Umbundu'] });
  });
  it('junto com outros livros: paga-se à parte, com a frase que o servidor também dá', () => {
    expect(pagamentoProprio([hinario, desejado])).toEqual({
      erro: 'Hinário Umbundu paga-se à parte, pelo Multicaixa Express: faça uma encomenda só com ele.',
    });
  });
  it('um link que não é https não conta', () => {
    expect(pagamentoProprio([item('hin', 'Hinário Umbundu', 'http://pagamento.exemplo.ao/c/1')])).toBeNull();
    expect(linkDePagamentoValido('https://a.ao/x y')).toBe(false);
  });
});

describe('metodosDoCarrinho', () => {
  it('sem livro com link, são os métodos do envio, como antes', () => {
    expect(metodosDoCarrinho(METODOS, [desejado], 'delivery').map((m) => m.code)).toEqual(['entrega', 'transferencia']);
    expect(metodosDoCarrinho(METODOS, [desejado], 'pickup').map((m) => m.code)).toEqual(['entrega', 'transferencia', 'balcao']);
  });
  it('com o livro, só o Multicaixa Express com o link dele — mesmo desligado para a loja', () => {
    // Em produção o Multicaixa Express está desligado: não vem na lista dos activos.
    const [m, ...resto] = metodosDoCarrinho(METODOS, [hinario], 'pickup');
    expect(resto).toEqual([]);
    expect(m).toMatchObject({ code: 'multicaixa', name: 'Multicaixa Express', type: 'p2p', payment_link: LINK, proprio: true });
  });
  it('fica com o nome e as instruções do método, quando ele está na lista, mas com o link do livro', () => {
    const lista = [...METODOS, { code: 'multicaixa', name: 'Multicaixa Express (MCX)', type: 'p2p', instructions: 'Pague pelo telemóvel.', payment_link: 'https://outro.ao/x', shipping_methods: ['delivery'] }];
    const [m] = metodosDoCarrinho(lista, [hinario], 'pickup');
    expect(m).toMatchObject({ name: 'Multicaixa Express (MCX)', instructions: 'Pague pelo telemóvel.', payment_link: LINK, shipping_methods: null });
  });
  it('misturado com outros livros, nenhum: o carrinho explica porquê e não deixa confirmar', () => {
    expect(metodosDoCarrinho(METODOS, [hinario, desejado], 'delivery')).toEqual([]);
  });
});

describe('sanitizeBookPayload e o link de pagamento', () => {
  const base = { title: 'Hinário Umbundu', price: 15500 };
  it('vazio não vai no pedido (a gravação não depende da migração)', () => {
    expect('pagamento_link' in sanitizeBookPayload({ ...base, pagamento_link: '' })).toBe(false);
    expect('pagamento_link' in sanitizeBookPayload({ ...base, pagamento_link: '   ' })).toBe(false);
    expect('pagamento_link' in sanitizeBookPayload(base)).toBe(false);
  });
  it('com link, vai limpo', () => {
    expect(sanitizeBookPayload({ ...base, pagamento_link: ` ${LINK} ` }).pagamento_link).toBe(LINK);
  });
});
