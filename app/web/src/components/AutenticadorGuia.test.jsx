// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { GOOGLE_AUTHENTICATOR, PassosAutenticador, chaveEmGrupos, otpauthValido } from './AutenticadorGuia';
import { textoDosDoisPassos } from './MfaSettings';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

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

describe('o guia do Google Authenticator', () => {
  it('só um endereço otpauth://totp abre a aplicação', () => {
    expect(otpauthValido('otpauth://totp/Livraria:eu%40x.ao?secret=ABC&issuer=Livraria')).toBe(true);
    expect(otpauthValido('javascript:alert(1)')).toBe(false);
    expect(otpauthValido('otpauth://hotp/x?secret=ABC')).toBe(false);
    expect(otpauthValido('')).toBe(false);
  });

  it('mostra os três passos, o QR, a chave e as ligações para o iPhone e o Android', async () => {
    await mount(
      <PassosAutenticador uri="" qrCode="data:image/svg+xml;utf-8,<svg/>" secret="JBSWY3DPEHPK3PXP">
        <input id="campo-do-codigo" />
      </PassosAutenticador>,
    );
    expect(el.querySelectorAll('ol > li')).toHaveLength(3);
    expect(el.querySelector('img[alt*="QR"]')).not.toBeNull();
    expect(el.querySelector('[data-chave]').textContent).toBe('JBSW Y3DP EHPK 3PXP');
    // o campo do código vem no terceiro passo
    expect(el.querySelectorAll('ol > li')[2].querySelector('#campo-do-codigo')).not.toBeNull();
    const ligacoes = [...el.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(ligacoes).toEqual([GOOGLE_AUTHENTICATOR.ios, GOOGLE_AUTHENTICATOR.android]);
    expect(el.textContent).not.toMatch(/Abrir na aplicação/);
  });

  it('com o otpauth da activação, o botão abre a aplicação já com a conta', async () => {
    const uri = 'otpauth://totp/Livraria:eu%40x.ao?secret=ABC&issuer=Livraria';
    await mount(<PassosAutenticador uri={uri} />);
    const abrir = [...el.querySelectorAll('a')].find((a) => /Abrir na aplicação/.test(a.textContent));
    expect(abrir?.getAttribute('href')).toBe(uri);
  });

  it('a chave em grupos de 4, sem espaços a mais', () => {
    expect(chaveEmGrupos('JBSWY3DPEHPK3PXP')).toBe('JBSW Y3DP EHPK 3PXP');
    expect(chaveEmGrupos(' ABC DEFG ')).toBe('ABCD EFG');
    expect(chaveEmGrupos('')).toBe('');
  });

  it('o texto conforme a regra do painel (opcional para todos desde 27/11 e 30/11)', () => {
    expect(textoDosDoisPassos(true, true)).toMatch(/^Obrigatória para a sua conta/);
    expect(textoDosDoisPassos(true, false)).toMatch(/^Opcional, mas recomendada/);
    expect(textoDosDoisPassos(false, true)).toMatch(/^Opcional:/);
  });
});
