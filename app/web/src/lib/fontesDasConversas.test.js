// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { afterEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  conversas: vi.fn(async () => [{ id: 'g1', nao_lidas: 2 }]), porLer: vi.fn(async () => 3), pedidos: vi.fn(async () => []),
  lido: vi.fn(async () => {}), avisos: vi.fn(async () => {}), pedido: vi.fn(async () => null), mensagens: vi.fn(async () => []), enviar: vi.fn(async () => {}),
}));
vi.mock('@/lib/colportagemComunidade', async (importOriginal) => ({ ...(await importOriginal()), carregarConversas: api.conversas }));
vi.mock('@/lib/readerChatApi', () => ({ loadChatUnread: api.porLer, loadChats: vi.fn(), readChat: vi.fn(), searchChats: vi.fn(), sendMessage: vi.fn() }));
vi.mock('@/lib/fotografiasDasConversas', () => ({ carregarImagem: vi.fn(async (pasta) => ({ caminho: `${pasta}/f.jpg` })) }));
vi.mock('@/lib/supportApi', () => ({
  listSupportThreads: api.pedidos, getSupportThread: api.pedido, listSupportMessages: api.mensagens, markSupportThreadRead: api.lido,
  markThreadNotificationsRead: api.avisos, createSupportThread: vi.fn(), sendSupportMessage: api.enviar,
}));

const { FONTES, LIVRARIA_NOVA, assuntoDoPedido, contarPorLer, conversaDoPedido, fonteDe, mensagemDoPedido, porLer } = await import('./fontesDasConversas');
afterEach(() => vi.clearAllMocks());

const PEDIDO = {
  id: 'p1', subject: 'Encomenda', status: 'pending', ticket_number: 1001, last_sender_id: 'equipa', created_at: '2026-12-01T09:00:00Z',
  last_message_at: '2026-12-02T09:00:00Z', customer_last_read_at: '2026-12-01T10:00:00Z', staff_last_read_at: '2026-12-01T12:00:00Z',
};

describe('fontes das conversas', () => {
  it('a fonte de uma conversa sabe-se pelo id', () => {
    expect(fonteDe('sala')).toBe(FONTES.comunidade);
    expect(fonteDe('leitor-abc123')).toBe(FONTES.comunidade);
    expect(fonteDe(LIVRARIA_NOVA)).toBe(FONTES.livraria);
    expect(fonteDe('0b8e1c4e-0000-4000-8000-000000000001')).toBe(FONTES.colportagem);
  });

  it('a sala é de todos: não conta para o número das mensagens por ler', () => {
    expect(porLer([{ id: 'sala', nao_lidas: 40 }, { id: 'leitor-a', nao_lidas: 2 }, { id: 'g1', nao_lidas: 1 }])).toBe(3);
  });

  it('soma as por ler das fontes pedidas, e uma que falhe conta zero', async () => {
    expect(await contarPorLer(['colportagem', 'comunidade'], 'eu')).toBe(5);
    api.conversas.mockRejectedValueOnce(new Error('Failed to fetch'));
    expect(await contarPorLer(['colportagem', 'comunidade'], 'eu')).toBe(3);
  });

  it('um pedido do Atendimento é uma conversa: por ler se a última é da equipa, e fechada quando está resolvido', () => {
    expect(conversaDoPedido(PEDIDO, 'eu')).toMatchObject({ id: 'livraria-p1', tipo: 'livraria', titulo: 'Encomenda', nao_lidas: 1, barreira: '' });
    expect(conversaDoPedido({ ...PEDIDO, last_sender_id: 'eu' }, 'eu').nao_lidas).toBe(0);
    expect(conversaDoPedido({ ...PEDIDO, status: 'closed' }, 'eu').barreira).toBe('resolvido');
  });

  it('as conversas só com o assistente e os pedidos resolvidos há muito ficam de fora', async () => {
    const agora = new Date().toISOString();
    api.pedidos.mockResolvedValueOnce([
      { ...PEDIDO, id: 'a', status: 'bot', last_message_at: agora }, { ...PEDIDO, id: 'b', status: 'closed', last_message_at: '2026-01-01T00:00:00Z' },
      { ...PEDIDO, id: 'c', status: 'closed', last_message_at: agora }, { ...PEDIDO, id: 'd', status: 'open' },
    ]);
    expect((await FONTES.livraria.listar({ conta: 'eu' })).map((c) => c.id)).toEqual(['livraria-c', 'livraria-d']);
    expect(await FONTES.livraria.listar({ conta: null })).toEqual([]);
    // O que está aberto vem sempre, para se saber que está resolvido.
    api.pedidos.mockResolvedValueOnce([{ ...PEDIDO, id: 'b', status: 'closed', last_message_at: '2026-01-01T00:00:00Z' }]);
    expect((await FONTES.livraria.listar({ conta: 'eu', aberta: 'livraria-b' })).map((c) => c.id)).toEqual(['livraria-b']);
  });

  it('só um pedido resolvido, com número e por avaliar, pede a avaliação', () => {
    const avaliar = (x) => conversaDoPedido({ ...PEDIDO, csat_score: null, ...x }, 'eu').avaliar;
    expect(avaliar({ status: 'closed' })).toBe(true);
    expect([avaliar({}), avaliar({ status: 'closed', csat_score: 4 }), avaliar({ status: 'closed', ticket_number: null }), avaliar({ status: 'closed', csat_score: undefined })]).toEqual([false, false, false, false]);
  });

  it('procurar num pedido não faz caso dos acentos', async () => {
    api.pedido.mockResolvedValue(PEDIDO);
    api.mensagens.mockResolvedValue([{ id: 1, author_kind: 'staff', body: 'O capítulo chegou.', created_at: '2026-12-01T09:00:00Z' }, { id: 2, author_kind: 'staff', body: 'Bom dia.', created_at: '2026-12-01T09:01:00Z' }]);
    expect((await FONTES.livraria.procurar('CAPITULO', 'livraria-p1')).map((m) => m.id)).toEqual([1]);
    api.pedido.mockResolvedValue(null);
    api.mensagens.mockResolvedValue([]);
  });

  it('as mensagens do Atendimento: de quem são, se foram vistas e quais são novas', () => {
    const minha = mensagemDoPedido({ id: 1, author_kind: 'customer', body: 'Olá', created_at: '2026-12-01T11:00:00Z' }, PEDIDO, 'eu');
    expect(minha).toMatchObject({ minha: true, corpo: 'Olá', vistas: 1, nova: false });
    const primeira = { id: 9, author_kind: 'customer', body: 'Olá', created_at: '2026-12-01T09:00:00.5Z' };
    expect(mensagemDoPedido(primeira, { ...PEDIDO, staff_last_read_at: primeira.created_at }, 'eu').vistas).toBe(0);
    expect(mensagemDoPedido(primeira, { ...PEDIDO, staff_last_read_at: null }, 'eu').vistas).toBe(0);
    const dela = mensagemDoPedido({ id: 2, author_kind: 'staff', body: 'Bom dia', created_at: '2026-12-02T09:00:00Z' }, PEDIDO, 'eu');
    expect(dela).toMatchObject({ minha: false, autor_nome: 'Equipa', autor_lado: 'livraria', nova: true });
  });

  it('uma mensagem só com a imagem: a tabela leva «Fotografia», e o ecrã não a repete', async () => {
    const anexo = { caminho: 'livraria/p1/eu/foto-1.jpg', largura: 800, altura: 600 };
    await FONTES.livraria.enviar('livraria-p1', '', { anexo });
    expect(api.enviar).toHaveBeenCalledWith('p1', 'Fotografia', anexo);
    expect(mensagemDoPedido({ id: 3, author_kind: 'customer', body: 'Fotografia', anexo, created_at: '2026-12-01T11:00:00Z' }, PEDIDO, 'eu')).toMatchObject({ corpo: '', anexo });
  });

  it('cada imagem vai para a pasta da sua conversa: na comunidade com a chave de leitor, nunca com a conta', async () => {
    const quem = { conta: 'conta-1', chave: 'chave-1' };
    expect((await FONTES.comunidade.carregarFoto('sala', quem, {})).caminho).toBe('comunidade/sala/chave-1/f.jpg');
    expect((await FONTES.livraria.carregarFoto('livraria-p1', quem, {})).caminho).toBe('livraria/p1/conta-1/f.jpg');
  });

  it('ler um pedido (ou procurar nele) não escreve nada; marcar deixa-o lido, com os avisos', async () => {
    api.pedido.mockResolvedValue(PEDIDO);
    api.mensagens.mockResolvedValueOnce([{ id: 2, author_kind: 'staff', body: 'Bom dia', created_at: '2026-12-02T09:00:00Z' }]);
    expect((await FONTES.livraria.ler('livraria-p1', 'eu'))[0].nova).toBe(true);
    expect(api.lido).not.toHaveBeenCalled();
    api.avisos.mockRejectedValueOnce(new Error('sem rede')); // não estraga a leitura
    await FONTES.livraria.marcar('livraria-p1');
    expect(api.lido).toHaveBeenCalledWith('p1');
    expect(api.avisos).toHaveBeenCalledWith('p1');
  });

  it('o assunto de um pedido novo é o começo da mensagem, sem cortar palavras', () => {
    expect(assuntoDoPedido('  Têm a Bíblia\n de estudo? ')).toBe('Têm a Bíblia de estudo?');
    const longo = assuntoDoPedido('palavra '.repeat(30));
    expect(longo.length).toBeLessThanOrEqual(71);
    expect(longo.endsWith('palavra…')).toBe(true);
  });
});
