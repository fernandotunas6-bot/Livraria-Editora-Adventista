// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Os modelos da publicidade nos três formatos (docs/PUBLICIDADE.md).

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const registarClique = vi.fn();
vi.mock('@/lib/anunciosApi', () => ({ registarClique }));

const { default: Anuncio, capaDoLivro } = await import('./Anuncio');
const { sugestoesDeServicos } = await import('@/lib/sugestoesDaLivraria');

const LIVRO = { id: 'liv 1', title: 'O Desejado de Todas as Nações', author: 'Ellen G. White', cover: '/images/capas/desejado.webp', price: 12000, sale_price: 9600 };
const ad = (modelo, conteudo = {}, extra = {}) => ({ id: `ad-${modelo}`, modelo, estilo: 'noite', posicoes: ['inicio-meio'], conteudo, ...extra });

let host;
let root;
beforeEach(() => {
  registarClique.mockClear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const render = (ui) => act(async () => root.render(<MemoryRouter>{ui}</MemoryRouter>));
const $ = (s) => host.querySelector(s);

describe('Anuncio', () => {
  it('o livro: o título e o autor do catálogo, o preço com a promoção e o botão para a página do livro', async () => {
    await render(<Anuncio anuncio={ad('livro', { etiqueta: 'Livro do mês', botao: 'Ver o livro', livro: LIVRO })} />);
    expect($('h2').textContent).toBe('O Desejado de Todas as Nações');
    expect(host.textContent).toContain('Ellen G. White');
    expect(host.textContent).toContain('Kz 9 600');
    expect(host.textContent).toContain('Kz 12 000');
    expect(host.textContent).toContain('−20%');
    expect($('img').getAttribute('src')).toBe('/images/capas/desejado.webp');
    const botao = $('[data-anuncio-botao]');
    expect(botao.getAttribute('href')).toBe('/product/liv%201');
    await act(async () => botao.click());
    expect(registarClique).toHaveBeenCalledWith('ad-livro');
  });

  it('o rosto de um colportor: o primeiro nome e a província na legenda; na coluna, só o nome', async () => {
    const rosto = ad('rosto', { titulo: 'Leve a esperança', link: '/colportor/candidatura', colportor: { nome: 'Ana', foto: 'https://x/ana.jpg', provincia: 'Huambo' } });
    await render(<Anuncio anuncio={rosto} />);
    expect(host.textContent).toContain('Ana · Huambo');
    expect($('img').getAttribute('alt')).toBe('Fotografia de Ana · Huambo');
    await render(<Anuncio anuncio={rosto} formato="lateral" />);
    expect(host.textContent).toContain('Ana');
    expect(host.textContent).not.toContain('Huambo');
  });

  it('o duotom pinta a fotografia com as cores do estilo', async () => {
    await render(<Anuncio anuncio={ad('rosto', { titulo: 'x', imagem: 'https://x/f.jpg', tratamento: 'duotom' })} />);
    expect($('img').style.mixBlendMode).toBe('luminosity');
  });

  it('a faixa é uma linha só, com o botão', async () => {
    await render(<Anuncio anuncio={ad('faixa', { etiqueta: 'Novidade', titulo: 'Entregas ao domicílio', botao: 'Saber mais', link: '/faq' })} />);
    expect($('h2')).toBeNull();
    expect(host.textContent).toContain('Entregas ao domicílio');
    expect($('[data-anuncio-botao]').getAttribute('href')).toBe('/faq');
  });

  it('o formato compacto: o título, o preço e um só botão; um serviço traz o seu ícone e não conta cliques', async () => {
    await render(<Anuncio anuncio={ad('livro', { livro: LIVRO })} formato="compacto" />);
    expect(host.textContent).toContain('O Desejado de Todas as Nações');
    expect(host.textContent).toContain('9 600');
    expect(host.querySelectorAll('a')).toHaveLength(1);
    const servico = sugestoesDeServicos('/').find((s) => s.id === 'servico-planos');
    await render(<Anuncio anuncio={servico} formato="compacto" />);
    expect($('a').getAttribute('href')).toBe('/leitura');
    expect($('svg')).not.toBeNull();
    await act(async () => $('a').click());
    expect(registarClique).not.toHaveBeenCalled();
  });

  it('um endereço de fora abre noutro separador; um link perigoso não tem botão', async () => {
    await render(<Anuncio anuncio={ad('campanha', { titulo: 'Feira', link: 'https://livrariaadventista.ao/feira' })} />);
    expect($('[data-anuncio-botao]').getAttribute('target')).toBe('_blank');
    expect($('[data-anuncio-botao]').getAttribute('rel')).toContain('noopener');
    await render(<Anuncio anuncio={ad('campanha', { titulo: 'Feira', link: 'javascript:alert(1)' })} />);
    expect($('[data-anuncio-botao]')).toBeNull();
  });

  it('o cartão flutuante fecha-se', async () => {
    const onFechar = vi.fn();
    await render(<Anuncio anuncio={ad('app', { titulo: 'A livraria no seu telemóvel' })} formato="flutuante" onFechar={onFechar} />);
    expect($('[data-anuncio-botao]').getAttribute('href')).toBe('/app');
    await act(async () => $('[data-anuncio-fechar]').click());
    expect(onFechar).toHaveBeenCalledOnce();
  });

  it('a capa vem do caminho do site ou da imagem do catálogo', () => {
    expect(capaDoLivro({ cover: '/images/capas/x.jpg' })).toBe('/images/capas/x.jpg');
    expect(capaDoLivro({ id: 'b1', cover_image: 'capa.webp' })).toMatch(/\/media\/stock_books\/b1\/capa\.webp$/);
    expect(capaDoLivro(null)).toBe('');
  });
});
