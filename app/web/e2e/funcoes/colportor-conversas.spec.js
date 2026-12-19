// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, COLPORTORA } from './servidor.js';

// As conversas do colportor (/colportor?tab=conversas): «Falar com a equipa» abre (ou cria) a conversa com a equipa
// (colportagem_conversa_equipa) e a mensagem segue por colportagem_enviar.

const CONVERSA = 'conv-equipa-1';

test('Conversas: «Falar com a equipa» abre a conversa e «Enviar» chega à base de dados', async ({ page, servidor }) => {
  const mensagens = [];
  servidor.rpc.colportagem_conversa_equipa = CONVERSA;
  servidor.rpc.colportagem_conversas_minhas = () => [{ id: CONVERSA, tipo: 'equipa', titulo: 'Equipa da livraria', nao_lidas: 0, ultima: mensagens.at(-1)?.corpo || '', ultima_em: mensagens.at(-1)?.created || null }];
  servidor.rpc.colportagem_mensagens_ler = () => mensagens;
  servidor.rpc.colportagem_enviar = ({ p_corpo: corpo }) => {
    const m = { id: mensagens.length + 1, corpo, created: new Date().toISOString(), autor_nome: 'Ana Domingos', autor_lado: 'colportor', minha: true };
    mensagens.push(m);
    return m.id;
  };
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/colportor?tab=conversas');

  await page.getByRole('button', { name: 'Falar com a equipa' }).click();
  expect(await servidor.esperar('colportagem_conversa_equipa')).toEqual({ p_colporteur: null });
  await expect(page).toHaveURL(new RegExp(`conversa=${CONVERSA}`));

  await page.getByRole('textbox', { name: 'Mensagem' }).fill('Bom dia! Preciso de mais 5 exemplares de «O Grande Conflito».');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  expect(await servidor.esperar('colportagem_enviar')).toEqual({ p_conversa: CONVERSA, p_corpo: 'Bom dia! Preciso de mais 5 exemplares de «O Grande Conflito».' });
  await expect(page.getByText('Preciso de mais 5 exemplares', { exact: false }).last()).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Mensagem' })).toHaveValue('');
});

// Uma conversa com a equipa que já tem uma mensagem da livraria, e o envio que a acrescenta à lista.
function conversaComEquipa(servidor) {
  const mensagens = [{
    id: 7, corpo: 'Os livros já estão na loja do Huambo.', created: new Date(Date.now() - 3600000).toISOString(),
    autor_nome: 'Marta Kiala', autor_lado: 'livraria', minha: false,
  }];
  servidor.rpc.colportagem_conversas_minhas = () => [{ id: CONVERSA, tipo: 'equipa', titulo: 'Equipa da livraria', nao_lidas: 0, ultima: { corpo: mensagens.at(-1).corpo, autor: mensagens.at(-1).autor_nome, minha: !!mensagens.at(-1).minha }, ultima_em: mensagens.at(-1).created }];
  servidor.rpc.colportagem_mensagens_ler = () => mensagens;
  servidor.rpc.colportagem_enviar = (c) => {
    const respondida = mensagens.find((m) => m.id === c.p_responde_a);
    mensagens.push({
      id: mensagens.length + 10, corpo: c.p_corpo, created: new Date().toISOString(), autor_nome: 'Ana Domingos', autor_lado: 'colportor', minha: true,
      anexo: c.p_anexo || null, vistas: 0,
      responde: respondida ? { id: respondida.id, autor_nome: respondida.autor_nome, corpo: respondida.corpo, anexo: false } : null,
    });
    return mensagens.at(-1).id;
  };
  return mensagens;
}

// Uma imagem PNG de 1 × 1, como a que vem da galeria do telemóvel.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

test('Conversas: «Responder» a uma mensagem leva a resposta ligada a ela', async ({ page, servidor }) => {
  conversaComEquipa(servidor);
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto(`/colportor?tab=conversas&conversa=${CONVERSA}`);

  await expect(page.locator('[data-mensagem="7"]')).toContainText('Os livros já estão na loja do Huambo.');
  await page.getByRole('button', { name: 'Responder a Marta Kiala' }).click();
  await expect(page.locator('[data-respondendo]')).toContainText('Os livros já estão na loja do Huambo.');
  await page.getByRole('textbox', { name: 'Mensagem' }).fill('Obrigado, passo lá amanhã.');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();

  expect(await servidor.esperar('colportagem_enviar')).toEqual({ p_conversa: CONVERSA, p_corpo: 'Obrigado, passo lá amanhã.', p_responde_a: 7 });
  await expect(page.locator('[data-respondendo]')).toHaveCount(0);
  await expect(page.locator('[data-citacao]').last()).toContainText('Marta Kiala');
});

test('Conversas: uma fotografia da galeria do telemóvel vai para o balde e segue com a mensagem', async ({ page, servidor }) => {
  conversaComEquipa(servidor);
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto(`/colportor?tab=conversas&conversa=${CONVERSA}`);
  await expect(page.locator('[data-mensagem="7"]')).toContainText('Os livros já estão na loja do Huambo.');

  await page.locator('input[data-galeria]').setInputFiles({ name: 'talao.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.locator('[data-previa]')).toBeVisible();
  await page.getByRole('textbox', { name: 'Mensagem' }).fill('O talão do depósito');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();

  const carregada = await servidor.esperar('carregar');
  expect(carregada.caminho).toMatch(new RegExp(`^colportagem/conversas/${CONVERSA}/${COLPORTORA.id}/[A-Za-z0-9._-]+\\.jpg$`));
  const enviada = await servidor.esperar('colportagem_enviar');
  expect(enviada.p_corpo).toBe('O talão do depósito');
  expect(enviada.p_anexo).toEqual({ caminho: carregada.caminho.replace(/^colportagem\//, ''), largura: 1, altura: 1 });
  await expect(page.locator('[data-previa]')).toHaveCount(0);
  await expect(page.locator('[data-fotografia]').last()).toBeVisible();
});

test('Conversas: as mensagens rápidas escrevem na caixa', async ({ page, servidor }) => {
  conversaComEquipa(servidor);
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto(`/colportor?tab=conversas&conversa=${CONVERSA}`);

  await page.getByRole('button', { name: 'Mensagens rápidas' }).click();
  await page.getByRole('button', { name: 'Preciso de mais livros.' }).click();
  await expect(page.getByRole('textbox', { name: 'Mensagem' })).toHaveValue('Preciso de mais livros.');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  expect((await servidor.esperar('colportagem_enviar')).p_corpo).toBe('Preciso de mais livros.');
});

test('Conversas: procurar nas conversas pede à base de dados e abre a mensagem encontrada', async ({ page, servidor }) => {
  conversaComEquipa(servidor);
  servidor.rpc.colportagem_procurar = ({ p_texto: texto }) => (/huambo/i.test(texto) ? [{
    conversa_id: CONVERSA, id: 7, autor_nome: 'Marta Kiala', autor_lado: 'livraria', minha: false,
    corpo: 'Os livros já estão na loja do Huambo.', created: new Date().toISOString(), anexo: false,
  }] : []);
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/colportor?tab=conversas');

  await page.getByRole('searchbox', { name: 'Procurar nas conversas' }).fill('Huambo');
  expect(await servidor.esperar('colportagem_procurar')).toEqual({ p_texto: 'Huambo', p_conversa: null });
  const resultados = page.getByRole('list', { name: 'Resultados da procura' });
  await expect(resultados).toContainText('Os livros já estão na loja do Huambo.');
  await resultados.getByRole('button').first().click();
  await expect(page).toHaveURL(new RegExp(`conversa=${CONVERSA}`));
  await expect(page.locator('[data-mensagem="7"]')).toBeVisible();
});
