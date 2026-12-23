// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const reportarErro = vi.fn();
vi.mock('@/lib/telemetry', () => ({ reportarErro: (...a) => reportarErro(...a) }));
const { default: SeccaoSegura } = await import('./SeccaoSegura');

let partida = true;
let navegar;
function Relatorio() {
  if (partida) throw new TypeError('sem dados');
  return <p>Relatório pronto</p>;
}
function Pagina() {
  navegar = useNavigate();
  return <><nav>Menu do painel</nav><SeccaoSegura><Relatorio /></SeccaoSegura></>;
}

describe('uma secção que falha', () => {
  let root;
  let host;
  beforeEach(async () => {
    partida = true;
    reportarErro.mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root.render(<MemoryRouter initialEntries={['/admin?tab=financas']}><Pagina /></MemoryRouter>));
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });

  it('não leva o menu consigo, e a falha fica contada', () => {
    expect(host.textContent).toContain('Menu do painel');
    expect(host.textContent).toContain('Esta secção não abriu');
    expect(reportarErro.mock.calls[0][0].message).toBe('sem dados');
  });

  it('«Tentar outra vez» volta a abri-la', async () => {
    partida = false;
    await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Tentar outra vez')).click());
    expect(host.textContent).toContain('Relatório pronto');
  });

  it('mudar de secção tenta sozinho', async () => {
    partida = false;
    await act(async () => navegar('/admin?tab=orders'));
    expect(host.textContent).toContain('Relatório pronto');
  });
});
