// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, ADMIN, CLIENTE } from './servidor.js';

// O ambiente de Natal, temporário (packages/marca/natal.mjs): aparece nas datas, com o nome, e fecha-se.

const semTransbordar = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
const banda = (page) => page.locator('[data-natal="saudacao"]');

test('Natal: a saudação com o nome e o livro de presente; fechada, não volta', async ({ page, loja, servidor }) => {
  loja.definicoes.natal = { activo: true, de: '2020-01-01', ate: '2099-12-31' };
  await servidor.entrarComo(page, CLIENTE);
  await page.goto('/');
  await expect(banda(page)).toContainText(CLIENTE.name.split(' ')[0]);
  await expect(banda(page).getByRole('link', { name: /Caminho a Cristo/ })).toHaveAttribute('href', '/ler/caminho-a-cristo');
  await expect(page.locator('[data-natal="luzes"]')).toHaveCount(1);
  await semTransbordar(page);
  await banda(page).getByRole('button', { name: 'Fechar a saudação de Natal' }).click();
  await expect(banda(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator('[data-natal="luzes"]')).toHaveCount(1);
  await expect(banda(page)).toHaveCount(0);
});

test('Natal: desligado no painel ou fora das datas, o site fica como sempre', async ({ page, loja }) => {
  loja.definicoes.natal = { activo: true, de: '2020-12-01', ate: '2021-01-06' };
  await page.goto('/');
  await expect(page.getByRole('contentinfo').first()).toBeAttached();
  await expect(page.locator('[data-natal]')).toHaveCount(0);
});

test('Painel: ligar, desligar e escolher as datas', async ({ page, servidor }) => {
  servidor.tabelas.site_settings = [{ id: 's1', natal_activo: true, natal_de: null, natal_ate: null }];
  await servidor.entrarComo(page, ADMIN);
  await page.goto('/admin?tab=notices');
  const caixa = page.locator('[data-ambiente-natal]');
  await expect(caixa).toContainText('de 1 de Dezembro a 6 de Janeiro');
  await caixa.getByLabel('De', { exact: true }).fill('2026-12-10');
  await expect(caixa.getByRole('alert')).toContainText('Falta a outra data');
  expect(servidor.enviados('site_settings')).toHaveLength(0);
  await caixa.getByLabel('Até', { exact: true }).fill('2026-12-28');
  expect(await servidor.esperar('site_settings')).toEqual({ natal_activo: true, natal_de: '2026-12-10', natal_ate: '2026-12-28' });
  await caixa.getByRole('switch').click();
  expect(await servidor.esperar('site_settings', 2)).toMatchObject({ natal_activo: false });
  await expect(caixa).toContainText('Desligado');
});
