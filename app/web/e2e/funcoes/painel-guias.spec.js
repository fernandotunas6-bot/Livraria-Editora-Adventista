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

test('Pedidos dos colportores: o que há em stock já vem escolhido, «Emitir guia» atende e «Recusar» pede o motivo', async ({ page, servidor }) => {
  servidor.tabelas.colporteurs = COLPORTORES;
  const pedido = (id, numero, linhas) => ({
    id, colporteur_id: 'cpt-1', numero, tipo: 'entrega', linhas, notas: 'Para a campanha', estado: 'enviado', resposta: '', created: new Date().toISOString(),
  });
  servidor.tabelas.colporteur_pedidos = [
    pedido('00000000-0000-4000-8000-0000000000e2', 'PED-000006', [{ book_id: 'livro-conflito', title: 'O Grande Conflito', qty: 1, unit_price: 12000 }]),
    pedido('00000000-0000-4000-8000-0000000000e1', 'PED-000005', [{ book_id: 'livro-caminho', title: 'O Caminho a Cristo', qty: 500, unit_price: 4500 }]),
  ];
  servidor.rpc.colporteur_pedido_atender = ({ p_id }) => {
    servidor.tabelas.colporteur_pedidos.find((p) => p.id === p_id).estado = 'atendido';
    return { id: 'doc-131', number: 'GUI-000131', pedido: 'PED-000005' };
  };
  await servidor.entrarComo(page, ADMIN);
  await page.goto('/admin?tab=colportagem&vista=guias');

  const primeiro = page.locator('[data-pedido-do-colportor]').first(); // o que espera há mais tempo
  await expect(primeiro).toContainText('PED-000005');
  const quantidade = primeiro.getByLabel('Quantidade de O Caminho a Cristo');
  expect(Number(await quantidade.inputValue())).toBeLessThan(500); // o stock da loja
  await quantidade.fill('3');
  await primeiro.getByRole('button', { name: 'Emitir guia' }).click();
  expect(await servidor.esperar('colporteur_pedido_atender')).toEqual({ p_id: '00000000-0000-4000-8000-0000000000e1', p_linhas: [{ book_id: 'livro-caminho', qty: 3 }], p_notas: '' });
  await expect(page.locator('[data-pedidos-dos-colportores="1"]')).toBeVisible();

  await page.getByRole('button', { name: 'Recusar', exact: true }).click();
  await page.getByLabel('Motivo da recusa').fill('Sem stock até Janeiro.');
  await page.getByRole('button', { name: 'Recusar pedido' }).click();
  expect(await servidor.esperar('colporteur_pedido_recusar')).toEqual({ p_id: '00000000-0000-4000-8000-0000000000e2', p_resposta: 'Sem stock até Janeiro.' });
});
