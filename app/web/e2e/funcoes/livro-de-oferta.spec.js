// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, ADMIN, CLIENTE } from './servidor.js';
import { livrosDaBiblioteca, porBiblioteca } from './biblioteca.js';

// O livro de oferta por email (painel → Contactos → Livro de oferta; docs/LIVRO-DE-OFERTA.md).

const livro = livrosDaBiblioteca()[0];
const oferta = (campos = {}) => ({
  id: '11111111-1111-4111-8111-111111111111', download_id: livro.id, subject: 'Um livro para si, para ler hoje', message: 'Queremos oferecer-lhe um livro.',
  audience: 'clientes', per_day: 250, status: 'rascunho', created: '2026-12-22T09:00:00Z', started_at: null, finished_at: null,
  livro: { id: livro.id, slug: livro.slug, title: livro.title, author: livro.author }, total: 0, enviados: 0, falhados: 0, saltados: 0, por_enviar: 0, ...campos,
});
function porOfertas(servidor, ofertas, falta = '') {
  const estado = { ofertas, publico: { clientes: 128, todos: 340, nao_contactar: 3 }, falta };
  servidor.rotas['GET /ofertas'] = () => estado;
  servidor.rotas['POST /ofertas'] = () => ({ id: ofertas[0]?.id });
  servidor.rotas['POST /ofertas/ver'] = (corpo) => ({ subject: corpo.subject, html: `<!doctype html><h1>Um livro para si, Marta</h1><p>${corpo.message}</p>` });
  servidor.rotas['POST /ofertas/teste'] = () => ({ para: ADMIN.email });
  servidor.rotas['POST /ofertas/enviar'] = () => { Object.assign(estado.ofertas[0], { status: 'a_enviar', total: 128, por_enviar: 128 }); return { por_enviar: 128 }; };
  servidor.rotas['POST /ofertas/parar'] = () => { estado.ofertas[0].status = 'parada'; return { ok: true }; };
  return estado;
}
const painel = async (page, servidor) => {
  await servidor.entrarComo(page, ADMIN);
  await page.goto('/admin?tab=contacts&vista=ofertas');
  return page.locator('[data-livro-de-oferta]');
};
const semTransbordar = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test('Livro de oferta: ver o email, testar, confirmar quantas pessoas, enviar e parar', async ({ page, servidor }) => {
  porOfertas(servidor, [oferta()]);
  await porBiblioteca(page, servidor);
  const caixa = await painel(page, servidor);
  await expect(caixa).toContainText('Por enviar');
  await semTransbordar(page);
  await caixa.getByRole('button', { name: 'Ver e editar' }).click();
  const janela = page.getByRole('dialog');
  await expect(janela.frameLocator('iframe[title="O email"]').getByText('Um livro para si, Marta')).toBeVisible();
  await janela.getByLabel('Mensagem').fill('Outra mensagem para os clientes.');
  await expect(janela.frameLocator('iframe[title="O email"]').getByText('Outra mensagem')).toBeVisible();
  await janela.getByRole('button', { name: 'Enviar um teste para mim' }).click();
  expect(await servidor.esperar('POST /ofertas/teste')).toMatchObject({ download_id: livro.id, message: 'Outra mensagem para os clientes.' });
  await janela.getByRole('button', { name: 'Guardar' }).click();
  await expect(janela).toHaveCount(0);
  expect(servidor.enviados('POST /ofertas/enviar')).toHaveLength(0);

  await caixa.getByRole('button', { name: 'Enviar aos clientes' }).click();
  await expect(page.getByRole('dialog')).toContainText('Enviar «Caminho a Cristo» a 128 pessoas?');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  expect(servidor.enviados('POST /ofertas/enviar')).toHaveLength(0);
  await caixa.getByRole('button', { name: 'Enviar aos clientes' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Enviar', exact: true }).click();
  expect(await servidor.esperar('POST /ofertas/enviar')).toEqual({ id: oferta().id });
  await expect(caixa).toContainText('A enviar: 0 de 128');
  await caixa.getByRole('button', { name: 'Parar' }).click();
  await expect(caixa.getByRole('button', { name: 'Continuar' })).toBeVisible();
});

test('Livro de oferta: uma nova, escolhida na Biblioteca; sem email configurado diz o que falta', async ({ page, servidor }) => {
  porOfertas(servidor, [], 'Falta chave da API da Brevo, em Configurações → Comunicações.');
  await porBiblioteca(page, servidor);
  const caixa = await painel(page, servidor);
  await expect(caixa.getByRole('status')).toContainText('Falta chave da API da Brevo');
  await caixa.getByRole('button', { name: 'Nova oferta' }).click();
  const janela = page.getByRole('dialog');
  await expect(janela.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  await janela.getByLabel('Procurar o livro').fill('conflito');
  await janela.getByRole('button', { name: /O Grande Conflito/ }).click();
  await expect(janela.getByRole('button', { name: 'Enviar um teste para mim' })).toBeDisabled();
  await janela.getByText('Quem comprou, tem conta').click();
  await janela.getByRole('button', { name: 'Guardar' }).click();
  expect(await servidor.esperar('POST /ofertas')).toMatchObject({ audience: 'todos', per_day: 250, subject: 'Um livro para si' });
});

test('Quem recebe o email descarrega o livro oferecido sem comprar; os outros seguem a regra', async ({ page, servidor }) => {
  await porBiblioteca(page, servidor);
  servidor.rpc.library_gifts = () => [livro.id];
  await servidor.entrarComo(page, CLIENTE);
  await page.goto(`/biblioteca/${livro.slug}`);
  await page.getByRole('button', { name: /Descarregar/ }).first().click();
  expect(await servidor.esperar('start_download')).toMatchObject({ p_id: livro.id, p_mode: 'download' });
  await expect(page.getByText('Descarregar é uma oferta')).toHaveCount(0);
  await page.goto('/biblioteca/o-grande-conflito');
  await page.getByRole('button', { name: /Descarregar/ }).first().click();
  await expect(page.getByText('Descarregar é uma oferta a quem compra')).toBeVisible();
});
