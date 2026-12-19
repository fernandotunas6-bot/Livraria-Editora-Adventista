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
  procurarMensagens: vi.fn(async () => []),
  carregarFotografiaDaConversa: vi.fn(async () => ({ caminho: 'conversas/g1/u1/foto-1.jpg', largura: 1200, altura: 900, blob: null })),
  assinarFotografia: vi.fn(async (c) => `https://exemplo.invalid/${c}`),
}));
vi.mock('@/lib/colportagemComunidade', async (importOriginal) => ({ ...(await importOriginal()), ...api }));
vi.mock('@/hooks/useSignal', () => ({ useSignal: () => false }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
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
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); localStorage.clear(); });

const escrever = async (caixa, valor) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  await act(async () => { setter.call(caixa, valor); caixa.dispatchEvent(new Event('input', { bubbles: true })); });
};
const botao = (el, rotulo) => [...el.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === rotulo || b.textContent.trim() === rotulo);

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
    expect(api.enviarMensagem).toHaveBeenCalledWith('g1', 'Até já', { respondeA: null, anexo: null });
  });

  it('✓ e ✓✓ nas minhas, e a linha «Mensagens novas» antes da primeira nova', async () => {
    api.carregarConversas.mockResolvedValue([{ id: 'd1', tipo: 'directa', titulo: 'Bento', ultima_em: null, nao_lidas: 1 }]);
    api.lerMensagens.mockResolvedValue([
      { id: 1, autor_nome: 'Ana', autor_lado: 'colportor', minha: true, corpo: 'Já depositei.', created: '2026-12-02T09:00:00Z', vistas: 1 },
      { id: 2, autor_nome: 'Ana', autor_lado: 'colportor', minha: true, corpo: 'Envio o talão.', created: '2026-12-02T09:01:00Z', vistas: 0 },
      { id: 3, autor_nome: 'Bento', autor_lado: 'colportor', minha: false, corpo: 'Recebido!', created: '2026-12-02T09:05:00Z', nova: true },
    ]);
    const el = await mount(<ConversasColportagem aberta="d1" onAbrir={vi.fn()} />);
    const estados = [...el.querySelectorAll('[data-estado]')].map((e) => [e.dataset.estado, e.textContent]);
    expect(estados).toEqual([['vista', 'Vista'], ['enviada', 'Enviada']]);
    const linha = el.querySelector('[data-novas]');
    expect(linha?.textContent).toBe('Mensagens novas');
    expect(linha.nextElementSibling.textContent).toContain('Recebido!');
  });

  it('responder: a citação vai com a mensagem e aparece na bolha', async () => {
    api.carregarConversas.mockResolvedValue(CONVERSAS);
    api.lerMensagens.mockResolvedValue([
      ...MENSAGENS,
      { id: 4, autor_nome: 'Ana', autor_lado: 'colportor', minha: false, corpo: 'Combinado.', created: '2026-12-02T09:07:00Z',
        responde: { id: 3, autor_nome: 'Bento', corpo: 'Vamos!', anexo: false } },
    ]);
    const el = await mount(<ConversasColportagem aberta="g1" onAbrir={vi.fn()} />);
    expect(el.querySelector('[data-citacao]').textContent).toBe('BentoVamos!');
    await act(async () => botao(el, 'Responder a Missão Centro · Carlos').click());
    expect(el.querySelector('[data-respondendo]').textContent).toContain('A responder a Missão Centro · Carlos');
    await escrever(el.querySelector('textarea[aria-label="Mensagem"]'), 'Obrigado!');
    await act(async () => el.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(api.enviarMensagem).toHaveBeenCalledWith('g1', 'Obrigado!', { respondeA: 2, anexo: null });
    expect(el.querySelector('[data-respondendo]')).toBeNull();
  });

  it('fotografias: da galeria do telemóvel, com legenda; a da conversa abre e guarda-se no telemóvel', async () => {
    api.carregarConversas.mockResolvedValue(CONVERSAS);
    api.lerMensagens.mockResolvedValue([
      { id: 9, autor_nome: 'Ana', autor_lado: 'colportor', minha: false, corpo: '', created: '2026-12-02T09:00:00Z',
        anexo: { caminho: 'conversas/g1/u2/foto-a.jpg', largura: 800, altura: 600 } },
    ]);
    URL.createObjectURL ??= () => 'blob:previa';
    URL.revokeObjectURL ??= () => {};
    const el = await mount(<ConversasColportagem aberta="g1" onAbrir={vi.fn()} />);
    await act(async () => {});
    const img = el.querySelector('[data-fotografia] img');
    expect(img?.getAttribute('src')).toBe('https://exemplo.invalid/conversas/g1/u2/foto-a.jpg');
    expect(el.querySelector('[data-galeria]').hasAttribute('capture')).toBe(false);
    expect(el.querySelector('[data-camara]').getAttribute('capture')).toBe('environment');
    const ficheiro = new File(['x'], 'talao.jpg', { type: 'image/jpeg' });
    const galeria = el.querySelector('[data-galeria]');
    Object.defineProperty(galeria, 'files', { value: [ficheiro], configurable: true });
    await act(async () => galeria.dispatchEvent(new Event('change', { bubbles: true })));
    expect(el.querySelector('[data-previa]')).not.toBeNull();
    await escrever(el.querySelector('textarea[aria-label="Mensagem"]'), 'Talão do depósito');
    await act(async () => el.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(api.carregarFotografiaDaConversa).toHaveBeenCalledWith('g1', 'u1', ficheiro);
    expect(api.enviarMensagem).toHaveBeenCalledWith('g1', 'Talão do depósito',
      { respondeA: null, anexo: { caminho: 'conversas/g1/u1/foto-1.jpg', largura: 1200, altura: 900 } });
    await act(async () => el.querySelector('[data-fotografia]').click());
    expect(document.body.textContent).toContain('Guardar no telemóvel');
  });

  it('uma fotografia que não é imagem é recusada', async () => {
    api.carregarConversas.mockResolvedValue(CONVERSAS);
    api.lerMensagens.mockResolvedValue([]);
    const el = await mount(<ConversasColportagem aberta="g1" onAbrir={vi.fn()} />);
    const galeria = el.querySelector('[data-galeria]');
    Object.defineProperty(galeria, 'files', { value: [new File(['x'], 'a.pdf', { type: 'application/pdf' })], configurable: true });
    await act(async () => galeria.dispatchEvent(new Event('change', { bubbles: true })));
    expect(el.querySelector('[data-previa]')).toBeNull();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' }));
  });

  it('mensagens rápidas: as do colportor e as da equipa vão para a caixa', async () => {
    api.carregarConversas.mockResolvedValue(CONVERSAS);
    api.lerMensagens.mockResolvedValue([]);
    let el = await mount(<ConversasColportagem aberta="g1" onAbrir={vi.fn()} />);
    await act(async () => botao(el, 'Mensagens rápidas').click());
    await act(async () => botao(el, 'Preciso de mais livros.').click());
    expect(el.querySelector('textarea[aria-label="Mensagem"]').value).toBe('Preciso de mais livros.');
    act(() => root.unmount());
    host.remove();
    el = await mount(<ConversasColportagem modo="equipa" aberta="g1" onAbrir={vi.fn()} />);
    await act(async () => botao(el, 'Mensagens rápidas').click());
    expect(botao(el, 'Envie a fotografia do talão, por favor.')).toBeTruthy();
    expect(botao(el, 'Preciso de mais livros.')).toBeUndefined();
  });

  it('procurar nas conversas: o resultado abre a conversa certa', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      api.carregarConversas.mockResolvedValue(CONVERSAS);
      api.procurarMensagens.mockResolvedValue([
        { conversa_id: 'e1', id: 7, autor_nome: 'Livraria · Lúcia', minha: false, corpo: 'O depósito chegou.', created: '2026-12-02T10:00:00Z' },
      ]);
      const onAbrir = vi.fn();
      const el = await mount(<ConversasColportagem aberta={null} onAbrir={onAbrir} />);
      const campo = el.querySelector('input[aria-label="Procurar nas conversas"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      await act(async () => { setter.call(campo, 'depósito'); campo.dispatchEvent(new Event('input', { bubbles: true })); });
      await act(async () => { vi.advanceTimersByTime(400); });
      await act(async () => {});
      expect(api.procurarMensagens).toHaveBeenCalledWith('depósito', null);
      const resultado = el.querySelector('[aria-label="Resultados da procura"] button');
      expect(resultado.textContent).toContain('Livraria e missão');
      expect(resultado.querySelector('mark').textContent).toBe('depósito');
      await act(async () => resultado.click());
      expect(onAbrir).toHaveBeenCalledWith('e1');
    } finally {
      vi.useRealTimers();
    }
  });

  it('sem Internet, a conversa abre com as mensagens guardadas no telemóvel', async () => {
    api.carregarConversas.mockResolvedValue(CONVERSAS);
    api.lerMensagens.mockResolvedValueOnce(MENSAGENS);
    let el = await mount(<ConversasColportagem aberta="g1" onAbrir={vi.fn()} />);
    act(() => root.unmount());
    host.remove();
    api.carregarConversas.mockRejectedValue(new Error('Failed to fetch'));
    api.lerMensagens.mockRejectedValue(new Error('Failed to fetch'));
    el = await mount(<ConversasColportagem aberta="g1" onAbrir={vi.fn()} />);
    expect(el.textContent).toContain('Grupo Esperança');
    expect([...el.querySelectorAll('.whitespace-pre-wrap')].map((p) => p.textContent)).toEqual(['Bom dia!', 'Força, grupo!', 'Vamos!']);
    expect(el.textContent).toContain('Sem Internet: estas são as mensagens guardadas no telemóvel.');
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
