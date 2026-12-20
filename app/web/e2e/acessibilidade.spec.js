// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import AxeBuilder from '@axe-core/playwright';
import { test as base, expect } from '@playwright/test';
import { LojaFalsa } from './lojaFalsa.js';

// Acessibilidade das páginas públicas (WCAG 2.2, níveis A e AA), com o axe, no build de produção.
//
// Foi o que a auditoria ao site publicado encontrou: um texto cinzento a 80 % em /lojas (contraste
// 3,6:1, abaixo dos 4,5:1), o número da categoria escolhida em /colecoes (azul sobre azul-claro) e
// ligações dentro de um parágrafo que só se distinguiam pela cor em /colportor/verificar. Nenhum
// teste dava por isso. Aqui cada página abre como um cliente a vê e o axe não pode encontrar nada.
//
// Espera-se também pelo `<main>` de cada página: é para lá que o «Saltar para o conteúdo» leva
// (SkipToContent), e as páginas de entrada (AuthShell) não o tinham.
//
// As animações ficam desligadas (`reducedMotion`): um texto a meio de aparecer tem pouco contraste
// só durante a animação, e não é isso que se quer medir.

const test = base.extend({
  loja: async ({ context }, entregar) => {
    const loja = new LojaFalsa();
    await loja.ligar(context);
    await entregar(loja);
  },
});

test.use({ reducedMotion: 'reduce' });

const REGRAS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const PAGINAS = [
  ['início', '/'],
  ['loja', '/shop'],
  ['colecções', '/colecoes'],
  ['um livro', '/product/livro-caminho'],
  ['lojas', '/lojas'],
  ['sobre', '/about'],
  ['contacto', '/contact'],
  ['perguntas frequentes', '/faq'],
  ['envios e devoluções', '/shipping-returns'],
  ['seguir a encomenda', '/track'],
  ['entrar', '/login'],
  ['criar conta', '/register'],
  ['recuperar a palavra-passe', '/forgot-password'],
  ['privacidade', '/privacidade'],
  ['termos', '/termos'],
  ['verificar um colportor', '/colportor/verificar'],
  ['candidatura a colportor', '/colportor/candidatura'],
  ['página que não existe', '/pagina-que-nao-existe'],
];

/** Uma linha por problema: a regra, quantos elementos, e o primeiro, para se saber onde ir. */
const resumo = (violacoes) => violacoes.map((v) => `${v.id} (${v.impact}, ${v.nodes.length}): ${v.help} → ${v.nodes[0]?.target.join(' ')}`);

for (const [nome, caminho] of PAGINAS) {
  test(`${nome} (${caminho}) passa o axe`, async ({ page, loja }) => {
    void loja;
    await page.goto(caminho);
    await expect(page.locator('main, [role="main"]').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    const { violations } = await new AxeBuilder({ page }).withTags(REGRAS).analyze();
    expect(resumo(violations), `problemas de acessibilidade em ${caminho}`).toEqual([]);
  });
}

test('uma loja aberta, com as fotografias, passa o axe', async ({ page, loja }) => {
  void loja;
  await page.goto('/lojas');
  await page.getByRole('button', { name: /Loja do Huambo/ }).click();
  // É aqui que estava o «2 fotografias» em cinzento a 80 %.
  await expect(page.getByRole('list', { name: 'Fotografias da Loja do Huambo' })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).withTags(REGRAS).analyze();
  expect(resumo(violations), 'problemas de acessibilidade na loja aberta').toEqual([]);
});
