// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import CapaTipografica from './CapaTipografica';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let caixa;
let raiz;
beforeEach(() => { caixa = document.createElement('div'); document.body.append(caixa); raiz = createRoot(caixa); });
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); });
const mostrar = (props) => act(() => raiz.render(<CapaTipografica {...props} />));
const livro = { id: 'abc', title: 'Educação', author: 'Ellen G. White', area: 'ellen-white' };

describe('a capa de um livro da Biblioteca', () => {
  it('sem imagem: o título, o autor e o ícone oficial de PDF', () => {
    mostrar({ livro });
    expect(caixa.querySelector('[data-capa]')).toBeNull();
    expect(caixa.textContent).toContain('Educação');
    expect(caixa.querySelectorAll('[data-icone-pdf]')).toHaveLength(1);
  });
  it('pequena: só o ícone oficial de PDF; a cor de uma área não o leva', () => {
    mostrar({ livro, mini: true });
    expect(caixa.textContent).toBe('');
    expect(caixa.querySelectorAll('[data-icone-pdf]')).toHaveLength(1);
    mostrar({ livro: { area: 'profecia', title: 'Profecia' }, mini: true });
    expect(caixa.querySelectorAll('[data-icone-pdf]')).toHaveLength(0);
  });
  it('com imagem: ela por cima; se falhar, fica a desenhada, e a do livro seguinte volta a tentar', () => {
    mostrar({ livro: { ...livro, cover: 'https://capas.exemplo.ao/a.webp' } });
    const img = caixa.querySelector('[data-capa]');
    expect(img.getAttribute('src')).toBe('https://capas.exemplo.ao/a.webp');
    act(() => { img.dispatchEvent(new Event('error')); });
    expect(img.hidden).toBe(true);
    expect(caixa.textContent).toContain('Educação');
    mostrar({ livro: { ...livro, id: 'def', cover: 'https://capas.exemplo.ao/b.webp' } });
    expect(caixa.querySelector('[data-capa]').hidden).toBe(false);
  });
});
