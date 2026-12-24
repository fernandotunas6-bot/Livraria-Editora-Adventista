// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const sessao = { isAuthed: true, user: { id: 'u1', email: 'a@b.ao' }, ready: true };
const carrinho = { cartItems: [], addToCart: vi.fn(async () => {}) };
const abrir = vi.fn();
const api = {};
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => sessao }));
vi.mock('@/hooks/useAuthDialog', () => ({ useAuthDialog: () => ({ openAuth: abrir }) }));
vi.mock('@/hooks/useCart', () => ({ useCart: () => carrinho }));
vi.mock('@/api/EcommerceApi', () => ({
  getProduct: vi.fn(async (id) => ({ id, title: 'O Desejado', variants: [{ id: `${id}-default`, inventory_quantity: 4 }] })),
  formatCurrency: (c) => `${c / 100} Kz`,
}));
vi.mock('@/lib/supabaseClient', () => ({
  APP_API_URL: 'https://x/app',
  supabase: {
    rpc: (nome, args) => (api[nome] ? Promise.resolve(api[nome](args)) : Promise.resolve({ data: null, error: { code: 'PGRST202' } })),
    from: () => ({ select: () => ({ maybeSingle: async () => ({ data: api.guardado ?? null }) }) }),
  },
}));

const { esquecerCasa } = await import('@/hooks/useCasa');
const { default: AccoesDoLivro, daquiA } = await import('./AccoesDoLivro');
const { default: ValeNoCarrinho } = await import('./ValeNoCarrinho');
const { default: LigacoesDaCasa } = await import('./LigacoesDaCasa');
const { default: ProcurarPorSi } = await import('./ProcurarPorSi');
const { default: NoFacebook } = await import('./NoFacebook');
const { default: CasaDoCliente } = await import('@/components/account/CasaDoCliente');

const CASA = {
  regras: { compras: { cada: 5, valor: 2000, minimo: 0, dias: 60 } }, compras: 4, amigos: null,
  vales: [{ id: 'v1', valor: 2000, minimo: 5000, motivo: 'Pelas suas 5 compras.', valido_ate: '2099-01-01T00:00:00Z' }],
  continuas: [], seguidos: [], procurados: [], preferencias: { relacao: true, email: true, sms: false, whatsapp: false },
};
let host; let root;
const montar = (el) => act(async () => { root.render(<MemoryRouter>{el}</MemoryRouter>); });
const botao = (t) => [...document.body.querySelectorAll('button, a')].find((b) => b.textContent.includes(t));
const tocar = (el) => act(async () => { el.click(); });

beforeEach(() => {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  for (const k of Object.keys(api)) delete api[k];
  Object.assign(sessao, { isAuthed: true, user: { id: 'u1', email: 'a@b.ao' } });
  carrinho.cartItems = []; carrinho.addToCart.mockClear(); abrir.mockClear();
  localStorage.clear(); esquecerCasa();
  api.casa_minha = () => ({ data: CASA, error: null });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });

const livro = { id: 'abc123def456ghi', title: 'O Desejado', author: 'Ellen G. White' };

describe('na página do livro', () => {
  it('sem conta, abre a entrada em vez de falhar', async () => {
    Object.assign(sessao, { isAuthed: false, user: null });
    await montar(<AccoesDoLivro product={livro} />);
    await tocar(botao('Receber sempre'));
    expect(abrir).toHaveBeenCalledWith({ mode: 'login', reason: 'casa' });
  });

  it('segue o autor e passa a dizer que o segue', async () => {
    const pedidos = [];
    api.seguir = (a) => { pedidos.push(a); api.casa_minha = () => ({ data: { ...CASA, seguidos: [{ tipo: 'autor', valor: 'Ellen G. White' }] }, error: null }); return { data: null, error: null }; };
    await montar(<AccoesDoLivro product={livro} />);
    await tocar(botao('Seguir Ellen G. White'));
    expect(pedidos).toEqual([{ p_tipo: 'autor', p_valor: 'Ellen G. White', p_ligar: true }]);
    expect(botao('A seguir Ellen G. White').getAttribute('aria-pressed')).toBe('true');
  });

  it('com vários autores ou uma edição digital, só mostra o que faz sentido', async () => {
    await montar(<AccoesDoLivro product={{ ...livro, author: 'Ana Dias; Rui Lopes' }} />);
    expect(botao('Seguir')).toBeUndefined();
    await montar(<AccoesDoLivro product={{ ...livro, author: '' }} digital />);
    expect(host.textContent).toBe('');
  });

  it('sem o serviço na base de dados, não aparece nada', async () => {
    delete api.casa_minha;
    await montar(<AccoesDoLivro product={livro} />);
    expect(host.textContent).toBe('');
  });

  it('a data seguinte cai no fim do mês quando o dia não existe', () => {
    expect(daquiA(1, new Date('2027-01-31T10:00:00Z'))).toBe('2027-02-28');
    expect(daquiA(3, new Date('2026-12-24T10:00:00Z'))).toBe('2027-03-24');
  });
});

describe('o vale no carrinho', () => {
  const linhas = [{ price: 3000, quantity: 2 }];
  it('propõe, aplica e tira', async () => {
    const escolher = vi.fn();
    await montar(<ValeNoCarrinho vales={CASA.vales} linhas={linhas} escolhido={null} onEscolher={escolher} />);
    await tocar(botao('Usar o vale'));
    expect(escolher).toHaveBeenCalledWith(CASA.vales[0]);
    await montar(<ValeNoCarrinho vales={CASA.vales} linhas={linhas} escolhido={CASA.vales[0]} onEscolher={escolher} />);
    expect(host.textContent).toContain('−2000 Kz');
    await tocar(botao('Tirar'));
    expect(escolher).toHaveBeenLastCalledWith(null);
  });
  it('abaixo do mínimo, diz quanto falta; sem vales, nada', async () => {
    await montar(<ValeNoCarrinho vales={CASA.vales} linhas={[{ price: 3000, quantity: 1 }]} onEscolher={() => {}} />);
    expect(host.textContent).toContain('Faltam 2000 Kz');
    await montar(<ValeNoCarrinho vales={[]} linhas={linhas} onEscolher={() => {}} />);
    expect(host.textContent).toBe('');
  });
});

describe('o carrinho que acompanha a conta', () => {
  it('volta ao entrar com o carrinho vazio, e guarda o que muda', async () => {
    vi.useFakeTimers();
    const guardados = [];
    api.guardado = { itens: [{ livro: 'abc123def456ghi', qtd: 2 }] };
    api.carrinho_guardar = (a) => { guardados.push(a.p_itens); return { data: null, error: null }; };
    await montar(<LigacoesDaCasa />);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(carrinho.addToCart).toHaveBeenCalledTimes(1);
    expect(carrinho.addToCart.mock.calls[0][2]).toBe(2);
    carrinho.cartItems = [{ product: { id: 'abc123def456ghi' }, variant: { id: 'abc123def456ghi-default' }, quantity: 3 }];
    await montar(<LigacoesDaCasa />);
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(guardados.at(-1)).toEqual([expect.objectContaining({ livro: 'abc123def456ghi', qtd: 3 })]);
    // vazio, guarda-se logo: o que a pessoa tirou não volta
    carrinho.cartItems = [];
    await montar(<LigacoesDaCasa />);
    await act(async () => { await vi.advanceTimersByTimeAsync(5); });
    expect(guardados.at(-1)).toEqual([]);
  });

  it('sem sessão não lê nem guarda nada', async () => {
    Object.assign(sessao, { isAuthed: false, user: null });
    api.carrinho_guardar = vi.fn(() => ({ data: null, error: null }));
    carrinho.cartItems = [{ product: { id: 'abc123def456ghi' }, variant: { id: 'abc123def456ghi-default' }, quantity: 1 }];
    await montar(<LigacoesDaCasa />);
    expect(api.carrinho_guardar).not.toHaveBeenCalled();
  });

  it('usa o convite guardado uma vez', async () => {
    localStorage.setItem('livraria_convite', JSON.stringify({ codigo: 'AB2C3D', em: Date.now() }));
    api.casa_convite_usar = vi.fn(() => ({ data: 1000, error: null }));
    await montar(<LigacoesDaCasa />);
    expect(api.casa_convite_usar).toHaveBeenCalledWith({ p_codigo: 'AB2C3D' });
    expect(localStorage.getItem('livraria_convite')).toBeNull();
  });
});

describe('na conta', () => {
  it('mostra os vales, quanto falta para o próximo e guarda as preferências', async () => {
    const gravadas = [];
    api.casa_preferencias_gravar = (a) => { gravadas.push(a.p); return { data: null, error: null }; };
    await montar(<CasaDoCliente />);
    expect(host.textContent.replace(/\s/g, ' ')).toContain('2 000 Kz');
    expect(host.textContent).toContain('Falta-lhe 1 compra.');
    expect(host.textContent).not.toContain('Trazer um amigo');
    await tocar(host.querySelector('#mensagens-whatsapp'));
    expect(gravadas).toEqual([{ relacao: true, email: true, sms: false, whatsapp: true }]);
  });

  it('com a regra dos amigos ligada, dá o convite para partilhar', async () => {
    api.casa_minha = () => ({ data: { ...CASA, regras: { amigo: { valor: 1500, valor_amigo: 1000, minimo: 0, dias: 30 } }, amigos: { vieram: 2, compraram: 1 } }, error: null });
    api.casa_convite = () => ({ data: 'AB2C3D', error: null });
    await montar(<CasaDoCliente />);
    expect(host.textContent).toContain('2 amigos entraram, 1 já comprou');
    expect(decodeURIComponent(botao('WhatsApp').getAttribute('href'))).toContain('?amigo=AB2C3D');
    expect(botao('Facebook').getAttribute('href')).toContain('facebook.com/sharer');
  });
});

describe('o livro que a loja não tem', () => {
  it('faz o pedido e diz o que acontece a seguir', async () => {
    const pedidos = [];
    api.livro_procurar = (a) => { pedidos.push(a); return { data: 'p1', error: null }; };
    await montar(<ProcurarPorSi inicial="A Ciência do Bom Viver" />);
    await act(async () => { host.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(pedidos).toEqual([{ p_titulo: 'A Ciência do Bom Viver', p_autor: '', p_nota: '' }]);
    expect(host.textContent).toContain('Vamos procurar «A Ciência do Bom Viver»');
  });
});

describe('o livro no Facebook', () => {
  it('leva à publicação e mostra os comentários aprovados', async () => {
    api.livro_no_facebook = () => ({ data: { endereco: 'https://www.facebook.com/1_2', comentarios: [{ nome: 'Ana', texto: 'Muito bom', resposta: 'Obrigado!', criado: '2026-12-01T10:00:00Z' }] }, error: null });
    await montar(<NoFacebook bookId="b" url="https://x.ao/product/b" />);
    expect(botao('Comentar no Facebook').getAttribute('href')).toBe('https://www.facebook.com/1_2');
    expect(host.textContent).toContain('Muito bom');
    expect(host.textContent).toContain('Obrigado!');
  });
  it('sem publicação (ou com um endereço estranho), propõe partilhar', async () => {
    api.livro_no_facebook = () => ({ data: { endereco: 'https://mau.net/x', comentarios: [] }, error: null });
    await montar(<NoFacebook bookId="b" url="https://x.ao/product/b" />);
    expect(botao('Partilhar no Facebook').getAttribute('href')).toContain('sharer.php?u=https%3A%2F%2Fx.ao%2Fproduct%2Fb');
  });
});
