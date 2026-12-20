import { describe, expect, it } from 'vitest';
import { marcarTentativa, podeTentar, precisaDeLocalizacao, resumoDasEntregas } from './localizacaoDoColportor';

const AGORA = Date.parse('2026-12-02T10:00:00Z');
const h = (n) => new Date(AGORA - n * 3600_000).toISOString();
const memoria = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

describe('a localização do colportor em dia, em qualquer página', () => {
  it('precisa: aceita entregas, sem pausa, sem localização ou com mais de 12 horas', () => {
    const r = { accepts_deliveries: true, latitude: -8.9, longitude: 13.3, location_updated_at: h(13) };
    expect(precisaDeLocalizacao(r, AGORA)).toBe(true);
    expect(precisaDeLocalizacao({ ...r, location_updated_at: h(11) }, AGORA)).toBe(false);
    expect(precisaDeLocalizacao({ ...r, latitude: null }, AGORA)).toBe(true);
    expect(precisaDeLocalizacao({ ...r, accepts_deliveries: false }, AGORA)).toBe(false);
    expect(precisaDeLocalizacao({ ...r, paused_until: new Date(AGORA + 3600_000).toISOString() }, AGORA)).toBe(false);
    expect(precisaDeLocalizacao({ ...r, paused_until: h(1) }, AGORA)).toBe(true);
    expect(precisaDeLocalizacao(null, AGORA)).toBe(false);
  });

  it('uma tentativa de 6 em 6 horas para o colportor, e uma por dia para os outros', () => {
    const s = memoria();
    expect(podeTentar('u1', AGORA, s)).toBe(true);
    marcarTentativa('u1', true, AGORA, s);
    expect(podeTentar('u1', AGORA + 5 * 3600_000, s)).toBe(false);
    expect(podeTentar('u1', AGORA + 6 * 3600_000, s)).toBe(true);
    marcarTentativa('u2', false, AGORA, s);
    expect(podeTentar('u2', AGORA + 23 * 3600_000, s)).toBe(false);
    expect(podeTentar('u2', AGORA + 24 * 3600_000, s)).toBe(true);
    expect(podeTentar('u3', AGORA, s)).toBe(true);
    expect(podeTentar(null, AGORA, s)).toBe(false);
    expect(podeTentar('u1', AGORA, { getItem: () => '{lixo' })).toBe(true);
  });

  it('o resumo dos 30 dias: as entregas feitas e o que renderam', () => {
    expect(resumoDasEntregas([
      { status: 'delivered', fee: '1500.00' }, { status: 'delivered', fee: 0 }, { status: 'declined', fee: 2000 },
    ])).toEqual({ entregues: 2, ganhos: 1500 });
    expect(resumoDasEntregas(null)).toEqual({ entregues: 0, ganhos: 0 });
  });
});
