import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mensagemSemToken, useTurnstileToken } from './TurnstileWidget';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let host;
let human;
function Sonda() {
  human = useTurnstileToken();
  return null;
}
beforeEach(async () => {
  vi.useFakeTimers();
  host = document.createElement('div');
  root = createRoot(host);
  await act(async () => root.render(<Sonda />));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('o token do Cloudflare nos formulários', () => {
  it('quem carrega em enviar antes do token espera por ele, e segue quando chega', async () => {
    const espera = human.aguardar();
    act(() => human.setToken('tok-1'));
    await expect(espera).resolves.toBe('tok-1');
    // com o token já cá, não espera
    await expect(human.aguardar()).resolves.toBe('tok-1');
  });

  it('sem token ao fim do tempo: vazio, com o código da falha', async () => {
    act(() => human.setErro(110200));
    const espera = human.aguardar(5000);
    act(() => vi.advanceTimersByTime(5000));
    await expect(espera).resolves.toBe('');
    expect(human.ultimoErro()).toBe('110200');
    expect(mensagemSemToken(human.ultimoErro())).toMatch(/^Não conseguimos confirmar que não é um robô \(código 110200\)\./);
  });

  it('depois de cada envio o token deixa de servir (reset), e um token novo limpa o erro', async () => {
    act(() => human.setToken('tok-1'));
    act(() => human.reset());
    expect(human.token).toBe('');
    const espera = human.aguardar(5000);
    act(() => human.setErro('300030'));
    act(() => human.setToken('tok-2'));
    await expect(espera).resolves.toBe('tok-2');
    expect(human.ultimoErro()).toBe('');
  });

  it('a mensagem sem código', () => {
    expect(mensagemSemToken()).toMatch(/^Não conseguimos confirmar que não é um robô\. Se apareceu uma caixa/);
  });
});
