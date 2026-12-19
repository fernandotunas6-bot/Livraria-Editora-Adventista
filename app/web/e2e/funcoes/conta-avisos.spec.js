// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, COLPORTORA } from './servidor.js';

// Os avisos da conta (/profile?tab=notifications): os por ler primeiro; «Marcar tudo como lido» segue para
// customer_mark_all_notifications_read.

test('Avisos: abrem em /profile?tab=notifications e «Marcar tudo como lido» chega à base de dados', async ({ page, servidor }) => {
  servidor.rpc.customer_mark_all_notifications_read = () => {
    for (const a of servidor.tabelas.customer_notifications) a.read_at ||= new Date().toISOString();
    return null;
  };
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/profile?tab=notifications');

  await expect(page.getByRole('heading', { name: 'Notificações' })).toBeVisible();
  await expect(page.getByText('Guia GUI-000128: 10 livros à consignação').first()).toBeVisible();
  await page.getByRole('button', { name: 'Marcar tudo como lido' }).first().click();
  await servidor.esperar('customer_mark_all_notifications_read');
  await expect(page.getByRole('button', { name: 'Marcar tudo como lido' })).toHaveCount(0);
});
