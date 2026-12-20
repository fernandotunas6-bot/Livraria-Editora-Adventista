// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A fotografia do colportor: carregar, trocar e retirar, com o Storage simulado.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const uploadColporteurPhoto = vi.fn(async (id) => `https://abc.supabase.co/storage/v1/object/public/media/colporteurs/${id}/foto-nova.jpg`);
const removeColporteurPhotoFile = vi.fn(async () => {});
vi.mock('@/lib/colporteurApi', () => ({ uploadColporteurPhoto, removeColporteurPhotoFile }));

const { default: FotografiaColportor, iniciais } = await import('./FotografiaColportor');

const ID = '11111111-2222-3333-4444-555555555555';
const ANTIGA = `https://abc.supabase.co/storage/v1/object/public/media/colporteurs/${ID}/foto-antiga.jpg`;

let host;
let root;
beforeEach(() => {
  uploadColporteurPhoto.mockClear();
  removeColporteurPhotoFile.mockClear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const render = (props) => act(async () => root.render(<FotografiaColportor colporteurId={ID} nome="Ana Colportora" photo="" onGravar={async () => {}} {...props} />));
const botao = (texto) => [...host.querySelectorAll('button')].find((b) => b.textContent.includes(texto));
const escolher = (ficheiro) => act(async () => {
  const entrada = host.querySelector('[data-entrada-fotografia]');
  Object.defineProperty(entrada, 'files', { value: [ficheiro], configurable: true });
  entrada.dispatchEvent(new Event('change', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 0));
});

describe('FotografiaColportor', () => {
  it('sem fotografia, as iniciais e «Carregar fotografia»', async () => {
    await render();
    expect(host.textContent).toContain('AC');
    expect(botao('Carregar fotografia')).toBeTruthy();
    expect(botao('Retirar')).toBeUndefined();
    expect(iniciais('Bento')).toBe('B');
    expect(iniciais('')).toBe('?');
  });

  it('carregar grava o endereço novo e apaga a antiga do Storage', async () => {
    const onGravar = vi.fn(async () => {});
    await render({ photo: ANTIGA, onGravar });
    expect(host.querySelector('img').getAttribute('src')).toBe(ANTIGA);
    await escolher(new File(['x'], 'eu.jpg', { type: 'image/jpeg' }));
    expect(uploadColporteurPhoto).toHaveBeenCalledWith(ID, expect.any(File));
    expect(onGravar).toHaveBeenCalledWith(`https://abc.supabase.co/storage/v1/object/public/media/colporteurs/${ID}/foto-nova.jpg`);
    expect(removeColporteurPhotoFile).toHaveBeenCalledWith(ANTIGA);
  });

  it('um ficheiro que não é imagem nem chega a carregar', async () => {
    await render();
    await escolher(new File(['x'], 'doc.pdf', { type: 'application/pdf' }));
    expect(uploadColporteurPhoto).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]').textContent).toMatch(/JPG, PNG ou HEIC/);
  });

  it('se gravar falhar, diz porquê e não apaga a antiga', async () => {
    await render({ photo: ANTIGA, onGravar: async () => { throw new Error('Sem permissão para carregar esta fotografia.'); } });
    await escolher(new File(['x'], 'eu.jpg', { type: 'image/jpeg' }));
    expect(host.querySelector('[role="alert"]').textContent).toBe('Sem permissão para carregar esta fotografia.');
    expect(removeColporteurPhotoFile).not.toHaveBeenCalled();
  });

  it('retirar pede confirmação, grava vazio e apaga o ficheiro', async () => {
    const onGravar = vi.fn(async () => {});
    await render({ photo: ANTIGA, onGravar });
    await act(async () => botao('Retirar').click());
    expect(onGravar).not.toHaveBeenCalled();
    await act(async () => botao('Sim, retirar').click());
    expect(onGravar).toHaveBeenCalledWith('');
    expect(removeColporteurPhotoFile).toHaveBeenCalledWith(ANTIGA);
  });
});
