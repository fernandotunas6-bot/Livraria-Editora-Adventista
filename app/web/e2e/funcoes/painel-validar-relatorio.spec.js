// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, ADMIN, COLPORTORES, segunda } from './servidor.js';

// Relatórios dos colportores no painel (/admin?tab=colportagem&vista=relatorios): os enviados esperam pela equipa;
// abrir um e «Validar» segue para colporteur_report_validate (as vendas e a comissão entram na conta do colportor).

test('Validar relatório: abre em /admin?tab=colportagem&vista=relatorios e «Validar» chega à base de dados', async ({ page, servidor }) => {
  servidor.tabelas.colporteurs = COLPORTORES;
  servidor.tabelas.colporteur_reports = [{
    id: 'rel-1', colporteur_id: 'cpt-1', week_start: segunda(1), status: 'enviado', hours: 12.5, visits: 18, prayers: 6,
    free_literature: 10, bible_studies: 2, interests: 1, baptisms: 0, interest_contacts: [], notes: 'Boa semana.',
    sales: [{ book_id: 'livro-caminho', qty: 2, source: 'consignacao' }], sales_value: 0, commission_value: 0, fotos: [], created: segunda(1),
  }];
  servidor.rpc.colporteur_report_validate = () => ({ sales_value: 9000, commission: 2700 });
  await servidor.entrarComo(page, ADMIN);
  await page.goto('/admin?tab=colportagem&vista=relatorios');

  await page.getByRole('row').filter({ hasText: 'Ana Domingos' }).first().click();
  const janela = page.getByRole('dialog');
  await expect(janela).toBeVisible();
  await janela.getByRole('button', { name: 'Validar' }).click();

  expect(await servidor.esperar('colporteur_report_validate')).toEqual({ p_id: 'rel-1' });
  await expect(page.getByText(/^Validado: vendas .*9.000.*, comissão .*2.700/)).toBeVisible();
});
