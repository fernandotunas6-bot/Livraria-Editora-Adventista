// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const send = vi.fn();
const toast = vi.fn();
const testEmailApi = vi.fn();
vi.mock('@/lib/dataClient', () => ({ default: { send: (...a) => send(...a) } }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/lib/messaging', () => ({ testEmailApi: (...a) => testEmailApi(...a) }));
const { default: LigarEmail } = await import('@/components/admin/LigarEmail');

const SEM_CHAVE = { chave: false, conta: null, registado: false, problema: '', dominio: 'livrariaadventista.ao', remetente: '', contacto: 'contacto@livrariaadventista.ao', ligado: false, fornecedor: 'smtp', correio: { receives: true, by: 'Cloudflare', warnings: [] } };
const COM_CHAVE = { ...SEM_CHAVE, chave: true, conta: { email: 'loja@x.ao', name: '', free: true, credits: 300 }, fornecedor: 'brevo', remetente: 'loja@livrariaadventista.ao' };
const REGISTOS = [
  { id: 'brevo_code', type: 'TXT', name: '@', value: 'brevo-code:abc', ok: true },
  { id: 'dkim_record', type: 'TXT', name: 'mail._domainkey', value: 'k=rsa;p=MIG', ok: false },
];

let raiz;
let el;
const gravar = vi.fn();
const escrever = (id, valor) => act(async () => {
  const campo = el.querySelector(`#${id}`);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(campo, valor);
  campo.dispatchEvent(new Event('input', { bubbles: true }));
});
const botao = (texto) => [...el.querySelectorAll('button')].find((b) => b.textContent.includes(texto));
const tocar = (texto) => act(async () => { botao(texto).click(); });
const mostrar = async (estado) => {
  send.mockResolvedValue(estado);
  el = document.createElement('div');
  document.body.appendChild(el);
  raiz = createRoot(el);
  await act(async () => { raiz.render(<LigarEmail gravar={gravar} />); });
};
const feitos = () => [...el.querySelectorAll('[data-passo][data-feito]')].map((p) => p.dataset.passo).join('');

beforeEach(() => { localStorage.clear(); [send, toast, testEmailApi, gravar].forEach((f) => f.mockReset()); gravar.mockResolvedValue(); });
afterEach(async () => { await act(async () => raiz.unmount()); el.remove(); });

describe('LigarEmail', () => {
  it('sem chave, só o primeiro passo está aberto; a chave do SMTP é recusada e a da API grava-se', async () => {
    await mostrar(SEM_CHAVE);
    expect(feitos()).toBe('');
    expect(el.querySelector('#ligar-email-de').value).toBe('loja@livrariaadventista.ao');
    expect(el.querySelector('#ligar-email-para')).toBeNull();
    await escrever('ligar-email-chave', 'xsmtpsib-123');
    await tocar('Guardar e verificar');
    expect(gravar).not.toHaveBeenCalled();
    expect(toast.mock.calls[0][0].description).toContain('xkeysib-');
    await escrever('ligar-email-chave', ' xkeysib-123 ');
    send.mockResolvedValue(COM_CHAVE);
    await tocar('Guardar e verificar');
    expect(gravar).toHaveBeenCalledWith({ email_provider: 'brevo', brevo_api_key: 'xkeysib-123', smtp_from_email: 'loja@livrariaadventista.ao', smtp_from_name: 'Livraria Adventista' });
    expect(feitos()).toBe('1');
    expect(el.textContent).toContain('300 emails por dia');
    expect(el.innerHTML).not.toContain('xkeysib-123');
  });

  it('o domínio: pede os registos, mostra o que falta para copiar e verifica', async () => {
    localStorage.setItem('livraria:brevo-bloqueio-desligado', '1');
    await mostrar(COM_CHAVE);
    expect(feitos()).toBe('12');
    send.mockResolvedValue({ ...COM_CHAVE, registado: true, autenticado: false, registos: REGISTOS });
    await tocar('Pedir os registos');
    expect(send).toHaveBeenLastCalledWith('/admin/email/brevo', { method: 'POST', body: { accao: 'dominio' } });
    expect(el.querySelector('[data-registo="dkim_record"]').textContent).toContain('k=rsa;p=MIG');
    expect(el.querySelector('[data-registo="brevo_code"]').textContent).toContain('Encontrado');
    await tocar('Já os criei');
    expect(toast.mock.calls.at(-1)[0].title).toBe('Ainda não estão todos');
    send.mockResolvedValue({ ...COM_CHAVE, registado: true, autenticado: true, registos: REGISTOS.map((r) => ({ ...r, ok: true })) });
    await tocar('Já os criei');
    expect(feitos()).toBe('123');
  });

  it('só se liga depois do teste; ligado, está tudo feito', async () => {
    localStorage.setItem('livraria:brevo-bloqueio-desligado', '1');
    await mostrar({ ...COM_CHAVE, registado: true, autenticado: true, registos: [] });
    expect(botao('Ligar')).toBeUndefined();
    testEmailApi.mockResolvedValue({ message: 'Enviado.' });
    await escrever('ligar-email-para', 'eu@gmail.com');
    await tocar('Enviar teste');
    expect(testEmailApi).toHaveBeenCalledWith('eu@gmail.com');
    await tocar('Ligar');
    expect(gravar).toHaveBeenCalledWith({ order_email_enabled: true });
    expect(feitos()).toBe('12345');
    expect(el.textContent).toContain('está a funcionar');
  });

  it('diz o que a Brevo recusou, e que ninguém recebe as respostas', async () => {
    await mostrar({ ...SEM_CHAVE, chave: true, problema: 'A Brevo não reconhece esta chave.', correio: { receives: false, by: '', warnings: ['Há dois registos SPF'] } });
    expect(el.querySelector('[role="alert"]').textContent).toContain('não reconhece');
    expect(el.querySelector('[data-correio]').textContent).toMatch(/Ninguém recebe as respostas.*Há dois registos SPF/s);
  });
});
