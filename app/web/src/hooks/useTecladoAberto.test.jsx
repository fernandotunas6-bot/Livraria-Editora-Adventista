// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useTecladoAberto } from '@/hooks/useTecladoAberto';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let raiz;
let el;
let vista;
const Mostra = ({ activo }) => <p>{useTecladoAberto(activo) ? 'aberto' : 'fechado'}</p>;
const mudar = (altura, extra = {}) => act(async () => { Object.assign(vista, { height: altura }, extra); vista.dispatchEvent(new Event('resize')); });

beforeEach(async () => {
  vista = Object.assign(new EventTarget(), { width: 390, height: 780, scale: 1 });
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: vista });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 780 });
  el = document.createElement('div');
  raiz = createRoot(el);
  await act(async () => { raiz.render(<Mostra activo />); });
});
afterEach(async () => { await act(async () => raiz.unmount()); delete window.visualViewport; });

describe('useTecladoAberto', () => {
  it('a barra de endereço não é o teclado; o teclado é', async () => {
    expect(el.textContent).toBe('fechado');
    await mudar(724);
    expect(el.textContent).toBe('fechado');
    await mudar(470);
    expect(el.textContent).toBe('aberto');
    await mudar(780);
    expect(el.textContent).toBe('fechado');
  });

  it('ampliar com os dedos não conta, e virar o telemóvel também não', async () => {
    await mudar(300, { scale: 2 });
    expect(el.textContent).toBe('fechado');
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 390 });
    await mudar(360, { scale: 1, width: 780 });
    expect(el.textContent).toBe('fechado');
  });

  it('desligado, é sempre falso', async () => {
    await mudar(470);
    await act(async () => { raiz.render(<Mostra activo={false} />); });
    expect(el.textContent).toBe('fechado');
  });
});
