// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, ADMIN } from './servidor.js';

// A pontuação no painel (/admin?tab=colportagem&vista=pontuacao): a classificação de todos com os pontos de cada
// categoria (colportagem_classificacao); «Gravar as regras» muda colporteur_settings.pontuacao.

test('Pontuação: a classificação abre e «Gravar as regras» chega à base de dados', async ({ page, servidor }) => {
  await servidor.entrarComo(page, ADMIN);
  await page.goto('/admin?tab=colportagem&vista=pontuacao');

  expect(await servidor.esperar('colportagem_classificacao')).toEqual({ p_periodo: 'mes', p_ref: null });
  const tabela = page.locator('[data-tabela-pontuacao]');
  await expect(tabela.locator('[data-linha="cpt-2"]')).toContainText('Bento Sapalo');
  await expect(tabela.locator('[data-linha="cpt-2"]')).toContainText('910');
  await expect(tabela.locator('[data-linha="cpt-1"]')).toContainText('Ana Domingos');

  await page.getByText('Mudar as regras').click();
  await page.locator('[data-regra="hora"]').fill('5');
  await page.getByRole('button', { name: 'Gravar as regras' }).click();
  const gravadas = await servidor.esperar('colporteur_settings');
  expect(gravadas.pontuacao).toMatchObject({ hora: 5, vendas_1000: 1, estrelas: [100, 300, 600, 900, 1300] });
  await expect(page.getByText('Regras gravadas. A classificação já as usa.', { exact: true })).toBeVisible();
  await servidor.esperar('colportagem_classificacao', 2);
});
