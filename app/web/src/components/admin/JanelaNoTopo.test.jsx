// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import JanelaNoTopo from './JanelaNoTopo';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let host;
async function mount(node) {
  host = document.createElement('div');
  // o separador com um transform, como os que prendiam as janelas
  host.style.transform = 'translateY(4px)';
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(node));
  return host;
}
afterEach(() => { act(() => root?.unmount()); host?.remove(); document.body.style.overflow = ''; });

const tecla = (key, extra = {}) => act(async () => {
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...extra }));
});

function Exemplo({ bloqueada = false, onFechar = () => {} }) {
  const [aberta, setAberta] = useState(false);
  return (
    <div>
      <button type="button" id="abrir" onClick={() => setAberta(true)}>Abrir</button>
      {aberta && (
        <JanelaNoTopo rotulo="Nova coleção" bloqueada={bloqueada} onFechar={() => { onFechar(); setAberta(false); }}>
          <div>
            <input id="primeiro" />
            <button type="button" id="ultimo">Gravar</button>
          </div>
        </JanelaNoTopo>
      )}
    </div>
  );
}

describe('JanelaNoTopo', () => {
  it('abre no fim da página (fora do separador), com o foco no primeiro campo, e prende a página por trás', async () => {
    const el = await mount(<Exemplo />);
    const abrir = el.querySelector('#abrir');
    abrir.focus();
    await act(async () => abrir.click());
    const janela = document.body.querySelector('[data-janela-no-topo]');
    expect(janela).not.toBeNull();
    expect(el.contains(janela)).toBe(false);
    expect(janela.parentElement).toBe(document.body);
    expect(janela.getAttribute('role')).toBe('dialog');
    expect(janela.getAttribute('aria-label')).toBe('Nova coleção');
    expect(document.activeElement.id).toBe('primeiro');
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('Tab dá a volta dentro da janela; Escape fecha e o foco volta ao botão', async () => {
    const onFechar = vi.fn();
    const el = await mount(<Exemplo onFechar={onFechar} />);
    const abrir = el.querySelector('#abrir');
    abrir.focus();
    await act(async () => abrir.click());
    document.body.querySelector('#ultimo').focus();
    await tecla('Tab');
    expect(document.activeElement.id).toBe('primeiro');
    await tecla('Tab', { shiftKey: true });
    expect(document.activeElement.id).toBe('ultimo');
    await tecla('Escape');
    expect(onFechar).toHaveBeenCalledTimes(1);
    expect(document.body.querySelector('[data-janela-no-topo]')).toBeNull();
    expect(document.activeElement).toBe(abrir);
    expect(document.body.style.overflow).toBe('');
  });

  it('a gravar (bloqueada), nem Escape nem um clique fora a fecham', async () => {
    const onFechar = vi.fn();
    const el = await mount(<Exemplo bloqueada onFechar={onFechar} />);
    await act(async () => el.querySelector('#abrir').click());
    await tecla('Escape');
    const janela = document.body.querySelector('[data-janela-no-topo]');
    await act(async () => janela.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
    expect(onFechar).not.toHaveBeenCalled();
    expect(document.body.querySelector('[data-janela-no-topo]')).not.toBeNull();
  });

  it('um clique no fundo escuro fecha; um clique dentro, não', async () => {
    const onFechar = vi.fn();
    const el = await mount(<Exemplo onFechar={onFechar} />);
    await act(async () => el.querySelector('#abrir').click());
    await act(async () => document.body.querySelector('#primeiro').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
    expect(onFechar).not.toHaveBeenCalled();
    const janela = document.body.querySelector('[data-janela-no-topo]');
    await act(async () => janela.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
    expect(onFechar).toHaveBeenCalledTimes(1);
  });
});
