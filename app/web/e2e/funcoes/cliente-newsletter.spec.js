// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect } from './servidor.js';

// Newsletter (no rodapé do computador; no telemóvel o rodapé é o curto, sem ela): «Subscrever» segue para
// POST /newsletter e o site pede a confirmação por email.

test('Newsletter: «Subscrever» chega ao servidor e pede a confirmação por email', async ({ page, servidor, isMobile }) => {
  test.skip(isMobile, 'No telemóvel o rodapé é o curto e não tem a newsletter (components/Footer.jsx).');
  await page.goto('/');
  const email = page.getByRole('textbox', { name: 'Email para receber novidades' });
  await email.scrollIntoViewIfNeeded();
  await email.fill('leitor@e2e.invalid');
  await page.getByRole('button', { name: 'Subscrever', exact: true }).click();

  expect(await servidor.esperar('POST /newsletter')).toMatchObject({ email: 'leitor@e2e.invalid' });
  await expect(page.getByRole('status').filter({ hasText: 'Confirme no seu email' })).toBeVisible();
});
