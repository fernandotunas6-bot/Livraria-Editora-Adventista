import { describe, expect, it } from 'vitest';
import { disponibilidade, estadoDaLocalizacao } from './disponibilidadeColportores';

const AGORA = Date.parse('2026-12-02T10:00:00Z');
const h = (n) => new Date(AGORA - n * 3600_000).toISOString();
const base = { status: 'activo', code: 'CPT-1', profile_id: 'p', accepts_deliveries: true, latitude: -8.9, longitude: 13.3, location_updated_at: h(1) };

describe('a disponibilidade dos colportores para as entregas', () => {
  it('a localização: em dia até 12 horas, antiga, muito antiga (30 dias) ou sem', () => {
    expect(estadoDaLocalizacao(base, AGORA)).toBe('em_dia');
    expect(estadoDaLocalizacao({ ...base, location_updated_at: h(13) }, AGORA)).toBe('antiga');
    expect(estadoDaLocalizacao({ ...base, location_updated_at: h(24 * 31) }, AGORA)).toBe('muito_antiga');
    expect(estadoDaLocalizacao({ ...base, latitude: null }, AGORA)).toBe('sem');
  });

  it('a regra da oferta: activo, com conta, a aceitar e sem pausa; a pausa que já passou não conta', () => {
    const r = disponibilidade([
      { ...base, id: 1, full_name: 'Zé' },
      { ...base, id: 2, full_name: 'Ana', deliveries_paused_until: new Date(AGORA + 3600_000).toISOString() },
      { ...base, id: 3, full_name: 'Rui', deliveries_paused_until: h(1) },
      { ...base, id: 4, full_name: 'Eva', accepts_deliveries: false },
      { ...base, id: 5, full_name: 'Ivo', profile_id: null },
      { ...base, id: 6, full_name: 'Lia', status: 'suspenso' },
      { ...base, id: 7, full_name: 'Tó', code: null },
      { ...base, id: 8, full_name: 'Bia', latitude: null },
    ], AGORA);
    expect(r.linhas.map((l) => [l.name, l.estado])).toEqual([
      ['Bia', 'disponivel'], ['Rui', 'disponivel'], ['Zé', 'disponivel'], ['Ana', 'pausa'], ['Eva', 'nao'], ['Ivo', 'sem_conta'],
    ]);
    expect([r.disponiveis, r.emPausa, r.naoFazem, r.semLocalizacaoEmDia]).toEqual([3, 1, 2, 1]);
    expect(r.linhas.find((l) => l.name === 'Ana').pausa).toBeTruthy();
    expect(disponibilidade(null, AGORA).linhas).toEqual([]);
  });
});
