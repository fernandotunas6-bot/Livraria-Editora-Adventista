// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect } from './servidor.js';

// Contacto (/contact): o formulário «Envie-nos uma mensagem» segue para POST /contact-message.

test('Contacto: abre em /contact e «Enviar Mensagem» chega ao servidor', async ({ page, servidor }) => {
  await page.goto('/contact');
  await expect(page.getByRole('heading', { level: 1, name: 'Contacte-nos' })).toBeVisible();

  await page.getByLabel('Nome', { exact: true }).fill('Joana Mateus');
  await page.getByLabel('Email', { exact: true }).fill('joana@e2e.invalid');
  await page.getByLabel('Mensagem', { exact: true }).fill('Têm «O Desejado de Todas as Nações» em capa dura?');
  await page.getByRole('button', { name: 'Enviar Mensagem' }).click();

  const corpo = await servidor.esperar('POST /contact-message');
  expect(corpo).toMatchObject({ name: 'Joana Mateus', email: 'joana@e2e.invalid', message: expect.stringContaining('Desejado') });
  await expect(page.getByText('Mensagem enviada', { exact: true })).toBeVisible();
  // enviado, o formulário fica limpo para outra mensagem
  await expect(page.getByLabel('Mensagem', { exact: true })).toHaveValue('');
});
