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

test('Avisos: os da mesma encomenda numa linha só, o que espera resposta em cima, e abrir marca o assunto todo', async ({ page, servidor }) => {
  const ha = (h) => new Date(Date.now() - h * 3600000).toISOString();
  servidor.tabelas.customer_notifications = [
    { id: 'a3', kind: 'delivery', title: 'Encomenda expedida', body: 'LA-E2E0031 saiu da loja.', href: '/colportor?tab=livros', order_id: 'o31', read_at: null, created_at: ha(0.1) },
    { id: 'a2', kind: 'payment', title: 'Pagamento confirmado', body: 'LA-E2E0031', href: '/profile?tab=orders', order_id: 'o31', read_at: null, created_at: ha(0.2) },
    { id: 'a1', kind: 'colportagem', title: 'Relatório da semana de 07/12 devolvido', body: 'Faltam as horas.', href: '/colportor?tab=relatorio&semana=2026-12-07', read_at: null, created_at: ha(80) },
  ];
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/profile?tab=notifications');
  await expect(page.locator('[data-parte]').first()).toContainText('À espera de si');
  // a fila de separadores da conta desliza dentro dela: a página não fica mais larga do que o ecrã
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expect(page.locator('[data-parte="pedem"]')).toContainText('devolvido');
  const encomenda = page.locator('[data-assunto="encomenda:o31"]');
  await expect(encomenda).toHaveCount(1);
  await expect(encomenda).not.toContainText('Pagamento confirmado');
  await encomenda.getByRole('button', { name: 'Mais 1 deste assunto' }).click();
  await expect(encomenda).toContainText('Pagamento confirmado');
  await encomenda.getByRole('link').first().click();
  await expect(page).toHaveURL(/colportor\?tab=livros/);
  await expect.poll(() => servidor.enviados('customer_mark_notification_read').map((x) => x.p_notification_id).sort()).toEqual(['a2', 'a3']);
});
