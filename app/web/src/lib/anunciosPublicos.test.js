// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabaseClient', () => ({ supabase: { rpc } }));
const { anunciosJaLidos, anunciosPublicos, esquecerAnuncios } = await import('./anunciosPublicos');

describe('os anúncios em vigor', () => {
  beforeEach(() => { esquecerAnuncios(); rpc.mockReset(); });

  it('pedem-se uma vez só para todos os espaços, e ficam à mão de quem montar depois', async () => {
    rpc.mockResolvedValue({ data: [{ id: 'a1' }] });
    expect(anunciosJaLidos()).toBeNull();
    const [a, b] = await Promise.all([anunciosPublicos(), anunciosPublicos()]);
    expect(a).toEqual([{ id: 'a1' }]);
    expect(b).toBe(a);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(anunciosJaLidos()).toBe(a);
  });
  it('sem rede não há anúncios, e nada rebenta', async () => {
    rpc.mockRejectedValue(new Error('sem rede'));
    expect(await anunciosPublicos()).toEqual([]);
    expect(anunciosJaLidos()).toEqual([]);
  });
});
