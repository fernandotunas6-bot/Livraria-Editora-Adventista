// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it, vi } from 'vitest';

// o siteAreas puxa o @capacitor (só para a ligação ao perfil): aqui basta a função
vi.mock('@/lib/siteAreas', () => ({ accountHref: (vista) => `/profile?tab=${vista}` }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, logout() {} }) }));
vi.mock('@/lib/supabaseClient', () => ({ supabase: { rpc: vi.fn(), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } } }));

const { resumoDosDoisPassos } = await import('./PoliticaDoisPassos');

describe('a regra dos dois passos numa frase', () => {
  it('opcional para todos é o normal (o dono, 27/11 e 30/11)', () => {
    expect(resumoDosDoisPassos({ equipa: false, admin: false })).toMatch(/^Opcional para todos/);
  });

  it('obrigatória para a equipa, com o prazo', () => {
    const t = resumoDosDoisPassos({ equipa: true, admin: true, prazoEquipa: 'segunda-feira, 7 de dezembro' });
    expect(t).toMatch(/^Obrigatória para a equipa/);
    expect(t).toContain('até segunda-feira, 7 de dezembro');
  });

  it('só para os administradores: os gestores continuam a escolher', () => {
    const t = resumoDosDoisPassos({ equipa: false, admin: true });
    expect(t).toMatch(/^Obrigatória para os administradores\./);
    expect(t).toContain('Os gestores e os clientes escolhem');
  });
});
