// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import PlanoDialog from './PlanoDialog';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let raiz; let caixa;
beforeEach(() => { caixa = document.createElement('div'); document.body.append(caixa); raiz = createRoot(caixa); });
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); });

const NOVO = { kind: 'livro', livro: { id: 'lib0', title: 'Caminho a Cristo', author: 'Ellen G. White', area: 'ellen-white', pages: 60 } };
const janela = (trimestre) => <PlanoDialog aberto inicial={NOVO} trimestre={trimestre} estante={[]} onFechar={() => {}} onCriar={async () => ''} />;
const porDia = () => document.getElementById('plano-dia');
const escrever = (campo, valor) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(campo, valor);
  campo.dispatchEvent(new Event('input', { bubbles: true }));
});

it('a lição que chega da rede com a janela aberta não apaga o que a pessoa escreveu', async () => {
  await act(async () => raiz.render(janela(null)));
  expect(porDia().value).toBe('10');
  escrever(porDia(), '2');
  await act(async () => raiz.render(janela({ title: 'O Dom de Profecia', ate: '2026-12-26' })));
  expect(porDia().value).toBe('2');
});
