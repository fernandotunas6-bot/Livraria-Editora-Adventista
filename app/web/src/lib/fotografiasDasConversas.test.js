// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { afterEach, describe, expect, it, vi } from 'vitest';

const balde = vi.hoisted(() => ({
  de: '', upload: vi.fn(async () => ({ error: null })), createSignedUrl: vi.fn(async (c) => ({ data: { signedUrl: `https://x.invalid/${c}` } })), remove: vi.fn(async () => ({})),
}));
vi.mock('@/lib/supabaseClient', () => ({ supabase: { storage: { from: (b) => { balde.de = b; return balde; } } } }));
const daColportagem = vi.hoisted(() => vi.fn(async () => 'https://x.invalid/colportagem'));
vi.mock('@/lib/colportagemComunidade', () => ({ assinarFotografia: daColportagem }));
vi.mock('@/lib/fotografia', () => ({
  nomeDaFotografia: () => 'foto-a-b.jpg', reduzirFotografia: vi.fn(async () => 'quadrada'),
  reduzirImagemComMedidas: vi.fn(async () => ({ blob: 'reduzida', largura: 1600, altura: 900 })),
}));
const { apagarImagem, assinar, carregarImagem, carregarRetrato } = await import('./fotografiasDasConversas');
afterEach(() => vi.clearAllMocks());

describe('imagens das conversas no Storage', () => {
  it('cada caminho assina-se no balde onde está', async () => {
    expect(await assinar('conversas/abc/u1/foto-1.jpg')).toBe('https://x.invalid/colportagem');
    expect(daColportagem).toHaveBeenCalledWith('conversas/abc/u1/foto-1.jpg');
    expect(await assinar('perfil/chave/foto-1.jpg')).toBe('https://x.invalid/perfil/chave/foto-1.jpg');
    expect(balde.de).toBe('conversas');
  });

  it('vão reduzidas: a de uma mensagem com as medidas, a de um ícone quadrada', async () => {
    expect(await carregarImagem('comunidade/sala/chave', {})).toEqual({ caminho: 'comunidade/sala/chave/foto-a-b.jpg', largura: 1600, altura: 900, blob: 'reduzida' });
    expect(await carregarRetrato('perfil/chave', {})).toEqual({ caminho: 'perfil/chave/foto-a-b.jpg', blob: 'quadrada' });
    expect(balde.upload.mock.calls.map((c) => c[1])).toEqual(['reduzida', 'quadrada']);
  });

  it('uma recusa do servidor diz-se em português', async () => {
    balde.upload.mockResolvedValueOnce({ error: { message: 'new row violates row-level security policy' } });
    await expect(carregarImagem('comunidade/sala/outra', {})).rejects.toThrow('Sem permissão para enviar esta imagem.');
  });

  it('só apaga o que é deste balde: nunca a fotografia do cartão nem as da colportagem', async () => {
    await apagarImagem('');
    await apagarImagem('https://exemplo.invalid/bento.jpg');
    await apagarImagem('conversas/abc/u1/foto-1.jpg');
    expect(balde.remove).not.toHaveBeenCalled();
    await apagarImagem('perfil/chave/foto-1.jpg');
    expect(balde.remove).toHaveBeenCalledWith(['perfil/chave/foto-1.jpg']);
  });
});
