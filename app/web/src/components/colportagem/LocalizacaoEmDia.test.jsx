import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let ficha;
const loadMyDeliveries = vi.fn();
const setMyLocation = vi.fn();
const melhorLeitura = vi.fn();
const localizacaoAutorizada = vi.fn();
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isAuthed: true, user: { id: 'u1' } }) }));
vi.mock('@/hooks/useColporteurMe', () => ({ useColporteurMe: (uid, { enabled }) => (enabled ? ficha : undefined) }));
vi.mock('@/lib/colporteurApi', () => ({ loadMyDeliveries: (...a) => loadMyDeliveries(...a), setMyLocation: (...a) => setMyLocation(...a) }));
vi.mock('@/lib/melhorLeitura', () => ({ melhorLeitura: (...a) => melhorLeitura(...a), localizacaoAutorizada: (...a) => localizacaoAutorizada(...a) }));

const { default: LocalizacaoEmDia } = await import('./LocalizacaoEmDia');

let root;
let host;
async function mount(caminho = '/') {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<MemoryRouter initialEntries={[caminho]}><LocalizacaoEmDia /></MemoryRouter>));
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const velha = { accepts_deliveries: true, latitude: -8.9, longitude: 13.3, location_updated_at: new Date(Date.now() - 20 * 3600_000).toISOString() };

beforeEach(() => {
  localStorage.clear();
  [loadMyDeliveries, setMyLocation, melhorLeitura, localizacaoAutorizada].forEach((f) => f.mockReset());
  ficha = { id: 'c1', status: 'activo' };
  melhorLeitura.mockResolvedValue({ lat: -8.91, lng: 13.31, accuracy: 12 });
  localizacaoAutorizada.mockResolvedValue(true);
});
afterEach(() => { act(() => root?.unmount()); host?.remove(); });

describe('a localização do colportor em dia ao abrir o site', () => {
  it('colportor com a localização velha e a permissão dada: regista a nova, sem mostrar nada', async () => {
    loadMyDeliveries.mockResolvedValue(velha);
    await mount('/livros');
    expect(setMyLocation).toHaveBeenCalledWith(-8.91, 13.31);
    expect(host.textContent).toBe('');
  });

  it('uma vez de 6 em 6 horas: a visita seguinte não volta a ler o GPS', async () => {
    loadMyDeliveries.mockResolvedValue(velha);
    await mount('/');
    act(() => root.unmount());
    await mount('/livros');
    expect(loadMyDeliveries).toHaveBeenCalledTimes(1);
    expect(melhorLeitura).toHaveBeenCalledTimes(1);
  });

  it('sem a permissão, não a pede nem lê o GPS', async () => {
    loadMyDeliveries.mockResolvedValue(velha);
    localizacaoAutorizada.mockResolvedValue(false);
    await mount('/');
    expect(melhorLeitura).not.toHaveBeenCalled();
    expect(setMyLocation).not.toHaveBeenCalled();
  });

  it('em dia, em pausa ou sem entregas: não faz nada', async () => {
    loadMyDeliveries.mockResolvedValue({ ...velha, location_updated_at: new Date().toISOString() });
    await mount('/');
    expect(melhorLeitura).not.toHaveBeenCalled();
    act(() => root.unmount());
    localStorage.clear();
    loadMyDeliveries.mockResolvedValue({ ...velha, paused_until: new Date(Date.now() + 3600_000).toISOString() });
    await mount('/');
    expect(melhorLeitura).not.toHaveBeenCalled();
  });

  it('quem não é colportor, e a área do colportor (que já o faz), ficam de fora', async () => {
    ficha = null;
    await mount('/');
    expect(loadMyDeliveries).not.toHaveBeenCalled();
    act(() => root.unmount());
    localStorage.clear();
    ficha = { id: 'c1', status: 'activo' };
    await mount('/colportor');
    expect(loadMyDeliveries).not.toHaveBeenCalled();
  });
});
