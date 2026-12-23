// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import LinhaDaEncomenda, { destinoDaEncomenda } from './LinhaDaEncomenda';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const O = {
  id: 'o1', order_number: 'ENC-1', created: '2026-12-22T10:00:00Z', customer_name: 'Joana Mateus', customer_email: '', phone: '+244 923 456 789', total: 6000,
  status: 'pending', delivery_status: 'received', payment_status: 'pending', shipping_method: 'delivery', delivery_municipality: 'Huambo', order_type: 'purchase',
  items: [{ title: 'O Caminho a Cristo', quantity: 2, price: 3000 }],
};
let raiz;
let el;
const mostrar = (o, props = {}) => {
  el = document.createElement('div');
  raiz = createRoot(el);
  act(() => raiz.render(<LinhaDaEncomenda encomenda={{ ...O, ...o }} canal="Compra Online" onAbrir={() => {}} {...props} />));
  return el.textContent;
};
afterEach(() => act(() => raiz.unmount()));

describe('LinhaDaEncomenda', () => {
  it('diz quem, quanto, o estado e o pagamento; sem email, o telefone', () => {
    const t = mostrar({});
    expect(t).toContain('ENC-1');
    expect(t).toContain('Joana Mateus');
    expect(t).toContain('+244 923 456 789');
    expect(t).toMatch(/Kz 6[\s. ]?000/);
    expect(t).toContain('Por pagar');
    expect(t).toContain('2 artigos');
  });
  it('cancelada, não fala do pagamento nem da entrega', () => {
    const t = mostrar({ status: 'cancelled', delivery_status: 'cancelled' });
    expect(t).toContain('Cancelada');
    expect(t).not.toContain('Por pagar');
  });
  it('um problema do cliente fica à vista', () => {
    expect(mostrar({ customer_feedback: { outcome: 'problem', message: 'Faltou um livro' } })).toMatch(/Problema reportado.*Faltou um livro.*por resolver/s);
  });
  it('abre com um toque e com o teclado', () => {
    const onAbrir = vi.fn();
    mostrar({}, { onAbrir });
    const linha = el.querySelector('[role="button"]');
    act(() => linha.click());
    act(() => linha.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(onAbrir).toHaveBeenCalledTimes(2);
    expect(onAbrir.mock.calls[0][0].id).toBe('o1');
  });
  it('o destino: loja, morada ou biblioteca', () => {
    expect(destinoDaEncomenda({ shipping_method: 'pickup', pickup_store: 'Loja do Huambo' })).toBe('Levantamento · Loja do Huambo');
    expect(destinoDaEncomenda({ shipping_method: 'digital' })).toContain('sem envio');
    expect(destinoDaEncomenda(O)).toContain('Huambo');
  });
});
