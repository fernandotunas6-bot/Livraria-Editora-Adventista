// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test as base, expect } from '@playwright/test';
import { LojaFalsa } from '../lojaFalsa.js';

// Procurar e filtrar na loja: o que se escreve filtra sozinho e fica no endereço, uma sugestão leva ao sítio certo, e
// quando não há nada a loja mostra os livros parecidos em vez de uma página vazia.
const test = base.extend({
  loja: async ({ context }, entregar) => {
    const loja = new LojaFalsa();
    await loja.ligar(context);
    await entregar(loja);
    expect(loja.telemetria.filter((e) => e.kind === 'error'), 'erros de JavaScript durante o teste').toEqual([]);
  },
});

const campo = (page) => page.getByRole('combobox', { name: 'Pesquisar na loja' });
const cartao = (page, titulo) => page.getByRole('main').getByRole('link', { name: new RegExp(`^${titulo}`) }).first();

test('escrever filtra, fica no endereço, e o × volta a mostrar tudo', async ({ page, loja }) => {
  expect(loja).toBeTruthy();
  await page.goto('/shop');
  await expect(cartao(page, 'O Grande Conflito')).toBeVisible();
  await campo(page).fill('caminho');
  await expect(page).toHaveURL(/search=caminho/);
  await expect(cartao(page, 'O Caminho a Cristo')).toBeVisible();
  await expect(cartao(page, 'O Grande Conflito')).toHaveCount(0);
  await page.getByRole('button', { name: 'Limpar a pesquisa' }).click();
  await expect(page).toHaveURL(/\/shop$/);
  await expect(cartao(page, 'O Grande Conflito')).toBeVisible();
});

test('a sugestão da autora filtra pelos livros dela; o filtro sai com um toque', async ({ page, loja }) => {
  expect(loja).toBeTruthy();
  await page.goto('/shop');
  await expect(cartao(page, 'Atlas')).toBeVisible();
  await campo(page).fill('white');
  await page.getByRole('option', { name: /^Ellen G\. White.*autor$/ }).click();
  await expect(page).toHaveURL(/author=Ellen/);
  await expect(cartao(page, 'O Grande Conflito')).toBeVisible();
  await expect(cartao(page, 'Atlas')).toHaveCount(0);
  await page.getByRole('button', { name: 'Retirar o filtro Ellen G. White' }).click();
  await expect(cartao(page, 'Atlas')).toBeVisible();
});

test('sem resultados: os parecidos, a Biblioteca e a saída', async ({ page, loja }) => {
  expect(loja).toBeTruthy();
  await page.goto(`/shop?search=${encodeURIComponent('grande enigma')}`);
  await expect(page.getByRole('heading', { name: 'Nada com «grande enigma»' })).toBeVisible();
  await expect(cartao(page, 'O Grande Conflito')).toBeVisible();
  await expect(cartao(page, 'Atlas')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Procurar nos PDF grátis' })).toHaveAttribute('href', '/biblioteca?q=grande%20enigma');
  await page.getByRole('button', { name: 'Ver o catálogo inteiro' }).click();
  await expect(page).toHaveURL(/\/shop$/);
  await expect(cartao(page, 'Atlas')).toBeVisible();
});

test('os outros filtros escondem o que se procura: diz quantos há e mostra-os', async ({ page, loja }) => {
  expect(loja).toBeTruthy();
  await page.goto(`/shop?search=atlas&category=${encodeURIComponent('Profecia')}`);
  await expect(page.getByText('Sem os outros filtros há 1 resultado.')).toBeVisible();
  await page.getByRole('button', { name: 'Ver esse resultado' }).click();
  await expect(cartao(page, 'Atlas')).toBeVisible();
  await expect(page).toHaveURL(/\/shop\?search=atlas$/);
});

test('«Catálogo Geral» nos links antigos é a loja inteira', async ({ page, loja }) => {
  expect(loja).toBeTruthy();
  await page.goto('/shop?category=Cat%C3%A1logo%20Geral');
  await expect(cartao(page, 'O Grande Conflito')).toBeVisible();
  await expect(cartao(page, 'Atlas')).toBeVisible();
  await expect(page).toHaveURL(/\/shop$/);
});
