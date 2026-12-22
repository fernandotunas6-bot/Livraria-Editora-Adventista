// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { angolaAddressToPayload, faltaNaMorada, faltaNoOutroContacto } from '@/components/AngolaAddressSelector';
import Acrescentar from './Acrescentar';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('O que falta na morada', () => {
  const certa = {
    provinceId: 'huambo', provinceName: 'Huambo', municipalityName: 'Caála', localityCustom: 'Bairro Novo',
    street: 'Rua 1', reference: 'Junto à escola', phone: '+244 923 456 789', relativeName: '', relativePhone: '',
  };

  it('diz o primeiro campo que falta, de cima para baixo', () => {
    expect(faltaNaMorada(certa)).toBeNull();
    expect(faltaNaMorada({ ...certa, provinceName: '', municipalityName: '' }).campo).toBe('provincia');
    expect(faltaNaMorada({ ...certa, municipalityName: '' }).campo).toBe('municipio');
    expect(faltaNaMorada({ ...certa, localityCustom: ' ' }).campo).toBe('localidade');
    expect(faltaNaMorada({ ...certa, street: '' }).campo).toBe('rua');
    expect(faltaNaMorada({ ...certa, reference: '' }).campo).toBe('referencia');
    expect(faltaNaMorada({ ...certa, phone: '12' })).toMatchObject({ campo: 'telefone', mensagem: expect.stringContaining('inválido') });
  });

  it('só o indicativo, que o campo escreve sozinho, não é um telefone', () => {
    expect(faltaNaMorada({ ...certa, phone: '+244 ' }).mensagem).toBe('Indique o telefone de contacto para a entrega.');
    // tocar no telefone do outro contacto e não escrever nada não pode travar a compra
    expect(faltaNoOutroContacto({ ...certa, relativePhone: '+244 ' })).toBeNull();
    expect(angolaAddressToPayload({ ...certa, relativePhone: '+244 ' }).deliveryRelativePhone).toBe('');
  });

  it('o outro contacto: com nome, precisa de telefone; com telefone, tem de estar certo', () => {
    expect(faltaNoOutroContacto(certa)).toBeNull();
    expect(faltaNoOutroContacto({ ...certa, relativeName: 'Ana' })).toBe('Indique o telefone deste contacto.');
    expect(faltaNoOutroContacto({ ...certa, relativePhone: '+244 123' })).toContain('inválido');
    expect(faltaNoOutroContacto({ ...certa, relativeName: 'Ana', relativePhone: '+244 923 456 789' })).toBeNull();
  });
});

describe('Acrescentar, se quiser', () => {
  let host;
  let root;
  beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
  afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

  function Compra({ codigo = '' }) {
    const [nota, setNota] = useState('');
    return (
      <Acrescentar
        itens={[
          { id: 'nota', rotulo: 'Uma nota', preenchido: !!nota, conteudo: <textarea aria-label="nota" value={nota} onChange={(e) => setNota(e.target.value)} /> },
          { id: 'codigo', rotulo: 'Código', preenchido: !!codigo, conteudo: <input aria-label="codigo" defaultValue={codigo} /> },
        ]}
      />
    );
  }
  const botao = (t) => [...host.querySelectorAll('button')].find((b) => b.textContent.includes(t));

  it('fechado à partida; um toque abre o campo já com o cursor, e o botão desaparece', async () => {
    await act(async () => root.render(<Compra />));
    expect(host.querySelector('textarea, input')).toBeNull();
    await act(async () => botao('Uma nota').click());
    expect(document.activeElement).toBe(host.querySelector('textarea'));
    expect(botao('Uma nota')).toBeUndefined();
    expect(botao('Código')).toBeTruthy();
  });

  it('o que já vem preenchido (o código de um link) abre sozinho, também se chegar depois', async () => {
    await act(async () => root.render(<Compra />));
    await act(async () => root.render(<Compra codigo="CPT-0007" />));
    expect(host.querySelector('input').defaultValue).toBe('CPT-0007');
    expect(botao('Código')).toBeUndefined();
  });

  it('apagar o que se escreveu não fecha o campo', async () => {
    await act(async () => root.render(<Compra />));
    await act(async () => botao('Uma nota').click());
    const campo = host.querySelector('textarea');
    const escrever = async (v) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(campo, v);
      campo.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await escrever('depois das 17h');
    await escrever('');
    expect(host.querySelector('textarea')).toBe(campo);
  });
});
