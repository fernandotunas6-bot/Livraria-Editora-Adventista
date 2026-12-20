import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabaseClient', () => ({ supabase: {} }));
const { agruparPorDia, filtrarHistorico, motivoSemMudarLoja, porVer, proximoPasso, tipoHistorico } = await import('./encomendaPagina');

const base = { id: 'o1', status: 'pending', delivery_status: 'received', payment_status: 'pending', shipping_method: 'express', store_id: 'bie' };

describe('o próximo passo de uma encomenda', () => {
  it('sem loja, ou numa loja sem KanGest, pede para passar para outra loja (antes de tudo o resto)', () => {
    expect(proximoPasso({ ...base, store_id: null }, { assumida: true }).accao).toBe('loja');
    const p = proximoPasso(base, { assumida: false, temKanGest: false, lojaNome: 'Livraria Adventista — Bié' });
    expect(p.accao).toBe('loja');
    expect(p.titulo).toBe('A Livraria Adventista — Bié ainda não tem KanGest');
  });

  it('depois, assumir; depois, o pagamento por confirmar; depois, preparar e enviar', () => {
    expect(proximoPasso(base, { assumida: false, temKanGest: true }).accao).toBe('assumir');
    expect(proximoPasso({ ...base, payment_status: 'awaiting_confirmation' }, { assumida: true, temKanGest: true }).accao).toBe('pagamento');
    expect(proximoPasso(base, { assumida: true, temKanGest: true }).titulo).toBe('Preparar');
    expect(proximoPasso({ ...base, delivery_status: 'preparing' }, { assumida: true }).titulo).toBe('Enviar');
    expect(proximoPasso({ ...base, delivery_status: 'preparing', shipping_method: 'pickup' }, { assumida: true }).titulo).toBe('Avisar que está pronta');
  });

  it('sem saber ainda se a loja tem KanGest (null), não o dá como em falta', () => {
    expect(proximoPasso(base, { assumida: true, temKanGest: null }).titulo).toBe('Preparar');
  });

  it('cancelada ou entregue não pede nada; um problema do cliente por resolver, sim', () => {
    expect(proximoPasso({ ...base, status: 'cancelled' }).accao).toBeNull();
    expect(proximoPasso({ ...base, status: 'delivered', delivery_status: 'delivered' }).tom).toBe('ok');
    const p = proximoPasso({ ...base, status: 'delivered', delivery_status: 'delivered', customer_feedback: { outcome: 'problem', message: 'Faltou um livro' } });
    expect(p.tom).toBe('danger');
    expect(p.texto).toBe('Faltou um livro');
  });
});

describe('mudar de loja', () => {
  it('só antes de sair (a mesma regra da base de dados, menos a NE e as transferências)', () => {
    expect(motivoSemMudarLoja(base)).toBeNull();
    expect(motivoSemMudarLoja({ ...base, delivery_status: 'preparing' })).toBeNull();
    for (const ds of ['shipped', 'in_transit', 'out_for_delivery', 'delivered', 'cancelled']) {
      expect(motivoSemMudarLoja({ ...base, delivery_status: ds })).toMatch(/já não muda/);
    }
    expect(motivoSemMudarLoja({ ...base, status: 'cancelled' })).toMatch(/já não muda/);
  });
});

describe('a linha do tempo', () => {
  const linhas = [
    { at: '2026-12-02T15:30:00Z', quem: 'Ana Admin', quem_tipo: 'equipa', tipo: 'loja', resumo: 'Loja: Bié → Huambo', origem: 'encomenda' },
    { at: '2026-12-02T15:20:00Z', quem: 'Sistema', quem_tipo: 'sistema', tipo: 'aviso', resumo: 'Aviso «Nova encomenda» a Gina Gestora (por ver), Rui Rocha (visto), Óscar Outro (por ver)', origem: 'avisos' },
    { at: '2026-12-01T09:00:00Z', quem: 'Carlos Cliente', quem_tipo: 'cliente', tipo: 'criada', resumo: 'Encomenda criada no site', origem: 'encomenda' },
    { at: '2026-11-20T09:00:00Z', quem: 'Sistema', quem_tipo: 'sistema', tipo: 'alerta', resumo: 'Alerta: por assumir', origem: 'alertas' },
  ];

  it('agrupa por dia: hoje, ontem e a data', () => {
    const g = agruparPorDia(linhas, new Date('2026-12-02T18:00:00Z'));
    expect(g.map((x) => x.rotulo)).toEqual(['Hoje', 'Ontem', '20/11/2026']);
    expect(g[0].linhas).toHaveLength(2);
  });

  it('filtra quem mexeu (equipa e cliente) e os avisos e alertas', () => {
    expect(filtrarHistorico(linhas, 'pessoas').map((l) => l.tipo)).toEqual(['loja', 'criada']);
    expect(filtrarHistorico(linhas, 'avisos').map((l) => l.tipo)).toEqual(['aviso', 'alerta']);
    expect(filtrarHistorico(linhas, 'tudo')).toHaveLength(4);
  });

  it('diz quem foi avisado e ainda não viu («quem não mexe»)', () => {
    expect(porVer(linhas)).toEqual(['Gina Gestora', 'Óscar Outro']);
    expect(porVer([])).toEqual([]);
  });

  it('um tipo desconhecido mostra-se pelo nome', () => {
    expect(tipoHistorico('loja').rotulo).toBe('Loja');
    expect(tipoHistorico('novo').rotulo).toBe('novo');
  });
});
