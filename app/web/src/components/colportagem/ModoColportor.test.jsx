// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

// O modo colportor da app: o cabeçalho da app e o desvio das páginas da loja para a área do colportor.

const estado = vi.hoisted(() => ({ ficha: undefined, role: 'customer' }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'conta-1', name: 'Ana Colportora', email: 'ana@exemplo.ao', role: estado.role }, logout: vi.fn() }) }));
vi.mock('@/hooks/useColporteurMe', () => ({ useColporteurMe: () => estado.ficha }));
vi.mock('@/components/NotificationBell.jsx', () => ({ default: () => <button type="button" data-sino>sino</button> }));
vi.mock('@/components/UserAvatar', () => ({ default: () => <span data-avatar /> }));

const { default: CabecalhoDaApp } = await import('./CabecalhoDaApp');
const { default: GuardaDoModoColportor } = await import('./GuardaDoModoColportor');
const { useModoColportor } = await import('@/hooks/useModoColportor');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let host;
async function render(el) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(el); });
}
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  localStorage.clear();
  estado.ficha = undefined;
  estado.role = 'customer';
});

function Onde() {
  const { pathname } = useLocation();
  return <p data-onde>{pathname}</p>;
}

function Modo({ nativa }) {
  const sim = useModoColportor({ nativa });
  return <p data-modo>{String(sim)}</p>;
}

describe('o cabeçalho da app', () => {
  it('mostra a área, os avisos e a conta, sem a loja', async () => {
    await render(<MemoryRouter><CabecalhoDaApp titulo="Entregas" subtitulo="Ana · CPT-0001" /></MemoryRouter>);
    const cab = host.querySelector('[data-cabecalho-da-app]');
    expect(cab.textContent).toContain('Entregas');
    expect(cab.textContent).toContain('Ana · CPT-0001');
    expect(cab.querySelector('[data-sino]')).toBeTruthy();
    expect(cab.querySelector('a[href="/colportor"]')).toBeTruthy();
    expect(cab.querySelector('[aria-label="A minha conta"]')).toBeTruthy();
    expect(cab.textContent).not.toMatch(/carrinho|pesquisar/i);
  });

  it('na conta, a seta volta à área do colportor', async () => {
    await render(<MemoryRouter><CabecalhoDaApp titulo="Avisos" voltar="/colportor" /></MemoryRouter>);
    expect(host.querySelector('a[aria-label="Voltar"]').getAttribute('href')).toBe('/colportor');
  });
});

describe('a guarda do modo colportor', () => {
  const abrir = (caminho, activo) => render(
    <MemoryRouter initialEntries={[caminho]}>
      <GuardaDoModoColportor activo={activo} />
      <Routes><Route path="*" element={<Onde />} /></Routes>
    </MemoryRouter>,
  );

  it('a loja leva ao Início da área', async () => {
    await abrir('/shop', true);
    expect(host.querySelector('[data-onde]').textContent).toBe('/colportor');
  });

  it('a área, a conta e entrar ficam', async () => {
    for (const c of ['/colportor', '/profile', '/login']) {
      await abrir(c, true);
      expect(host.querySelector('[data-onde]').textContent).toBe(c);
      act(() => root.unmount());
      host.remove();
    }
    root = null;
  });

  it('fora do modo colportor não mexe', async () => {
    await abrir('/shop', false);
    expect(host.querySelector('[data-onde]').textContent).toBe('/shop');
  });
});

describe('useModoColportor', () => {
  it('na app, o colportor activo fica no modo e o aparelho lembra-se', async () => {
    estado.ficha = { status: 'activo' };
    await render(<Modo nativa />);
    expect(host.querySelector('[data-modo]').textContent).toBe('true');
    expect(localStorage.getItem('livraria_app_modo_colportor')).toBe('conta-1');
  });

  it('sem rede, vale o que o aparelho lembra', async () => {
    localStorage.setItem('livraria_app_modo_colportor', 'conta-1');
    estado.ficha = null;
    await render(<Modo nativa />);
    expect(host.querySelector('[data-modo]').textContent).toBe('true');
  });

  it('no navegador e para a equipa, nunca', async () => {
    estado.ficha = { status: 'activo' };
    await render(<Modo nativa={false} />);
    expect(host.querySelector('[data-modo]').textContent).toBe('false');
    act(() => root.unmount());
    host.remove();
    estado.role = 'admin';
    await render(<Modo nativa />);
    expect(host.querySelector('[data-modo]').textContent).toBe('false');
  });
});
