// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { readFile } from 'node:fs/promises';
import { test, expect, COLPORTORA, RECIBO, SEM_REDE, balcao } from './servidor.js';
import { textoDoPdf } from '../texto-do-pdf.js';

// O balcão do colportor (/colportor?tab=vender, vendas, encomendas, clientes, pedir): vender em mão com ou sem Internet, as
// encomendas dos clientes, os pedidos à livraria, e o recibo público com a avaliação.

test('Vender: juntar livros, cliente novo, uma parte paga, e o recibo pronto para o WhatsApp', async ({ page, servidor }) => {
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/colportor?tab=vender');
  await page.getByRole('button', { name: 'Juntar O Grande Conflito' }).click();
  await page.getByRole('button', { name: 'Mais O Grande Conflito' }).click();
  // à consignação não passa do que tem
  await expect(page.getByRole('button', { name: 'Mais O Grande Conflito' })).toBeDisabled();
  await page.getByRole('button', { name: 'Juntar Vida de Jesus' }).click();
  await expect(page.locator('[data-barra-da-venda]')).toContainText('3 livros');
  await page.getByRole('button', { name: 'Concluir' }).click();

  const folha = page.locator('[data-folha="concluir-venda"]');
  await folha.getByRole('radio', { name: 'Uma parte' }).click();
  await folha.getByLabel('Quanto recebeu').fill('20000');
  await folha.getByRole('button', { name: /Registar venda/ }).click();
  await expect(folha.getByRole('alert')).toContainText('escolha o cliente');
  await folha.getByRole('button', { name: 'Cliente novo' }).click();
  await folha.getByLabel('Nome do cliente').fill('Marta Kiala');
  await folha.getByLabel('Telefone do cliente').fill('924000111');
  await folha.getByRole('button', { name: /Registar venda/ }).click();

  const { p } = await servidor.esperar('colporteur_venda_registar');
  expect(p).toMatchObject({
    pago: 20000, metodo: 'numerario', cliente: { nome: 'Marta Kiala', telefone: '924000111' },
    linhas: [{ book_id: 'livro-conflito', qty: 2, source: 'consignacao' }, { book_id: 'livro-vida-jesus', qty: 1, source: 'proprio' }],
  });
  expect(p.id).toMatch(/^[0-9a-f-]{36}$/);
  const feita = page.locator('[data-folha="venda-feita"]');
  await expect(feita.locator('[data-venda-feita="enviada"]')).toContainText('Fica a dever');
  const zap = decodeURIComponent(await feita.getByRole('link', { name: 'Abrir a conversa' }).getAttribute('href'));
  expect(zap).toContain('wa.me/244924000111');
  expect(zap).toContain(`/recibo/${RECIBO}`);
  // O recibo segue em PDF: num telemóvel, pela folha de partilha, para o WhatsApp ou o email.
  await page.evaluate(() => {
    const coarse = window.matchMedia;
    window.matchMedia = (q) => (q === '(pointer: coarse)' ? { matches: true } : coarse.call(window, q));
    navigator.canShare = () => true;
    navigator.share = async (d) => { window.partilhado = { campos: Object.keys(d), nome: d.files[0].name, tipo: d.files[0].type, texto: await d.files[0].text() }; };
  });
  await feita.getByRole('button', { name: 'Enviar o recibo em PDF' }).click();
  await expect.poll(() => page.evaluate(() => window.partilhado?.nome)).toMatch(/^Recibo V-\d{4}\.pdf$/);
  const pdf = await page.evaluate(() => window.partilhado);
  expect(pdf).toMatchObject({ campos: ['files'], tipo: 'application/pdf' });
  expect(pdf.texto).toContain('%PDF-1.4');
  expect(textoDoPdf(pdf.texto)).toContain('Marta Kiala');
  await feita.getByRole('button', { name: 'Nova venda' }).click();
  await expect(page.locator('[data-barra-da-venda]')).toHaveCount(0);
});

test('Vender sem Internet: a venda fica no telemóvel, conta logo, e segue sozinha quando a rede volta', async ({ page, servidor }) => {
  let rede = true;
  servidor.rpc.colporteur_venda_registar = ({ p }) => (rede ? { id: p.id, numero: 4, recibo: RECIBO, pago: p.pago } : SEM_REDE);
  servidor.rpc.colporteur_balcao = () => (rede ? balcao() : SEM_REDE);
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/colportor?tab=vender');
  const conflito = page.locator('[data-livro-a-vender="consignacao:livro-conflito"]');
  await expect(conflito).toContainText('tem 2');
  rede = false;
  await page.getByRole('button', { name: 'Juntar O Grande Conflito' }).click();
  await page.getByRole('button', { name: 'Concluir' }).click();
  await page.getByRole('button', { name: /Registar venda/ }).click();
  await expect(page.locator('[data-venda-feita="por-enviar"]')).toContainText('Guardada neste telemóvel');
  await page.getByRole('button', { name: 'Nova venda' }).click();
  await expect(conflito).toContainText('tem 1');
  await expect(page.locator('[data-fila-do-balcao="1"]')).toBeVisible();

  rede = true;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('[data-fila-do-balcao]')).toHaveCount(0);
  const [a, b] = servidor.enviados('colporteur_venda_registar').slice(-2);
  expect(a.p.id).toBe(b.p.id);
});

test('Encomendas: o que falta pede-se à livraria com um toque, e o que há entrega-se como venda', async ({ page, servidor }) => {
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/colportor?tab=encomendas');
  const encomenda = page.locator('[data-encomenda]').first();
  await expect(encomenda).toContainText('falta 1');
  await page.locator('[data-faltas="1"]').click();
  await expect(page).toHaveURL(/tab=pedir/);
  await expect(page.locator('[data-pedido]').first()).toContainText('Sem stock até Janeiro.');
  await page.getByRole('button', { name: /Enviar pedido · 1 livro/ }).click();
  expect((await servidor.esperar('colporteur_pedido_enviar')).p).toMatchObject({ tipo: 'entrega', linhas: [{ book_id: 'livro-conflito', qty: 1 }] });

  await page.goto('/colportor?tab=encomendas');
  await page.getByRole('button', { name: 'Entregar o que tem' }).click();
  await expect(page.locator('[data-a-entregar]')).toContainText('Rui Sapalo');
  await page.getByRole('button', { name: 'Concluir' }).click();
  await page.getByRole('button', { name: /Registar venda/ }).click();
  expect((await servidor.esperar('colporteur_venda_registar')).p).toMatchObject({
    encomenda_id: '00000000-0000-4000-8000-0000000000d1', cliente_id: '00000000-0000-4000-8000-0000000000a2', linhas: [{ book_id: 'livro-conflito', qty: 2 }],
  });
});

test('Vendas e clientes: receber o que falta, guardar um cliente e ver a ficha', async ({ page, servidor }) => {
  await servidor.entrarComo(page, COLPORTORA);
  await page.goto('/colportor?tab=vendas');
  await page.locator('[data-venda]').first().click();
  await page.locator('[data-receber]').getByRole('button', { name: 'Receber' }).click();
  expect(await servidor.esperar('colporteur_venda_receber')).toMatchObject({ p_valor: 2500, p_metodo: 'numerario' });

  await page.goto('/colportor?tab=clientes');
  await expect(page.locator('[data-cliente]').first()).toContainText('deve');
  await page.getByRole('button', { name: 'Cliente novo' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Pedro Kapitango');
  await page.getByRole('button', { name: 'Guardar' }).click();
  expect((await servidor.esperar('colporteur_cliente_gravar')).p).toMatchObject({ nome: 'Pedro Kapitango' });
  await page.locator('[data-cliente]').first().click();
  await expect(page.locator('[data-folha="cliente"]')).toContainText('O que comprou');
});

test('Relatório: as vendas do balcão já lá estão e não se podem tirar', async ({ page, servidor }) => {
  await servidor.entrarComo(page, COLPORTORA);
  // o relatório da semana passada já foi enviado, por isso abre o desta
  await page.goto(`/colportor?tab=relatorio&semana=${balcao().vendas[0].semana}`);
  await expect(page.getByTestId('qty-livro-caminho')).toHaveText('1');
  await expect(page.getByRole('button', { name: 'Menos O Caminho a Cristo' })).toBeDisabled();
  await page.getByLabel('Horas de trabalho').fill('5');
  await page.getByRole('button', { name: 'Enviar relatório' }).click();
  expect((await servidor.esperar('colporteur_report_save')).p_report.sales).toEqual([{ book_id: 'livro-caminho', qty: 1, source: 'consignacao' }]);
});

test('Recibo: o cliente abre a ligação sem conta, vê os livros e avalia o atendimento', async ({ page, servidor }) => {
  servidor.rpc.colporteur_recibo = {
    found: true, numero: 3, vendida_em: balcao().vendas[0].vendida_em, estado: 'feita', total: 4500, pago: 2000, linhas: [{ title: 'O Caminho a Cristo', qty: 1, unit_price: 4500 }],
    cliente: 'Joana', colportor: { nome: 'Ana Domingos', code: 'CPT-0007', foto: '', activo: true }, estrelas: null, comentario: '', pode_avaliar: true,
  };
  servidor.rpc.colporteur_recibo_avaliar = { ok: true };
  await page.goto(`/recibo/${RECIBO}`);
  await expect(page.locator('[data-recibo="3"]')).toContainText('O Caminho a Cristo');
  await expect(page.locator('[data-recibo="3"]')).toContainText('falta');
  // o cliente guarda-o em PDF, com o que pagou e o que falta
  const [ficheiro] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Guardar o recibo em PDF' }).click()]);
  expect(ficheiro.suggestedFilename()).toBe('Recibo V-0003.pdf');
  const recibo = textoDoPdf(await readFile(await ficheiro.path()));
  for (const x of ['O Caminho a Cristo', '4 500,00 Kz', 'Falta 2 500,00 Kz', 'Ana Domingos']) expect(recibo).toContain(x);
  await page.getByRole('radio', { name: '5 estrelas' }).click();
  await page.getByLabel('Comentário').fill('Muito atenciosa');
  await page.getByRole('button', { name: 'Enviar avaliação' }).click();
  expect(await servidor.esperar('colporteur_recibo_avaliar')).toEqual({ p_recibo: RECIBO, p_estrelas: 5, p_comentario: 'Muito atenciosa' });
  await expect(page.locator('[data-avaliacao-feita="5"]')).toBeVisible();
});
