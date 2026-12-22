// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, ADMIN } from './servidor.js';

// Ligar o email da loja (/admin?tab=settings&vista=messaging): cinco passos, confirmados pelo servidor junto da Brevo e do
// DNS (POST /admin/email/brevo). A chave grava-se sozinha, sem mexer no resto das configurações, e não volta ao ecrã.

test('Email da loja: da chave da Brevo ao email ligado', async ({ page, servidor }) => {
  const brevo = { chave: false, registado: false, autenticado: false, dkim: false };
  servidor.tabelas.site_settings = [{ id: 'cfg-1', site_name: 'Livraria Adventista', contact_email: 'contacto@e2e.invalid', order_email_enabled: false, email_provider: 'smtp', smtp_from_email: '', smtp_from_name: '' }];
  servidor.gravaveis.add('site_settings');
  servidor.rpc.site_secrets_status = () => [{ key: 'brevo_api_key', is_set: brevo.chave, updated_at: null }];
  servidor.rotas['POST /admin/email/brevo'] = ({ accao }) => {
    if (accao === 'dominio') brevo.registado = true;
    if (accao === 'verificar') brevo.autenticado = brevo.dkim;
    return {
      chave: brevo.chave, conta: brevo.chave ? { email: 'loja@e2e.invalid', name: 'Livraria', free: true, credits: 300 } : null, problema: '',
      dominio: 'livrariaadventista.ao', remetente: brevo.chave ? 'loja@livrariaadventista.ao' : '', contacto: 'contacto@e2e.invalid', ligado: false, fornecedor: brevo.chave ? 'brevo' : 'smtp',
      correio: { receives: false, by: '', warnings: [] }, registado: brevo.registado, autenticado: brevo.autenticado,
      registos: [
        { id: 'brevo_code', type: 'TXT', name: '@', value: 'brevo-code:abc123', ok: true },
        { id: 'dkim_record', type: 'TXT', name: 'mail._domainkey', value: 'k=rsa;p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDeMVIzrCa3T14JsNY0IRv5', ok: brevo.dkim },
      ],
    };
  };
  servidor.rotas['POST /admin/email/test'] = { message: 'Email de teste enviado.' };
  await servidor.entrarComo(page, ADMIN);
  await page.goto('/admin?tab=settings&vista=messaging');

  const email = page.getByRole('region', { name: 'Ligar o email da loja' });
  await expect(email).toBeVisible();
  await expect(email.getByText('Ninguém recebe as respostas dos clientes.')).toBeVisible();
  await email.getByLabel('Chave da API').fill('xkeysib-de-teste');
  brevo.chave = true;
  await email.getByRole('button', { name: 'Guardar e verificar' }).click();
  // só a chave e o remetente: o resto das configurações não vai atrás
  expect(await servidor.esperar('site_settings')).toEqual({
    email_provider: 'brevo', brevo_api_key: 'xkeysib-de-teste', smtp_from_email: 'loja@livrariaadventista.ao', smtp_from_name: 'Livraria Adventista',
  });
  await expect(email.getByText(/300 emails por dia, grátis/)).toBeVisible();
  await email.getByRole('button', { name: 'Já desliguei' }).click();

  await email.getByRole('button', { name: 'Pedir os registos' }).click();
  await expect(email.getByText('mail._domainkey')).toBeVisible();
  await email.getByRole('button', { name: 'Já os criei: verificar' }).click();
  await expect(page.getByText('Ainda não estão todos', { exact: true })).toBeVisible();
  brevo.dkim = true;
  await email.getByRole('button', { name: 'Já os criei: verificar' }).click();
  await expect(email.getByText('Os registos DNS estão certos.')).toBeVisible();

  await email.getByLabel('Para que email?').fill('eu@e2e.invalid');
  await email.getByRole('button', { name: 'Enviar teste' }).click();
  expect(await servidor.esperar('POST /admin/email/test')).toMatchObject({ to: 'eu@e2e.invalid' });
  await email.getByRole('button', { name: 'Ligar', exact: true }).click();
  expect(await servidor.esperar('site_settings', 2)).toEqual({ order_email_enabled: true });
  await expect(email.getByText('O email da loja está a funcionar.')).toBeVisible();
});
