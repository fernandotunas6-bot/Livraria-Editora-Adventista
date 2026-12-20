// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { CHAVE, esquecerDiapositivos, guardarDiapositivos, lerDiapositivos } from './diapositivosGuardados';

const memoria = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const agora = Date.parse('2026-11-30T10:00:00Z');
const DIA = 24 * 60 * 60 * 1000;
const s = (id, extra = {}) => ({ id, title: id, image: `/storage/${id}.webp`, ...extra });

describe('os diapositivos do topo guardados da última visita', () => {
  it('guarda e lê os que estão no ar, pela ordem', () => {
    const storage = memoria();
    guardarDiapositivos([s('a'), s('b')], { agora, storage });
    expect(lerDiapositivos({ agora: agora + DIA, storage }).map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('uma promoção que acabou, ou que ainda não começou, não aparece', () => {
    const storage = memoria();
    guardarDiapositivos([
      s('acabou', { ends_at: '2026-11-30T09:00:00Z' }),
      s('ainda-nao', { starts_at: '2026-12-01T00:00:00Z' }),
      s('no-ar', { starts_at: '2026-11-01T00:00:00Z', ends_at: '2026-12-31T00:00:00Z' }),
    ], { agora: agora - DIA, storage });
    expect(lerDiapositivos({ agora, storage }).map((x) => x.id)).toEqual(['no-ar']);
  });

  it('passados 7 dias, ou sem nada válido, volta aos de reserva (null)', () => {
    const storage = memoria();
    guardarDiapositivos([s('a')], { agora, storage });
    expect(lerDiapositivos({ agora: agora + 8 * DIA, storage })).toBeNull();
    guardarDiapositivos([{ id: 'sem-imagem', title: 'x' }], { agora, storage });
    expect(lerDiapositivos({ agora, storage })).toBeNull();
    storage.setItem(CHAVE, '{estragado');
    expect(lerDiapositivos({ agora, storage })).toBeNull();
    expect(lerDiapositivos({ agora, storage: { getItem: () => { throw new Error('bloqueado'); } } })).toBeNull();
  });

  it('não guarda mais de 8, e esquece quando não há diapositivos', () => {
    const storage = memoria();
    guardarDiapositivos(Array.from({ length: 12 }, (_, i) => s(`d${i}`)), { agora, storage });
    expect(lerDiapositivos({ agora, storage })).toHaveLength(8);
    guardarDiapositivos([], { agora, storage });
    expect(storage.getItem(CHAVE)).toBeNull();
    guardarDiapositivos([s('a')], { agora, storage });
    esquecerDiapositivos(storage);
    expect(lerDiapositivos({ agora, storage })).toBeNull();
  });
});
