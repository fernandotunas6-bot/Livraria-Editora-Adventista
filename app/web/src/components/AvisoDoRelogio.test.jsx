// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

const sonner = vi.hoisted(() => {
  const toast = vi.fn();
  toast.warning = vi.fn();
  toast.success = vi.fn();
  toast.dismiss = vi.fn();
  return { toast };
});
vi.mock('sonner', () => sonner);
const versao = vi.hoisted(() => ({ fetchPublishedVersion: vi.fn(async () => null) }));
vi.mock('@/lib/appVersion', async (importOriginal) => ({ ...(await importOriginal()), ...versao }));

const { default: AvisoDoRelogio } = await import('./AvisoDoRelogio');
const { esquecerDesvio, registarDesvio } = await import('@/lib/relogio');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let host;
async function mount() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<AvisoDoRelogio />));
}
afterEach(() => { act(() => root?.unmount()); host?.remove(); esquecerDesvio(); vi.clearAllMocks(); });

describe('AvisoDoRelogio', () => {
  it('com a hora certa, nada', async () => {
    await mount();
    await act(async () => registarDesvio(30_000));
    expect(sonner.toast.warning).not.toHaveBeenCalled();
  });

  it('com a hora errada, avisa e deixa verificar de novo; acertada, o aviso sai', async () => {
    await mount();
    await act(async () => registarDesvio(-3 * 86_400_000));
    expect(sonner.toast.warning).toHaveBeenCalledTimes(1);
    const [titulo, opcoes] = sonner.toast.warning.mock.calls[0];
    expect(titulo).toBe('A hora deste aparelho está 3 dias atrasada.');
    expect(opcoes.duration).toBe(Infinity);
    opcoes.action.onClick();
    expect(versao.fetchPublishedVersion).toHaveBeenCalled();
    await act(async () => registarDesvio(1000));
    expect(sonner.toast.dismiss).toHaveBeenCalledWith('hora-do-aparelho');
    expect(sonner.toast.success).toHaveBeenCalledWith('A hora deste aparelho já está certa.');
  });

  it('uma medição feita antes de montar também avisa', async () => {
    registarDesvio(10 * 60_000);
    await mount();
    expect(sonner.toast.warning).toHaveBeenCalledTimes(1);
  });
});
