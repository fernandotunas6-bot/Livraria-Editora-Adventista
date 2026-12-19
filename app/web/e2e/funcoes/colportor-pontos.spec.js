// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, COLPORTORA } from './servidor.js';

// Os pontos do colportor (/colportor?tab=pontos): pede a classificação do mês (colportagem_classificacao), mostra os
// seus pontos, as estrelas, o lugar, de onde vêm e as insígnias; mudar de mês ou para o ano pede outra vez.

test('Pontos: abre a classificação do mês, e o mês anterior e o ano pedem outra vez', async ({ page, servidor }) => {
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/colportor?tab=pontos');

  expect(await servidor.esperar('colportagem_classificacao')).toEqual({ p_periodo: 'mes', p_ref: null });
  const meus = page.locator('[data-meus-pontos]');
  await expect(meus).toContainText('340');
  await expect(page.locator('[data-meu-lugar]')).toContainText('2.º');
  await expect(page.locator('[data-proxima-estrela]')).toHaveText('Faltam 260 pontos para a 3.ª estrela.');
  await expect(page.locator('[data-categoria="horas"]')).toContainText('160 pontos');
  await expect(page.locator('[data-insignia="horas"]')).toContainText('Bronze');

  const classificacao = page.locator('[data-classificacao]');
  await expect(classificacao.locator('[data-linha]')).toHaveCount(2);
  await expect(classificacao.locator('[data-eu]')).toContainText('Ana Domingos');
  await classificacao.locator('[data-linha="cpt-2"]').click();
  await expect(page.getByRole('dialog')).toContainText('Bento Sapalo');
  await expect(page.getByRole('dialog')).toContainText('ficam para ele e para a equipa');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Mês anterior' }).click();
  expect((await servidor.esperar('colportagem_classificacao', 2)).p_ref).toMatch(/^\d{4}-\d{2}-01$/);
  await page.getByRole('radio', { name: 'Ano' }).click();
  expect(await servidor.esperar('colportagem_classificacao', 3)).toEqual({ p_periodo: 'ano', p_ref: null });
  await expect(page.locator('[data-nome-do-periodo]')).toHaveText(/^\d{4}$/);
});

test('Pontos: o Início mostra o cartão dos pontos e leva ao separador', async ({ page, servidor }) => {
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/colportor');
  const cartao = page.locator('[data-cartao-dos-pontos]');
  await expect(cartao).toContainText('340 pontos este mês');
  await cartao.click();
  await expect(page).toHaveURL(/tab=pontos/);
  await expect(page.locator('[data-meus-pontos]')).toBeVisible();
});
