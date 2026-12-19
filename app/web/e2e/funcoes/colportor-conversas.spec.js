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
