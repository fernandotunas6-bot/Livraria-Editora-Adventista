// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test, expect, CLIENTE } from './servidor.js';
import { porBiblioteca } from './biblioteca.js';

// A Biblioteca (/biblioteca), a página de um livro, o leitor (/ler/…) e os planos de leitura (/leitura).

const semTransbordar = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test('Biblioteca: procura-se, filtra-se por área e abre-se um livro; «Materiais» leva para lá', async ({ page, servidor }) => {
  await porBiblioteca(page, servidor);
  await page.goto('/materiais');
  await expect(page).toHaveURL(/\/biblioteca$/);
  await expect(page.getByRole('heading', { name: 'Biblioteca', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bênçãos da Palavra Profética' }).or(page.getByText('Bênçãos da Palavra Profética').first())).toBeVisible();
  await semTransbordar(page);
  await page.getByRole('button', { name: /^Profecia/ }).click();
  await expect(page).toHaveURL(/area=profecia/);
  await expect(page.getByRole('heading', { name: 'Profecia', level: 2 })).toBeVisible();
  await expect(page.getByRole('link', { name: /Pensamentos sobre Daniel/ })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Procurar na Biblioteca' }).fill('caminho');
  await page.getByRole('button', { name: 'Voltar à Biblioteca' }).click();
  await page.getByRole('searchbox', { name: 'Procurar na Biblioteca' }).fill('caminho cristo');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: '1 livro' })).toBeVisible();
  await page.getByRole('link', { name: /Caminho a Cristo/ }).click();
  await expect(page).toHaveURL(/\/biblioteca\/caminho-a-cristo$/);
  const whats = await page.getByRole('link', { name: 'WhatsApp' }).getAttribute('href');
  expect(decodeURIComponent(whats)).toContain('/biblioteca/caminho-a-cristo');
  await expect(page.getByRole('heading', { name: 'Conversa sobre este livro' })).toBeVisible();
  await semTransbordar(page);
});

test('Livro: descarregar pede a compra de um livro em destaque e mostra-o; ler continua livre', async ({ page, servidor }) => {
  await porBiblioteca(page, servidor);
  await page.goto('/biblioteca/caminho-a-cristo');
  await page.getByRole('button', { name: 'Descarregar' }).click();
  const janela = page.getByRole('dialog', { name: 'Descarregar o PDF' });
  await expect(janela).toContainText('quem compra um dos livros em destaque');
  await expect(janela.getByRole('link', { name: /Caminho a Cristo/ }).first()).toHaveAttribute('href', /\/product\/livro-caminho/);
  expect(servidor.enviados('start_download')).toHaveLength(0);
  await janela.getByRole('link', { name: 'Ler aqui, grátis' }).click();
  await expect(page).toHaveURL(/\/ler\/caminho-a-cristo$/);
});

test('Livro: quem já é cliente descarrega; gostar e avaliar ficam na conta', async ({ page, servidor }) => {
  await porBiblioteca(page, servidor, { acesso: { allowed: true, rule: 'compra', signed_in: true, books: [] } });
  await servidor.entrarComo(page, CLIENTE);
  await page.goto('/biblioteca/caminho-a-cristo');
  const gosto = page.getByRole('button', { name: /^Gosto/ });
  await gosto.click();
  await expect(gosto).toHaveAttribute('aria-pressed', 'true');
  await expect(gosto).toContainText('13');
  expect(await servidor.esperar('library_likes')).toMatchObject({ download_id: 'lib0', user_id: CLIENTE.id });
  await page.getByText('5 estrelas', { exact: true }).locator('..').click();
  expect(await servidor.esperar('library_ratings')).toMatchObject({ download_id: 'lib0', stars: 5 });
  await page.getByRole('button', { name: 'Descarregar' }).click();
  expect(await servidor.esperar('start_download')).toEqual({ p_id: 'lib0', p_mode: 'download' });
});

test('Leitor: abre o PDF, passa para texto, procura, guarda uma nota e lembra a página', async ({ page, servidor }) => {
  await porBiblioteca(page, servidor);
  await page.goto('/ler/caminho-a-cristo');
  // Um livro do White Estate abre em texto corrido, com as palavras partidas já juntas e sem o cabeçalho da página.
  const folha = page.getByRole('main');
  await expect(folha.getByRole('heading', { name: 'Capítulo 1 — A oração' })).toBeVisible();
  await expect(folha.getByText('maravilhosas obras').first()).toBeVisible();
  await expect(page.getByText('1 de 6')).toBeVisible();
  await semTransbordar(page);

  await page.getByRole('button', { name: 'Página seguinte' }).click();
  await expect(page.getByText('2 de 6')).toBeVisible();
  await page.getByRole('button', { name: 'Índice e notas' }).click();
  await page.getByRole('button', { name: /Capítulo 4/ }).click();
  await expect(page.getByText('4 de 6')).toBeVisible();

  await page.getByRole('button', { name: 'Índice e notas' }).click();
  await page.getByRole('tab', { name: 'Procurar' }).click();
  await page.getByRole('searchbox', { name: 'Procurar neste livro' }).fill('pagina 6');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: /Página 6/ }).first().click();
  await expect(page.getByText('6 de 6')).toBeVisible();

  await page.getByRole('button', { name: 'Página anterior' }).click();
  await expect(page.getByText('5 de 6')).toBeVisible();
  await page.getByRole('button', { name: 'Índice e notas' }).click();
  await page.getByRole('tab', { name: /Notas/ }).click();
  await page.getByRole('textbox', { name: /Nota na página 5/ }).fill('Ler outra vez no sábado');
  await page.getByRole('button', { name: 'Guardar a nota' }).click();
  await expect(page.getByText('Ler outra vez no sábado')).toBeVisible();
  await page.keyboard.press('Escape');

  // O modo «Página» desenha a folha, e a página fica a mesma.
  await page.getByRole('button', { name: 'Aspecto da leitura' }).click();
  await page.getByText('Página', { exact: true }).click();
  await page.getByText('Sépia').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('canvas').first()).toBeAttached();
  await expect(page.getByText('5 de 6')).toBeVisible();

  // Sem conta, o lugar fica neste navegador: ao voltar, continua na página 5.
  await page.waitForTimeout(1800);
  await page.goto('/biblioteca/caminho-a-cristo');
  await page.getByRole('link', { name: 'Continuar na página 5' }).click();
  await expect(page.getByText('5 de 6')).toBeVisible();
});

test('Leitor: uma passagem escolhida segue para a Comunidade com a citação e a página', async ({ page, servidor }) => {
  await porBiblioteca(page, servidor);
  await servidor.entrarComo(page, CLIENTE);
  await page.goto('/ler/caminho-a-cristo');
  const paragrafo = page.getByRole('main').getByText(/ambas dão testemunho do amor de Deus/).first();
  await expect(paragrafo).toBeVisible();
  await paragrafo.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); });
  await page.getByRole('toolbar', { name: 'Passagem escolhida' }).getByRole('button', { name: 'Comentar' }).click();
  const folha = page.getByRole('dialog', { name: 'Nova publicação' });
  await expect(folha).toContainText('Caminho a Cristo');
  await folha.getByPlaceholder(/O que achou de/).fill('Que consolo.');
  await folha.getByRole('button', { name: 'Publicar' }).click();
  const post = await servidor.esperar('community_posts');
  expect(post).toMatchObject({ download_id: 'lib0', body: 'Que consolo.', quote_page: 'p. 1' });
  expect(post.quote).toContain('amor de Deus');
});

test('Leitor: a lição da Escola Sabatina abre aqui; o Internet Archive na moldura; o que só se lê fora diz onde', async ({ page, servidor }) => {
  await porBiblioteca(page, servidor);
  await page.goto('/ler/licao-2026-04-pt-07');
  await expect(page.getByRole('heading', { name: 'Lição 7: Bênçãos da Palavra Profética' })).toBeVisible();
  await expect(page.getByText('1 de 6')).toBeVisible();
  await page.goto('/ler/history-of-the-sabbath');
  await expect(page.locator('iframe[title="History of the Sabbath"]')).toHaveAttribute('src', 'https://archive.org/embed/historyofsabbath');
  await page.goto('/ler/o-santuario-em-hebreus');
  await expect(page.getByRole('heading', { name: 'Este livro lê-se em Universidade Andrews' })).toBeVisible();
});

test('Leitor: se a fonte falha, diz-o e deixa tentar outra vez ou abrir lá', async ({ page, servidor }) => {
  await porBiblioteca(page, servidor, { pdf: Buffer.from('<html>bloqueado</html>') });
  await page.goto('/ler/caminho-a-cristo');
  await expect(page.getByRole('heading', { name: 'Não foi possível abrir o livro' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tentar outra vez' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abrir na fonte oficial' })).toBeVisible();
});

test('Planos: cria-se a partir do livro, a parte de hoje marca-se e desfaz-se, e o calendário liga-se', async ({ page, servidor }) => {
  const { planos } = await porBiblioteca(page, servidor);
  await servidor.entrarComo(page, CLIENTE);
  await page.goto('/leitura?livro=caminho-a-cristo');
  const janela = page.getByRole('dialog', { name: 'Novo plano de leitura' });
  await expect(janela).toContainText('Caminho a Cristo');
  await janela.getByLabel('Páginas por dia').last().fill('2');
  await expect(janela).toContainText('2 páginas por dia. Acaba');
  await janela.getByRole('button', { name: 'Criar o plano' }).click();
  const corpo = await servidor.esperar('reading_plans');
  expect(corpo).toMatchObject({ download_id: 'lib0', kind: 'livro', unit: 'paginas', total: 6, progress: 0, weekdays: [0, 1, 2, 3, 4, 5, 6], remind_at: '06:00', user_id: CLIENTE.id });
  await expect(janela).toBeHidden();

  const hoje = page.getByRole('region', { name: 'Hoje' });
  await expect(hoje).toContainText('Páginas 1 a 2');
  await expect(hoje.getByRole('link', { name: 'Ler' })).toHaveAttribute('href', '/ler/caminho-a-cristo?p=1');
  await hoje.getByRole('button', { name: 'Já li' }).click();
  await expect(hoje).toContainText('Lido: 2 páginas');
  expect(planos[0].progress).toBe(2);
  await hoje.getByRole('button', { name: 'Desfazer' }).click();
  await expect(hoje).toContainText('Páginas 1 a 2');

  await page.getByRole('button', { name: 'Ligar ao calendário' }).click();
  await expect(page.getByRole('link', { name: 'iPhone ou Outlook' })).toHaveAttribute('href', /^webcal:.*\/leitura\/calendario\?c=a{64}$/);
  await semTransbordar(page);
});

test('Leitor: abrir numa página fica nela, mesmo quando as de cima ganham texto', async ({ page, servidor }) => {
  await porBiblioteca(page, servidor);
  await page.goto('/ler/caminho-a-cristo?p=4');
  await expect(page.getByRole('main').getByRole('heading', { name: 'Capítulo 3 — A oração' })).toBeAttached();
  await expect(page.getByText('4 de 6')).toBeVisible();
  const topo = () => page.evaluate(() => { const m = document.querySelector('main'); return Math.round(m.querySelector('[data-pagina="4"]').getBoundingClientRect().top - m.getBoundingClientRect().top); });
  await expect.poll(topo).toBe(4);
});
