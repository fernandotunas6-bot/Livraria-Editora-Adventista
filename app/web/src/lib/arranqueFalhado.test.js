// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// @vitest-environment node
/**
 * A página que não arrancou (public/sw-register.js): se um dos ficheiros de código do HTML veio como página, pede-o outra vez e recarrega.
 */
import { describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ler = (f) => readFileSync(fileURLToPath(new URL(f, import.meta.url)), 'utf8');
const SITE = 'https://loja';
const resposta = (tipo, status = 200) => ({ ok: status < 400, headers: { get: () => tipo } });

async function abrir({ arrancou = false, tipo = 'text/html', status = 200, storage = new Map(), navegador = {} } = {}) {
  const reload = vi.fn();
  const esperas = [];
  const fetch = vi.fn(async () => resposta(tipo, status));
  let aoCarregar;
  const contexto = {
    navigator: navegador, location: { origin: SITE, hostname: 'loja', reload }, Date, Promise, fetch,
    document: { querySelectorAll: () => [{ src: `${SITE}/assets/index-AbCd1234.js` }, { href: 'https://outro/x.js' }] },
    sessionStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    // o limite de 6 s da espera pelo service worker não corre aqui: ou ele está pronto, ou não há
    setTimeout: (fn, ms) => { if (ms === 6000 && navegador.serviceWorker) return; esperas.push(ms); fn(); },
  };
  contexto.window = { __livrariaArrancou: arrancou, addEventListener: (_, fn) => { aoCarregar = fn; } };
  vm.runInNewContext(ler('../../public/sw-register.js'), contexto);
  await aoCarregar();
  await new Promise((r) => { setTimeout(r, 0); });
  return { reload, fetch, esperas, storage };
}

describe('a página que não arrancou', () => {
  it('um ficheiro que veio como página pede-se sem a cache do navegador, e recarrega-se', async () => {
    const { reload, fetch } = await abrir();
    expect(fetch).toHaveBeenLastCalledWith(`${SITE}/assets/index-AbCd1234.js`, { cache: 'reload' });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('um ficheiro que não existe (404) também', async () => {
    expect((await abrir({ tipo: 'application/javascript', status: 404 })).reload).toHaveBeenCalledTimes(1);
  });

  it('à quarta vez no mesmo minuto pára, e entre as três espera cada vez mais', async () => {
    const storage = new Map();
    const esperas = [];
    for (let i = 0; i < 3; i += 1) esperas.push(...(await abrir({ storage })).esperas);
    expect(esperas).toEqual([0, 3000, 6000]);
    expect((await abrir({ storage })).reload).not.toHaveBeenCalled();
  });

  it('antes de recarregar espera pelo service worker, que contorna a cópia errada da rede', async () => {
    let instalar;
    const serviceWorker = { ready: new Promise((r) => { instalar = r; }), register: async () => ({}), getRegistrations: async () => [] };
    const { reload } = await abrir({ navegador: { serviceWorker } });
    expect(reload).not.toHaveBeenCalled();
    instalar();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it('se arrancou, ou se o código veio bem, não faz nada', async () => {
    expect((await abrir({ arrancou: true })).fetch).not.toHaveBeenCalled();
    expect((await abrir({ tipo: 'application/javascript' })).reload).not.toHaveBeenCalled();
  });

  it('o código marca que arrancou, e há uma página para os ficheiros que já não existem', () => {
    expect(ler('../main.jsx')).toContain('window.__livrariaArrancou = true');
    expect(existsSync(fileURLToPath(new URL('../../public/assets/404.html', import.meta.url)))).toBe(true);
  });
});
