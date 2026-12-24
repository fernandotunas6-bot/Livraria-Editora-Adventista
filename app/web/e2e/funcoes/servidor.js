// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Um spec por função: cada ficheiro desta pasta abre o ecrã de uma função (o seu endereço, como quem chega por um
// aviso ou por um link) e prova que «Enviar» chega ao servidor com o que ele espera, e que quem enviou vê a resposta.
//
// O servidor é a loja falsa (../lojaFalsa.js) com mais uma camada por cima: as funções da base de dados
// (/rest/v1/rpc/…), as tabelas da colportagem e da conta, a Auth e as rotas da Edge Function que os formulários usam.
// Cada pedido que chega aqui fica registado em `servidor.pedidos`, pela ordem em que chegou, com o corpo que o
// navegador mandou. O que não é desta camada segue para a loja falsa (route.fallback()).

import { test as base, expect } from '@playwright/test';
import { LojaFalsa, SUPABASE_FALSO } from '../lojaFalsa.js';

const API = '/functions/v1/app';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'access-control-expose-headers': 'Content-Range',
};

/** Uma data às `hora` horas de há `dias` dias, em ISO. */
export const dia = (dias, hora = 10) => {
  const d = new Date(Date.now() - dias * 86400000);
  d.setUTCHours(hora - 1, 0, 0, 0);
  return d.toISOString();
};
/** A segunda-feira da semana de há `semanas` semanas (AAAA-MM-DD). */
export const segunda = (semanas = 0) => {
  const d = new Date(Date.now() + 3600000 - semanas * 7 * 86400000);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};

/** A conta de uma colportora activa (o perfil do site; a ficha de colportor é `FICHA`). */
export const COLPORTORA = { id: '00000000-0000-4000-8000-00000000c001', name: 'Ana Domingos', email: 'ana@e2e.invalid', role: 'member' };
/** Uma conta de cliente que não é colportor. */
export const CLIENTE = { id: '00000000-0000-4000-8000-00000000c002', name: 'Joana Mateus', email: 'joana@e2e.invalid', role: 'member' };
/** Um administrador: o painel abre-lhe todas as secções (os dois passos são opcionais para a equipa). */
export const ADMIN = { id: '00000000-0000-4000-8000-00000000e001', name: 'Marta Kiala', email: 'marta@e2e.invalid', role: 'admin' };

/** A ficha da colportora (`colporteur_me`). */
export const FICHA = {
  id: 'cpt-1', code: 'CPT-0007', full_name: 'Ana Domingos', status: 'activo', category: 'licenciado', phone: '923000007',
  pct: { consignacao: 30, compra: 35, site: 10 }, pct_by_type: {}, church: { name: 'IASD Central do Huambo', district: 'Huambo' },
  province: 'Huambo', municipality: 'Huambo', territory: 'Bairro Académico', start_date: '2025-03-01', events: [],
  store: { id: 'loja-huambo', name: 'Loja do Huambo' }, accepts_deliveries: false, photo: '',
};

/** O que a colportora tem à consignação (`colporteur_overview`). */
export const EM_MAO = [
  { book_id: 'livro-caminho', title: 'O Caminho a Cristo', book_code: 'LIV-001', qty: 4, unit_price: 4500, product_type: 'livro' },
  { book_id: 'livro-conflito', title: 'O Grande Conflito', book_code: 'LIV-002', qty: 2, unit_price: 12000, product_type: 'livro' },
];
const VISAO = {
  colporteur_id: 'cpt-1', balance: 42000, in_hand: EM_MAO, in_hand_value: 42000, year_hours: 120, year_sales: 380000,
  year_commission: 114000, last_report: segunda(2), site_sales: [], site_year_value: 0,
};

/** O relatório de levantamentos de um colportor (`colporteur_levantamentos`). */
export const LEVANTAMENTOS = {
  colportor: { id: 'cpt-1', code: 'CPT-0007', name: 'Ana Domingos', status: 'activo', store: 'Loja do Huambo' },
  periodo: { desde: dia(18).slice(0, 10), ate: dia(0).slice(0, 10) },
  totais: { levantados: 10, devolvidos: 1, vendidos: 3, comprados: 0, em_mao: 6, valor_em_mao: 42000, guias: 2, encomendas: 1 },
  livros: [
    { book_id: 'livro-caminho', book_code: 'LIV-001', title: 'O Caminho a Cristo', levantados: 6, vendidos: 2, devolvidos: 0, comprados: 0, em_mao: 4, valor_em_mao: 18000 },
    { book_id: 'livro-conflito', book_code: 'LIV-002', title: 'O Grande Conflito', levantados: 4, vendidos: 1, devolvidos: 1, comprados: 0, em_mao: 2, valor_em_mao: 24000 },
  ],
  guias: [
    { id: 'g1', number: 'GUI-000128', kind: 'entrega', created: dia(1, 9), store: 'Loja do Huambo', qtd: 10, amount: 75000 },
    { id: 'g2', number: 'GUI-000121', kind: 'devolucao', created: dia(3, 15), store: 'Loja do Huambo', qtd: 1, amount: -12000 },
  ],
  dinheiro: {
    saldo_inicio: 0, saldo_fim: 42000, entregue: 21000, pago_ao_colportor: 0, comissoes: 0, portes: 0,
    levantado_valor: 75000, devolvido_valor: 12000, compras_valor: 0, ajustes: 0,
    movimentos: [
      { id: 1, created: dia(1, 9), kind: 'entrega', description: 'GUI-000128', amount: 75000 },
      { id: 2, created: dia(2, 16), kind: 'pagamento_recebido', description: 'Numerário · REC-0331', amount: -21000 },
      { id: 3, created: dia(3, 15), kind: 'devolucao', description: 'GUI-000121', amount: -12000 },
    ],
  },
  encomendas: [
    { delivery_id: 'd1', order_number: 'LA-E2E0031', picked_up_at: dia(1, 11), store: 'Loja do Huambo', status: 'delivered', fee: 1500 },
  ],
};

/** Uma linha por colportor (`colporteur_levantamentos_resumo`). */
export const RESUMO = [
  { colporteur_id: 'cpt-1', code: 'CPT-0007', name: 'Ana Domingos', status: 'activo', store: 'Loja do Huambo', guias: 2, levantados: 10, devolvidos: 1, vendidos: 3, em_mao: 6, valor_em_mao: 42000, levantado_valor: 75000, entregue: 21000, comissoes: 0, saldo: 42000, encomendas: 1 },
  { colporteur_id: 'cpt-2', code: 'CPT-0012', name: 'Bento Sapalo', status: 'activo', store: 'Loja de Luanda', guias: 1, levantados: 5, devolvidos: 0, vendidos: 2, em_mao: 3, valor_em_mao: 13500, levantado_valor: 22500, entregue: 9000, comissoes: 0, saldo: 13500, encomendas: 0 },
];

/** Os colportores na tabela `colporteurs` (o que a equipa vê no painel). */
export const COLPORTORES = [
  { id: 'cpt-1', code: 'CPT-0007', full_name: 'Ana Domingos', status: 'activo', category: 'licenciado', phone: '923000007', store_id: 'loja-huambo', created: dia(300) },
  { id: 'cpt-2', code: 'CPT-0012', full_name: 'Bento Sapalo', status: 'activo', category: 'estudante', phone: '923000012', store_id: 'loja-luanda', created: dia(200) },
];

/** Avisos da conta (tabela customer_notifications). */
export const AVISOS = [
  { id: 'n1', kind: 'colportagem', title: 'Guia GUI-000128: 10 livros à consignação', body: 'Loja do Huambo · 75 000 Kz.', href: '/colportor?tab=livros', read_at: null, created_at: dia(0, 9) },
  { id: 'n2', kind: 'colportagem', title: 'Relatório da semana validado', body: 'Vendas 21 000 Kz · comissão 6 300 Kz.', href: '/colportor?tab=historico', read_at: null, created_at: dia(1, 17) },
  { id: 'n3', kind: 'order', title: 'Pagamento confirmado: LA-E2E0031', body: 'A sua encomenda segue para preparação.', href: '/profile', read_at: dia(2, 9), created_at: dia(2, 8) },
];

/** Os livros próprios da colportora (`colporteur_livros_proprios`): comprou 6 de «Vida de Jesus», vendeu 2. */
export const PROPRIOS = {
  colporteur_id: 'cpt-1',
  livros: [{
    book_id: 'livro-vida-jesus', title: 'Vida de Jesus', book_code: 'LIV-0042', product_type: 'livro', unit_price: 4000,
    comprados: 6, vendidos: 2, por_validar: 0, em_mao: 4, a_mais: 0, valor_em_mao: 16000, custo_medio: 2600, vendido_valor: 8000,
    ultima_compra: dia(10, 10), ultima_venda: dia(3, 10),
  }],
  totais: { titulos: 1, comprados: 6, vendidos: 2, por_validar: 0, em_mao: 4, valor_em_mao: 16000, vendido_valor: 8000, ganho: 2800, gasto: 15600, compras: 1 },
  compras: [{ id: 'doc-compra-1', number: 'GUI-000131', created: dia(10, 10), qtd: 6, total_value: 24000, discount_value: 8400, amount: 15600, store: 'Loja do Huambo' }],
};

/** O recibo da venda V-0003 (o código do link). */
export const RECIBO = '0123456789abcdef0123456789abcdef';
/** O balcão da colportora (`colporteur_balcao`): 4 + 2 livros à consignação, 4 seus, dois clientes, uma encomenda e uma venda a prazo. */
export const balcao = () => ({
  livros: [
    { book_id: 'livro-caminho', source: 'consignacao', title: 'O Caminho a Cristo', book_code: 'LIV-001', cover: '', unit_price: 4500, em_mao: 4, por_relatar: 1, disponivel: 3 },
    { book_id: 'livro-conflito', source: 'consignacao', title: 'O Grande Conflito', book_code: 'LIV-002', cover: '', unit_price: 12000, em_mao: 2, por_relatar: 0, disponivel: 2 },
    { book_id: 'livro-vida-jesus', source: 'proprio', title: 'Vida de Jesus', book_code: 'LIV-0042', cover: '', unit_price: 4000, em_mao: 4, por_relatar: 0, disponivel: 4 },
  ],
  clientes: [
    { id: '00000000-0000-4000-8000-0000000000a1', nome: 'Joana Mateus', telefone: '923111222', bairro: 'Académico', notas: '', compras: 1, total: 4500, deve: 2500, ultima: dia(0, 9) },
    { id: '00000000-0000-4000-8000-0000000000a2', nome: 'Rui Sapalo', telefone: '923333444', bairro: 'Cidade Alta', notas: '', compras: 0, total: 0, deve: 0, ultima: null },
  ],
  vendas: [{
    id: '00000000-0000-4000-8000-0000000000b3', numero: 3, cliente_id: '00000000-0000-4000-8000-0000000000a1', cliente: 'Joana Mateus', telefone: '923111222', encomenda_id: null,
    vendida_em: dia(0, 9), semana: segunda(), linhas: [{ book_id: 'livro-caminho', book_code: 'LIV-001', title: 'O Caminho a Cristo', qty: 1, unit_price: 4500, source: 'consignacao' }],
    total: 4500, pago: 2000, recebimentos: [{ em: dia(0, 9), valor: 2000, metodo: 'numerario' }], notas: '', estado: 'feita', recibo: RECIBO, estrelas: null, comentario: '',
  }],
  encomendas: [{
    id: '00000000-0000-4000-8000-0000000000d1', cliente_id: '00000000-0000-4000-8000-0000000000a2', cliente: 'Rui Sapalo', telefone: '923333444', bairro: 'Cidade Alta',
    linhas: [{ book_id: 'livro-conflito', book_code: 'LIV-002', title: 'O Grande Conflito', qty: 3, unit_price: 12000 }], total: 36000, para: null, notas: '', estado: 'aberta', created: dia(1, 9),
  }],
  pedidos: [{ id: '00000000-0000-4000-8000-0000000000e1', numero: 'PED-000004', tipo: 'entrega', linhas: [{ book_id: 'livro-caminho', title: 'O Caminho a Cristo', qty: 5, unit_price: 4500 }], notas: '', estado: 'recusado', resposta: 'Sem stock até Janeiro.', guia: null, created: dia(3, 9), tratado_em: dia(2, 9) }],
  resumo: { hoje: 4500, hoje_vendas: 1, semana: 4500, mes: 4500, por_receber: 2500, avaliacao: null, avaliacoes: 0 },
  em: new Date().toISOString(),
});
/** Uma resposta que faz falhar a ligação, como um telemóvel sem Internet. */
export const SEM_REDE = Symbol('sem rede');

/** A classificação do mês (`colportagem_classificacao`): a colportora em 2.º, com 2 estrelas. */
export function classificacao({ p_periodo: periodo = 'mes', p_ref: ref = null } = {}) {
  const hoje = new Date(Date.now() + 3600000).toISOString().slice(0, 10);
  const base = (ref || hoje).slice(0, 7);
  const inicio = periodo === 'ano' ? `${base.slice(0, 4)}-01-01` : `${base}-01`;
  const eu = {
    id: 'cpt-1', code: 'CPT-0007', nome: 'Ana Domingos', foto: null, loja: 'Loja do Huambo', missao: 'Missão do Centro',
    pontos: 340, estrelas: 2, posicao: 2, eu: true, insignias: { horas: 1, pontual: 1 },
    detalhe: {
      vendas: { valor: 120000, pontos: 120 }, horas: { valor: 40, pontos: 160 },
      trabalho: { visitas: 30, estudos: 1, interessados: 2, baptismos: 0, pontos: 50 },
      disciplina: { a_tempo: 0, pagamentos: 20000, entregas: 0, pontos: 10 }, avaliacoes: { quatro: 0, cinco: 0, pontos: 0 },
    },
    vida: { horas: 150, vendas: 500000, estudos: 3, baptismos: 0, pontual: 5, entregas: 2, avaliacoes: 1, media: 5, anos: 1 },
  };
  const outro = {
    id: 'cpt-2', code: 'CPT-0008', nome: 'Bento Sapalo', foto: null, loja: 'Loja do Lubango', missao: 'Missão do Sul',
    pontos: 910, estrelas: 4, posicao: 1, eu: false, insignias: { vendas: 2, horas: 2 },
  };
  const [ano, mes] = inicio.split('-').map(Number);
  return {
    periodo, inicio, fim: periodo === 'ano' ? `${ano}-12-31` : new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10), meses: 1,
    regras: { vendas_1000: 1, hora: 4, visita: 1, estudo: 10, interessado: 5, baptismo: 50, relatorio_a_tempo: 20, pagamento_2000: 1, entrega: 15, avaliacao_4: 10, avaliacao_5: 15, estrelas: [100, 300, 600, 900, 1300] },
    limiares: [100, 300, 600, 900, 1300],
    metas: { horas: [100, 500, 1000, 2000], vendas: [1e6, 5e6, 1e7], estudos: [10, 50, 100], baptismos: [1, 10, 25], pontual: [4, 12, 52], entregas: [10, 50, 100], anos: [1, 5, 10], avaliacao: [1, 2] },
    lista: [{ ...outro, ...(this?.conta?.role === 'admin' ? { detalhe: { vendas: { valor: 400000, pontos: 400 }, horas: { valor: 100, pontos: 400 }, trabalho: { pontos: 70 }, disciplina: { pontos: 40 }, avaliacoes: { pontos: 0 } } } : {}) }, eu],
    eu,
  };
}

/**
 * O servidor das funções. `rpc`, `tabelas` e `rotas` dizem o que responder (um valor, ou uma função do corpo do
 * pedido); um teste muda-os antes de abrir a página. `pedidos` regista tudo o que chegou.
 */
export class Servidor {
  constructor(loja) {
    this.loja = loja;
    /** Tudo o que chegou a esta camada: { tipo: 'rpc' | 'tabela' | 'api' | 'auth', nome, metodo, corpo, url }. */
    this.pedidos = [];
    /** Funções da base de dados: nome → resposta, ou (corpo) => resposta. As que faltam respondem `[]` (loja falsa). */
    this.rpc = {
      // o que o espaço do colportor lê ao abrir
      colporteur_me: () => (this.conta?.id === COLPORTORA.id ? { ...FICHA } : null),
      colporteur_overview: () => (this.conta?.role === 'admin' ? [VISAO] : this.conta?.id === COLPORTORA.id ? [VISAO] : []),
      colporteur_my_deliveries: () => ({ accepts_deliveries: FICHA.accepts_deliveries, paused_until: null, offers: [], active: [], history: [], location: null }),
      colporteur_levantamentos: LEVANTAMENTOS,
      colporteur_levantamentos_resumo: () => ({ periodo: LEVANTAMENTOS.periodo, linhas: RESUMO }),
      colportagem_campanhas_lista: { campanhas: [], grupos: [] },
      colportagem_conversas_minhas: [],
      colportagem_mensagens_ler: [],
      colportagem_missoes_painel: null,
      colportagem_procurar: [],
      colporteur_livros_proprios: PROPRIOS,
      colportagem_classificacao: (corpo) => classificacao.call(this, corpo),
      staff_mfa_status: null,
      colporteur_balcao: () => balcao(),
      colporteur_venda_registar: ({ p }) => ({ id: p.id, numero: 4, total: 0, pago: p.pago, recibo: RECIBO, semana: segunda(), repetida: false }),
      colporteur_cliente_gravar: ({ p }) => ({ id: p.id }),
      colporteur_encomenda_gravar: ({ p }) => ({ id: p.id }),
      colporteur_pedido_enviar: ({ p }) => ({ id: p.id, numero: 'PED-000005', repetido: false }),
    };
    /** Tabelas do PostgREST (leituras): nome → linhas. As que faltam seguem para a loja falsa (lista vazia). */
    this.tabelas = {
      customer_notifications: AVISOS.map((a) => ({ ...a })),
      colporteur_reports: [],
      colporteur_documents: [],
      colporteur_ledger: [],
      colporteur_pedidos: [],
      colporteur_work_sessions: [],
    };
    /** As tabelas de `tabelas` em que gravar por `id` muda a linha e a devolve. As outras respondem `[]` (loja falsa). */
    this.gravaveis = new Set();
    /** Rotas da Edge Function `app`: «MÉTODO /caminho» → resposta, ou (corpo) => resposta. */
    this.rotas = {
      'POST /contact-message': { ok: true, message: 'Recebemos a sua mensagem. Respondemos em breve.' },
      'POST /newsletter': { ok: true },
      'POST /colportores/candidatura': { ok: true, message: 'Obrigado! A sua candidatura foi registada com o número CAND-0042.' },
      'POST /account/welcome': { ok: true },
      'POST /account/session-notice': { ok: true },
    };
    /** A conta com que o teste entrou (`entrarComo`), para as respostas que dependem dela. */
    this.conta = null;
  }

  /** Os corpos dos pedidos que chegaram com este nome (função, tabela, rota ou caminho da Auth). */
  enviados(nome) {
    return this.pedidos.filter((p) => p.nome === nome).map((p) => p.corpo);
  }

  /** Espera que chegue um pedido com este nome e devolve o corpo do primeiro (ou do n-ésimo). */
  async esperar(nome, n = 1) {
    await expect.poll(() => this.enviados(nome).length, { message: `o servidor recebeu «${nome}»` }).toBeGreaterThanOrEqual(n);
    return this.enviados(nome)[n - 1];
  }

  /** Entra com esta conta (a sessão fica no navegador antes de o site arrancar). */
  async entrarComo(page, conta) {
    this.conta = conta;
    await this.loja.entrarComo(page, conta);
  }

  async ligar(context) {
    // Registada depois da loja falsa: o Playwright corre primeiro a última rota registada.
    await context.route(`${SUPABASE_FALSO}/**`, (route) => this.#responder(route));
  }

  async #responder(route) {
    const request = route.request();
    const url = new URL(request.url());
    const metodo = request.method();
    if (metodo === 'OPTIONS') return route.fallback();
    const json = (corpo, status = 200) => route.fulfill({
      status,
      headers: {
        ...CORS, 'content-type': 'application/json',
        ...(Array.isArray(corpo) ? { 'content-range': corpo.length ? `0-${corpo.length - 1}/${corpo.length}` : '*/0' } : {}),
      },
      body: JSON.stringify(corpo),
    });
    // As fotografias das conversas (balde privado «colportagem»): carregar e assinar. O GET do endereço assinado
    // segue para a loja falsa, que responde com uma imagem.
    if (url.pathname.startsWith('/storage/v1/object/') && metodo === 'POST') {
      const resto = decodeURIComponent(url.pathname.slice('/storage/v1/object/'.length));
      if (resto.startsWith('sign/')) {
        const caminho = resto.slice('sign/'.length);
        this.pedidos.push({ tipo: 'storage', nome: 'assinar', metodo, corpo: { caminho }, url: url.href });
        return json({ signedURL: `/object/sign/${caminho}?token=e2e` });
      }
      this.pedidos.push({ tipo: 'storage', nome: 'carregar', metodo, corpo: { caminho: resto, tipo: request.headers()['content-type'] || '' }, url: url.href });
      return json({ Key: resto, Id: 'objeto-e2e' });
    }

    let corpo = null;
    try { corpo = request.postDataJSON(); } catch { corpo = request.postData(); }
    const responder = (resposta) => (typeof resposta === 'function' ? resposta(corpo ?? {}) : resposta);

    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const nome = url.pathname.slice('/rest/v1/rpc/'.length);
      this.pedidos.push({ tipo: 'rpc', nome, metodo, corpo: corpo ?? {}, url: url.href });
      if (!(nome in this.rpc)) return route.fallback();
      const r = await responder(this.rpc[nome]);
      if (r === SEM_REDE) return route.abort('internetdisconnected');
      return r instanceof Error ? json({ code: 'P0001', message: r.message }, 400) : json(r ?? null);
    }

    if (url.pathname.startsWith('/rest/v1/')) {
      const nome = url.pathname.slice('/rest/v1/'.length).split('/')[0];
      if (metodo !== 'GET') {
        this.pedidos.push({ tipo: 'tabela', nome, metodo, corpo: corpo ?? {}, url: url.href });
        const id = url.searchParams.get('id')?.replace(/^eq\./, '');
        const linha = metodo === 'PATCH' && this.gravaveis.has(nome) && this.tabelas[nome].find((l) => l.id === id);
        return linha ? json([Object.assign(linha, corpo)]) : route.fallback();
      }
      if (!(nome in this.tabelas)) return route.fallback();
      const linhas = this.tabelas[nome];
      if ((request.headers().accept || '').includes('vnd.pgrst.object')) {
        return linhas.length === 1 ? json(linhas[0]) : json({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }, 406);
      }
      return json(linhas);
    }

    if (url.pathname.startsWith('/auth/v1/')) {
      const nome = url.pathname.slice('/auth/v1/'.length);
      this.pedidos.push({ tipo: 'auth', nome, metodo, corpo: corpo ?? {}, url: url.href });
      if (nome === 'user' && this.conta) {
        return json({ id: this.conta.id, email: this.conta.email, aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'email' }, user_metadata: {}, factors: [] });
      }
      return json({});
    }

    if (url.pathname.startsWith(API)) {
      const nome = `${metodo} ${url.pathname.slice(API.length) || '/'}`;
      if (!(nome in this.rotas)) return route.fallback();
      this.pedidos.push({ tipo: 'api', nome, metodo, corpo: corpo ?? {}, url: url.href });
      return json(await responder(this.rotas[nome]));
    }
    return route.fallback();
  }
}

/**
 * O `test` destes specs: cada um tem a sua loja falsa e o seu servidor; no fim, nenhum erro de JavaScript chegou à
 * telemetria do site.
 */
export const test = base.extend({
  loja: async ({ context }, entregar) => {
    const loja = new LojaFalsa();
    await loja.ligar(context);
    await entregar(loja);
    expect(loja.telemetria.filter((e) => e.kind === 'error'), 'erros de JavaScript durante o teste').toEqual([]);
  },
  servidor: async ({ context, loja }, entregar) => {
    const servidor = new Servidor(loja);
    await servidor.ligar(context);
    await entregar(servidor);
  },
});

export { expect };
