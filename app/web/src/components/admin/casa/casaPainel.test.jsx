// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView = () => {};
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
const api = vi.hoisted(() => ({}));
vi.mock('@/lib/casaPainel', async () => ({
  prazoAberto: (d) => Date.now() - new Date(d).getTime() < 86400000,
  ENDERECO_DA_API: 'https://x/app',
  ...Object.fromEntries(['painelDaCasa', 'gravarRegras', 'gravarMomento', 'oferecerVale', 'anularVale', 'listarVales', 'definirEdicaoSeguinte', 'listarProcurados', 'responderProcurado',
    'listarConversas', 'listarMensagens', 'marcarConversa', 'listarComentarios', 'listarPublicacoes', 'responderConversa', 'tratarComentario', 'publicarLivro', 'ligarPagina']
    .map((n) => [n, (...a) => api[n](...a)])),
}));
vi.mock('@/api/EcommerceApi', () => ({ searchProducts: vi.fn(async () => ({ products: [] })) }));
vi.mock('@/components/admin/shell/AdminViewNav', () => ({ AdminViewNav: () => null, useSectionView: (s) => ({ view: api.vista, sectionId: s, views: [] }) }));

const { default: CasaTab } = await import('./CasaTab');
const { default: RedesTab } = await import('./RedesTab');
const { default: FacebookConfigForm } = await import('../FacebookConfigForm');

let host; let root;
const montar = (el) => act(async () => { root.render(<MemoryRouter>{el}</MemoryRouter>); });
const botao = (t) => [...document.body.querySelectorAll('button, a')].find((b) => b.textContent.trim() === t);
const tocar = (el) => act(async () => { el.click(); });
const enviar = (f) => act(async () => { f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
const escrever = (el, v) => act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); for (const k of Object.keys(api)) delete api[k]; });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

const regra = (x) => ({ ligado: false, valor: 0, minimo: 0, dias: 60, ...x });
const PAINEL = {
  regras: { compras: regra({ cada: 5 }), amigo: regra({ valor_amigo: 0 }), regresso: regra() },
  momentos: [{ id: 'carrinho', tipo: 'relacao', ligado: true, email: true, sms: false, whatsapp: false, espera: 1, titulo: 'T', texto: 'X', enviadas: 3 }],
  vales: { activos: 2, activos_valor: 4000, usados: 1, usados_valor: 1500 }, continuas: [], seguidos: [], procurados: 0, amigos: { vieram: 0, compraram: 0 },
};

describe('Painel → Cliente da casa', () => {
  it('ligar uma regra mostra os campos e a frase que o cliente vai ler, e grava', async () => {
    api.vista = 'regras';
    api.painelDaCasa = async () => PAINEL;
    api.gravarRegras = vi.fn(async () => null);
    await montar(<CasaTab />);
    expect(host.querySelector('#compras-valor')).toBeNull();
    await tocar(host.querySelector('#regra-compras'));
    await escrever(host.querySelector('#compras-valor'), '2 000');
    expect(host.textContent.replace(/\s/g, ' ')).toContain('Ao fim de cada 5 compras pagas, recebe um vale de 2 000 Kz.');
    await enviar(host.querySelector('form'));
    expect(api.gravarRegras.mock.calls[0][0].compras).toMatchObject({ ligado: true, valor: '2000', cada: 5 });
  });

  it('uma mensagem desliga-se com um toque', async () => {
    api.vista = 'mensagens';
    api.painelDaCasa = async () => PAINEL;
    api.gravarMomento = vi.fn(async () => null);
    await montar(<CasaTab />);
    expect(host.textContent).toContain('Carrinho por acabar');
    await tocar(host.querySelector('[role="switch"]'));
    expect(api.gravarMomento).toHaveBeenCalledWith('carrinho', { ligado: false });
  });

  it('responde a um livro procurado', async () => {
    api.vista = 'procurados';
    api.listarProcurados = vi.fn(async () => [{ id: 'p1', titulo: 'Educação', autor: 'Ellen G. White', nota: '', estado: 'procura', criado: '2026-12-20T10:00:00Z', nome: 'Ana', email: 'a@b.ao', telefone: '' }]);
    api.responderProcurado = vi.fn(async () => null);
    await montar(<CasaTab />);
    await tocar(botao('Responder'));
    await tocar(botao('Encontrámos'));
    expect(api.responderProcurado).toHaveBeenCalledWith({ id: 'p1', estado: 'encontrado', livro: undefined, resposta: '' });
  });
});

describe('Painel → Redes sociais', () => {
  const conversa = (x) => ({ id: 'c1', canal: 'whatsapp', contacto: '244923000000', nome: 'Ana', estado: 'equipa', ultima: new Date().toISOString(), ultima_cliente: new Date().toISOString(), por_ler: 1, ...x });
  it('abre a conversa, marca-a como lida e responde', async () => {
    api.vista = 'conversas';
    api.listarConversas = async () => [conversa()];
    api.listarMensagens = async () => [{ id: 1, autor: 'cliente', texto: 'Têm a Bíblia?', estado: 'recebida', detalhe: '', criado: new Date().toISOString() }];
    api.marcarConversa = vi.fn(async () => null);
    api.responderConversa = vi.fn(async () => null);
    await montar(<RedesTab />);
    await tocar(host.querySelector('li button'));
    expect(api.marcarConversa).toHaveBeenCalledWith('c1');
    expect(host.textContent).toContain('Têm a Bíblia?');
    await escrever(host.querySelector('textarea'), 'Temos sim.');
    await enviar(host.querySelector('form'));
    expect(api.responderConversa).toHaveBeenCalledWith('c1', 'Temos sim.');
  });

  it('passadas 24 horas, não deixa escrever e diz porquê', async () => {
    api.vista = 'conversas';
    api.listarConversas = async () => [conversa({ por_ler: 0, ultima_cliente: '2026-01-01T00:00:00Z' })];
    api.listarMensagens = async () => [];
    await montar(<RedesTab />);
    await tocar(host.querySelector('li button'));
    expect(host.querySelector('textarea')).toBeNull();
    expect(host.textContent).toContain('Passaram mais de 24 horas');
  });

  it('um comentário só vai para o site se for de um livro, e um endereço estranho não vira ligação', async () => {
    api.vista = 'comentarios';
    api.listarComentarios = async () => [
      { id: '1_2', autor: 'Rui', texto: 'Muito bom', estado: 'novo', resposta: '', criado: new Date().toISOString(), publicacao: { endereco: 'https://www.facebook.com/1', livro: { id: 'b1', title: 'Educação' } } },
      { id: '1_3', autor: 'Zé', texto: 'Olá', estado: 'novo', resposta: '', criado: new Date().toISOString(), publicacao: { endereco: 'javascript:alert(1)', livro: null } },
    ];
    api.tratarComentario = vi.fn(async () => null);
    await montar(<RedesTab />);
    expect([...host.querySelectorAll('button')].filter((b) => b.textContent.includes('Mostrar no site'))).toHaveLength(1);
    expect(host.querySelectorAll('a')).toHaveLength(1);
    await tocar([...host.querySelectorAll('button')].find((b) => b.textContent.includes('Mostrar no site')));
    expect(api.tratarComentario).toHaveBeenCalledWith('1_2', 'aprovar', undefined);
  });
});

describe('Integrações → Página do Facebook', () => {
  it('cria um código comprido, guarda tudo e liga', async () => {
    const guardar = vi.fn(async () => {});
    api.ligarPagina = vi.fn(async () => ({ nome: 'Livraria', avisos: true, erro: '' }));
    await montar(<FacebookConfigForm app={{ id: 'a', config: { page_id: '1000', page_access_token: 'EAA', app_secret: 's' } }} onSave={guardar} />);
    expect(host.querySelector('#fb-webhook').value).toBe('https://x/app/webhooks/meta');
    await tocar(host.querySelector('[aria-label="Criar um código"]'));
    expect(host.querySelector('#fb-codigo').value).toMatch(/^[0-9a-f]{36}$/);
    await tocar(botao('Guardar e ligar a Página'));
    expect(guardar.mock.calls[0][1]).toMatchObject({ page_id: '1000', page_access_token: 'EAA', app_secret: 's', verify_token: expect.stringMatching(/^[0-9a-f]{36}$/) });
    expect(api.ligarPagina).toHaveBeenCalled();
  });
});
