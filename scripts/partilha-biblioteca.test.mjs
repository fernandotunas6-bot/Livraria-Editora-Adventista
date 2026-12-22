// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { bookShareMeta, isBookKey } from './partilha-biblioteca.mjs';
import { lerFuncao, servirPartilha } from './partilha-pages.mjs';

const HTML = readFileSync(path.resolve(__dirname, '../app/web/index.html'), 'utf8');
const LIVRO = { id: 'abc123def456ghi', slug: 'caminho-a-cristo', title: 'Caminho a Cristo', author: 'Ellen G. White', description: '', cover: '' };
const config = { supabaseUrl: 'https://base.exemplo', supabaseKey: 'publica', headers: { 'X-Frame-Options': 'SAMEORIGIN' } };
const contexto = (html = HTML, tipo = 'text/html') => ({ request: { url: 'https://loja.exemplo/biblioteca/caminho-a-cristo' }, next: async () => new Response(html, { headers: { 'Content-Type': tipo } }) });

describe('etiquetas de um livro', () => {
  it('título com o autor, endereço curto e uma frase quando não há descrição', () => {
    expect(bookShareMeta(LIVRO, 'https://loja.exemplo/')).toMatchObject({
      title: 'Caminho a Cristo, de Ellen G. White', url: 'https://loja.exemplo/biblioteca/caminho-a-cristo', image: '', type: 'book',
      description: expect.stringContaining('Leia grátis'),
    });
    expect(bookShareMeta({ ...LIVRO, cover: 'javascript:alert(1)' }, 'https://loja.exemplo').image).toBe('');
    expect(bookShareMeta({ ...LIVRO, cover: '/images/capas/cc.webp' }, 'https://loja.exemplo').image).toBe('https://loja.exemplo/images/capas/cc.webp');
  });

  it('só aceita chaves da Biblioteca', () => {
    expect(['caminho-a-cristo', 'abc123def456ghi'].every(isBookKey)).toBe(true);
    expect(['', '../x', 'A B', 'x', '-abc', 'a'.repeat(121)].some(isBookKey)).toBe(false);
  });
});

describe('a página servida', () => {
  it('leva as etiquetas do livro e os cabeçalhos de segurança', async () => {
    const r = await servirPartilha(contexto(), config, async (origem) => bookShareMeta(LIVRO, origem));
    const html = await r.text();
    expect(html).toContain('<meta property="og:title" content="Caminho a Cristo, de Ellen G. White" />');
    expect(html).toContain('https://loja.exemplo/biblioteca/caminho-a-cristo');
    expect(r.headers.get('X-Frame-Options')).toBe('SAMEORIGIN');
  });

  it('sem livro, ou com a base de dados em baixo, segue a página normal', async () => {
    for (const etiquetas of [async () => null, async () => { throw new Error('tempo esgotado'); }]) {
      expect(await (await servirPartilha(contexto(), config, etiquetas)).text()).toBe(HTML);
    }
    const imagem = await servirPartilha(contexto('x', 'image/png'), config, async () => null);
    expect(imagem.headers.get('Content-Type')).toBe('image/png');
  });

  it('lê a função pública com a chave pública', async () => {
    const buscar = vi.fn(async () => new Response(JSON.stringify([LIVRO])));
    expect(await lerFuncao(config, 'downloads_list', { p_key: 'caminho-a-cristo' }, buscar)).toEqual([LIVRO]);
    expect(buscar.mock.calls[0][0]).toBe('https://base.exemplo/rest/v1/rpc/downloads_list');
    expect(await lerFuncao(config, 'downloads_list', {}, async () => new Response('', { status: 500 }))).toEqual([]);
    expect(await lerFuncao({}, 'downloads_list', {}, buscar)).toEqual([]);
  });
});
