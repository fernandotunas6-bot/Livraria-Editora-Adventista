// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/hooks/useSiteSettings', () => ({ useSiteSettings: () => ({ settings: { whatsapp: '926 445 277' } }) }));
vi.mock('@/hooks/useCasa', () => ({ useCasa: () => ({ casa: null, fazer: vi.fn(), aFazer: false }) }));
vi.mock('@/components/ProductCard', () => ({
  ProductGrid: ({ products }) => <ul data-testid="grelha">{products.map((p) => <li key={p.id}>{p.title}</li>)}</ul>,
}));

const { default: PesquisaDaLoja } = await import('./PesquisaDaLoja');
const { default: SemResultados } = await import('./SemResultados');
const { default: FiltrosActivos, filtrosActivos } = await import('./FiltrosActivos');

const catalogo = [
  { id: 'l1', title: 'Conecte-se com Seu Filho', author: 'Ninayette Galleguillos', type: { value: 'Família & Relacionamentos' }, purchasable: true },
  { id: 'l2', title: 'O Lar Adventista', author: 'Ellen G. White', type: { value: 'Família & Relacionamentos' }, purchasable: true },
];
const SEM_FILTROS = {
  categories: [], collection: '', minPrice: 0, maxPrice: Infinity, search: '', author: '', isbn: '', publisher: '',
  language: '', productType: '', yearFrom: '', yearTo: '', featuredOnly: false, inStockOnly: false, options: {},
};

let host;
let root;
let onde;
const Onde = () => { onde = useLocation().pathname; return null; };
const montar = (el) => act(async () => root.render(<MemoryRouter initialEntries={['/shop']}><Onde />{el}</MemoryRouter>));
const escrever = async (campo, texto) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(campo, texto);
  campo.dispatchEvent(new Event('input', { bubbles: true }));
});
const tecla = (campo, key) => act(async () => { campo.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });
const tocar = (el) => act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); });

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe('o campo de pesquisa da loja', () => {
  it('filtra sozinho, depois de se parar de escrever', async () => {
    const procurar = vi.fn();
    await montar(<PesquisaDaLoja valor="" onProcurar={procurar} catalogo={catalogo} />);
    await escrever(host.querySelector('input'), 'lar');
    expect(procurar).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(400); });
    expect(procurar).toHaveBeenCalledWith('lar');
  });

  it('um livro sugerido abre a página dele; um género ou um autor filtra a loja', async () => {
    const genero = vi.fn();
    const autor = vi.fn();
    await montar(<PesquisaDaLoja valor="" onProcurar={() => {}} onGenero={genero} onAutor={autor} catalogo={catalogo} />);
    const campo = host.querySelector('input');
    const opcao = (texto) => [...host.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes(texto));

    await escrever(campo, 'família');
    await tocar(opcao('Família & Relacionamentos'));
    expect(genero).toHaveBeenCalledWith('Família & Relacionamentos');

    await escrever(campo, 'white');
    await tocar([...host.querySelectorAll('[role="option"]')].find((o) => o.textContent.endsWith('autor')));
    expect(autor).toHaveBeenCalledWith('Ellen G. White');

    await escrever(campo, 'conecte');
    await tocar(opcao('Conecte-se'));
    expect(onde).toBe('/product/l1');
  });

  it('com as setas e o Enter, e o Escape fecha', async () => {
    await montar(<PesquisaDaLoja valor="" onProcurar={() => {}} catalogo={catalogo} />);
    const campo = host.querySelector('input');
    await escrever(campo, 'lar');
    expect(campo.getAttribute('aria-expanded')).toBe('true');
    await tecla(campo, 'ArrowDown');
    expect(campo.getAttribute('aria-activedescendant')).toBe(host.querySelector('[aria-selected="true"]').id);
    await tecla(campo, 'Escape');
    expect(campo.getAttribute('aria-expanded')).toBe('false');
    await escrever(campo, 'lar a');
    await tecla(campo, 'ArrowDown');
    await tecla(campo, 'Enter');
    expect(onde).toBe('/product/l2');
  });

  it('o × limpa logo', async () => {
    const procurar = vi.fn();
    await montar(<PesquisaDaLoja valor="lar" onProcurar={procurar} catalogo={catalogo} />);
    await tocar(host.querySelector('[aria-label="Limpar a pesquisa"]'));
    expect(procurar).toHaveBeenCalledWith('');
    expect(host.querySelector('input').value).toBe('');
  });
});

describe('quando não há nenhum livro', () => {
  it('mostra os parecidos, a Biblioteca e o pedido por WhatsApp com o que se procurou', async () => {
    await montar(<SemResultados termo="criar um filho" catalogo={catalogo} />);
    expect(host.textContent).toContain('Nada com «criar um filho»');
    expect(host.querySelector('[data-testid="grelha"]').textContent).toBe('Conecte-se com Seu Filho');
    const hrefs = [...host.querySelectorAll('a')].map((a) => decodeURIComponent(a.getAttribute('href')));
    expect(hrefs[0]).toBe('/biblioteca?q=criar um filho');
    expect(hrefs[1]).toBe('https://wa.me/244926445277?text=Olá! Procuro este livro: criar um filho');
    // e o pedido à equipa já vem com o que se escreveu
    expect(host.querySelector('#procura-titulo').value).toBe('criar um filho');
  });

  it('se são os outros filtros que escondem, diz quantos há sem eles', async () => {
    const so = vi.fn();
    await montar(<SemResultados termo="lar" catalogo={catalogo} temOutrosFiltros onSoPesquisa={so} />);
    expect(host.textContent).toContain('Sem os outros filtros há 1 resultado.');
    expect(host.querySelector('[data-testid="grelha"]')).toBeNull();
    await tocar([...host.querySelectorAll('button')].find((b) => b.textContent.includes('esse resultado')));
    expect(so).toHaveBeenCalled();
  });

  it('sem pesquisa, só o caminho de volta', async () => {
    const limpar = vi.fn();
    await montar(<SemResultados catalogo={catalogo} temOutrosFiltros onLimpar={limpar} />);
    expect(host.textContent).toContain('Nenhum livro com estes filtros');
    expect(host.querySelectorAll('a')).toHaveLength(0);
    await tocar(host.querySelector('button'));
    expect(limpar).toHaveBeenCalled();
  });
});

describe('os filtros escolhidos', () => {
  const kz = (v) => v.toLocaleString('pt-AO');
  const nomes = (filtros, extra = {}) => filtrosActivos({ ...SEM_FILTROS, ...filtros }, { updateFilter: () => {}, updateOptionFilter: () => {}, ...extra }).map((f) => f.nome);

  it('diz tudo o que está a filtrar, também o preço e a editora', () => {
    expect(nomes({})).toEqual([]);
    expect(nomes({
      search: 'lar', categories: ['Bíblias'], publisher: 'CPB', minPrice: 5000, maxPrice: 9000, inStockOnly: true,
    }, { disponiveis: { minPrice: 100, maxPrice: 52000 } })).toEqual(['«lar»', 'Bíblias', 'CPB', `${kz(5000)} a ${kz(9000)} Kz`, 'Com stock']);
  });

  it('os limites de preço do próprio catálogo não são um filtro', () => {
    expect(nomes({ minPrice: 100, maxPrice: 52000 }, { disponiveis: { minPrice: 100, maxPrice: 52000 } })).toEqual([]);
  });

  it('a categoria da própria página não se retira', () => {
    expect(nomes({ categories: ['fe-doutrina', 'Bíblias'] }, { fixa: 'fe-doutrina' })).toEqual(['Bíblias']);
  });

  it('cada um sai com um toque', async () => {
    const mudar = vi.fn();
    const lista = filtrosActivos({ ...SEM_FILTROS, author: 'Ellen G. White', featuredOnly: true }, { updateFilter: mudar, updateOptionFilter: () => {} });
    await montar(<FiltrosActivos lista={lista} onLimpar={() => {}} />);
    await tocar(host.querySelector('[aria-label="Retirar o filtro Ellen G. White"]'));
    expect(mudar).toHaveBeenCalledWith('author', '');
  });
});
