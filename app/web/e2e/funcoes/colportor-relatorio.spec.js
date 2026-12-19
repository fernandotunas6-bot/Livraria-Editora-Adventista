// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, COLPORTORA } from './servidor.js';

// O relatório semanal do colportor (/colportor?tab=relatorio): as horas, as visitas e os livros vendidos à
// consignação; «Enviar relatório» grava e envia de uma vez (colporteur_report_save com p_submit).

test('Relatório: abre em /colportor?tab=relatorio e «Enviar relatório» chega à base de dados', async ({ page, servidor }) => {
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/colportor?tab=relatorio');
  await expect(page.getByLabel('Semana (segunda a domingo)')).toBeVisible();

  await page.getByLabel('Horas de trabalho').fill('12.5');
  await page.getByLabel('Casas / famílias visitadas').fill('18');
  await page.getByRole('button', { name: 'Mais O Caminho a Cristo' }).click();
  await page.getByRole('button', { name: 'Mais O Caminho a Cristo' }).click();
  await expect(page.getByTestId('qty-livro-caminho')).toHaveText('2');

  // o botão de enviar fica à vista no fundo do ecrã, mesmo com o formulário comprido
  const enviar = page.getByRole('button', { name: 'Enviar relatório' });
  await expect(enviar).toBeInViewport();
  await enviar.click();

  const corpo = await servidor.esperar('colporteur_report_save');
  expect(corpo.p_submit).toBe(true);
  expect(corpo.p_report).toMatchObject({ hours: 12.5, visits: 18, sales: [{ book_id: 'livro-caminho', qty: 2, source: 'consignacao' }] });
  expect(corpo.p_report.week_start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByText('Relatório enviado. A equipa vai validá-lo.', { exact: true })).toBeVisible();
});

test('Relatório: «Guardar rascunho» grava sem enviar', async ({ page, servidor }) => {
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/colportor?tab=relatorio');
  await page.getByLabel('Horas de trabalho').fill('3');
  await page.getByRole('button', { name: 'Guardar rascunho' }).click();
  const corpo = await servidor.esperar('colporteur_report_save');
  expect(corpo.p_submit).toBe(false);
  await expect(page.getByText('Rascunho guardado.', { exact: true })).toBeVisible();
});
