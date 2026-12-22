// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { OPEN_CART_EVENT, OPEN_HEADER_SEARCH_EVENT, activeTab, bottomNavVisible, requestCartOpen } from './mobileNav';

describe('evento de pesquisa', () => {
  it('é o mesmo que o cabeçalho ouve', () => {
    const header = readFileSync(path.resolve(__dirname, '../components/Header.jsx'), 'utf8');
    expect(header).toContain(`OPEN_HEADER_SEARCH_EVENT = '${OPEN_HEADER_SEARCH_EVENT}'`);
  });
});

describe('bottomNavVisible', () => {
  it('aparece nas páginas de descoberta e de conta', () => {
    for (const p of ['/', '/shop', '/shop/biblias', '/colecoes', '/colecoes/x', '/profile', '/track', '/about', '/contact', '/faq', '/lojas', '/success'])
      expect(bottomNavVisible(p), p).toBe(true);
  });
  it('não aparece na ficha do livro (tem a barra de compra) nem nos ecrãs de tarefa', () => {
    for (const p of ['/product/abc', '/admin', '/admin?tab=orders', '/painel', '/login', '/forgot-password', '/reset-password', '/unsubscribe', '/colportor', '/colportor/'])
      expect(bottomNavVisible(p), p).toBe(false);
    // A área do colportor tem a barra dela; a candidatura e a verificação do cartão ficam com a da loja.
    for (const p of ['/colportor/candidatura', '/colportor/verificar/CPT-0007']) expect(bottomNavVisible(p), p).toBe(true);
  });
});

describe('bottomNavVisible nas mensagens da comunidade', () => {
  it('a lista tem a barra; uma conversa aberta tem a caixa de escrita no lugar dela', () => {
    expect(bottomNavVisible('/comunidade/mensagens')).toBe(true);
    expect(bottomNavVisible('/comunidade/mensagens/sala')).toBe(false);
    expect(bottomNavVisible('/comunidade/mensagens/leitor-abc')).toBe(false);
  });
});

describe('activeTab', () => {
  it('marca o separador da página', () => {
    expect(activeTab('/')).toBe('inicio');
    expect(activeTab('/shop')).toBe('categorias');
    expect(activeTab('/colecoes/biblias')).toBe('categorias');
    expect(activeTab('/profile')).toBe('conta');
    expect(activeTab('/comunidade')).toBe('comunidade');
    expect(activeTab('/comunidade/p/abc123')).toBe('comunidade');
    expect(activeTab('/comunidades')).toBeNull();
    expect(activeTab('/about')).toBeNull();
  });
});

describe('requestCartOpen', () => {
  let off;
  afterEach(() => off?.());
  it('diz se algum carrinho respondeu', () => {
    expect(requestCartOpen()).toBe(false);
    const h = (e) => { e.detail.handled = true; };
    window.addEventListener(OPEN_CART_EVENT, h);
    off = () => window.removeEventListener(OPEN_CART_EVENT, h);
    expect(requestCartOpen()).toBe(true);
  });
});
