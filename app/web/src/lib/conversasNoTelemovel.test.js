// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  conversasGuardadas, esquecerConversas, fontesFrescas, fotografiaDaConversa, guardarConversas, guardarMensagens, guardarRascunhos,
  mensagensGuardadas, nomeParaGuardar, rascunhosGuardados,
} from './conversasNoTelemovel';

afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });

describe('as conversas guardadas no telemóvel', () => {
  it('cada conta vê só as suas', () => {
    guardarConversas('u1', [{ id: 'c1', titulo: 'Grupo' }]);
    expect(conversasGuardadas('u1')).toEqual([{ id: 'c1', titulo: 'Grupo' }]);
    expect(conversasGuardadas('u2')).toBeNull();
  });
  it('as mensagens guardam-se sem a marca «nova» e só as últimas 80', () => {
    const lista = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, corpo: `m${i + 1}`, nova: true }));
    guardarMensagens('u1', 'c1', lista);
    const g = mensagensGuardadas('u1', 'c1');
    expect(g).toHaveLength(80);
    expect(g[0].id).toBe(21);
    expect('nova' in g[0]).toBe(false);
  });
  it('as conversas que saem da lista deixam de ocupar espaço', () => {
    guardarMensagens('u1', 'c1', [{ id: 1 }]);
    guardarMensagens('u1', 'c2', [{ id: 2 }]);
    guardarConversas('u1', [{ id: 'c2' }]);
    expect(mensagensGuardadas('u1', 'c1')).toBeNull();
    expect(mensagensGuardadas('u1', 'c2')).toEqual([{ id: 2 }]);
  });
  it('os rascunhos guardam-se por conta, sem os vazios, e saem com a conta', async () => {
    guardarRascunhos('u1', { c1: 'Bom dia', c2: '   ' });
    expect(rascunhosGuardados('u1')).toEqual({ c1: 'Bom dia' });
    expect(rascunhosGuardados('u2')).toEqual({});
    guardarConversas('u1', [{ id: 'c9' }]);
    expect(rascunhosGuardados('u1')).toEqual({ c1: 'Bom dia' });
    await esquecerConversas('u1');
    expect(rascunhosGuardados('u1')).toEqual({});
  });
  it('a lista de uma fonte só serve sem perguntar durante uns segundos', () => {
    expect(fontesFrescas('u1')).toEqual([]);
    guardarConversas('u1', [{ id: 'c1' }], { colportagem: Date.now(), livraria: Date.now() - 60000 });
    expect(fontesFrescas('u1')).toEqual(['colportagem']);
    expect(fontesFrescas('u2')).toEqual([]);
  });
  it('ao sair da conta esquece-se tudo dela', async () => {
    guardarConversas('u1', [{ id: 'c1' }]);
    guardarMensagens('u1', 'c1', [{ id: 1 }]);
    guardarConversas('u2', [{ id: 'c9' }]);
    await esquecerConversas('u1');
    expect(conversasGuardadas('u1')).toBeNull();
    expect(mensagensGuardadas('u1', 'c1')).toBeNull();
    expect(conversasGuardadas('u2')).toEqual([{ id: 'c9' }]);
  });
  it('o nome do ficheiro ao guardar, em hora de Angola', () => {
    expect(nomeParaGuardar('2026-12-19T13:05:00Z')).toBe('conversa-2026-12-19-1405.jpg');
  });
});

describe('as fotografias', () => {
  it('sem a Cache do navegador, usa o endereço temporário (e pede-o uma só vez)', async () => {
    const assinar = vi.fn(async (c) => `https://x.invalid/${c}`);
    const a = await fotografiaDaConversa('conversas/c1/u1/a.jpg', assinar);
    const b = await fotografiaDaConversa('conversas/c1/u1/a.jpg', assinar);
    expect(a.url).toBe('https://x.invalid/conversas/c1/u1/a.jpg');
    expect(b).toBe(a);
    expect(assinar).toHaveBeenCalledTimes(1);
  });
  it('com a Cache, descarrega uma vez e depois abre do telemóvel', async () => {
    const guardadas = new Map();
    const cache = {
      match: vi.fn(async (k) => guardadas.get(k)),
      put: vi.fn(async (k, r) => { guardadas.set(k, r); }),
    };
    vi.stubGlobal('caches', { open: vi.fn(async () => cache), delete: vi.fn() });
    // o Blob do jsdom não passa pela Response do Node: uma Response simples, como a do navegador
    vi.stubGlobal('Response', class { constructor(corpo) { this.corpo = corpo; } async blob() { return this.corpo; } });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['jpg'], { type: 'image/jpeg' }) })));
    URL.createObjectURL ??= () => 'blob:x';
    const assinar = vi.fn(async (c) => `https://x.invalid/${c}`);
    const f = await fotografiaDaConversa('conversas/c1/u1/b.jpg', assinar);
    expect(f.doTelemovel).toBe(true);
    expect(cache.put).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('https://x.invalid/conversas/c1/u1/b.jpg');
    // noutra sessão (sem a memória), abre-se do telemóvel sem ir à Internet
    vi.resetModules();
    const { fotografiaDaConversa: outra } = await import('./conversasNoTelemovel');
    const g = await outra('conversas/c1/u1/b.jpg', assinar);
    expect(g.doTelemovel).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(assinar).toHaveBeenCalledTimes(1);
  });
  it('quando falha, tenta outra vez da próxima', async () => {
    const assinar = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce('https://x.invalid/c');
    await expect(fotografiaDaConversa('conversas/c1/u1/c.jpg', assinar)).rejects.toThrow('Sem acesso');
    await expect(fotografiaDaConversa('conversas/c1/u1/c.jpg', assinar)).resolves.toMatchObject({ url: 'https://x.invalid/c' });
  });
});
