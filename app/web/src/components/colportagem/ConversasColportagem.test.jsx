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
  mudarFotoDoGrupo: vi.fn(async () => {}),
}));
vi.mock('@/lib/colportagemComunidade', async (importOriginal) => ({ ...(await importOriginal()), ...api }));
const leitores = vi.hoisted(() => ({
  loadChats: vi.fn(async () => []), readChat: vi.fn(async () => []), sendMessage: vi.fn(async () => 1), searchChats: vi.fn(async () => []),
  loadChatUnread: vi.fn(async () => 0), openChat: vi.fn(async () => 'leitor-novo'), findReaders: vi.fn(async () => []),
  deleteMessage: vi.fn(async () => {}), reportMessage: vi.fn(async () => {}), moderateMessage: vi.fn(async () => {}),
  setRoomPhoto: vi.fn(async () => {}), removeReaderPhoto: vi.fn(async () => {}),
}));
vi.mock('@/lib/readerChatApi', () => leitores);
const pedidos = vi.hoisted(() => ({
  listSupportThreads: vi.fn(async () => []), getSupportThread: vi.fn(async () => null), listSupportMessages: vi.fn(async () => []),
  sendSupportMessage: vi.fn(async () => {}), createSupportThread: vi.fn(async () => 'p9'), markSupportThreadRead: vi.fn(async () => {}),
  markThreadNotificationsRead: vi.fn(async () => {}), rateSupportThread: vi.fn(async () => {}),
}));
vi.mock('@/lib/supportApi', () => pedidos);
const eu = vi.hoisted(() => ({
  loadMyChatPhoto: vi.fn(async () => ({ key: 'chave-eu', photo: '' })), setMyChatPhoto: vi.fn(async () => {}), setCommunityMessages: vi.fn(async () => {}),
}));
vi.mock('@/lib/communityApi', async (importOriginal) => ({ ...(await importOriginal()), ...eu }));
const ficheiros = vi.hoisted(() => ({
  carregarImagem: vi.fn(async (pasta) => ({ caminho: `${pasta}/foto-1-1.jpg`, largura: 800, altura: 600, blob: null })),
  carregarRetrato: vi.fn(async (pasta) => ({ caminho: `${pasta}/foto-2-2.jpg`, blob: null })), apagarImagem: vi.fn(async () => {}),
  assinar: vi.fn(async (c) => `https://exemplo.invalid/${c}`),
}));
vi.mock('@/lib/fotografiasDasConversas', () => ficheiros);
const conta = vi.hoisted(() => ({ ficha: null }));
vi.mock('@/hooks/useColporteurMe', () => ({ useColporteurMe: () => conta.ficha }));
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
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); localStorage.clear(); conta.ficha = null; });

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

  it('no painel, o código do colportor não entra nas iniciais', async () => {
    api.carregarConversas.mockResolvedValue([{ id: 'e2', tipo: 'equipa', titulo: 'Bento Sapalo · CPT-0001', ultima_em: null, ultima: null, nao_lidas: 0 }]);
    const el = await mount(<ConversasColportagem modo="equipa" aberta={null} onAbrir={vi.fn()} />);
    expect(el.querySelector('[data-retrato]').textContent).toBe('BS');
    expect(el.textContent).toContain('Bento Sapalo · CPT-0001');
  });

  it('no painel (modo equipa) não há os botões do colportor, nem as conversas pessoais de quem lá está', async () => {
    api.carregarConversas.mockResolvedValue([]);
    const el = await mount(<ConversasColportagem modo="equipa" aberta={null} onAbrir={vi.fn()} />);
    expect(leitores.loadChats).not.toHaveBeenCalled();
    expect(pedidos.listSupportThreads).not.toHaveBeenCalled();
    expect(el.textContent).not.toContain('Falar com a equipa');
    expect(el.textContent).toContain('Ainda nenhum colportor escreveu');
  });
});

// O módulo é um só para todas as conversas: as da comunidade e as da livraria entram na mesma lista (lib/fontesDasConversas.js).
const SALA = { id: 'sala', tipo: 'sala', titulo: 'Sala dos leitores', ultima_em: '2026-12-02T09:00:00Z', ultima: { autor: 'Eva', corpo: 'Bom dia a todos!' }, nao_lidas: 7, barreira: '' };
const RUI = { id: 'leitor-r1', tipo: 'leitor', titulo: 'Rui Cândido', chave: 'chave-rui', equipa: false, ultima_em: '2026-12-02T09:00:00Z', ultima: { autor: 'Rui Cândido', corpo: 'Tenho sim.' }, nao_lidas: 1, barreira: '' };
const DA_SALA = [
  { id: 11, autor_nome: 'Eva', autor_lado: 'leitor', autor_chave: 'chave-eva', minha: false, corpo: 'Bom dia a todos!', created: '2026-12-02T09:00:00Z' },
  { id: 12, autor_nome: 'Eu', autor_lado: 'leitor', autor_chave: 'chave-eu', minha: true, corpo: 'Bom dia, Eva.', created: '2026-12-02T09:01:00Z' },
];
const PEDIDO = {
  id: 'p1', subject: 'Encomenda por chegar', status: 'pending', ticket_number: 1001, last_sender_id: 'equipa', created_at: '2026-12-01T09:00:00Z',
  last_message_at: '2026-12-02T09:00:00Z', customer_last_read_at: '2026-12-01T09:00:00Z', staff_last_read_at: '2026-12-02T09:00:00Z',
};
const fontesNoEcra = (el) => [...el.querySelectorAll('[data-fonte]')].map((s) => s.dataset.fonte);
const menu = async (el, rotulo, opcao) => {
  const b = botao(el, rotulo);
  await act(async () => { b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  await act(async () => [...document.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent.trim().startsWith(opcao)).click());
};

describe('ConversasColportagem: um só módulo para todas as conversas', () => {
  it('na área do colportor, a sala e as privadas ficam na mesma lista; a sala não conta para o número', async () => {
    api.carregarConversas.mockResolvedValue(CONVERSAS);
    leitores.loadChats.mockResolvedValue([SALA, RUI]);
    pedidos.listSupportThreads.mockResolvedValue([PEDIDO]);
    const onNaoLidas = vi.fn();
    const el = await mount(<ConversasColportagem aberta={null} onAbrir={vi.fn()} onNaoLidas={onNaoLidas} />);
    expect(fontesNoEcra(el)).toEqual(['colportagem', 'livraria', 'comunidade']);
    expect(el.textContent).toContain('Pedido n.º 1001 · a equipa respondeu');
    expect(onNaoLidas).toHaveBeenLastCalledWith(4); // 2 do grupo, 1 do Rui e 1 da livraria
  });

  it('uma fonte que falha não estraga as outras', async () => {
    api.carregarConversas.mockResolvedValue(CONVERSAS);
    leitores.loadChats.mockRejectedValue(new Error('As mensagens abrem em breve.'));
    pedidos.listSupportThreads.mockRejectedValue(new Error('Failed to fetch'));
    const el = await mount(<ConversasColportagem aberta={null} onAbrir={vi.fn()} />);
    expect(fontesNoEcra(el)).toEqual(['colportagem']);
    expect(toast).not.toHaveBeenCalled();
  });

  it('na comunidade, um leitor vê a sala, as privadas e a livraria; um colportor activo, também a colportagem', async () => {
    api.carregarConversas.mockResolvedValue(CONVERSAS);
    leitores.loadChats.mockResolvedValue([SALA, RUI]);
    let el = await mount(<ConversasColportagem modo="comunidade" aberta={null} onAbrir={vi.fn()} />);
    expect(api.carregarConversas).not.toHaveBeenCalled();
    expect(botao(el, 'Falar com a equipa')).toBeUndefined();
    expect(botao(el, 'Com a livraria')).toBeTruthy();
    act(() => root.unmount());
    host.remove();
    conta.ficha = { status: 'activo' };
    el = await mount(<ConversasColportagem modo="comunidade" aberta={null} onAbrir={vi.fn()} />);
    expect(fontesNoEcra(el)).toEqual(['comunidade', 'colportagem']);
    expect(botao(el, 'Falar com a equipa')).toBeTruthy();
  });

  it('na sala escreve-se pelas funções da comunidade, sem as mensagens rápidas da colportagem', async () => {
    leitores.loadChats.mockResolvedValue([SALA]);
    leitores.readChat.mockResolvedValue(DA_SALA);
    const el = await mount(<ConversasColportagem modo="comunidade" aberta="sala" onAbrir={vi.fn()} />);
    expect(leitores.readChat).toHaveBeenCalledWith('sala', null);
    expect(api.lerMensagens).not.toHaveBeenCalled();
    expect(botao(el, 'Mensagens rápidas')).toBeUndefined();
    await act(async () => botao(el, 'Responder a Eva').click());
    await escrever(el.querySelector('textarea[aria-label="Mensagem"]'), 'Que lê?');
    await act(async () => el.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(leitores.sendMessage).toHaveBeenCalledWith('sala', 'Que lê?', 11, null);
  });

  it('imagens: o botão aparece quando a conversa as aceita, e a imagem vai para a pasta da chave de leitor', async () => {
    leitores.loadChats.mockResolvedValue([{ ...RUI, imagens: false }]);
    let el = await mount(<ConversasColportagem modo="comunidade" aberta="leitor-r1" onAbrir={vi.fn()} />);
    expect(botao(el, 'Escolher da galeria do telemóvel')).toBeUndefined();
    expect(el.querySelector('[data-introducao]').textContent).toContain('depois de a outra pessoa responder');
    act(() => root.unmount());
    host.remove();
    leitores.loadChats.mockResolvedValue([{ ...SALA, imagens: true }]);
    el = await mount(<ConversasColportagem modo="comunidade" aberta="sala" onAbrir={vi.fn()} />);
    expect(botao(el, 'Escolher da galeria do telemóvel')).toBeTruthy();
    const galeria = el.querySelector('[data-galeria]');
    Object.defineProperty(galeria, 'files', { value: [new File(['x'], 'capa.jpg', { type: 'image/jpeg' })], configurable: true });
    await act(async () => galeria.dispatchEvent(new Event('change', { bubbles: true })));
    await act(async () => el.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(ficheiros.carregarImagem.mock.calls[0][0]).toBe('comunidade/sala/chave-eu');
    expect(leitores.sendMessage).toHaveBeenCalledWith('sala', '', null, { caminho: 'comunidade/sala/chave-eu/foto-1-1.jpg', largura: 800, altura: 600 });
  });

  it('a fotografia de cada pessoa ao lado da mensagem na sala; sem ela, as iniciais', async () => {
    leitores.loadChats.mockResolvedValue([SALA]);
    leitores.readChat.mockResolvedValue([{ ...DA_SALA[0], autor_foto: 'https://exemplo.invalid/eva.jpg' }, { ...DA_SALA[0], id: 13, autor_nome: 'Rui Cândido', autor_chave: 'chave-rui', autor_foto: '' }]);
    const el = await mount(<ConversasColportagem modo="comunidade" aberta="sala" onAbrir={vi.fn()} />);
    const retratos = [...el.querySelectorAll('[id^="mensagem-"] [data-retrato]')];
    expect(retratos.map((r) => r.dataset.retrato)).toEqual(['foto', 'iniciais']);
    expect(retratos[0].querySelector('img').getAttribute('src')).toBe('https://exemplo.invalid/eva.jpg');
    expect(retratos[1].textContent).toBe('RC');
  });

  it('pôr a minha fotografia, e retirá-la', async () => {
    leitores.loadChats.mockResolvedValue([SALA]);
    const el = await mount(<ConversasColportagem modo="comunidade" aberta={null} onAbrir={vi.fn()} />);
    await act(async () => el.querySelector('[data-minha-foto]').click());
    const galeria = document.querySelector('[data-retrato-galeria]');
    Object.defineProperty(galeria, 'files', { value: [new File(['x'], 'eu.jpg', { type: 'image/jpeg' })], configurable: true });
    await act(async () => galeria.dispatchEvent(new Event('change', { bubbles: true })));
    await act(async () => {});
    expect(ficheiros.carregarRetrato.mock.calls[0][0]).toBe('perfil/chave-eu');
    expect(eu.setMyChatPhoto).toHaveBeenCalledWith('u1', 'perfil/chave-eu/foto-2-2.jpg');
    expect(el.querySelector('[data-minha-foto]').textContent).toContain('Mudar a minha fotografia');
    await act(async () => el.querySelector('[data-minha-foto]').click());
    await act(async () => botao(document, 'Retirar a fotografia').click());
    await act(async () => {});
    expect(eu.setMyChatPhoto).toHaveBeenLastCalledWith('u1', '');
    expect(ficheiros.apagarImagem).toHaveBeenLastCalledWith('perfil/chave-eu/foto-2-2.jpg');
  });

  it('a imagem de um grupo: muda-a quem pode, os outros só a vêem', async () => {
    const grupo = { ...CONVERSAS[0], grupo_id: 'gr-9', foto: '', pode_foto: true };
    api.carregarConversas.mockResolvedValue([grupo]);
    api.lerMensagens.mockResolvedValue(MENSAGENS);
    let el = await mount(<ConversasColportagem aberta="g1" onAbrir={vi.fn()} />);
    await act(async () => botao(el, 'Mudar a imagem de Grupo Esperança').click());
    const galeria = document.querySelector('[data-retrato-galeria]');
    Object.defineProperty(galeria, 'files', { value: [new File(['x'], 'grupo.jpg', { type: 'image/jpeg' })], configurable: true });
    await act(async () => galeria.dispatchEvent(new Event('change', { bubbles: true })));
    await act(async () => {});
    expect(api.mudarFotoDoGrupo).toHaveBeenCalledWith('gr-9', 'grupos/gr-9/foto-2-2.jpg');
    act(() => root.unmount());
    host.remove();
    localStorage.clear(); // um membro, noutro telemóvel
    api.carregarConversas.mockResolvedValue([{ ...grupo, pode_foto: false }]);
    el = await mount(<ConversasColportagem aberta="g1" onAbrir={vi.fn()} />);
    expect(botao(el, 'Mudar a imagem de Grupo Esperança')).toBeUndefined();
  });

  it('o que se escreveu para uma pessoa não passa para a sala', async () => {
    leitores.loadChats.mockResolvedValue([SALA, RUI]);
    const el = await mount(<ConversasColportagem modo="comunidade" aberta="leitor-r1" onAbrir={vi.fn()} />);
    await escrever(el.querySelector('textarea[aria-label="Mensagem"]'), 'Só para o Rui');
    await act(async () => root.render(<ConversasColportagem modo="comunidade" aberta="sala" onAbrir={vi.fn()} />));
    expect(el.querySelector('textarea[aria-label="Mensagem"]').value).toBe('');
    await act(async () => root.render(<ConversasColportagem modo="comunidade" aberta="leitor-r1" onAbrir={vi.fn()} />));
    expect(el.querySelector('textarea[aria-label="Mensagem"]').value).toBe('Só para o Rui');
  });

  it('uma mensagem recusada fica na caixa', async () => {
    leitores.loadChats.mockResolvedValue([RUI]);
    leitores.sendMessage.mockRejectedValueOnce(new Error('Esta pessoa não está a receber mensagens.'));
    const el = await mount(<ConversasColportagem modo="comunidade" aberta="leitor-r1" onAbrir={vi.fn()} />);
    await escrever(el.querySelector('textarea[aria-label="Mensagem"]'), 'Olá!');
    await act(async () => el.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(el.querySelector('textarea[aria-label="Mensagem"]').value).toBe('Olá!');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Não foi enviada', description: 'Esta pessoa não está a receber mensagens.' }));
  });

  it('quando não se pode escrever, diz porquê em vez da caixa', async () => {
    leitores.loadChats.mockResolvedValue([{ ...RUI, barreira: 'espera' }]);
    const el = await mount(<ConversasColportagem modo="comunidade" aberta="leitor-r1" onAbrir={vi.fn()} />);
    expect(el.querySelector('[data-barreira="espera"]').textContent).toContain('Espere pela resposta');
    expect(el.querySelector('textarea[aria-label="Mensagem"]')).toBeNull();
  });

  it('o que ficou por enviar guarda-se no telemóvel: volta com a conversa e vê-se na lista', async () => {
    api.carregarConversas.mockResolvedValue(CONVERSAS);
    api.lerMensagens.mockResolvedValue(MENSAGENS);
    let el = await mount(<ConversasColportagem aberta="g1" onAbrir={vi.fn()} />);
    await escrever(el.querySelector('textarea[aria-label="Mensagem"]'), 'Ainda a pensar');
    act(() => root.unmount());
    host.remove();
    el = await mount(<ConversasColportagem aberta={null} onAbrir={vi.fn()} />);
    expect(el.querySelector('[data-conversa="g1"]').textContent).toContain('Rascunho: Ainda a pensar');
    act(() => root.unmount());
    host.remove();
    el = await mount(<ConversasColportagem aberta="g1" onAbrir={vi.fn()} />);
    expect(el.querySelector('textarea[aria-label="Mensagem"]').value).toBe('Ainda a pensar');
    await act(async () => botao(el, 'Enviar').click());
    act(() => root.unmount());
    host.remove();
    el = await mount(<ConversasColportagem aberta={null} onAbrir={vi.fn()} />);
    expect(el.querySelector('[data-rascunho]')).toBeNull();
  });

  it('da lista para uma conversa não se pedem as listas outra vez, e o número das por ler sai logo', async () => {
    api.carregarConversas.mockResolvedValue(CONVERSAS);
    api.lerMensagens.mockResolvedValue([{ ...MENSAGENS[0], nova: true }]);
    leitores.loadChats.mockResolvedValue([]);
    pedidos.listSupportThreads.mockResolvedValue([]);
    let el = await mount(<ConversasColportagem aberta={null} onAbrir={vi.fn()} />);
    expect(el.querySelector('[aria-label="2 por ler"]')).toBeTruthy();
    const pedidas = [api.carregarConversas.mock.calls.length, leitores.loadChats.mock.calls.length, pedidos.listSupportThreads.mock.calls.length];
    act(() => root.unmount());
    host.remove();
    const onNaoLidas = vi.fn();
    el = await mount(<ConversasColportagem aberta="g1" onAbrir={vi.fn()} onNaoLidas={onNaoLidas} />);
    expect([api.carregarConversas.mock.calls.length, leitores.loadChats.mock.calls.length, pedidos.listSupportThreads.mock.calls.length]).toEqual(pedidas);
    expect(api.lerMensagens).toHaveBeenCalledWith('g1');
    expect(el.querySelector('[aria-label="2 por ler"]')).toBeNull();
    expect(onNaoLidas).toHaveBeenLastCalledWith(0);
  });

  it('tocar numa citação antiga carrega as anteriores até a encontrar', async () => {
    api.carregarConversas.mockResolvedValue(CONVERSAS);
    const m = (id, extra = {}) => ({ id, autor_nome: 'Ana', autor_lado: 'colportor', minha: false, corpo: `m${id}`, created: '2026-12-02T09:00:00Z', ...extra });
    const ultimas = Array.from({ length: 60 }, (_, i) => m(i + 41, i === 59 ? { responde: { id: 5, autor_nome: 'Ana', corpo: 'm5' } } : {}));
    api.lerMensagens.mockImplementation(async (id, antes) => (antes ? Array.from({ length: 40 }, (_, i) => m(i + 1)) : ultimas));
    const el = await mount(<ConversasColportagem aberta="g1" onAbrir={vi.fn()} />);
    expect(el.querySelector('[data-mensagem="5"]')).toBeNull();
    await act(async () => el.querySelector('[data-citacao]').click());
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    expect(api.lerMensagens).toHaveBeenLastCalledWith('g1', 41);
    expect(el.querySelector('[data-mensagem="5"]').className).toContain('ring-2');
  });

  it('se a mensagem falhar depois de a fotografia seguir, tentar outra vez não a volta a enviar', async () => {
    api.carregarConversas.mockResolvedValue(CONVERSAS);
    api.lerMensagens.mockResolvedValue(MENSAGENS);
    api.enviarMensagem.mockRejectedValueOnce(new Error('Sem rede.'));
    const el = await mount(<ConversasColportagem aberta="g1" onAbrir={vi.fn()} />);
    const galeria = el.querySelector('[data-galeria]');
    Object.defineProperty(galeria, 'files', { value: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })], configurable: true });
    await act(async () => galeria.dispatchEvent(new Event('change', { bubbles: true })));
    await act(async () => botao(el, 'Enviar').click());
    expect(el.querySelector('[data-previa]')).toBeTruthy();
    await act(async () => botao(el, 'Enviar').click());
    expect(api.carregarFotografiaDaConversa).toHaveBeenCalledTimes(1);
    expect(api.enviarMensagem).toHaveBeenCalledTimes(2);
    expect(el.querySelector('[data-previa]')).toBeNull();
  });

  it('no telemóvel, Enter muda de linha e envia-se no botão', async () => {
    const antes = window.matchMedia;
    window.matchMedia = (consulta) => ({ matches: consulta.includes('coarse'), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    try {
      api.carregarConversas.mockResolvedValue(CONVERSAS);
      api.lerMensagens.mockResolvedValue(MENSAGENS);
      const el = await mount(<ConversasColportagem aberta="g1" onAbrir={vi.fn()} />);
      const caixa = el.querySelector('textarea[aria-label="Mensagem"]');
      expect(caixa.getAttribute('enterkeyhint')).toBe('enter');
      await escrever(caixa, 'Primeira linha');
      await act(async () => { caixa.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
      expect(api.enviarMensagem).not.toHaveBeenCalled();
      await act(async () => botao(el, 'Enviar').click());
      expect(api.enviarMensagem).toHaveBeenCalledWith('g1', 'Primeira linha', { respondeA: null, anexo: null });
    } finally { window.matchMedia = antes; }
  });

  it('um pedido resolvido avalia-se na conversa, uma vez', async () => {
    const pedido = { id: 'p7', subject: 'Entrega', status: 'closed', ticket_number: 1007, csat_score: null, last_sender_id: 'equipa', created_at: '2026-01-01T09:00:00Z', last_message_at: '2026-01-02T09:00:00Z' };
    pedidos.listSupportThreads.mockResolvedValue([pedido]);
    pedidos.getSupportThread.mockResolvedValue(pedido);
    const el = await mount(<ConversasColportagem modo="comunidade" aberta="livraria-p7" onAbrir={vi.fn()} />);
    expect(el.querySelector('header').textContent).toContain('Entrega'); // aberto pelo aviso, mesmo resolvido há muito
    await act(async () => el.querySelector('[data-barreira="resolvido"] [role="radio"][aria-label^="5"]').click());
    pedidos.listSupportThreads.mockResolvedValue([{ ...pedido, csat_score: 5 }]);
    await act(async () => botao(el, 'Enviar avaliação').click());
    await act(async () => {});
    expect(pedidos.rateSupportThread).toHaveBeenCalledWith('p7', 5, '');
    expect(el.querySelector('[data-barreira="resolvido"]').textContent).not.toContain('Como correu');
    pedidos.listSupportThreads.mockResolvedValue([]);
    pedidos.getSupportThread.mockResolvedValue(null);
  });

  it('denunciar pede o motivo; apagar pede confirmação', async () => {
    leitores.loadChats.mockResolvedValue([SALA]);
    leitores.readChat.mockResolvedValue(DA_SALA);
    const el = await mount(<ConversasColportagem modo="comunidade" aberta="sala" onAbrir={vi.fn()} />);
    await menu(el, 'Opções da mensagem de Eva', 'Denunciar');
    expect(leitores.reportMessage).not.toHaveBeenCalled();
    await act(async () => botao(el, 'Link suspeito').click());
    expect(leitores.reportMessage).toHaveBeenCalledWith(11, 'Link suspeito');
    await menu(el, 'Opções da minha mensagem', 'Apagar');
    expect(leitores.deleteMessage).not.toHaveBeenCalled();
    await act(async () => botao(el.querySelector('[data-pergunta="apagar"]'), 'Apagar').click());
    expect(leitores.deleteMessage).toHaveBeenCalledWith(12);
  });

  it('com a livraria: continua o pedido em curso, ou cria um com a primeira mensagem', async () => {
    leitores.loadChats.mockResolvedValue([SALA]);
    pedidos.listSupportThreads.mockResolvedValue([{ ...PEDIDO, id: 'velho', status: 'closed' }, PEDIDO]);
    const onAbrir = vi.fn();
    let el = await mount(<ConversasColportagem modo="comunidade" aberta={null} onAbrir={onAbrir} />);
    await act(async () => botao(el, 'Com a livraria').click());
    expect(onAbrir).toHaveBeenCalledWith('livraria-p1');
    act(() => root.unmount());
    host.remove();
    pedidos.listSupportThreads.mockResolvedValue([]);
    el = await mount(<ConversasColportagem modo="comunidade" aberta="livraria-nova" onAbrir={onAbrir} />);
    expect(pedidos.createSupportThread).not.toHaveBeenCalled();
    await escrever(el.querySelector('textarea[aria-label="Mensagem"]'), 'Têm a Bíblia de estudo?');
    await act(async () => el.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(pedidos.createSupportThread).toHaveBeenCalledWith({ subject: 'Têm a Bíblia de estudo?', body: 'Têm a Bíblia de estudo?' });
    expect(onAbrir).toHaveBeenLastCalledWith('livraria-p9', { replace: true });
  });
});
