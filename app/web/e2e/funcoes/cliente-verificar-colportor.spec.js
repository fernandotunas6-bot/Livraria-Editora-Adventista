// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect } from './servidor.js';

// Verificar um colportor (/colportor/verificar): quem recebe um colportor à porta confirma o cartão com os dois
// códigos; a resposta vem da função colporteur_verify.

test('Verificar colportor: abre em /colportor/verificar e «Verificar» pergunta à base de dados', async ({ page, servidor }) => {
  servidor.rpc.colporteur_verify = ({ p_code: codigo, p_check: verificacao }) => (codigo === 'CPT-0007' && verificacao === '4821'
    ? { found: true, valid: true, expired: false, status: 'activo', code: 'CPT-0007', full_name: 'Ana Domingos', valid_until: '2027-06-30', photo: '' }
    : { found: false });

  await page.goto('/colportor/verificar');
  await expect(page.getByRole('heading', { level: 1, name: 'Verificar um colportor' })).toBeVisible();
  await page.getByLabel('Código do colportor').fill('CPT-0007');
  await page.getByLabel('Código de verificação').fill('4821');
  await page.getByRole('button', { name: 'Verificar' }).click();

  expect(await servidor.esperar('colporteur_verify')).toEqual({ p_code: 'CPT-0007', p_check: '4821' });
  const resultado = page.getByRole('status').filter({ hasText: 'Cartão válido' });
  await expect(resultado).toBeVisible();
  await expect(resultado).toContainText('Ana Domingos é colportor activo da Livraria Adventista.');
});
