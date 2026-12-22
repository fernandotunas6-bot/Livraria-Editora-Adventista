// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const api = vi.hoisted(() => ({
  searchLibrary: vi.fn(), countPending: vi.fn(), setPublished: vi.fn(), saveDownload: vi.fn(), uploadPdf: vi.fn(), removePdf: vi.fn(),
  loadLibrarySources: vi.fn(), setLibrarySource: vi.fn(), updateLibraryNow: vi.fn(), loadLibraryRules: vi.fn(), saveLibraryRules: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/lib/downloadsApi', () => api);
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/components/admin/ImageField', () => ({ default: () => null }));

import AcervoPanel from './AcervoPanel';
import FontesPanel, { estadoDaFonte } from './FontesPanel';
import RegraDaDescarga from './RegraDaDescarga';

const LIVRO = { id: 'a1', title: 'O Grande Conflito', author: 'Ellen G. White', area: 'ellen-white', language: 'pt', source: 'Centro White', external_url: 'https://cdn.centrowhite.org.br/gc.pdf', published: true, kind: 'livro', access: 'free', slug: 'o-grande-conflito' };
const NOVO = { ...LIVRO, id: 'a2', title: 'Early history', published: false, slug: '' };

let root;
let host;
const passar = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
async function abrir(el) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(el));
  await passar();
}
/** O botão, a ligação ou a escolha com este nome (texto, `aria-label` ou a etiqueta à volta). */
const nome = (el) => (el.getAttribute('aria-label') || el.closest('label')?.textContent || el.textContent).trim();
const achar = (texto, onde = document) => [...onde.querySelectorAll('button, a, input[type="radio"]')].find((x) => nome(x).startsWith(texto));
const clicar = async (texto, onde) => { const el = achar(texto, onde); expect(el, texto).toBeTruthy(); await act(async () => { el.click(); }); await passar(); };
const escrever = async (el, valor) => {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set;
  await act(async () => { setter.call(el, valor); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); });
};

beforeEach(() => { vi.clearAllMocks(); Object.values(api).forEach((f) => f.mockResolvedValue(undefined)); });
afterEach(async () => { await act(async () => root?.unmount()); host?.remove(); });

describe('Acervo', () => {
  beforeEach(() => {
    api.searchLibrary.mockImplementation(async ({ pending }) => (pending ? { rows: [NOVO], total: 1 } : { rows: [NOVO, LIVRO], total: 5354 }));
    api.countPending.mockResolvedValue(1);
  });

  it('mostra os que esperam aprovação e publica-os de uma vez', async () => {
    const onPendentes = vi.fn();
    await abrir(<AcervoPanel onPendentes={onPendentes} />);
    expect(host.querySelector('[role="status"]').textContent).toMatch(/^1 a 30 de 5.354$/);
    expect(onPendentes).toHaveBeenCalledWith(1);
    await clicar('Por aprovar (1)');
    await clicar('Publicar estes 1');
    expect(api.setPublished).toHaveBeenCalledWith(['a2'], true);
    expect(api.searchLibrary).toHaveBeenLastCalledWith(expect.objectContaining({ pending: true, from: 0 }));
  });

  it('procura depois de parar de escrever e corrige a ficha sem mexer no PDF da outra casa', async () => {
    await abrir(<AcervoPanel />);
    await escrever(host.querySelector('input[type="search"]'), 'conflito');
    await passar(500);
    expect(api.searchLibrary).toHaveBeenLastCalledWith(expect.objectContaining({ query: 'conflito' }));
    await clicar('Editar: O Grande Conflito');
    const janela = document.querySelector('[role="dialog"]');
    expect(janela.textContent).toContain('Oferecido por Centro White');
    expect(janela.textContent).not.toContain('Ficheiro PDF');
    expect(janela.textContent).not.toContain('Quem descarrega');
    await escrever(document.getElementById('material-area'), 'profecia');
    await escrever(document.getElementById('material-year'), '1911');
    await clicar('Gravar', janela);
    expect(api.saveDownload).toHaveBeenCalledWith(expect.objectContaining({ id: 'a1', area: 'profecia', year: '1911', external_url: LIVRO.external_url }));
    expect(api.removePdf).not.toHaveBeenCalled();
  });
});

describe('Fontes', () => {
  const KERYGMA = { id: 'kerygma', name: 'Kerygma', house: 'UNASP', enabled: true, auto_publish: true, last_run: '2026-12-22T05:23:00Z', last_ok: '2026-12-22T05:23:00Z', last_new: 3, total_new: 41, last_error: '' };

  it('diz o que cada fonte trouxe', () => {
    expect(estadoDaFonte({}).texto).toBe('Ainda não foi lida');
    expect(estadoDaFonte(KERYGMA)).toMatchObject({ mau: false, texto: expect.stringContaining('3 títulos novos') });
    expect(estadoDaFonte({ ...KERYGMA, last_new: 0 }).texto).toContain('nada de novo');
    expect(estadoDaFonte({ ...KERYGMA, last_error: 'HTTP 503' })).toMatchObject({ mau: true });
  });

  it('liga, desliga e procura novidades agora', async () => {
    api.loadLibrarySources.mockResolvedValue([KERYGMA]);
    api.updateLibraryNow.mockResolvedValue({ sources: 7, added: 2, copied: 1 });
    await abrir(<FontesPanel />);
    await clicar('Publicar logo: Kerygma');
    expect(api.setLibrarySource).toHaveBeenCalledWith('kerygma', { auto_publish: false });
    await clicar('Procurar novidades agora');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: '2 títulos novos', description: 'Guardada 1 cópia de PDF com licença.' }));
    expect(api.loadLibrarySources).toHaveBeenCalledTimes(2);
  });
});

describe('Quem descarrega', () => {
  it('escolhe os livros que dão esse direito, além dos em destaque', async () => {
    api.loadLibraryRules.mockResolvedValue({ id: 's1', rule: 'compra', books: ['b2'], copyMb: 500, copies: 12, usedMb: 34 });
    await abrir(<RegraDaDescarga books={[{ id: 'b1', title: 'Destaque', featured: true }, { id: 'b2', title: 'Bíblia de estudo' }, { id: 'b3', title: 'Hinário' }]} />);
    expect(host.textContent).toContain('O livro em destaque já conta');
    const juntar = host.querySelector('select');
    expect(juntar.textContent).not.toContain('Destaque');
    await escrever(juntar, 'b3');
    await clicar('Tirar Bíblia de estudo');
    await clicar('Gravar');
    expect(api.saveLibraryRules).toHaveBeenCalledWith(expect.objectContaining({ id: 's1', rule: 'compra', books: ['b3'], copyMb: 500 }));
  });

  it('com «Todos os visitantes» a lista de livros deixa de contar', async () => {
    api.loadLibraryRules.mockResolvedValue({ id: 's1', rule: 'compra', books: [], copyMb: 0, copies: 0, usedMb: 0 });
    await abrir(<RegraDaDescarga books={[]} />);
    await clicar('Todos os visitantes');
    expect(host.textContent).not.toContain('Livros que dão direito a descarregar');
  });
});
