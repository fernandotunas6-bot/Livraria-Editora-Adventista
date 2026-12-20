// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// «Esqueceu?» e o link do email: /forgot-password e /reset-password, com o Auth simulado.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let currentUser = null;
const requestPasswordReset = vi.fn(async () => true);
const confirmPasswordReset = vi.fn(async () => true);
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: currentUser, requestPasswordReset, confirmPasswordReset }) }));
let google = true;
vi.mock('@/hooks/useSiteSettings', () => ({
  useSiteSettings: () => ({ settings: { google_oauth_enabled: google, site_name: 'Livraria Editora Adventista' } }),
}));
vi.mock('@/lib/supabaseClient', () => ({ IS_PASSWORD_RECOVERY_REDIRECT: false }));

const { default: ForgotPasswordPage } = await import('./ForgotPasswordPage');
const { default: ResetPasswordPage } = await import('./ResetPasswordPage');

let root;
let host;
async function mount(entry) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/profile" element={<p>A MINHA CONTA</p>} />
        <Route path="/admin" element={<p>O PAINEL</p>} />
      </Routes>
    </MemoryRouter>,
  ));
}
const $ = (sel) => host.querySelector(sel);
const byText = (text) => [...host.querySelectorAll('button, a, p, h1, li')].find((el) => el.textContent.includes(text));
async function type(el, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const click = (el) => act(async () => { el.click(); });
const submit = () => click($('button[type="submit"]'));

beforeEach(() => {
  currentUser = null;
  google = true;
  sessionStorage.clear();
  requestPasswordReset.mockReset().mockResolvedValue(true);
  confirmPasswordReset.mockReset().mockResolvedValue(true);
});
afterEach(() => {
  vi.useRealTimers();
  act(() => root?.unmount());
  host?.remove();
});

describe('/forgot-password', () => {
  it('traz o email escrito na entrada e diz o que fazer se o link não chegar', async () => {
    await mount({ pathname: '/forgot-password', state: { email: 'Maria@Exemplo.ao' } });
    expect($('h1').textContent).toBe('Recuperar a palavra-passe');
    expect($('input[name="email"]').value).toBe('Maria@Exemplo.ao');
    await submit();
    expect(requestPasswordReset).toHaveBeenCalledWith('Maria@Exemplo.ao');
    expect($('h1').textContent).toBe('Veja o seu email');
    expect($('[role="status"]').textContent).toContain('maria@exemplo.ao');
    expect(byText('pasta de spam')).toBeTruthy();
    expect(byText('Continuar com Google')).toBeTruthy();
    expect($('a[href="/contact"]')).toBeTruthy();
  });

  it('sem a Google ligada, não fala nela', async () => {
    google = false;
    await mount({ pathname: '/forgot-password', state: { email: 'maria@exemplo.ao' } });
    await submit();
    expect(byText('Continuar com Google')).toBeUndefined();
  });

  it('usa o email da última tentativa, se não vier nenhum da entrada', async () => {
    sessionStorage.setItem('livraria_login_email', 'joao@exemplo.ao');
    await mount('/forgot-password');
    expect($('input[name="email"]').value).toBe('joao@exemplo.ao');
  });

  it('um email mal escrito fica marcado e não se envia nada', async () => {
    await mount('/forgot-password');
    await type($('input[name="email"]'), 'maria@');
    await submit();
    expect(requestPasswordReset).not.toHaveBeenCalled();
    expect($('input[name="email"]').getAttribute('aria-invalid')).toBe('true');
    expect($('#recuperar-email-erro').textContent).toMatch(/email válido/);
  });

  it('o erro do Auth aparece na página, com a razão', async () => {
    requestPasswordReset.mockRejectedValue(new Error('Por segurança, espere 42 segundos antes de pedir outro email.'));
    await mount({ pathname: '/forgot-password', state: { email: 'maria@exemplo.ao' } });
    await submit();
    expect($('[role="alert"]').textContent).toBe('Por segurança, espere 42 segundos antes de pedir outro email.');
    expect($('h1').textContent).toBe('Recuperar a palavra-passe');
  });

  it('«escreva outro» volta ao formulário com o email para corrigir', async () => {
    await mount({ pathname: '/forgot-password', state: { email: 'maria@exemplo.ao' } });
    await submit();
    await click([...host.querySelectorAll('button')].find((b) => b.textContent === 'escreva outro'));
    expect($('input[name="email"]').value).toBe('maria@exemplo.ao');
    expect($('[role="alert"]')).toBeNull();
  });
});

describe('/reset-password', () => {
  it('sem link de recuperação, diz porquê e oferece um link novo', async () => {
    await mount('/reset-password');
    expect($('h1').textContent).toBe('Não foi possível abrir o link');
    expect($('a[href="/forgot-password"]').textContent).toBe('Pedir um link novo');
  });

  it('mostra a conta e marca os erros nos campos, sem chamar o Auth', async () => {
    currentUser = { id: 'u1', email: 'maria@exemplo.ao', role: 'member' };
    await mount('/reset-password?token=recovery');
    expect(host.textContent).toContain('Para a conta maria@exemplo.ao');
    // o gestor de palavras-passe guarda a nova na conta certa
    expect($('input[autocomplete="username"]').value).toBe('maria@exemplo.ao');
    await type($('#nova-senha'), 'curta');
    await type($('#nova-senha-confirmar'), 'outra');
    await submit();
    expect(confirmPasswordReset).not.toHaveBeenCalled();
    expect($('#nova-senha-erro').textContent).toBe('Use pelo menos 8 caracteres.');
    expect($('#nova-senha-confirmar-erro').textContent).toBe('As duas não são iguais.');
  });

  it('a palavra-passe igual à anterior diz isso mesmo, e o formulário fica', async () => {
    confirmPasswordReset.mockRejectedValue(new Error('A palavra-passe nova tem de ser diferente da anterior.'));
    await mount('/reset-password?token=recovery');
    await type($('#nova-senha'), 'livros-2026');
    await type($('#nova-senha-confirmar'), 'livros-2026');
    await submit();
    expect(confirmPasswordReset).toHaveBeenCalledWith('recovery', 'livros-2026');
    expect($('[role="alert"]').textContent).toBe('A palavra-passe nova tem de ser diferente da anterior.');
    expect($('#nova-senha')).toBeTruthy();
    expect($('a[href="/forgot-password"]')).toBeNull();
  });

  it('com o link gasto, só oferece um link novo', async () => {
    const gasto = Object.assign(new Error('Este link já não vale: expirou ou já foi usado. Peça um novo.'), { linkGone: true });
    confirmPasswordReset.mockRejectedValue(gasto);
    await mount('/reset-password?token=recovery');
    await type($('#nova-senha'), 'livros-2026');
    await type($('#nova-senha-confirmar'), 'livros-2026');
    await submit();
    expect($('[role="alert"]').textContent).toMatch(/já não vale/);
    expect($('#nova-senha')).toBeNull();
    expect($('a[href="/forgot-password"]').textContent).toBe('Pedir um link novo');
  });

  it('guardada, segue para a conta (e não para o ecrã de entrada)', async () => {
    vi.useFakeTimers();
    currentUser = { id: 'u1', email: 'maria@exemplo.ao', role: 'member' };
    await mount('/reset-password?token=recovery');
    await type($('#nova-senha'), 'livros-2026');
    await type($('#nova-senha-confirmar'), 'livros-2026');
    await submit();
    expect($('h1').textContent).toBe('Palavra-passe alterada');
    expect($('a[href="/profile"]').textContent).toBe('Ir para a minha conta');
    await act(async () => { vi.advanceTimersByTime(4000); });
    expect(host.textContent).toContain('A MINHA CONTA');
  });

  it('a equipa segue para o painel', async () => {
    currentUser = { id: 'u2', email: 'gestor@livraria.ao', role: 'admin' };
    await mount('/reset-password?token=recovery');
    await type($('#nova-senha'), 'livros-2026');
    await type($('#nova-senha-confirmar'), 'livros-2026');
    await submit();
    expect($('a[href="/admin"]').textContent).toBe('Ir para o painel');
  });
});
