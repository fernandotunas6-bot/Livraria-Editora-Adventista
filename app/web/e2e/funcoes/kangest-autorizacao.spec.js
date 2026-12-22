// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, ADMIN, CLIENTE } from './servidor.js';
import { autorizacao, manifesto, porInstalador, porPainel } from './kangest.js';

// A página /kangest (descarregar, a saudação e a autorização em nome da pessoa) e as «Autorizações» do painel.

const semTransbordar = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
const cartao = (page) => page.locator('[data-autorizacao]');

test('KanGest: sem conta, descarrega-se e entra-se para receber a autorização', async ({ page, servidor }) => {
  await porInstalador(page, { escolas: manifesto('1.4.16') });
  await page.goto('/kangest');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('no mesmo KanGest');
  await expect(page.locator('[data-instalador="windows-x86_64"]')).toHaveAttribute('href', '/kangest/actualizacoes/KanGest-Livraria-1.4.17.exe');
  await expect(page.locator('[data-instalador="macos-aarch64"]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'KanGest Escolas' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Entrar com a minha conta' })).toHaveAttribute('href', '/login?redirect=%2Fkangest');
  expect(servidor.enviados('POST /kangest/a-minha-autorizacao')).toHaveLength(0);
  await semTransbordar(page);
});

test('KanGest: com a conta, a autorização sai com a saudação e a versão publicada; pedir acesso avisa a equipa', async ({ page, servidor }) => {
  await porInstalador(page);
  servidor.rotas['POST /kangest/a-minha-autorizacao'] = () => ({ autorizacao: autorizacao(), faltam_dois_passos: false, lojas: [], motivo: null });
  servidor.rotas['POST /kangest/pedir-acesso'] = { avisado: true };
  await servidor.entrarComo(page, CLIENTE);
  await page.goto('/kangest');
  await expect(cartao(page)).toContainText('Bom dia,');
  await expect(cartao(page).getByRole('heading', { name: 'Joana' })).toBeVisible();
  await expect(cartao(page)).toContainText('KG-2026-00007');
  expect(await servidor.esperar('POST /kangest/a-minha-autorizacao')).toEqual({ versao: '1.4.17' });
  await cartao(page).getByRole('button', { name: /pedir acesso/ }).click();
  await servidor.esperar('POST /kangest/pedir-acesso');
  await expect(cartao(page).getByRole('status')).toContainText('Acesso à livraria pedido');
  await semTransbordar(page);
});

test('KanGest: quem é da equipa vê as suas lojas; uma autorização revogada diz com quem falar', async ({ page, servidor }) => {
  await porInstalador(page);
  let actual = { autorizacao: autorizacao({ nome: 'Marta Kiala', ambito: 'livraria', perfil: 'ADMIN', saudacao: 'Boa tarde, Marta' }), faltam_dois_passos: true, lojas: [{ id: 'l1', nome: 'Livraria — Huambo' }], motivo: null };
  servidor.rotas['POST /kangest/a-minha-autorizacao'] = () => actual;
  await servidor.entrarComo(page, ADMIN);
  await page.goto('/kangest');
  await expect(cartao(page)).toContainText('Livraria · Administrador');
  await expect(cartao(page)).toContainText('Livraria — Huambo');
  await expect(cartao(page).getByRole('link', { name: 'Activar agora' })).toBeVisible();
  await expect(cartao(page).getByRole('button', { name: /pedir acesso/ })).toHaveCount(0);
  actual = { ...actual, autorizacao: { ...actual.autorizacao, estado: 'revogada' }, faltam_dois_passos: false };
  await page.reload();
  await expect(cartao(page)).toContainText('foi revogada');
  await expect(cartao(page)).toContainText('Fale com a direcção');
});

test('KanGest: sem instalador publicado, a página diz isso e não oferece nada para descarregar', async ({ page }) => {
  await porInstalador(page, { livraria: null });
  await page.goto('/kangest');
  await expect(page.getByText('O instalador ainda não está publicado')).toBeVisible();
  await expect(page.locator('[data-instalador]')).toHaveCount(0);
});

test('Painel: as autorizações, a regra, emitir a toda a equipa e revogar', async ({ page, servidor }) => {
  await porInstalador(page);
  porPainel(servidor, [
    autorizacao({ id: 'a1', nome: 'Marta Kiala', perfil: 'ADMIN', ambito: 'livraria', computadores: 2 }),
    autorizacao({ id: 'a2', numero: 'KG-2026-00008', pedido_em: '2026-12-21T09:00:00Z' }),
  ]);
  servidor.rpc.kangest_autorizar_equipa = 5;
  servidor.rpc.kangest_autorizacao_estado = null;
  await servidor.entrarComo(page, ADMIN);
  await page.goto('/admin?tab=kangest');
  const caixa = page.locator('[data-kangest-autorizacoes]');
  // o pedido de acesso vem primeiro
  await expect(caixa.locator('li').first()).toContainText('Pediu acesso');
  await expect(caixa.locator('[data-autorizacao="KG-2026-00007"]')).toContainText('2 computadores');
  await caixa.getByRole('button', { name: /Emitir a toda a equipa/ }).click();
  expect(await servidor.esperar('kangest_autorizar_equipa')).toEqual({ p_versao: '1.4.17' });
  await expect(page.getByText('5 pessoas receberam a autorização e a saudação.')).toBeVisible();
  await caixa.getByRole('button', { name: 'Acções da autorização de Joana Mateus' }).click();
  await page.getByRole('menuitem', { name: 'Revogar' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Revogar' }).click();
  expect(await servidor.esperar('kangest_autorizacao_estado')).toEqual({ p_id: 'a2', p_activa: false, p_motivo: '' });
  await semTransbordar(page);
});
