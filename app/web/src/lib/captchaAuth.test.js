// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const turnstile = { render: vi.fn(), remove: vi.fn() };
const loadTurnstile = vi.fn(async () => turnstile);
vi.mock('@/lib/supabaseClient', () => ({ APP_API_URL: 'https://api.teste/app' }));
vi.mock('@/components/TurnstileWidget', () => ({ loadTurnstile: () => loadTurnstile() }));

const { chavePublicaTurnstile, erroDeCaptcha, esquecerChaveTurnstile, opcoesComCaptcha, tokenHumano } = await import('./captchaAuth');

const settings = (corpo) => vi.fn(async () => ({ ok: true, json: async () => corpo }));

beforeEach(() => {
  esquecerChaveTurnstile();
  turnstile.render.mockReset();
  turnstile.remove.mockReset();
  loadTurnstile.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe('tokenHumano', () => {
  it('sem a chave pública (Turnstile desligado na loja) não carrega nada e o pedido segue sem token', async () => {
    vi.stubGlobal('fetch', settings({}));
    expect(await tokenHumano('entrar')).toBe('');
    expect(await opcoesComCaptcha('recuperar', { redirectTo: '/r' })).toEqual({ redirectTo: '/r' });
    expect(loadTurnstile).not.toHaveBeenCalled();
    expect(turnstile.render).not.toHaveBeenCalled();
  });

  it('com a chave, pede um token ao widget e junta-o às opções do Auth; a caixa sai do ecrã no fim', async () => {
    vi.stubGlobal('fetch', settings({ turnstile_site_key: '0xCHAVE' }));
    turnstile.render.mockImplementation((_el, o) => {
      setTimeout(() => o.callback('tok-1'), 0);
      return 'w1';
    });
    const opcoes = await opcoesComCaptcha('registo', { emailRedirectTo: '/login' });
    expect(opcoes).toEqual({ emailRedirectTo: '/login', captchaToken: 'tok-1' });
    const [, o] = turnstile.render.mock.calls[0];
    expect(o).toMatchObject({ sitekey: '0xCHAVE', action: 'registo', appearance: 'interaction-only' });
    expect(turnstile.remove).toHaveBeenCalledWith('w1');
    expect(document.querySelector('[data-captcha-entrada]')).toBeNull();
  });

  it('quando o Cloudflare pede um clique, mostra o texto; um erro do widget dá token vazio', async () => {
    vi.stubGlobal('fetch', settings({ turnstile_site_key: '0xCHAVE' }));
    let visto = '';
    turnstile.render.mockImplementation((_el, o) => {
      o['before-interactive-callback']();
      visto = document.querySelector('[data-captcha-entrada] p')?.style.display;
      setTimeout(() => o['error-callback'](), 0);
      return 'w2';
    });
    expect(await tokenHumano('entrar')).toBe('');
    expect(visto).toBe('block');
    expect(document.querySelector('[data-captcha-entrada]')).toBeNull();
  });

  it('a chave pública fica guardada uns minutos (um pedido ao /settings por várias entradas)', async () => {
    const f = settings({ turnstile_site_key: '0xCHAVE' });
    vi.stubGlobal('fetch', f);
    expect(await chavePublicaTurnstile()).toBe('0xCHAVE');
    expect(await chavePublicaTurnstile()).toBe('0xCHAVE');
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('sem rede, o /settings falha e o pedido segue sem token (o Auth decide)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    expect(await tokenHumano()).toBe('');
  });
});

describe('erroDeCaptcha', () => {
  it('reconhece a recusa do captcha do Supabase Auth', () => {
    expect(erroDeCaptcha({ code: 'captcha_failed', message: 'captcha protection: request disallowed (no-captcha-response)' })).toBe(true);
    expect(erroDeCaptcha({ message: 'Invalid login credentials' })).toBe(false);
    expect(erroDeCaptcha(null)).toBe(false);
  });
});
