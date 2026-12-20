import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localizacaoAutorizada, melhorLeitura } from './melhorLeitura';

/** Um GPS a fingir: guarda o «ouvinte» e deixa o teste mandar leituras e erros. */
function gpsFalso() {
  const g = { ok: null, erro: null, limpo: 0 };
  g.watchPosition = (ok, erro) => { g.ok = ok; g.erro = erro; return 7; };
  g.clearWatch = () => { g.limpo += 1; };
  g.ler = (accuracy, lat = -12.77) => g.ok({ coords: { latitude: lat, longitude: 15.73, accuracy } });
  return g;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('a leitura mais precisa do GPS', () => {
  it('pára logo que chega a ±20 m, com a melhor', async () => {
    const g = gpsFalso();
    const p = melhorLeitura({ geolocation: g });
    g.ler(850);
    g.ler(120, -12.771);
    g.ler(14, -12.772);
    await expect(p).resolves.toEqual({ lat: -12.772, lng: 15.73, accuracy: 14 });
    expect(g.limpo).toBe(1);
  });

  it('sem chegar a ±20 m, fica com a melhor ao fim do tempo', async () => {
    const g = gpsFalso();
    const p = melhorLeitura({ geolocation: g, maxMs: 15000 });
    g.ler(400);
    g.ler(65, -12.775);
    g.ler(300);
    vi.advanceTimersByTime(15000);
    await expect(p).resolves.toMatchObject({ lat: -12.775, accuracy: 65 });
  });

  it('recusada: rejeita logo, com o código do navegador', async () => {
    const g = gpsFalso();
    const p = melhorLeitura({ geolocation: g });
    g.erro({ code: 1, message: 'denied' });
    await expect(p).rejects.toMatchObject({ code: 1 });
  });

  it('sem sinal e sem nenhuma leitura: rejeita ao fim do tempo', async () => {
    const g = gpsFalso();
    const p = melhorLeitura({ geolocation: g, maxMs: 5000 });
    g.erro({ code: 2 });
    vi.advanceTimersByTime(5000);
    await expect(p).rejects.toMatchObject({ code: 3 });
  });

  it('um aparelho sem GPS', async () => {
    await expect(melhorLeitura({ geolocation: null })).rejects.toMatchObject({ code: 0 });
  });

  it('só conta como autorizada a localização já dada', async () => {
    await expect(localizacaoAutorizada({ query: async () => ({ state: 'granted' }) })).resolves.toBe(true);
    await expect(localizacaoAutorizada({ query: async () => ({ state: 'prompt' }) })).resolves.toBe(false);
    await expect(localizacaoAutorizada({ query: async () => { throw new Error('x'); } })).resolves.toBe(false);
    await expect(localizacaoAutorizada(undefined)).resolves.toBe(false);
  });
});
