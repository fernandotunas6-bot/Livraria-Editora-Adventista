// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BarraDoColportor, { EM_MAIS, NA_BARRA } from './BarraDoColportor';
import { MenuDoColportor, VistasDaSeccao } from './NavegacaoDoColportor';
import { COLPORTEUR_AREAS } from '@/lib/siteAreas';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let host;
async function render(el) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(<MemoryRouter>{el}</MemoryRouter>); });
  return host;
}
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});

describe('BarraDoColportor', () => {
  it('cada secção da área está na barra ou em «Mais», uma vez só, e a barra abre uma vista dela', () => {
    const todas = [...NA_BARRA.map((b) => b.id), ...EM_MAIS.map((a) => a.id)];
    expect(new Set(todas).size).toBe(todas.length);
    expect(todas.sort()).toEqual(COLPORTEUR_AREAS.map((a) => a.id).sort());
    for (const b of NA_BARRA) expect(COLPORTEUR_AREAS.find((a) => a.id === b.id).views).toContain(b.vista);
  });

  it('muda de separador, mostra as mensagens por ler e publica a altura para os flutuantes', async () => {
    const onTab = vi.fn();
    const el = await render(<BarraDoColportor tab="inicio" onTab={onTab} naoLidas={4} />);
    expect(el.querySelector('[data-separador="inicio"]').getAttribute('aria-current')).toBe('page');
    expect(el.querySelector('[data-separador="conversas"]').textContent).toContain('4');
    expect(document.documentElement.style.getPropertyValue('--barra-colportor')).toBe('64px');
    act(() => { el.querySelector('[data-separador="vender"]').click(); });
    expect(onTab).toHaveBeenCalledWith('vender');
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
    // só as secções que não estão na barra; o relatório está em «Trabalho»
    expect(document.body.querySelector('[data-mais="relatorio"]')).toBeNull();
    await act(async () => { document.body.querySelector('[data-mais="clientes"]').click(); });
    expect(onTab).toHaveBeenCalledWith('clientes');
  });

  it('uma vista da secção marca a secção: o relatório acende «Trabalho», os grupos «Conversas»', async () => {
    const el = await render(<><BarraDoColportor tab="relatorio" onTab={() => {}} /><MenuDoColportor tab="relatorio" onTab={() => {}} naoLidas={3} contadores={{ encomendas: 2 }} /></>);
    expect(el.querySelector('[data-separador="trabalho"]').getAttribute('aria-current')).toBe('page');
    expect(el.querySelectorAll('[data-menu-do-colportor] [aria-current="page"]')).toHaveLength(1);
    expect(el.querySelector('[data-area="trabalho"]').getAttribute('aria-current')).toBe('page');
    expect(el.querySelector('[data-area="comunidade"]').textContent).toContain('3');
    expect(el.querySelector('[data-area="encomendas"]').textContent).toContain('2');
  });

  it('as vistas da secção no topo; uma secção com uma vista só não mostra nada', async () => {
    const onTab = vi.fn();
    const el = await render(<><VistasDaSeccao tab="relatorio" onTab={onTab} /><VistasDaSeccao tab="clientes" onTab={onTab} /></>);
    expect([...el.querySelectorAll('[data-vista]')].map((b) => b.dataset.vista)).toEqual(['trabalho', 'relatorio', 'historico']);
    act(() => { el.querySelector('[data-vista="historico"]').click(); });
    expect(onTab).toHaveBeenCalledWith('historico');
  });
});
