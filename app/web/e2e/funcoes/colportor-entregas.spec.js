// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, COLPORTORA } from './servidor.js';

// As entregas do colportor (/colportor?tab=entregas): «Aceito fazer entregas» liga-se e desliga-se com um toque
// (colporteur_set_accepts_deliveries); a livraria passa a oferecer-lhe encomendas pagas perto dele.

test('Entregas: abre em /colportor?tab=entregas e «Aceito fazer entregas» chega à base de dados', async ({ page, servidor, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -12.776, longitude: 15.739 });
  let aceita = false;
  servidor.rpc.colporteur_my_deliveries = () => ({ accepts_deliveries: aceita, paused_until: null, deliveries: [], latitude: -12.776, longitude: 15.739, location_updated_at: new Date().toISOString() });
  servidor.rpc.colporteur_set_accepts_deliveries = ({ p_on: ligar }) => { aceita = ligar; return null; };
  servidor.rpc.colporteur_set_location = null;
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/colportor?tab=entregas');

  const interruptor = page.getByRole('switch', { name: /Aceito fazer entregas/ });
  await expect(interruptor).not.toBeChecked();
  await interruptor.click();
  expect(await servidor.esperar('colporteur_set_accepts_deliveries')).toEqual({ p_on: true });
  await expect(page.getByText('Passa a receber entregas', { exact: true })).toBeVisible();
  await expect(interruptor).toBeChecked();
});
