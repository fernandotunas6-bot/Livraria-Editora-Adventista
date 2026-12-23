// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { readFile } from 'node:fs/promises';
import { test, expect, COLPORTORA } from './servidor.js';
import { textoDoPdf } from '../texto-do-pdf.js';

// Os livros próprios (os comprados à livraria com desconto, colporteur_livros_proprios): aparecem à parte dos da
// consignação no separador «Livros», e no relatório com − e + (seguem com source «proprio» no colporteur_report_save).

test('Livros próprios: o separador «Livros» mostra a consignação e os próprios à parte', async ({ page, servidor }) => {
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/colportor?tab=livros');
  await servidor.esperar('colporteur_livros_proprios');

  await expect(page.locator('[data-livros-consignacao]')).toContainText('À consignação');
  const proprios = page.getByRole('region', { name: 'Livros próprios' });
  await expect(proprios.locator('[data-proprios="em-mao"]')).toContainText('4 livros');
  await expect(proprios.locator('[data-proprios="comprados"]')).toContainText('6 livros');
  await expect(proprios.locator('[data-livro-proprio="livro-vida-jesus"]')).toContainText('Vida de Jesus');
  await proprios.getByText('As compras (1)').click();
  await expect(proprios).toContainText('GUI-000131');
});

test('Livros próprios: no relatório, − e + e «Enviar relatório» levam a venda dos próprios', async ({ page, servidor }) => {
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/colportor?tab=relatorio');
  const linha = page.locator('[data-proprio="livro-vida-jesus"]');
  await expect(linha).toContainText('tem 4');

  const mais = page.getByRole('button', { name: 'Mais Vida de Jesus (próprio)' });
  for (let i = 0; i < 5; i += 1) await mais.click();
  await expect(page.getByTestId('qty-proprio-livro-vida-jesus')).toHaveText('5');
  // passar do que comprou avisa, mas não impede (pode ter comprado noutro sítio)
  await expect(linha.locator('[data-passa-do-que-tem]')).toBeVisible();
  await page.getByRole('button', { name: 'Menos Vida de Jesus (próprio)' }).click();
  await expect(linha.locator('[data-passa-do-que-tem]')).toHaveCount(0);

  await page.getByLabel('Horas de trabalho').fill('6');
  await page.getByRole('button', { name: 'Enviar relatório' }).click();
  const corpo = await servidor.esperar('colporteur_report_save');
  expect(corpo.p_report.sales).toEqual([{ book_id: 'livro-vida-jesus', qty: 4, source: 'proprio' }]);
});

test('Livros próprios: os relatórios aparecem por mês, com as vendas à parte, e o mês sai em PDF', async ({ page, servidor }) => {
  const hoje = new Date(Date.now() + 3600000);
  const dias = (hoje.getUTCDay() + 6) % 7;
  const segunda = new Date(hoje.getTime() - dias * 86400000).toISOString().slice(0, 10);
  servidor.tabelas.colporteur_reports = [{
    id: 'rel-1', colporteur_id: 'cpt-1', week_start: segunda, status: 'validado', hours: 12, visits: 20, bible_studies: 1, baptisms: 0,
    commission_value: 3600, return_reason: null,
    sales: [
      { book_id: 'livro-caminho', qty: 3, source: 'consignacao', unit_price: 3000, title: 'O Caminho a Cristo' },
      { book_id: 'livro-vida-jesus', qty: 2, source: 'proprio', unit_price: 4000, title: 'Vida de Jesus' },
    ],
  }];
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/colportor?tab=historico');
  const mes = page.locator('[data-relatorios-por-mes] [data-mes]').first();
  await expect(mes.locator('[data-vendas-consignacao]')).toContainText('3 livros');
  await expect(mes.locator('[data-vendas-proprios]')).toContainText('2 livros');

  // «O mês em PDF» dá o relatório do mês para entregar à missão. Com as janelas novas bloqueadas, o ficheiro descarrega-se.
  await page.evaluate(() => { window.open = () => null; });
  const [ficheiro] = await Promise.all([page.waitForEvent('download'), mes.locator('[data-papel-do-mes]').click()]);
  expect(ficheiro.suggestedFilename()).toMatch(/^Relatório CPT-0007 .+\.pdf$/);
  const folha = textoDoPdf(await readFile(await ficheiro.path()));
  expect(folha).toContain('Relatório do mês');
  expect(folha).toContain('Ana Domingos · CPT-0007');
  expect(folha).toContain('Vida de Jesus');

  await mes.locator(`[data-semana="${segunda}"]`).click();
  await expect(page).toHaveURL(/tab=relatorio/);
});
