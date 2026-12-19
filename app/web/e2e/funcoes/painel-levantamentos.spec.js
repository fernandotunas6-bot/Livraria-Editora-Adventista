// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, ADMIN } from './servidor.js';

// Levantamentos no painel (/admin?tab=colportagem&vista=levantamentos): uma linha por colportor
// (colporteur_levantamentos_resumo); «Abrir» pede o relatório desse colportor (colporteur_levantamentos).

test('Levantamentos: abre o resumo e «Abrir» pede o relatório do colportor', async ({ page, servidor }) => {
  await servidor.entrarComo(page, ADMIN);
  await page.goto('/admin?tab=colportagem&vista=levantamentos');

  await servidor.esperar('colporteur_levantamentos_resumo');
  const linha = page.getByRole('row').filter({ hasText: 'Ana Domingos' });
  await expect(linha).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Bento Sapalo' })).toBeVisible();

  await linha.getByRole('button', { name: 'Abrir' }).click();
  expect((await servidor.esperar('colporteur_levantamentos')).p_colporteur).toBe('cpt-1');
  await expect(page.locator('[data-levantamentos]').locator('[data-kpi="levantados"]')).toContainText('10 livros');
  await page.getByRole('button', { name: 'Todos os colportores' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Bento Sapalo' })).toBeVisible();
});
