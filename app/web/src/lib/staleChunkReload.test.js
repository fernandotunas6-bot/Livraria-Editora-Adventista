// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it, vi } from 'vitest';
import { SEGUNDA_ESPERA_MS, installStaleChunkReload, vezesNoMinuto } from './staleChunkReload';

const FICHEIRO = 'https://loja/assets/LerPage-rg2jX97e.js';

function fakeWindow({ storage = new Map(), blocked = false, fetch } = {}) {
  const listeners = {};
  const esperas = [];
  return {
    fetch, esperas,
    reload: vi.fn(),
    setTimeout: (fn, ms) => { esperas.push({ fn, ms }); },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    fire(type, payload) {
      const event = { payload, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      listeners[type]?.(event);
      return event;
    },
    get location() { return { reload: this.reload }; },
    sessionStorage: {
      getItem: (k) => { if (blocked) throw new Error('bloqueado'); return storage.get(k) ?? null; },
      setItem: (k, v) => { if (blocked) throw new Error('bloqueado'); storage.set(k, v); },
    },
  };
}

describe('vezesNoMinuto', () => {
  it('conta as do último minuto, e o que uma versão antiga guardou (só a hora) vale uma', () => {
    expect(vezesNoMinuto(100_000, null)).toBe(0);
    expect(vezesNoMinuto(130_000, '100000:2')).toBe(2);
    expect(vezesNoMinuto(130_000, '100000')).toBe(1);
    expect(vezesNoMinuto(200_000, '100000:2')).toBe(0);
  });
});

describe('installStaleChunkReload', () => {
  it('ficheiro da versão antiga em falta: recarrega logo e engole o erro', () => {
    const win = fakeWindow();
    installStaleChunkReload(win, () => 1_000_000);
    const event = win.fire('vite:preloadError');
    expect(win.reload).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('antes de recarregar, pede o ficheiro sem a cache do navegador (podia lá estar o Início no lugar do código)', async () => {
    const fetch = vi.fn(() => Promise.resolve());
    const win = fakeWindow({ fetch });
    installStaleChunkReload(win, () => 1_000_000);
    win.fire('vite:preloadError', new Error(`Failed to fetch dynamically imported module: ${FICHEIRO}`));
    expect(fetch).toHaveBeenCalledWith(FICHEIRO, { cache: 'reload' });
    await vi.waitFor(() => expect(win.reload).toHaveBeenCalledTimes(1));
  });

  it('dois ficheiros que falham na mesma página contam uma vez, e recarrega-se uma vez', () => {
    const storage = new Map();
    const win = fakeWindow({ storage });
    installStaleChunkReload(win, () => 1_000_000);
    win.fire('vite:preloadError');
    expect(win.fire('vite:preloadError').defaultPrevented).toBe(true);
    expect(win.reload).toHaveBeenCalledTimes(1);
    expect(storage.get('livraria:recarregou-por-versao-nova')).toBe('1000000:1');
  });

  it('falha outra vez depois de recarregar: espera e tenta mais uma; à terceira não entra em ciclo, deixa o erro aparecer', () => {
    const storage = new Map();
    let t = 1_000_000;
    // cada vez que se recarrega, a página é outra
    const abrir = () => { const win = fakeWindow({ storage }); installStaleChunkReload(win, () => t); return win; };
    const primeira = abrir();
    primeira.fire('vite:preloadError');
    expect(primeira.reload).toHaveBeenCalledTimes(1);
    t += 5_000;
    const segunda = abrir();
    expect(segunda.fire('vite:preloadError').defaultPrevented).toBe(true);
    expect(segunda.reload).not.toHaveBeenCalled();
    expect(segunda.esperas[0].ms).toBe(SEGUNDA_ESPERA_MS);
    segunda.esperas[0].fn();
    expect(segunda.reload).toHaveBeenCalledTimes(1);
    t += 6_000;
    const terceira = abrir();
    expect(terceira.fire('vite:preloadError').defaultPrevented).toBe(false);
    expect(terceira.reload).not.toHaveBeenCalled();
  });

  it('à segunda vez espera também pelo service worker, que contorna a cópia errada da rede', async () => {
    let instalar;
    const win = fakeWindow({ storage: new Map([['livraria:recarregou-por-versao-nova', '999000:1']]) });
    win.navigator = { serviceWorker: { ready: new Promise((r) => { instalar = r; }) } };
    installStaleChunkReload(win, () => 1_000_000);
    win.fire('vite:preloadError');
    win.esperas[0].fn();
    expect(win.reload).not.toHaveBeenCalled();
    instalar();
    await vi.waitFor(() => expect(win.reload).toHaveBeenCalledTimes(1));
  });

  it('à terceira não recarrega, mas pede o ficheiro outra vez: o botão «Recarregar a página» já resulta', () => {
    const fetch = vi.fn(() => Promise.resolve());
    const win = fakeWindow({ fetch, storage: new Map([['livraria:recarregou-por-versao-nova', '999000:2']]) });
    installStaleChunkReload(win, () => 1_000_000);
    const event = win.fire('vite:preloadError', new Error(`Failed to fetch dynamically imported module: ${FICHEIRO}`));
    expect(event.defaultPrevented).toBe(false);
    expect(fetch).toHaveBeenCalledWith(FICHEIRO, { cache: 'reload' });
    expect(win.reload).not.toHaveBeenCalled();
  });

  it('sem sessionStorage (bloqueado), nunca recarrega sozinho', () => {
    const win = fakeWindow({ blocked: true });
    installStaleChunkReload(win, () => 1_000_000);
    const event = win.fire('vite:preloadError');
    expect(win.reload).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('se só falhou o ficheiro da medição (um bloqueador de anúncios), a página fica como está', () => {
    const win = fakeWindow();
    installStaleChunkReload(win, () => 1_000_000);
    const event = win.fire('vite:preloadError', new Error('Failed to fetch dynamically imported module: https://loja/assets/medicaoDaPagina-a.js'));
    expect(win.reload).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });
});
