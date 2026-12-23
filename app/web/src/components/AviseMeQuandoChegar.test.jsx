// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const auth = { isAuthed: false, user: null };
const openAuth = vi.fn();
const toast = vi.fn();
const lib = { avisosPendentes: vi.fn(), pedirAviso: vi.fn(), cancelarAviso: vi.fn() };
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));
vi.mock('@/hooks/useAuthDialog', () => ({ useAuthDialog: () => ({ openAuth }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/lib/avisoDeReposicao', () => ({
  avisosPendentes: (...a) => lib.avisosPendentes(...a),
  pedirAviso: (...a) => lib.pedirAviso(...a),
  cancelarAviso: (...a) => lib.cancelarAviso(...a),
}));

const { default: AviseMeQuandoChegar, BotaoDoAviso, podePedirAviso } = await import('./AviseMeQuandoChegar');
const { esquecerAvisos } = await import('@/hooks/useAvisoDeReposicao');
const { textoAEspera } = await vi.importActual('@/lib/avisoDeReposicao');

let host;
let root;
const montar = async () => {
  await act(async () => root.render(<AviseMeQuandoChegar bookId="gc" title="O Grande Conflito" />));
  await act(async () => {});
};
const botao = (texto) => [...host.querySelectorAll('button')].find((b) => b.textContent.includes(texto));

beforeEach(() => {
  Object.assign(auth, { isAuthed: false, user: null });
  [openAuth, toast, lib.avisosPendentes, lib.pedirAviso, lib.cancelarAviso].forEach((f) => f.mockReset());
  esquecerAvisos();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe('Avise-me quando chegar', () => {
  it('sem conta, abre a entrada com o motivo do aviso', async () => {
    await montar();
    const b = botao('Avise-me quando chegar');
    expect(b).toBeTruthy();
    await act(async () => b.click());
    expect(openAuth).toHaveBeenCalledWith({ mode: 'login', reason: 'aviso' });
    expect(lib.pedirAviso).not.toHaveBeenCalled();
  });

  it('com conta, pede o aviso e diz onde vai chegar', async () => {
    Object.assign(auth, { isAuthed: true, user: { id: 'u1' } });
    lib.avisosPendentes.mockResolvedValue(['outro']);
    lib.pedirAviso.mockResolvedValue('pedido');
    await montar();
    await act(async () => botao('Avise-me quando chegar').click());
    expect(lib.pedirAviso).toHaveBeenCalledWith('gc');
    expect(host.textContent).toContain('Vamos avisá-lo na sua conta quando chegar.');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Vamos avisá-lo' }));
  });

  it('já inscrito, mostra-o e deixa cancelar', async () => {
    Object.assign(auth, { isAuthed: true, user: { id: 'u1' } });
    lib.avisosPendentes.mockResolvedValue(['gc']);
    lib.cancelarAviso.mockResolvedValue();
    await montar();
    expect(host.textContent).toContain('Vamos avisá-lo na sua conta');
    await act(async () => botao('Cancelar o aviso').click());
    expect(lib.cancelarAviso).toHaveBeenCalledWith('gc');
    expect(botao('Avise-me quando chegar')).toBeTruthy();
  });

  it('se entretanto chegou, diz para actualizar a página', async () => {
    Object.assign(auth, { isAuthed: true, user: { id: 'u1' } });
    lib.avisosPendentes.mockResolvedValue(['outro']);
    lib.pedirAviso.mockResolvedValue('disponivel');
    await montar();
    await act(async () => botao('Avise-me quando chegar').click());
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Já está à venda' }));
    expect(host.textContent).not.toContain('Vamos avisá-lo na sua conta');
  });

  it('sem a migração aplicada, não aparece', async () => {
    Object.assign(auth, { isAuthed: true, user: { id: 'u1' } });
    lib.avisosPendentes.mockResolvedValue(null);
    await montar();
    expect(host.textContent).toBe('');
  });

  it('a ficha e o cartão dizem o mesmo, com uma só leitura', async () => {
    Object.assign(auth, { isAuthed: true, user: { id: 'u1' } });
    lib.avisosPendentes.mockResolvedValue([]);
    lib.pedirAviso.mockResolvedValue('pedido');
    await act(async () => root.render(<><AviseMeQuandoChegar bookId="gc" title="O Grande Conflito" /><BotaoDoAviso bookId="gc" title="O Grande Conflito" /></>));
    await act(async () => {});
    expect(lib.avisosPendentes).toHaveBeenCalledTimes(1);
    await act(async () => host.querySelector('[aria-label="Avise-me quando O Grande Conflito chegar"]').click());
    expect(host.textContent).toContain('Vamos avisá-lo na sua conta');
    expect(host.querySelector('[aria-label="Cancelar o aviso de O Grande Conflito"]').getAttribute('aria-pressed')).toBe('true');
  });

  it('só se pede aviso do que está esgotado em papel e não tem tamanhos por escolher', () => {
    const p = { purchasable: false, has_digital: false, digital_fora_da_app: false, variants: [{}] };
    expect(podePedirAviso(p)).toBe(true);
    expect(podePedirAviso({ ...p, purchasable: true })).toBe(false);
    expect(podePedirAviso({ ...p, variants: [{}, {}] })).toBe(false);
    expect(podePedirAviso(null)).toBe(false);
  });

  it('o texto das pessoas à espera, para a equipa', () => {
    expect(textoAEspera(1)).toBe('1 pessoa à espera');
    expect(textoAEspera(3)).toBe('3 pessoas à espera');
  });
});
