// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, ADMIN } from './servidor.js';

// A pesquisa dos produtos no painel (/admin?tab=books&produto=…): pelo nome, e pelo código escrito de qualquer maneira.

test('Produtos: o código sem traço encontra o livro, e o nome também', async ({ page, servidor }) => {
  await servidor.entrarComo(page, ADMIN);
  for (const procura of ['liv002', 'conflito']) {
    await page.goto(`/admin?tab=books&produto=${procura}`);
    await expect(page.getByRole('checkbox', { name: 'Seleccionar O Grande Conflito' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Seleccionar O Caminho a Cristo' })).toHaveCount(0);
  }
});
