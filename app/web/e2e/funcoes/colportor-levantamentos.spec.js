// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, COLPORTORA } from './servidor.js';

// Os levantamentos do colportor (/colportor?tab=levantamentos): livros levantados, dinheiro entregue e encomendas
// levantadas no período (colporteur_levantamentos); mudar o período pede outra vez.

test('Levantamentos: abre em /colportor?tab=levantamentos e mudar o período pede o relatório desse período', async ({ page, servidor }) => {
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/colportor?tab=levantamentos');

  const primeiro = await servidor.esperar('colporteur_levantamentos');
  expect(primeiro.p_colporteur).toBeNull();
  const quadro = page.locator('[data-levantamentos]');
  await expect(quadro.locator('[data-kpi="levantados"]')).toContainText('10 livros');
  await expect(quadro.locator('[data-kpi="em-mao"]')).toContainText('6 livros');
  await expect(quadro.getByText('GUI-000128').first()).toBeVisible();

  await page.getByRole('radio', { name: 'Últimos 90 dias' }).click();
  const segundo = await servidor.esperar('colporteur_levantamentos', 2);
  expect(segundo.p_desde < primeiro.p_desde || segundo.p_desde !== primeiro.p_desde).toBe(true);
  await expect(page.getByRole('radio', { name: 'Últimos 90 dias' })).toHaveAttribute('aria-checked', 'true');
});
