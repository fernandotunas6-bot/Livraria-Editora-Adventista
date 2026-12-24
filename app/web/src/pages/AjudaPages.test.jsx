// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// As páginas de ajuda: o assunto da mensagem, a pesquisa das perguntas, as encomendas da conta no rastreio.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30000 });

vi.mock('@/components/Header.jsx', () => ({ default: () => null }));
vi.mock('@/components/Footer.jsx', () => ({ default: () => null }));
vi.mock('@/components/ShoppingCart.jsx', () => ({ default: () => null }));
vi.mock('@/components/PageBannerSlider', () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock('@/components/anuncios/EspacoAnuncioLazy', () => ({ default: () => null }));
vi.mock('@/components/lojas/LojasParaContacto', () => ({ default: () => null }));
vi.mock('react-helmet', () => ({ Helmet: () => null }));
let settings = {};
vi.mock('@/hooks/useSiteSettings', () => ({ useSiteSettings: () => ({ settings }) }));
const toast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }), toast }));
const encomendas = [
  { id: '1', order_number: 'LA-1', status: 'pending', delivery_status: 'received', payment_status: 'pending', payment_method_code: 'transferencia', created: '2026-12-20T10:00:00Z' },
  { id: '2', order_number: 'LA-2', status: 'confirmed', delivery_status: 'preparing', payment_status: 'paid', created: '2026-12-10T10:00:00Z' },
];
let auth = { isAuthed: false, user: null };
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ ...auth, fetchUserOrders: async () => encomendas }) }));
const trackOrder = vi.fn(async (n) => { throw new Error(`Encomenda ${n} não encontrada.`); });
vi.mock('@/api/PlatformApi', async (original) => ({
  ...(await original()), trackOrder, getPaymentMethods: async () => ({ methods: [{ code: 'transferencia', type: 'transfer' }] }), getPhysicalStores: async () => [],
}));

const { default: ContactPage } = await import('./ContactPage');
const { default: FAQPage } = await import('./FAQPage');
const { default: TrackOrderPage } = await import('./TrackOrderPage');
const { celulasLivres } = await import('./CollectionsPage');
const { FAQ_LINKS, FAQ_SECTIONS } = await import('@/lib/faqData');

let host;
let root;
const pedidos = [];
beforeEach(() => {
  settings = {};
  auth = { isAuthed: false, user: null };
  pedidos.length = 0;
  trackOrder.mockClear();
  toast.mockClear();
  globalThis.fetch = vi.fn(async (url, init) => { pedidos.push({ url: String(url), corpo: init?.body ? JSON.parse(init.body) : null }); return { ok: true, status: 200, json: async () => ({ ok: true }) }; });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const espera = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const render = async (ui, em = '/') => {
  await act(async () => root.render(<MemoryRouter initialEntries={[em]}>{ui}</MemoryRouter>));
  await espera();
};
async function escrever(el, valor) {
  const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
  await act(async () => { setter.call(el, valor); el.dispatchEvent(new Event('input', { bubbles: true })); });
}
const botao = (t) => [...host.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t));

describe('contacto', () => {
  it('o assunto escolhido vai na primeira linha da mensagem e a caixa pede o que faz falta', async () => {
    await render(<ContactPage />, '/contact');
    await act(async () => botao('Uma encomenda').click());
    expect(host.querySelector('a[href="/track"]')).not.toBeNull();
    expect(host.querySelector('#message').placeholder).toContain('número da encomenda');
    await escrever(host.querySelector('#name'), 'Ana');
    await escrever(host.querySelector('#email'), 'ana@exemplo.invalid');
    await escrever(host.querySelector('#message'), 'Ainda não chegou.');
    await act(async () => host.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    await espera();
    const enviado = pedidos.find((p) => p.url.includes('contact-message'));
    expect(enviado.corpo.message).toBe('Assunto: Uma encomenda\n\nAinda não chegou.');
  });

  it('sem assunto, a mensagem segue como foi escrita', async () => {
    await render(<ContactPage />, '/contact');
    await escrever(host.querySelector('#name'), 'Ana');
    await escrever(host.querySelector('#email'), 'ana@exemplo.invalid');
    await escrever(host.querySelector('#message'), 'Bom dia!');
    await act(async () => host.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    await espera();
    expect(pedidos.find((p) => p.url.includes('contact-message')).corpo.message).toBe('Bom dia!');
  });
});

describe('perguntas frequentes', () => {
  it('a pesquisa mostra só as que falam disso, já abertas, e diz quando não há nenhuma', async () => {
    await render(<FAQPage />, '/faq');
    const total = FAQ_SECTIONS.flatMap((s) => s.questions).length;
    expect(host.querySelectorAll('section h3')).toHaveLength(total);
    await escrever(host.querySelector('input[type="search"]'), 'devolucao');
    await espera();
    const vistas = [...host.querySelectorAll('section h3')];
    expect(vistas.length).toBeGreaterThan(0);
    expect(vistas.length).toBeLessThan(total);
    expect(vistas[0].querySelector('button').getAttribute('aria-expanded')).toBe('true');
    await escrever(host.querySelector('input[type="search"]'), 'xilofone');
    await espera();
    expect(host.querySelectorAll('section h3')).toHaveLength(0);
    expect(host.textContent).toContain('Nenhuma pergunta fala de «xilofone»');
  });

  it('as ligações das respostas são de perguntas que existem', () => {
    const perguntas = FAQ_SECTIONS.flatMap((s) => s.questions.map((q) => q.question));
    for (const q of Object.keys(FAQ_LINKS)) expect(perguntas, q).toContain(q);
  });

  it('o assistente só se oferece quando está ligado e à vista nesta página', async () => {
    await render(<FAQPage />, '/faq');
    expect(host.querySelector('a[href="/faq?ajuda=1"]')).not.toBeNull();
    settings = { chat_enabled: false };
    act(() => root.unmount());
    root = createRoot(host);
    await render(<FAQPage />, '/faq');
    expect(host.querySelector('a[href="/faq?ajuda=1"]')).toBeNull();
    expect(host.querySelector('a[href="/contact"]')).not.toBeNull();
  });
});

describe('rastreio', () => {
  it('com sessão, as últimas encomendas procuram-se com um toque', async () => {
    auth = { isAuthed: true, user: { id: 'u1', email: 'ana@exemplo.invalid' } };
    await render(<TrackOrderPage />, '/track');
    await espera();
    // paga-se antes do envio: diz o mesmo que o Perfil
    expect(botao('LA-1').textContent).toContain('Falta pagar');
    expect(botao('LA-2').textContent).toContain('A preparar');
    await act(async () => botao('LA-2').click());
    await espera();
    expect(trackOrder).toHaveBeenCalledWith('LA-2', expect.objectContaining({ email: 'ana@exemplo.invalid' }));
    expect(host.querySelector('#rastreio-numero').value).toBe('LA-2');
  });

  it('sem sessão, só a ajuda', async () => {
    await render(<TrackOrderPage />, '/track');
    expect(host.textContent).not.toContain('As suas encomendas');
    expect(host.querySelector('a[href="/faq"]')).not.toBeNull();
  });
});

describe('coleções', () => {
  it('a publicidade enche as células que sobram na última fila', () => {
    expect(celulasLivres(3)).toBe('sm:col-span-1 lg:col-span-3');
    expect(celulasLivres(4)).toBe('sm:col-span-2 lg:col-span-2');
    expect(celulasLivres(5)).toBe('sm:col-span-1 lg:col-span-1');
    expect(celulasLivres(6)).toBe('sm:col-span-2 lg:col-span-3');
  });
});
