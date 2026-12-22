// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
// @vitest-environment jsdom

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import PageBannerSlider, { SHOP_BANNER_IMAGES, imagemDaPagina } from './PageBannerSlider';

const desenhar = (props) => {
  const caixa = document.createElement('div');
  caixa.innerHTML = renderToStaticMarkup(<PageBannerSlider {...props}><h1>Título</h1></PageBannerSlider>);
  return caixa;
};

describe('PageBannerSlider', () => {
  it('numa página de tarefa a faixa fica parada: uma imagem e nenhum controlo', () => {
    const caixa = desenhar({});
    expect(caixa.querySelectorAll('img')).toHaveLength(1);
    expect(caixa.querySelectorAll('button')).toHaveLength(0);
    expect(caixa.querySelector('[aria-roledescription]')).toBeNull();
  });

  it('na loja roda, com um ponto por imagem', () => {
    const caixa = desenhar({ rodar: true });
    expect(caixa.querySelector('[aria-roledescription="carrossel"]')).toBeTruthy();
    expect(caixa.querySelectorAll('button')).toHaveLength(SHOP_BANNER_IMAGES.length);
  });

  it('cada página tem sempre a mesma imagem, com ou sem a barra no fim do endereço', () => {
    for (const endereco of ['/contact', '/faq', '/track']) {
      const [uma, ...mais] = imagemDaPagina(SHOP_BANNER_IMAGES, endereco);
      expect(mais).toEqual([]);
      expect(SHOP_BANNER_IMAGES).toContain(uma);
      expect(imagemDaPagina(SHOP_BANNER_IMAGES, `${endereco}/`)).toEqual([uma]);
    }
    expect(imagemDaPagina([], '/lojas')).toEqual([]);
  });
});
