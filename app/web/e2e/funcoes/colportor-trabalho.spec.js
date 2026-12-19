// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, COLPORTORA } from './servidor.js';

// O trabalho do dia (/colportor?tab=trabalho): «Começar o trabalho» liga o cronómetro (no telemóvel, sem Internet
// também); os contadores sobem com um toque; «Terminar» regista a sessão e envia-a (colporteur_work_save).

test('Trabalho: abre em /colportor?tab=trabalho, conta e «Terminar» envia a sessão', async ({ page, servidor }) => {
  servidor.rpc.colporteur_work_save = ({ p }) => ({ id: 'ses-1', ...p });
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/colportor?tab=trabalho');

  await page.getByRole('button', { name: 'Começar o trabalho' }).click();
  await page.getByRole('button', { name: 'Mais visitas' }).click();
  await page.getByRole('button', { name: 'Mais visitas' }).click();
  await page.getByRole('button', { name: 'Mais orações' }).click();
  await page.getByRole('button', { name: 'Terminar' }).click();

  const { p: sessao } = await servidor.esperar('colporteur_work_save');
  expect(sessao).toMatchObject({ visits: 2, prayers: 1, source: 'cronometro' });
  expect(sessao.client_id).toMatch(/^[A-Za-z0-9-]{8,64}$/);
  await expect(page.getByText(/^Trabalho registado:/)).toBeVisible();
  // enviada, a sessão sai da fila do telemóvel e o botão de começar volta
  await expect(page.getByRole('button', { name: 'Começar o trabalho' })).toBeVisible();
});
