// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const toast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
const status = vi.fn();
vi.mock('@/lib/messaging', () => ({
  fetchMessagingStatus: () => status(),
  emailDaLojaPronto: (s) => !!(s?.email?.enabled && s.email.ready),
  isWhatsAppApiActive: (s) => !!(s?.whatsapp?.enabled && s.whatsapp.configured),
}));
const enviar = vi.fn();
vi.mock('@/lib/reciboPdf', async (original) => ({ ...(await original()), enviarReciboDaEncomenda: (...a) => enviar(...a) }));
// o menu sempre aberto: aqui interessa o que cada escolha faz
vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children, onOpenChange }) => <div><button type="button" data-abrir onClick={() => onOpenChange(true)} />{children}</div>,
  DropdownMenuTrigger: ({ children }) => children,
  DropdownMenuContent: ({ children }) => <div>{children}</div>,
  DropdownMenuItem: ({ children, onSelect }) => <button type="button" role="menuitem" onClick={onSelect}>{children}</button>,
}));

const { default: MenuDoRecibo } = await import('./MenuDoRecibo');
const order = { id: 'o1', order_number: 'ENC-7', customer_name: 'Ana', customer_email: 'ana@x.ao', phone: '923456789', payment_status: 'paid', total: 100, items: [{ title: 'Livro', quantity: 1, price: 100 }] };

describe('o menu do recibo', () => {
  let root;
  let host;
  beforeEach(() => {
    toast.mockReset();
    enviar.mockReset().mockResolvedValue('loja');
    status.mockReset().mockResolvedValue({ email: { enabled: true, ready: true }, whatsapp: { enabled: true, configured: false } });
  });
  afterEach(() => { act(() => root?.unmount()); host?.remove(); });
  const mount = async (props) => {
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    await act(async () => root.render(<MenuDoRecibo order={order} settings={{}} {...props} />));
  };
  const carregar = async (texto) => {
    const b = [...host.querySelectorAll('button')].find((x) => x.textContent.includes(texto));
    await act(async () => { b.click(); await new Promise((r) => { setTimeout(r, 20); }); });
  };

  it('à equipa diz para quem segue; por pagar chama-se nota de encomenda', async () => {
    await mount({ equipa: true });
    expect(host.textContent).toContain('923456789');
    expect(host.textContent).toContain('ana@x.ao');
    expect(host.querySelector('[data-recibo]').textContent).toBe('Recibo');
    act(() => root.unmount());
    await mount({ order: { ...order, payment_status: 'pending' } });
    expect(host.querySelector('[data-recibo]').textContent).toBe('Nota de encomenda');
  });

  it('prepara o documento ao abrir, com a assinatura, e usa o canal que a loja tem', async () => {
    const completar = vi.fn(async (o) => ({ ...o, checkout_signature_data: '' }));
    await mount({ completar });
    await act(async () => { host.querySelector('[data-abrir]').click(); });
    expect(completar).toHaveBeenCalledTimes(1);
    await carregar('Enviar por email');
    expect(completar).toHaveBeenCalledTimes(1);
    expect(enviar.mock.calls[0][1]).toMatchObject({ por: 'email', pelaLoja: true });
    expect((await enviar.mock.calls[0][1].ficheiro).nome).toBe('Recibo ENC-7.pdf');
    expect(toast.mock.calls[0][0].title).toBe('Recibo enviado em PDF');
    await carregar('Enviar por WhatsApp');
    expect(enviar.mock.calls[1][1]).toMatchObject({ por: 'whatsapp', pelaLoja: false });
  });

  it('um erro diz-se, em vez de ficar calado', async () => {
    enviar.mockRejectedValue(new Error('x'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await mount();
    await carregar('Enviar por WhatsApp');
    expect(toast.mock.calls[0][0].variant).toBe('destructive');
  });
});
