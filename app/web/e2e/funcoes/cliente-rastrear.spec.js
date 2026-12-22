// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect } from './servidor.js';

// Rastrear uma encomenda (/rastrear): o número e o contacto (email ou telefone) seguem para POST /track, e o estado aparece.

test('Rastrear: abre em /rastrear e «Rastrear» mostra o estado da encomenda', async ({ page, loja }) => {
  loja.encomendas.push({
    id: 'enc-9', order_number: 'LA-E2E0009', customer_email: 'joana@e2e.invalid', customer_name: 'Joana Mateus', phone: '923000009',
    status: 'processing', delivery_status: 'preparing', payment_status: 'paid', payment_method: 'entrega', payment_method_name: 'Pagamento na entrega',
    payment_reference: '', shipping_method: 'delivery', pickup_store: '', total: 6000, subtotal: 4500, shipping_cost: 1500,
    delivery_province: 'Huambo', delivery_municipality: 'Huambo', delivery_locality: '', delivery_street: 'Rua 1', delivery_reference: '',
    delivery_address_full: 'Rua 1, Huambo', delivery_relative_name: '', delivery_relative_phone: '',
    delivery_confirmed_at: '', delivery_confirmed_by: '', delivery_recipient_name: '', delivery_signature_data: '',
    delivery_timeline: [{ status: 'received', title: 'Encomenda registada', description: '', at: new Date().toISOString() }],
    created: new Date().toISOString(), items: [],
  });

  await page.goto('/rastrear');
  await expect(page.getByRole('heading', { level: 1, name: 'Rastrear Encomenda' })).toBeVisible();
  // o rodapé do computador tem um rastreio rápido com os mesmos rótulos: aqui é o formulário da página
  const pagina = page.getByRole('main');
  await pagina.getByLabel('Número da Encomenda', { exact: true }).fill('LA-E2E0009');
  await pagina.getByLabel('Email ou telefone da compra', { exact: true }).fill('joana@e2e.invalid');
  await pagina.getByRole('button', { name: 'Rastrear', exact: true }).click();

  await expect(page.getByText('LA-E2E0009').first()).toBeVisible();
  await expect(page.getByText('Encomenda registada').first()).toBeVisible();
});
