// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CampoKz } from './campo-kz';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let host;
afterEach(() => { act(() => root?.unmount()); host?.remove(); });
const montar = async (el) => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(el));
  return host.querySelector('input');
};
const escrever = async (el, valor) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => { setter.call(el, valor); el.dispatchEvent(new Event('input', { bubbles: true })); });
};
const sair = async (el) => { await act(async () => { el.focus(); el.blur(); }); };

function Formulario({ guardar, inicial = '' }) {
  const [v, setV] = useState(inicial);
  guardar.valor = v;
  guardar.limpar = () => setV('');
  return <CampoKz value={v} onChange={(e) => setV(e.target.value)} onBlur={guardar.aoSair} />;
}

describe('CampoKz', () => {
  it('«25.000» é vinte e cinco mil, e ao sair vê-se o que foi entendido', async () => {
    const f = {};
    const el = await montar(<Formulario guardar={f} />);
    await escrever(el, '25.000');
    expect(f.valor).toBe('25000');
    expect(el.value).toBe('25.000'); // não mexe no que se está a escrever
    await sair(el);
    expect(el.value).toBe('25 000');
    await escrever(el, '1 250 000,5');
    expect(f.valor).toBe('1250000.5');
  });

  it('o que não é um valor fica vazio para o formulário, assinalado, e não o deixa seguir', async () => {
    const f = {};
    const el = await montar(<Formulario guardar={f} />);
    await escrever(el, '25 mil');
    expect(f.valor).toBe('');
    expect(el.getAttribute('aria-invalid')).toBe('true');
    expect(el.checkValidity()).toBe(false);
    await escrever(el, '-500');
    expect(f.valor).toBe('');
    await escrever(el, '500');
    expect(el.checkValidity()).toBe(true);
  });

  it('acompanha o formulário quando ele se limpa, e mostra o valor que já lá estava', async () => {
    const f = {};
    const el = await montar(<Formulario guardar={f} inicial={4000.5} />);
    expect(el.value).toBe('4 000,50');
    await act(async () => f.limpar());
    expect(el.value).toBe('');
  });

  it('com defaultValue, o valor sai no onBlur; `negativo` aceita correcções para menos', async () => {
    const aoSair = vi.fn();
    const el = await montar(<CampoKz negativo defaultValue={1500} onBlur={(e) => aoSair(e.target.value)} />);
    await escrever(el, '-2.500');
    await sair(el);
    expect(aoSair).toHaveBeenLastCalledWith('-2500');
    expect(el.value).toBe('-2 500');
  });
});
