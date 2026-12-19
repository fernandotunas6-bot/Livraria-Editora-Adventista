// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect } from './servidor.js';

// Recuperar a palavra-passe (/forgot-password): «Enviar o link» pede à Auth do Supabase o email de recuperação.

test('Recuperar a palavra-passe: «Enviar o link» chega à Auth e o ecrã diz para ver o email', async ({ page, servidor }) => {
  await page.goto('/forgot-password');
  await expect(page.getByRole('heading', { name: 'Recuperar a palavra-passe' })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('joana@e2e.invalid');
  await page.getByRole('button', { name: 'Enviar o link' }).click();

  expect(await servidor.esperar('recover')).toMatchObject({ email: 'joana@e2e.invalid' });
  await expect(page.getByRole('heading', { name: 'Veja o seu email' })).toBeVisible();
  await expect(page.locator('[data-recuperar-enviado]')).toContainText('joana@e2e.invalid');
});
