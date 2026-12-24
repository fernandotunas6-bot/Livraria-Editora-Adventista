// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, CLIENTE } from './servidor.js';

// Cliente da casa (docs/CLIENTE-DA-CASA.md): o vale no carrinho, o carrinho que se repõe por uma ligação, a conta e a
// página dos serviços; e partilhar um livro nas redes (docs/REDES-SOCIAIS.md).

const VALE = { id: '00000000-0000-4000-8000-0000000000f1', valor: 2000, minimo: 5000, motivo: 'Pelas suas 5 compras.', valido_ate: '2099-01-31T12:00:00Z' };
const REGRAS = { compras: { cada: 5, valor: 2000, minimo: 5000, dias: 60 } };
const CASA = {
  regras: REGRAS, compras: 3, amigos: null, vales: [VALE],
  continuas: [{ id: 'c1', livro: 'livro-caminho', titulo: 'O Caminho a Cristo', variante: null, quantidade: 2, meses: 3, proxima: '2027-03-01', activo: true, stock: 8 }],
  seguidos: [{ tipo: 'autor', valor: 'Ellen G. White' }],
  procurados: [{ id: 'p1', titulo: 'Educação', autor: 'Ellen G. White', estado: 'procura', livro: null, resposta: '', criado: '2026-12-20T10:00:00Z' }],
  preferencias: { relacao: true, email: true, sms: false, whatsapp: false },
};
const carrinho = (page) => page.getByRole('dialog', { name: /Carrinho|Finalizar Compra/ });
const semTransbordar = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test.beforeEach(({ servidor }) => {
  Object.assign(servidor.rpc, {
    casa_minha: () => CASA, casa_regras_ligadas: () => REGRAS, carrinho_guardar: () => null, casa_preferencias_gravar: () => null,
    livro_no_facebook: () => ({ endereco: null, comentarios: [] }), seguir: () => null, compra_continua_gravar: () => 'c2',
  });
});

test('Comprar com o vale: o desconto entra no total mostrado e segue para o servidor', async ({ page, servidor, loja }) => {
  loja.vales = [VALE];
  await servidor.entrarComo(page, CLIENTE);
  await page.goto('/product/livro-conflito');
  await page.getByRole('button', { name: 'Comprar Agora' }).click();
  const c = carrinho(page);
  await expect(c).toBeVisible();
  await c.getByRole('button', { name: /Usar o vale/ }).click();
  await expect(c.getByText('Vale da casa').filter({ visible: true })).toBeVisible();
  await c.getByRole('button', { name: 'Continuar para finalizar a compra' }).click();
  await c.getByRole('radio', { name: /Levantamento na loja/ }).click();
  await c.getByLabel('Nome completo *').fill('Joana Mateus');
  await c.getByLabel('Telefone *').fill('923456789');
  await c.getByRole('radio', { name: /Loja do Huambo/ }).click();
  await c.getByRole('button', { name: /Confirmar Compra · Kz 10[\s. ]?000(,00)?/ }).click();
  await expect(page).toHaveURL(/\/success\?/);
  expect(loja.pedidosCheckout[0]).toMatchObject({ valeId: VALE.id, expectedTotal: 10000 });
  expect(loja.encomendas[0]).toMatchObject({ total: 10000, vale_id: VALE.id });
  await expect(page.getByRole('heading', { name: 'Partilhe a livraria' })).toBeVisible();
});

test('Repor: a ligação do aviso junta os livros e abre o carrinho', async ({ page }) => {
  await page.goto('/repor?livros=livro-caminho:2,livro-que-nao-existe:1');
  await expect(carrinho(page)).toBeVisible();
  await expect(carrinho(page).getByText('O Caminho a Cristo').first()).toBeVisible();
  await expect(carrinho(page).getByText(/9[\s. ]?000/).first()).toBeVisible();
});

test('Na conta: vales, lembretes, autores e o que se quer receber', async ({ page, servidor }) => {
  await servidor.entrarComo(page, CLIENTE);
  await page.goto('/profile?tab=casa');
  await expect(page.getByRole('heading', { name: 'Os seus vales' })).toBeVisible();
  await expect(page.getByText('Faltam-lhe 2 compras.', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'O Caminho a Cristo' })).toBeVisible();
  await semTransbordar(page);
  await page.getByRole('switch', { name: /Por WhatsApp/ }).click();
  expect(await servidor.esperar('casa_preferencias_gravar')).toEqual({ p: { relacao: true, email: true, sms: false, whatsapp: true } });
});

test('Na página do livro: receber sempre, seguir o autor e partilhar nas redes', async ({ page, servidor }) => {
  await servidor.entrarComo(page, CLIENTE);
  await page.goto('/product/livro-conflito');
  await page.getByRole('button', { name: 'Receber sempre' }).click();
  await page.getByRole('button', { name: 'Combinar' }).click();
  expect(await servidor.esperar('compra_continua_gravar')).toMatchObject({ p_book_id: 'livro-conflito', p_variante: null, p_quantidade: 1, p_meses: 3 });
  await expect(page.getByRole('button', { name: 'A seguir Ellen G. White' })).toBeVisible();
  await page.getByRole('button', { name: 'Partilhar', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Facebook' })).toHaveAttribute('href', /facebook\.com\/sharer\/sharer\.php\?u=.*livro-conflito/);
  await expect(page.getByRole('menuitem', { name: 'WhatsApp' })).toHaveAttribute('href', /wa\.me\/\?text=.*livro-conflito/);
});

test('A página dos serviços diz as regras que estão ligadas', async ({ page }) => {
  await page.goto('/cliente-da-casa');
  await expect(page.getByRole('heading', { level: 1, name: 'Cliente da casa' })).toBeVisible();
  await expect(page.getByText('Ao fim de cada 5 compras pagas, recebe um vale de 2 000 Kz.', { exact: false })).toBeVisible();
  await semTransbordar(page);
  await page.getByRole('button', { name: 'Criar conta, é grátis' }).click();
  await expect(page.getByText('Crie conta para ser cliente da casa')).toBeVisible();
});
