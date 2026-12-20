// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BarraDoColportor, { EM_MAIS, NA_BARRA } from './BarraDoColportor';
import { COLPORTEUR_VIEWS } from '@/lib/siteAreas';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let host;
async function render(el) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(el); });
  return host;
}
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});

describe('BarraDoColportor', () => {
  it('cada vista da área está na barra ou em «Mais», uma vez só', () => {
    const todas = [...NA_BARRA.map((b) => b.id), ...EM_MAIS.map((v) => v.id)];
    expect(new Set(todas).size).toBe(todas.length);
    expect(todas.sort()).toEqual(COLPORTEUR_VIEWS.map((v) => v.id).sort());
  });

  it('muda de separador, mostra as mensagens por ler e publica a altura para os flutuantes', async () => {
    const onTab = vi.fn();
    const el = await render(<BarraDoColportor tab="inicio" onTab={onTab} naoLidas={4} />);
    expect(el.querySelector('[data-separador="inicio"]').getAttribute('aria-current')).toBe('page');
    expect(el.querySelector('[data-separador="conversas"]').textContent).toContain('4');
    expect(document.documentElement.style.getPropertyValue('--barra-colportor')).toBe('64px');
    act(() => { el.querySelector('[data-separador="relatorio"]').click(); });
    expect(onTab).toHaveBeenCalledWith('relatorio');
    act(() => root.unmount());
    root = null;
    expect(document.documentElement.style.getPropertyValue('--barra-colportor')).toBe('0px');
  });

  it('«Mais» fica marcado numa vista de lá, e abre a lista', async () => {
    const onTab = vi.fn();
    const el = await render(<BarraDoColportor tab="conta" onTab={onTab} />);
    expect(el.querySelector('[data-separador="mais"]').getAttribute('aria-current')).toBe('page');
    await act(async () => { el.querySelector('[data-separador="mais"]').click(); });
    const conta = document.body.querySelector('[data-mais="conta"]');
    expect(conta).not.toBeNull();
    await act(async () => { document.body.querySelector('[data-mais="grupos"]').click(); });
    expect(onTab).toHaveBeenCalledWith('grupos');
  });
});
