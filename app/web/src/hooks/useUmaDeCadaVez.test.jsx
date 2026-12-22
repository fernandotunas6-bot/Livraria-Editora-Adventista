// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useUmaDeCadaVez } from './useUmaDeCadaVez';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

it('o segundo toque não grava outra vez, e depois da primeira (mesmo falhada) já se pode', async () => {
  let umaDeCadaVez;
  function Prova() { umaDeCadaVez = useUmaDeCadaVez(); return null; }
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Prova />));
  let largar;
  const registar = vi.fn(() => new Promise((r) => { largar = r; }));
  const primeiro = umaDeCadaVez(registar);
  await expect(umaDeCadaVez(registar)).rejects.toThrow('Ainda se está a gravar');
  largar('ok');
  expect(await primeiro).toBe('ok');
  expect(registar).toHaveBeenCalledTimes(1);
  await expect(umaDeCadaVez(async () => { throw new Error('Sem rede.'); })).rejects.toThrow('Sem rede.');
  expect(await umaDeCadaVez(async () => 'outra')).toBe('outra');
  act(() => root.unmount());
});
