// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, ADMIN, COLPORTORES } from './servidor.js';

// Guias da colportagem no painel (/admin?tab=colportagem&vista=guias): a loja entrega livros à consignação a um
// colportor; «Emitir guia» segue para colporteur_issue_document e a guia fica nos avisos do colportor.

test('Guias: abre em /admin?tab=colportagem&vista=guias e «Emitir guia» chega à base de dados', async ({ page, servidor }) => {
  servidor.tabelas.colporteurs = COLPORTORES;
  servidor.rpc.colporteur_issue_document = () => ({ id: 'doc-130', number: 'GUI-000130' });
  await servidor.entrarComo(page, ADMIN);
  await page.goto('/admin?tab=colportagem&vista=guias');

  const guia = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Nova guia' }) });
  await expect(guia).toBeVisible();
  await guia.locator('select').filter({ hasText: '— escolher —' }).selectOption('cpt-1');
  await guia.getByPlaceholder('Procurar livro por título ou código…').fill('Caminho');
  await guia.getByRole('button', { name: /LIV-001 · O Caminho a Cristo/ }).click();
  await expect(guia.getByText('Total ao preço de capa:')).toContainText('4');
  await guia.getByPlaceholder('Notas (opcional)').fill('Campanha de Dezembro');
  await guia.getByRole('button', { name: 'Emitir guia' }).click();

  expect(await servidor.esperar('colporteur_issue_document')).toEqual({
    p_colporteur: 'cpt-1', p_kind: 'entrega', p_lines: [{ book_id: 'livro-caminho', qty: 1 }], p_notes: 'Campanha de Dezembro',
  });
  await expect(page.getByText('Guia GUI-000130 emitida.', { exact: true })).toBeVisible();
});
