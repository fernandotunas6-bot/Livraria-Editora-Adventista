import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { AparelhosEmUso, AparelhosNaFicha, aparelhosDe, haQuanto } from './AparelhosEmUso';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const AGORA = Date.parse('2026-12-01T12:00:00Z');
const ha = (min) => new Date(AGORA - min * 60000).toISOString();

let root;
let el;
const mount = async (ui) => {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(ui));
};
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  el?.remove();
  root = null;
});

describe('os aparelhos de cada pessoa', () => {
  it('há quanto tempo', () => {
    expect(haQuanto(ha(1), AGORA)).toBe('agora');
    expect(haQuanto(ha(12), AGORA)).toBe('há 12 min');
    expect(haQuanto(ha(180), AGORA)).toBe('há 3 h');
    expect(haQuanto(ha(60 * 24), AGORA)).toBe('há 1 dia');
    expect(haQuanto(ha(60 * 24 * 5), AGORA)).toBe('há 5 dias');
    expect(haQuanto(null, AGORA)).toBe('');
  });

  it('a app e o KanGest, com «agora» até 15 minutos', () => {
    const v = aparelhosDe({ android: { visto: ha(5) }, kangest: { visto: ha(40), posto: 'Loja do Huambo' } }, AGORA);
    expect(v.app).toMatchObject({ plataforma: 'Android', agora: true });
    expect(v.kangest).toMatchObject({ posto: 'Loja do Huambo', agora: false, ha: 'há 40 min' });
    expect(v.os_dois).toBe(true);
    expect(v.os_dois_agora).toBe(false);
  });

  it('o iPhone mais recente ganha ao Android', () => {
    expect(aparelhosDe({ android: { visto: ha(300) }, ios: { visto: ha(10) } }, AGORA).app.plataforma).toBe('iPhone');
  });

  it('sem nada, ou só o navegador, não há sinal', () => {
    expect(aparelhosDe(undefined, AGORA)).toMatchObject({ app: null, kangest: null, web: null, os_dois: false });
    expect(aparelhosDe({ web: { visto: ha(1) } }, AGORA).os_dois).toBe(false);
  });

  it('na lista: sem a app nem o KanGest, nenhum ícone', async () => {
    await mount(<AparelhosEmUso aparelhos={{ web: { visto: ha(1) } }} agora={AGORA} />);
    expect(el.innerHTML).toBe('');
  });

  it('na lista: os dois ao mesmo tempo dão o sinal', async () => {
    await mount(<AparelhosEmUso aparelhos={{ android: { visto: ha(2) }, kangest: { visto: ha(3) } }} agora={AGORA} />);
    const sinal = el.querySelector('[data-os-dois]');
    expect(sinal?.getAttribute('data-os-dois')).toBe('agora');
    expect(el.textContent).toContain('ao mesmo tempo');
    expect(el.querySelectorAll('svg')).toHaveLength(2);
  });

  it('na ficha: uma linha por aparelho, com o navegador', async () => {
    await mount(<AparelhosNaFicha aparelhos={{ kangest: { visto: ha(90), posto: 'Loja do Huambo' }, web: { visto: ha(1) } }} agora={AGORA} />);
    expect(el.querySelectorAll('li')).toHaveLength(2);
    expect(el.textContent).toContain('KanGest no computador · Loja do Huambo');
    expect(el.textContent).toContain('há 1 h');
    expect(el.textContent).toContain('Navegador');
  });
});
