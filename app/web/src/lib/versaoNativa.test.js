// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { ENDERECO_DO_APK, abrirNoColportor, adiado, adiar, definirAbrirNoColportor, haVersaoNova, versaoInstalada, versaoPublicada } from './versaoNativa';

const armazem = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};
const resposta = (corpo, ok = true) => async () => ({ ok, json: async () => corpo });

describe('a versão nativa da aplicação', () => {
  it('fora da aplicação Android não há versão instalada', async () => {
    expect(await versaoInstalada()).toBeNull();
  });

  it('lê a versão publicada; só aceita um APK em /downloads/', async () => {
    expect(await versaoPublicada(resposta({ version: '1.0.0', build: 45, url: '/downloads/livraria-adventista.apk' })))
      .toEqual({ version: '1.0.0', build: 45, url: '/downloads/livraria-adventista.apk' });
    expect((await versaoPublicada(resposta({ build: '46', url: 'https://outro.site/x.apk' }))).url).toBe(ENDERECO_DO_APK);
    expect(await versaoPublicada(resposta({ build: 0 }))).toBeNull();
    expect(await versaoPublicada(resposta({}, false))).toBeNull();
    expect(await versaoPublicada(async () => { throw new TypeError('Failed to fetch'); })).toBeNull();
  });

  it('há versão nova quando o build publicado é maior', () => {
    expect(haVersaoNova({ build: 44 }, { build: 45 })).toBe(true);
    expect(haVersaoNova({ build: 45 }, { build: 45 })).toBe(false);
    expect(haVersaoNova(null, { build: 45 })).toBe(false);
  });

  it('«Mais tarde» adia 3 dias, só para a mesma versão', () => {
    const a = armazem();
    const t = Date.parse('2026-12-02T10:00:00Z');
    adiar({ build: 45 }, t, a);
    expect(adiado({ build: 45 }, t + 2 * 86400000, a)).toBe(true);
    expect(adiado({ build: 45 }, t + 4 * 86400000, a)).toBe(false);
    expect(adiado({ build: 46 }, t + 3600000, a)).toBe(false);
  });

  it('abrir na área do colportor: sim por omissão, e pode-se desligar', () => {
    const a = armazem();
    expect(abrirNoColportor(a)).toBe(true);
    definirAbrirNoColportor(false, a);
    expect(abrirNoColportor(a)).toBe(false);
    definirAbrirNoColportor(true, a);
    expect(abrirNoColportor(a)).toBe(true);
  });
});
