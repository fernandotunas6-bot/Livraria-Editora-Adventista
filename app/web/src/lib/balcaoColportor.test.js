// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabaseClient', () => ({ supabase: { rpc: (...a) => rpc(...a) }, APP_API_URL: '', mediaUrl: () => '' }));
vi.mock('@/lib/dataClient', () => ({ default: {} }));

const {
  aplicarEnvio, carregarBalcao, carrinhoDaEncomenda, comFila, comVendasRegistadas, enviarDaFila, enviarFilaDoBalcao, esquecerCopias, faltasDasEncomendas,
  gravarCopia, gravarFilaDoBalcao, juntarAoRelatorio, lerCopia, lerFilaDoBalcao, ligacaoDoRecibo, mudarQuantidade, nomeDoDia, novoId, numeroDaVenda, porNaFilaDoBalcao,
  prontidao, resumoDasVendas, semanaDaVenda, textoDoRecibo, totalDasLinhas, vendasDaSemana, vendasPorDia, whatsapp,
} = await import('./balcaoColportor');

const conflito = { book_id: 'l1', title: 'O Grande Conflito', book_code: 'LIV-1', source: 'consignacao', unit_price: 5000, em_mao: 5, por_relatar: 0, disponivel: 3 };
const daniel = { book_id: 'l2', title: 'Daniel', book_code: 'LIV-2', source: 'proprio', unit_price: 3000, em_mao: 2, por_relatar: 0, disponivel: 2 };
const danielConsignado = { ...daniel, source: 'consignacao', disponivel: 1 };

beforeEach(() => { localStorage.clear(); rpc.mockReset(); });
afterEach(() => { vi.useRealTimers(); });

describe('o carrinho', () => {
  it('junta, soma e tira; à consignação não passa do que há', () => {
    let c = mudarQuantidade([], conflito, 2);
    c = mudarQuantidade(c, daniel, 1);
    expect(totalDasLinhas(c)).toBe(13000);
    c = mudarQuantidade(c, conflito, 9);
    expect(c.find((l) => l.book_id === 'l1').qty).toBe(3);
    // os próprios podem ter vindo de outro sítio: não há limite
    expect(mudarQuantidade(c, daniel, 7).find((l) => l.book_id === 'l2').qty).toBe(7);
    expect(mudarQuantidade(c, conflito, 0)).toHaveLength(1);
  });

  it('o mesmo livro da consignação e dos próprios são duas linhas', () => {
    const c = mudarQuantidade(mudarQuantidade([], daniel, 1), danielConsignado, 1);
    expect(c).toHaveLength(2);
  });
});

describe('as encomendas dos clientes', () => {
  const encomendas = [
    { estado: 'aberta', linhas: [{ book_id: 'l1', title: 'O Grande Conflito', qty: 2 }, { book_id: 'l3', title: 'Patriarcas', qty: 1 }] },
    { estado: 'aberta', linhas: [{ book_id: 'l1', title: 'O Grande Conflito', qty: 2 }] },
    { estado: 'cancelada', linhas: [{ book_id: 'l3', qty: 50 }] },
  ];
  it('diz se há livros para entregar', () => {
    expect(prontidao(encomendas[1].linhas, [conflito]).pronta).toBe(true);
    const p = prontidao(encomendas[0].linhas, [conflito]);
    expect(p.pronta).toBe(false);
    expect(p.linhas.map((l) => l.falta)).toEqual([0, 1]);
    expect(prontidao([], []).pronta).toBe(false);
  });
  it('soma o que falta para todas as abertas', () => {
    expect(faltasDasEncomendas(encomendas, [conflito]).map((l) => [l.book_id, l.falta])).toEqual([['l1', 1], ['l3', 1]]);
  });
  it('entregar usa primeiro a consignação e depois os próprios', () => {
    const r = carrinhoDaEncomenda([{ book_id: 'l2', qty: 4 }], [daniel, danielConsignado]);
    expect(r.carrinho.map((l) => [l.source, l.qty])).toEqual([['consignacao', 1], ['proprio', 2]]);
    expect(r.falta).toBe(1);
  });
});

describe('o relatório da semana', () => {
  const vendas = [
    { estado: 'feita', semana: '2026-12-21', linhas: [{ book_id: 'l1', qty: 2, source: 'consignacao' }] },
    { estado: 'feita', semana: '2026-12-21', linhas: [{ book_id: 'l1', qty: 1, source: 'consignacao' }, { book_id: 'l2', qty: 1, source: 'proprio' }] },
    { estado: 'anulada', semana: '2026-12-21', linhas: [{ book_id: 'l1', qty: 9, source: 'consignacao' }] },
    { estado: 'feita', semana: '2026-12-14', linhas: [{ book_id: 'l1', qty: 5, source: 'consignacao' }] },
  ];
  it('soma as vendas da semana, sem as anuladas', () => {
    expect(vendasDaSemana(vendas, '2026-12-21')).toEqual([
      { book_id: 'l1', source: 'consignacao', qty: 3 }, { book_id: 'l2', source: 'proprio', qty: 1 },
    ]);
  });
  it('nenhuma venda registada fica por relatar, e o que se escreveu a mais mantém-se', () => {
    const registadas = vendasDaSemana(vendas, '2026-12-21');
    expect(comVendasRegistadas([{ book_id: 'l1', qty: 1, source: 'consignacao' }, { book_id: 'l2', qty: 4, source: 'proprio' }], registadas))
      .toEqual([{ book_id: 'l1', qty: 3, source: 'consignacao' }, { book_id: 'l2', qty: 4, source: 'proprio' }]);
    const certo = [{ book_id: 'l1', qty: 3, source: 'consignacao' }, { book_id: 'l2', qty: 1, source: 'proprio' }];
    expect(comVendasRegistadas(certo, registadas)).toBe(certo);
  });
  it('anular uma venda desce só essa parte no relatório', () => {
    const vazio = { week_start: '2026-12-21', sales: [], notes: '' };
    const f1 = juntarAoRelatorio(vazio, vendas, true);
    expect(f1.sales).toEqual([{ book_id: 'l1', source: 'consignacao', qty: 3 }, { book_id: 'l2', source: 'proprio', qty: 1 }]);
    expect(juntarAoRelatorio(f1, vendas, true)).toBe(f1);
    // escreveu mais dois à mão; depois anulou a segunda venda (1 + 1)
    const f2 = { ...f1, sales: f1.sales.map((s) => (s.book_id === 'l1' ? { ...s, qty: 5 } : s)) };
    const anulada = vendas.map((v, i) => (i === 1 ? { ...v, estado: 'anulada' } : v));
    expect(juntarAoRelatorio(f2, anulada, true).sales).toEqual([{ book_id: 'l1', source: 'consignacao', qty: 4 }]);
    // uma cópia antiga do telemóvel (sem Internet) não tira nada
    expect(juntarAoRelatorio(f2, [], false)).toBe(f2);
  });
  it('a venda entra na primeira semana ainda por enviar', () => {
    expect(semanaDaVenda('2026-12-22T10:00:00Z')).toBe('2026-12-21');
    expect(semanaDaVenda('2026-12-20T23:30:00Z')).toBe('2026-12-21');
    expect(semanaDaVenda('2026-12-22T10:00:00Z', [{ week_start: '2026-12-21', status: 'enviado' }])).toBe('2026-12-28');
    expect(semanaDaVenda('2026-12-22T10:00:00Z', [{ week_start: '2026-12-21', status: 'devolvido' }])).toBe('2026-12-21');
  });
});

describe('o telemóvel sem Internet', () => {
  it('guarda por conta, e sair apaga a cópia (tem os clientes) mas não a fila', () => {
    gravarCopia('c1', { clientes: [{ id: 'x' }] });
    gravarFilaDoBalcao('c1', porNaFilaDoBalcao([], 'cliente', { id: 'x', nome: 'Rui' }));
    expect(lerCopia('c1').clientes).toHaveLength(1);
    esquecerCopias();
    expect(lerCopia('c1')).toBeNull();
    expect(lerFilaDoBalcao('c1')).toHaveLength(1);
    gravarFilaDoBalcao('c1', []);
    expect(lerFilaDoBalcao('c1')).toEqual([]);
  });

  it('envia por ordem; o recusado fica com a razão; sem rede, pára', async () => {
    const fila = [
      { tipo: 'cliente', corpo: { id: 'a' } }, { tipo: 'venda', corpo: { id: 'b' } }, { tipo: 'venda', corpo: { id: 'c' } }, { tipo: 'venda', corpo: { id: 'd' } },
    ];
    const enviar = vi.fn(async (tipo, corpo) => {
      if (corpo.id === 'b') throw new Error('Só tem 1 por vender.');
      if (corpo.id === 'c') throw new Error('Failed to fetch');
    });
    const r = await enviarFilaDoBalcao(fila, enviar);
    expect(r.semRede).toBe(true);
    expect(enviar).toHaveBeenCalledTimes(3);
    // entretanto entrou mais uma venda: não se perde
    const depois = aplicarEnvio([...fila, { tipo: 'venda', corpo: { id: 'e' } }], r.tratados);
    expect(depois.map((x) => [x.corpo.id, x.erro || ''])).toEqual([['b', 'Só tem 1 por vender.'], ['c', ''], ['d', ''], ['e', '']]);
  });

  it('o que está na fila já se vê: menos livros, o cliente novo, a encomenda entregue e o total do dia', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-21T10:00:00Z'));
    const balcao = { livros: [conflito], clientes: [], vendas: [], encomendas: [{ id: 'e1', estado: 'aberta', linhas: [] }], pedidos: [], resumo: { hoje: 1000, hoje_vendas: 1, por_receber: 0 } };
    const venda = { id: 'v1', vendida_em: '2026-12-21T09:00:00Z', semana: '2026-12-21', linhas: mudarQuantidade([], conflito, 2), pago: 4000, encomenda_id: 'e1', cliente: { id: 'k', nome: 'Rui' } };
    const b = comFila(balcao, porNaFilaDoBalcao([], 'venda', venda));
    expect(b.livros[0].disponivel).toBe(1);
    expect(b.clientes[0]).toMatchObject({ nome: 'Rui', compras: 1, total: 10000, deve: 6000 });
    expect(b.vendas[0]).toMatchObject({ porEnviar: true, numero: null, cliente: 'Rui', total: 10000 });
    expect(b.encomendas[0].estado).toBe('entregue');
    expect(b.resumo).toMatchObject({ hoje: 11000, hoje_vendas: 2, por_receber: 6000 });
    // a mesma venda já no servidor (a resposta perdeu-se) não conta duas vezes
    expect(comFila({ ...balcao, vendas: [{ id: 'v1' }] }, porNaFilaDoBalcao([], 'venda', venda)).livros[0].disponivel).toBe(3);
    expect(comFila(null, []).livros).toEqual([]);
  });

  it('mudar o mesmo cliente antes de ele seguir troca-o na fila', () => {
    const f = porNaFilaDoBalcao(porNaFilaDoBalcao([], 'cliente', { id: 'a', nome: 'Rui' }), 'cliente', { id: 'a', nome: 'Rui Paulo' });
    expect(f).toHaveLength(1);
    expect(f[0].corpo.nome).toBe('Rui Paulo');
  });
});

describe('o servidor', () => {
  it('a venda segue só com o que a base de dados precisa', async () => {
    rpc.mockResolvedValue({ data: { numero: 3 }, error: null });
    await enviarDaFila('venda', { id: 'v', semana: '2026-12-21', linhas: [{ ...conflito, qty: 2 }], pago: 10000 });
    expect(rpc).toHaveBeenCalledWith('colporteur_venda_registar', { p: { id: 'v', pago: 10000, linhas: [{ book_id: 'l1', qty: 2, source: 'consignacao', unit_price: 5000 }] } });
    await enviarDaFila('encomenda', { id: 'e', linhas: [{ ...conflito, qty: 2 }] });
    expect(rpc).toHaveBeenLastCalledWith('colporteur_encomenda_gravar', { p: { id: 'e', linhas: [{ book_id: 'l1', qty: 2 }] } });
  });
  it('sem a migração, diz-se que ainda não está disponível', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    await expect(carregarBalcao()).rejects.toThrow(/ainda não está disponível/);
    expect((await resumoDasVendas()).size).toBe(0);
  });
});

describe('o recibo e os textos', () => {
  const venda = { numero: 7, recibo: 'ab'.repeat(16), total: 13000, pago: 5000, linhas: [{ title: 'Daniel', qty: 2, unit_price: 3000 }] };
  it('o texto do WhatsApp leva os livros, o que falta e a ligação', () => {
    const t = textoDoRecibo(venda, { full_name: 'Ana', code: 'CPT-0007' }, 'https://x.ao');
    expect(t).toContain('V-0007');
    expect(t).toContain('2 × Daniel');
    expect(t).toMatch(/Falta: 8.?000 Kz/);
    expect(t).toContain(`https://x.ao/recibo/${venda.recibo}`);
    expect(textoDoRecibo({ ...venda, recibo: '', pago: 13000 }, {}, 'https://x.ao')).not.toMatch(/Falta|recibo\//);
  });
  it('números, ligações e dias', () => {
    expect(numeroDaVenda(null)).toBe('Por enviar');
    expect(ligacaoDoRecibo('')).toBe('');
    expect(whatsapp('923 111 222', 'Olá')).toBe('https://wa.me/244923111222?text=Ol%C3%A1');
    expect(whatsapp('', 'x')).toBe('https://wa.me/?text=x');
    expect(novoId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    const agora = Date.parse('2026-12-21T10:00:00Z');
    expect(nomeDoDia('2026-12-21', agora)).toBe('Hoje');
    expect(nomeDoDia('2026-12-20', agora)).toBe('Ontem');
    expect(nomeDoDia('2026-12-18', agora)).toBe('Sexta-feira, 18/12');
  });
  it('as vendas por dia de Angola; as anuladas não somam', () => {
    const d = vendasPorDia([
      { vendida_em: '2026-12-20T23:30:00Z', total: 100, estado: 'feita' }, { vendida_em: '2026-12-21T08:00:00Z', total: 50, estado: 'feita' },
      { vendida_em: '2026-12-21T09:00:00Z', total: 999, estado: 'anulada' }, { vendida_em: '2026-12-19T09:00:00Z', total: 10, estado: 'feita' },
    ]);
    expect(d.map((x) => [x.dia, x.total, x.vendas.length])).toEqual([['2026-12-21', 150, 3], ['2026-12-19', 10, 1]]);
  });
});
