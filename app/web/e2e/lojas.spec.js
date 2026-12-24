// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test as base, expect } from '@playwright/test';
import { LojaFalsa } from './lojaFalsa.js';

// A página das lojas: as fotografias que cada loja manda, e o que elas custam a descarregar.
//
// Os testes unitários provam a galeria peça a peça (`StoreGallery.test.jsx`); aqui prova-se o
// site construído, com as fotografias a serem mesmo pedidas à rede — que é onde se vê se o
// navegador desce a variante pequena ou o original.

const test = base.extend({
  loja: async ({ context }, entregar) => {
    const loja = new LojaFalsa();
    await loja.ligar(context);
    await entregar(loja);
  },
});

test('as fotografias da loja abrem em grande, com legenda e setas', async ({ page, loja }) => {
  void loja;
  await page.goto('/lojas');
  await page.getByRole('button', { name: /Loja do Huambo/ }).click();

  const galeria = page.getByRole('list', { name: 'Fotografias da Loja do Huambo' });
  await expect(galeria.getByRole('listitem')).toHaveCount(2);

  await galeria.getByRole('button', { name: 'Ver em grande: Balcão de atendimento' }).click();
  const grande = page.getByRole('dialog');
  await expect(grande).toContainText('Balcão de atendimento');
  await expect(grande).toContainText('1/2');

  await grande.getByRole('button', { name: 'Fotografia seguinte' }).click();
  await expect(grande).toContainText('A equipa da loja');
  await expect(grande).toContainText('2/2');
});

test('o rodapé diz as lojas em texto, com o mapa, sem descarregar fotografias', async ({ page, loja, isMobile }) => {
  void loja;
  // No telemóvel o rodapé é o `FooterCompact`, só com a ligação para as lojas.
  test.skip(isMobile, 'a lista das lojas no rodapé é a do computador');

  const pedidas = [];
  page.on('request', (r) => {
    if (r.url().includes('/images/lojas/')) pedidas.push(new URL(r.url()).pathname);
  });

  await page.goto('/');
  const rodape = page.locator('footer');
  await rodape.scrollIntoViewIfNeeded();
  await expect(rodape.getByText('As nossas lojas')).toBeVisible();
  await expect(rodape.getByRole('link', { name: 'Ver todas' })).toHaveAttribute('href', '/lojas');
  // O rodapé está em todas as páginas: as fotografias vêem-se na página das lojas, e aqui não pesam a ninguém.
  await page.waitForTimeout(1000);
  expect(pedidas).toEqual([]);

  // Na própria página das lojas, a lista não se repete no rodapé.
  await page.goto('/lojas');
  await rodape.scrollIntoViewIfNeeded();
  await expect(rodape.getByText('As nossas lojas')).toHaveCount(0);
});
