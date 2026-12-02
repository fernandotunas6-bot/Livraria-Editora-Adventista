// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 30000 });
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const api = vi.hoisted(() => ({
  carregarConversas: vi.fn(),
  lerMensagens: vi.fn(),
  enviarMensagem: vi.fn(async () => 1),
  conversaComEquipa: vi.fn(async () => 'conv-equipa'),
  conversaDirecta: vi.fn(),
  carregarColegas: vi.fn(async () => []),
}));
vi.mock('@/lib/colportagemComunidade', async (importOriginal) => ({ ...(await importOriginal()), ...api }));
vi.mock('@/hooks/useSignal', () => ({ useSignal: () => false }));
const toast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));

const { default: ConversasColportagem } = await import('./ConversasColportagem');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let host;
async function mount(node) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(node));
  await act(async () => {});
  return host;
}
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });

const CONVERSAS = [
  { id: 'g1', tipo: 'grupo', titulo: 'Grupo Esperança', ultima_em: '2026-12-02T09:00:00Z', ultima: { autor: 'Ana', corpo: 'Bom dia!' }, nao_lidas: 2 },
  { id: 'e1', tipo: 'equipa', titulo: 'Livraria e missão', ultima_em: null, ultima: null, nao_lidas: 0 },
];
const MENSAGENS = [
  { id: 1, autor_nome: 'Ana', autor_lado: 'colportor', minha: false, corpo: 'Bom dia!', created: '2026-12-02T09:00:00Z' },
  { id: 2, autor_nome: 'Missão Centro · Carlos', autor_lado: 'missao', minha: false, corpo: 'Força, grupo!', created: '2026-12-02T09:05:00Z' },
  { id: 3, autor_nome: 'Bento', autor_lado: 'colportor', minha: true, corpo: 'Vamos!', created: '2026-12-02T09:06:00Z' },
];

describe('ConversasColportagem', () => {
  it('a lista com as por ler, e o total para o separador', async () => {
    api.carregarConversas.mockResolvedValue(CONVERSAS);
    const onNaoLidas = vi.fn();
    const el = await mount(<ConversasColportagem aberta={null} onAbrir={vi.fn()} onNaoLidas={onNaoLidas} />);
    expect(el.textContent).toContain('Grupo Esperança');
    expect(el.textContent).toContain('Ana: Bom dia!');
    expect(el.textContent).toContain('Livraria e missão');
    expect(onNaoLidas).toHaveBeenLastCalledWith(2);
    expect(el.textContent).toContain('Falar com a equipa');
  });

  it('abre a conversa: as minhas à direita, a missão com o seu nome, e envia com Enter', async () => {
    api.carregarConversas.mockResolvedValue(CONVERSAS);
    api.lerMensagens.mockResolvedValue(MENSAGENS);
    const el = await mount(<ConversasColportagem aberta="g1" onAbrir={vi.fn()} />);
    expect(api.lerMensagens).toHaveBeenCalledWith('g1');
    const bolhas = [...el.querySelectorAll('.whitespace-pre-wrap')].map((p) => p.textContent);
    expect(bolhas).toEqual(['Bom dia!', 'Força, grupo!', 'Vamos!']);
    expect(el.textContent).toContain('Missão Centro · Carlos · Missão');
    const minha = [...el.querySelectorAll('.whitespace-pre-wrap')].find((p) => p.textContent === 'Vamos!').closest('.flex');
    expect(minha.className).toContain('justify-end');
    const caixa = el.querySelector('textarea[aria-label="Mensagem"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    await act(async () => { setter.call(caixa, 'Até já'); caixa.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { caixa.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    await act(async () => {});
    expect(api.enviarMensagem).toHaveBeenCalledWith('g1', 'Até já');
  });

  it('«Falar com a equipa» abre (ou cria) a conversa com a equipa', async () => {
    api.carregarConversas.mockResolvedValue([]);
    const onAbrir = vi.fn();
    const el = await mount(<ConversasColportagem aberta={null} onAbrir={onAbrir} />);
    expect(el.textContent).toContain('Ainda sem conversas');
    const botao = [...el.querySelectorAll('button')].find((b) => b.textContent.includes('Falar com a equipa'));
    await act(async () => botao.click());
    expect(onAbrir).toHaveBeenCalledWith('conv-equipa');
  });

  it('no painel (modo equipa) não há os botões do colportor', async () => {
    api.carregarConversas.mockResolvedValue([]);
    const el = await mount(<ConversasColportagem modo="equipa" aberta={null} onAbrir={vi.fn()} />);
    expect(el.textContent).not.toContain('Falar com a equipa');
    expect(el.textContent).toContain('Ainda nenhum colportor escreveu');
  });
});
