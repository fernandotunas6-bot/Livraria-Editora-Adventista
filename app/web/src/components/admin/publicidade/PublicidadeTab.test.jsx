// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A secção «Publicidade» do painel, com a base simulada.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let anuncios = [];
const gravarAnuncio = vi.fn(async (a) => ({ ...a, id: a.id || 'novo' }));
const apagarAnuncio = vi.fn(async () => {});
let sugestoes = true;
const sugestoesAutomaticas = vi.fn(async (ligar = null) => {
  if (sugestoes instanceof Error) throw sugestoes;
  if (ligar !== null) sugestoes = ligar;
  return sugestoes;
});
vi.mock('@/lib/anunciosApi', () => ({
  sugestoesAutomaticas: (...a) => sugestoesAutomaticas(...a),
  listarAnuncios: async () => anuncios,
  gravarAnuncio,
  apagarAnuncio,
  carregarImagemAnuncio: vi.fn(),
  colportoresParaPublicidade: async () => [],
  procurarLivros: async () => [{ id: 'l1', title: 'Caminho a Cristo', author: 'Ellen G. White', price: 3000 }],
  registarClique: vi.fn(),
}));
vi.mock('@/lib/supabaseClient', () => ({
  mediaUrl: () => '',
  supabase: { from: () => ({ select: () => ({ in: async () => ({ data: [] }) }) }) },
}));
const toast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));

const { default: PublicidadeTab, doCampoDeData, novoAPartirDe, paraCampoDeData } = await import('./PublicidadeTab');

let host;
let root;
beforeEach(() => {
  anuncios = [];
  sugestoes = true;
  sugestoesAutomaticas.mockClear();
  gravarAnuncio.mockClear();
  toast.mockClear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = '';
});
const espera = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const render = async () => {
  await act(async () => root.render(<MemoryRouter><PublicidadeTab /></MemoryRouter>));
  await espera();
  await espera();
};
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto));
async function escrever(el, valor) {
  const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
  await act(async () => {
    setter.call(el, valor);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('PublicidadeTab', () => {
  it('sem anúncios, a galeria dos modelos prontos', async () => {
    await render();
    expect(document.querySelector('[data-galeria-modelos]')).not.toBeNull();
    expect(document.body.textContent).toContain('Seja colportor');
    expect(document.body.textContent).toContain('Livro do mês');
  });

  it('um modelo pronto abre o editor já preenchido; sem título não grava; com ele, grava', async () => {
    await render();
    const modelo = [...document.querySelectorAll('[data-galeria-modelos] button')].find((b) => b.textContent.includes('Campanha do mês'));
    await act(async () => modelo.click());
    await espera();
    const titulo = document.getElementById('anuncio-titulo');
    expect(titulo.value).toBe('Leia mais, viva melhor');
    await escrever(titulo, '');
    await act(async () => botao('Criar o anúncio').click());
    expect(gravarAnuncio).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Escreva o título.');
    await escrever(document.getElementById('anuncio-titulo'), 'Feira do livro');
    await act(async () => botao('Criar o anúncio').click());
    await espera();
    expect(gravarAnuncio).toHaveBeenCalledOnce();
    const gravado = gravarAnuncio.mock.calls[0][0];
    expect(gravado).toMatchObject({ modelo: 'campanha', estilo: 'esmeralda', posicoes: ['inicio-topo'], activo: true });
    expect(gravado.conteudo.titulo).toBe('Feira do livro');
  });

  it('a lista: o estado, os espaços, os cliques, e ligar ou desligar', async () => {
    anuncios = [{
      id: 'a1', nome: 'Feira', modelo: 'faixa', estilo: 'vinho', conteudo: { titulo: 'Feira do livro' }, posicoes: ['inicio-topo'],
      prioridade: 0, inicio: null, fim: null, activo: true, cliques: 7,
    }];
    await render();
    const linha = document.querySelector('[data-anuncio-linha]');
    expect(linha.textContent).toContain('Feira');
    expect(linha.textContent).toContain('No ar');
    expect(linha.textContent).toContain('Início: por baixo do slider');
    expect(linha.textContent).toContain('7 cliques');
    await act(async () => linha.querySelector('[role="switch"]').click());
    await espera();
    expect(gravarAnuncio).toHaveBeenCalledWith(expect.objectContaining({ id: 'a1', activo: false }));
  });

  it('quem ocupa cada espaço: o anúncio, a sugestão automática ou nada; o vazio abre um anúncio para ele', async () => {
    anuncios = [
      { id: 'a1', nome: 'Feira', modelo: 'faixa', estilo: 'vinho', conteudo: { titulo: 'Feira do livro' }, posicoes: ['inicio-topo', 'coluna'], prioridade: 0, inicio: null, fim: null, activo: true, cliques: 0 },
      { id: 'a2', nome: 'Desligado', modelo: 'faixa', estilo: 'vinho', conteudo: { titulo: 'x' }, posicoes: ['loja-topo'], prioridade: 0, inicio: null, fim: null, activo: false, cliques: 0 },
    ];
    await render();
    const espaco = (id) => document.querySelector(`[data-espaco="${id}"]`);
    expect(document.querySelectorAll('[data-espaco]')).toHaveLength(11);
    expect(espaco('inicio-topo').textContent).toContain('Feira');
    expect(espaco('coluna').textContent).toContain('Feira');
    // um anúncio desligado não ocupa o espaço, e nos espaços antigos não há sugestões
    expect(espaco('loja-topo').textContent).toContain('Vazio');
    expect(espaco('loja-meio').textContent).toContain('Sugestão automática');
    await act(async () => espaco('loja-topo').querySelector('button').click());
    await espera();
    await act(async () => [...document.querySelectorAll('[data-galeria-modelos] button')].find((b) => b.textContent.includes('Campanha do mês')).click());
    await espera();
    await act(async () => botao('Criar o anúncio').click());
    await espera();
    expect(gravarAnuncio.mock.calls[0][0].posicoes).toEqual(['loja-topo']);
  });

  it('o interruptor das sugestões automáticas grava, e volta atrás se a base recusar', async () => {
    await render();
    const interruptor = () => document.querySelector('[role="switch"][aria-label="Sugestões automáticas"]');
    expect(interruptor().getAttribute('aria-checked')).toBe('true');
    await act(async () => interruptor().click());
    await espera();
    expect(sugestoesAutomaticas).toHaveBeenLastCalledWith(false);
    expect(interruptor().getAttribute('aria-checked')).toBe('false');
    expect(document.querySelector('[data-espaco="coluna"]').textContent).toContain('Vazio');
    sugestoes = new Error('Sem permissão');
    await act(async () => interruptor().click());
    await espera();
    expect(interruptor().getAttribute('aria-checked')).toBe('false');
    expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ variant: 'destructive' }));
  });

  it('sem a migração das sugestões, o interruptor não aparece', async () => {
    sugestoes = new Error('falta a migração');
    await render();
    expect(document.querySelector('[data-espacos]')).not.toBeNull();
    expect(document.querySelector('[aria-label="Sugestões automáticas"]')).toBeNull();
  });

  it('as datas vão e voltam do campo do formulário', () => {
    const iso = doCampoDeData('2026-12-24T18:30');
    expect(paraCampoDeData(iso)).toBe('2026-12-24T18:30');
    expect(doCampoDeData('')).toBeNull();
    expect(paraCampoDeData(null)).toBe('');
    expect(novoAPartirDe(null)).toMatchObject({ modelo: 'campanha', estilo: 'noite', posicoes: [], activo: true });
  });
});
