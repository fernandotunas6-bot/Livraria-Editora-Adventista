// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const produtos = {};
vi.mock('@/api/EcommerceApi', () => ({ getProduct: vi.fn(async (id) => { if (!produtos[id]) throw new Error('não há'); return produtos[id]; }) }));

import { captarConvite, conviteCaptado, enderecoDoConvite, esquecerConvite } from './convite';
import { diaPorExtenso, frasesDasRegras, kwanzas, nomeDoPeriodo } from './casa';
import { enderecoDoFacebook, messengerDaPagina, noFacebook, noWhatsApp } from './redes';
import { avisoDaReposicao, juntarAoCarrinho, linhasDoEndereco, linhasGuardadas, paraGuardar } from './repor';
import { prazoAberto } from './casaPainel';

const produto = (id, extra = {}) => ({ id, title: `Livro ${id}`, purchasable: true, variants: [{ id: `${id}-default`, price_in_cents: 100000, manage_inventory: true, inventory_quantity: 5 }], ...extra });

describe('o carrinho que se repõe', () => {
  beforeEach(() => { for (const k of Object.keys(produtos)) delete produtos[k]; });

  it('lê os livros do endereço do aviso e ignora o que não tem a forma certa', () => {
    expect(linhasDoEndereco('?livros=abc123def456ghi:2,abc123def456gha:1:3,<x>:1,abc123def456ghb:0').map((l) => [l.variantId, l.quantity])).toEqual([
      ['abc123def456ghi-default', 2], ['abc123def456gha-v3', 1], ['abc123def456ghb-default', 1],
    ]);
    expect(linhasDoEndereco('')).toEqual([]);
  });

  it('o que se guarda na conta volta igual, sem as edições digitais', () => {
    const carrinho = [
      { product: { id: 'abc123def456ghi' }, variant: { id: 'abc123def456ghi-default' }, quantity: 2 },
      { product: { id: 'abc123def456gha' }, variant: { id: 'abc123def456gha-v0' }, quantity: 1 },
      { product: { id: 'abc123def456ghb' }, variant: { id: 'abc123def456ghb-default', digital: true }, quantity: 1 },
    ];
    expect(linhasGuardadas(paraGuardar(carrinho)).map((l) => [l.variantId, l.quantity])).toEqual([['abc123def456ghi-default', 2], ['abc123def456gha-v0', 1]]);
  });

  it('junta o que há, com o stock de agora, e diz o que falta', async () => {
    produtos.a = produto('a');
    produtos.b = produto('b', { purchasable: false });
    const juntar = vi.fn(async () => {});
    const r = await juntarAoCarrinho([
      { bookId: 'a', variantId: 'a-default', quantity: 9, title: 'A' }, { bookId: 'b', variantId: 'b-default', quantity: 1, title: 'B' }, { bookId: 'c', variantId: 'c-default', quantity: 1, title: 'C' },
    ], juntar);
    expect(juntar).toHaveBeenCalledTimes(1);
    expect(juntar.mock.calls[0][2]).toBe(5);
    expect(r.juntos).toHaveLength(1);
    expect(r.faltam).toHaveLength(2);
    expect(avisoDaReposicao(r)).toBeTruthy();
  });
});

describe('o convite', () => {
  beforeEach(() => esquecerConvite());
  it('guarda o código do endereço até a pessoa entrar', () => {
    captarConvite('?amigo=ab2c3d');
    expect(conviteCaptado()).toBe('AB2C3D');
    captarConvite('?q=biblia');
    expect(conviteCaptado()).toBe('AB2C3D');
    esquecerConvite();
    expect(conviteCaptado()).toBe('');
    expect(enderecoDoConvite('AB2C3D')).toContain('?amigo=AB2C3D');
  });
});

describe('o que se diz ao cliente', () => {
  it('cada regra ligada, por inteiro; as desligadas não aparecem', () => {
    expect(frasesDasRegras({})).toEqual([]);
    const [c, a] = frasesDasRegras({ compras: { cada: 5, valor: 2000, minimo: 10000, dias: 60 }, amigo: { valor: 1500, valor_amigo: 1000, minimo: 0, dias: 30 } });
    expect(c.texto.replace(/\s/g, ' ')).toBe('Ao fim de cada 5 compras pagas, recebe um vale de 2 000 Kz. Vale 60 dias, em compras a partir de 10 000 Kz.');
    expect(a.texto).toContain('recebe 1\u00a0000\u00a0Kz');
  });
  it('datas, valores e períodos', () => {
    expect(diaPorExtenso('2027-01-15')).toBe('15 de janeiro de 2027');
    expect(kwanzas(1234567.4)).toBe('1\u00a0234\u00a0567\u00a0Kz');
    expect(nomeDoPeriodo(3)).toBe('De 3 em 3 meses');
  });
});

describe('os endereços das redes', () => {
  it('partilhar no WhatsApp e no Facebook', () => {
    expect(decodeURIComponent(noWhatsApp('Olá', 'https://x.ao/a?b=1&c=2'))).toBe('https://wa.me/?text=Olá\nhttps://x.ao/a?b=1&c=2');
    expect(noFacebook('https://x.ao/a?b=1&c=2')).toBe('https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fx.ao%2Fa%3Fb%3D1%26c%3D2');
  });
  it('a conversa no Messenger, só de páginas', () => {
    expect(messengerDaPagina('https://www.facebook.com/livrariaadventista')).toBe('https://m.me/livrariaadventista');
    expect(messengerDaPagina('https://facebook.com/profile.php?id=1000123')).toBe('https://m.me/1000123');
    expect(messengerDaPagina('https://www.facebook.com/p/Livraria-61550000000000/')).toBe('https://m.me/61550000000000');
    for (const mau of ['', 'facebook', 'https://www.facebook.com/groups/123', 'https://facebook.com.mau.net/x', 'javascript:alert(1)']) expect(messengerDaPagina(mau)).toBe('');
  });
  it('só endereços do Facebook vão para uma ligação', () => {
    expect(enderecoDoFacebook('https://www.facebook.com/1_2')).toBe('https://www.facebook.com/1_2');
    expect(enderecoDoFacebook('https://facebook.com.mau.net/1')).toBe('');
    expect(enderecoDoFacebook('javascript:alert(1)//facebook.com/')).toBe('');
  });
  it('a Meta dá 24 horas para responder', () => {
    const agora = Date.parse('2026-12-24T12:00:00Z');
    expect(prazoAberto('2026-12-23T12:30:00Z', agora)).toBe(true);
    expect(prazoAberto('2026-12-23T11:30:00Z', agora)).toBe(false);
  });
});
