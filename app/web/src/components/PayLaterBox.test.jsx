// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ enviarComprovativo: vi.fn(), reportPaymentReference: vi.fn() }));
vi.mock('@/api/PlatformApi', () => api);
import PayLaterBox from '@/components/PayLaterBox';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let raiz; let caixa;
const mostrar = (props) => act(async () => {
  raiz.render(<PayLaterBox orderNumber="ENC-1" email="ana@exemplo.ao" total={9000} methodName="Transferência Bancária" accountInfo="IBAN: AO06" {...props} />);
});
const botao = (texto) => [...caixa.querySelectorAll('button')].find((b) => b.textContent.includes(texto));
const escolher = (ficheiro) => act(async () => {
  const entrada = caixa.querySelector('input[type=file]');
  Object.defineProperty(entrada, 'files', { value: [ficheiro], configurable: true });
  entrada.dispatchEvent(new Event('change', { bubbles: true }));
});
const enviar = async () => {
  await act(async () => { caixa.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  await act(async () => { await new Promise((r) => { setTimeout(r, 30); }); });
};
const PDF = new File(['%PDF-1.4'], 'bai.pdf', { type: 'application/pdf' });

describe('como pagar por transferência', () => {
  beforeEach(() => {
    api.enviarComprovativo.mockReset().mockResolvedValue({ ok: true });
    api.reportPaymentReference.mockReset().mockResolvedValue({ ok: true });
    caixa = document.createElement('div'); document.body.append(caixa); raiz = createRoot(caixa);
  });
  afterEach(() => { act(() => raiz.unmount()); caixa.remove(); });

  it('pede o comprovativo: sem ficheiro não há nada para enviar', async () => {
    await mostrar();
    expect(caixa.textContent).toContain('Envie aqui o comprovativo da transferência');
    expect(botao('Enviar')).toBeUndefined();
    expect(caixa.querySelector('#referencia-pagamento')).toBeNull();
  });

  it('escolhido o PDF, envia-o com o número e diz que o recebeu', async () => {
    const onEnviado = vi.fn();
    await mostrar({ onEnviado });
    await escolher(PDF);
    expect(caixa.textContent).toContain('bai.pdf');
    await enviar();
    expect(api.enviarComprovativo).toHaveBeenCalledWith({ orderNumber: 'ENC-1', email: 'ana@exemplo.ao', phone: '', reference: '', file: btoa('%PDF-1.4'), name: 'bai.pdf' });
    expect(caixa.querySelector('[role=status]').textContent).toContain('Comprovativo recebido');
    expect(onEnviado).toHaveBeenCalledWith('comprovativo');
    // já não é preciso o IBAN à vista
    expect(caixa.textContent).not.toContain('AO06');
  });

  it('se falhar, diz porquê e o ficheiro continua escolhido', async () => {
    api.enviarComprovativo.mockRejectedValue(new Error('Esta encomenda foi cancelada.'));
    await mostrar();
    await escolher(PDF);
    await enviar();
    expect(caixa.querySelector('[role=alert]').textContent).toBe('Esta encomenda foi cancelada.');
    expect(caixa.textContent).toContain('bai.pdf');
  });

  it('quem só indicou a referência ainda tem de enviar o comprovativo', async () => {
    await mostrar({ referenceAlreadySent: true, reportedReference: 'TRF-1' });
    expect(caixa.textContent).toContain('Falta o comprovativo da transferência');
    expect(botao('Escolher o comprovativo')).toBeTruthy();
  });

  it('já enviado: diz quando, e deixa enviar outro', async () => {
    await mostrar({ referenceAlreadySent: true, proofAt: '2026-12-24T10:32:00Z' });
    expect(caixa.textContent).toMatch(/Comprovativo recebido a 24 de dezembro/i);
    await act(async () => botao('Enviar outro comprovativo').click());
    expect(botao('Escolher o comprovativo')).toBeTruthy();
  });

  it('não confirmado: mostra o motivo e pede outro', async () => {
    await mostrar({ rejectedReason: 'O comprovativo não se lê.' });
    expect(caixa.querySelector('[role=alert]').textContent).toBe('Não conseguimos confirmar o pagamento: O comprovativo não se lê. Envie outro comprovativo.');
  });

  it('no Multicaixa Express chega a referência', async () => {
    await mostrar({ methodType: 'p2p' });
    const campo = caixa.querySelector('#referencia-pagamento');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(campo, 'MCX 1234');
      campo.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await enviar();
    expect(api.reportPaymentReference).toHaveBeenCalledWith({ orderNumber: 'ENC-1', email: 'ana@exemplo.ao', phone: '', reference: 'MCX 1234' });
    expect(caixa.textContent).toContain('Referência recebida');
  });

  it('com confirmação automática não pede nada', async () => {
    await mostrar({ automatic: true });
    expect(caixa.querySelector('input[type=file]')).toBeNull();
    expect(caixa.textContent).toContain('A confirmação é automática');
  });

  it('as instruções que só repetem os passos não aparecem; as da loja, sim', async () => {
    await mostrar({ instructions: 'Transfira o total com o número da encomenda no descritivo e envie-nos o comprovativo.' });
    expect(caixa.textContent).not.toContain('Transfira o total');
    await mostrar({ instructions: 'Aos sábados não confirmamos pagamentos.' });
    expect(caixa.textContent).toContain('Aos sábados');
  });
});
