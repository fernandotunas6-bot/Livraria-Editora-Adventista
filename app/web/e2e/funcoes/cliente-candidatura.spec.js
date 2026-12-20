// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect } from './servidor.js';

// Candidatura a colportor (/colportor/candidatura): a lista de igrejas vem da base de dados (church_directory) e
// «Enviar candidatura» segue para POST /colportores/candidatura.

test('Candidatura: abre em /colportor/candidatura e «Enviar candidatura» chega ao servidor', async ({ page, servidor }) => {
  servidor.rpc.church_directory = {
    open: true, note: '', pastors: [],
    churches: [{ id: 'igr-1', cn: 101, name: 'IASD Central do Huambo', district: 'Distrito do Huambo', district_id: 'd1', province_id: 'hua', municipality_id: 'hua-1' }],
  };
  servidor.tabelas.angola_provinces = [{ id: 'hua', name: 'Huambo', sort_order: 1 }];
  servidor.tabelas.angola_municipalities = [{ id: 'hua-1', name: 'Huambo', province: 'hua' }];

  await page.goto('/colportor/candidatura');
  await expect(page.getByRole('heading', { level: 1, name: 'Quer ser colportor?' })).toBeVisible();

  await page.getByLabel('Nome completo *').fill('Daniel Chimuco');
  await page.getByLabel('Telefone (WhatsApp) *').fill('923 456 789');
  await page.getByLabel('Igreja *').selectOption('igr-1');
  await page.getByRole('checkbox', { name: /Aceito que a Livraria Adventista use estes dados/ }).click();
  await page.getByRole('button', { name: 'Enviar candidatura' }).click();

  const corpo = await servidor.esperar('POST /colportores/candidatura');
  expect(corpo).toMatchObject({ full_name: 'Daniel Chimuco', phone: '923456789', church_id: 'igr-1', church_other: '', consent: true });
  await expect(page.getByRole('heading', { name: 'Candidatura recebida' })).toBeVisible();
  await expect(page.getByText('CAND-0042')).toBeVisible();
});

test('Candidatura: sem o consentimento, nada segue para o servidor', async ({ page, servidor }) => {
  servidor.rpc.church_directory = { open: true, note: '', pastors: [], churches: [{ id: 'igr-1', name: 'IASD Central do Huambo', province_id: 'hua' }] };
  await page.goto('/colportor/candidatura');
  await page.getByLabel('Nome completo *').fill('Daniel Chimuco');
  await page.getByLabel('Telefone (WhatsApp) *').fill('923456789');
  await page.getByLabel('Igreja *').selectOption('igr-1');
  await page.getByRole('button', { name: 'Enviar candidatura' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'aceite que a Livraria use estes dados' })).toBeVisible();
  expect(servidor.enviados('POST /colportores/candidatura')).toEqual([]);
});
