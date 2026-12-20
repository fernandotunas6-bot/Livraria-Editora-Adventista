// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { abrirNoColportor, adiado, adiar, definirAbrirNoColportor, haVersaoNova, versaoInstalada, versaoPublicada } from './versaoNativa';

const armazem = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

describe('a versão nativa da aplicação', () => {
  it('fora da aplicação Android não há versão instalada', async () => {
    expect(await versaoInstalada()).toBeNull();
  });

  it('a versão publicada vem da Edge Function, só quando a app está pronta para esta conta', async () => {
    const url = 'https://x.supabase.co/storage/v1/object/sign/apps/android/livraria-adventista.apk?token=t';
    expect(await versaoPublicada(async () => ({ estado: 'pronta', version: '1.0.0', build: 45, url })))
      .toEqual({ version: '1.0.0', build: 45, url });
    for (const estado of ['sem-sessao', 'recusada', 'sem-versao', 'erro']) expect(await versaoPublicada(async () => ({ estado }))).toBeNull();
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
