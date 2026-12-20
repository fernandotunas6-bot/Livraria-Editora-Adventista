// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { authErrorMessage } from '@/lib/authErrors';

// As mensagens são as do Supabase Auth (GoTrue) e do supabase-js, tal como chegam ao site.
describe('authErrorMessage', () => {
  it('entrar e criar conta, como antes', () => {
    expect(authErrorMessage({ message: 'Invalid login credentials', status: 400 }).message).toBe('Email ou palavra-passe incorrectos.');
    expect(authErrorMessage({ message: 'Email not confirmed' }).message).toMatch(/^Confirme o seu email/);
    expect(authErrorMessage({ message: 'User already registered' }).message).toBe('Já existe uma conta com este email.');
    expect(authErrorMessage({ message: 'captcha protection: request disallowed (timeout-or-duplicate)' }).message).toMatch(/robô/);
    expect(authErrorMessage({ message: 'Failed to fetch' })).toEqual({ message: 'Servidor indisponível. Verifique a ligação à internet.', status: 0 });
  });

  it('a palavra-passe nova igual à anterior já não passa por «link inválido»', () => {
    const r = authErrorMessage({ code: 'same_password', message: 'New password should be different from the old password.', status: 422 });
    expect(r).toEqual({ message: 'A palavra-passe nova tem de ser diferente da anterior.', status: 422 });
    expect(authErrorMessage({ message: 'New password should be different from the old password.' }).message).toMatch(/diferente da anterior/);
  });

  it('o mínimo de caracteres é o que o Auth disser', () => {
    expect(authErrorMessage({ code: 'weak_password', message: 'Password should be at least 6 characters.' }).message)
      .toBe('A palavra-passe deve ter pelo menos 6 caracteres.');
    expect(authErrorMessage({ message: 'Password should be at least 10 characters' }).message)
      .toBe('A palavra-passe deve ter pelo menos 10 caracteres.');
  });

  it('palavras-passe fracas ou sem a mistura pedida', () => {
    expect(authErrorMessage({ code: 'weak_password', message: 'Password is known to be weak and easy to guess, please choose a different one.' }).message)
      .toMatch(/fácil de adivinhar/);
    expect(authErrorMessage({ code: 'weak_password', message: 'Password should contain at least one character of each: abcdefghijklmnopqrstuvwxyz, ABCDEFGHIJKLMNOPQRSTUVWXYZ, 0123456789' }).message)
      .toMatch(/maiúsculas e minúsculas/);
  });

  it('a sessão do link de recuperação desapareceu: só um link novo resolve', () => {
    const semSessao = authErrorMessage({ name: 'AuthSessionMissingError', message: 'Auth session missing!', status: 400 });
    expect(semSessao.linkGone).toBe(true);
    expect(semSessao.message).toMatch(/Peça um novo/);
    expect(authErrorMessage({ code: 'session_not_found', message: 'Session from session_id claim in JWT does not exist' }).linkGone).toBe(true);
    // os outros erros não pedem link novo
    expect(authErrorMessage({ code: 'same_password', message: 'x' }).linkGone).toBeUndefined();
  });

  it('com os dois passos activos, pede o código antes de mudar a palavra-passe', () => {
    expect(authErrorMessage({ code: 'insufficient_aal', message: 'AAL2 session is required to update email or password when MFA is enabled.' }).message)
      .toMatch(/código da aplicação autenticadora/);
  });

  it('os limites de envio dizem quanto esperar', () => {
    expect(authErrorMessage({ code: 'over_email_send_rate_limit', message: 'For security purposes, you can only request this after 42 seconds.' }).message)
      .toBe('Por segurança, espere 42 segundos antes de pedir outro email.');
    expect(authErrorMessage({ message: 'email rate limit exceeded' }).status).toBe(429);
  });

  it('o resto passa tal como vem, ou uma frase geral', () => {
    expect(authErrorMessage({ message: 'Algo novo', status: 500 })).toEqual({ message: 'Algo novo', status: 500 });
    expect(authErrorMessage(null)).toEqual({ message: 'Não foi possível autenticar.', status: 400 });
  });
});
