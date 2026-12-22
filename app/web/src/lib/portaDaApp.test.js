// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import {
  CONTA_DO_COLPORTOR, RAZOES_DA_PORTA, abreNoModoColportor, abreSemSessao, destinoNoModoColportor, esquecerPorta, lembrarModo,
  lembrarPorta, modoColportor, modoLembrado, portaLembrada, veredictoDaPorta,
} from './portaDaApp';

const armazem = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

describe('veredictoDaPorta', () => {
  it('a mesma regra da Edge Function: a equipa e o colportor activo entram', () => {
    expect(veredictoDaPorta({ role: 'admin' })).toEqual({ ok: true });
    expect(veredictoDaPorta({ role: 'manager', ficha: { status: 'suspenso' } })).toEqual({ ok: true });
    expect(veredictoDaPorta({ role: 'customer', ficha: { status: 'activo' } })).toEqual({ ok: true });
    expect(veredictoDaPorta({ role: 'customer', ficha: null })).toEqual({ ok: false, codigo: 'nao_e_colportor' });
    expect(veredictoDaPorta({ role: 'customer', ficha: { status: 'recusado' } }).codigo).toBe('nao_e_colportor');
    expect(veredictoDaPorta({ role: 'customer', ficha: { status: 'em_analise' } }).codigo).toBe('candidatura');
    expect(veredictoDaPorta({ role: 'customer', ficha: { status: 'inactivo' } }).codigo).toBe('ficha_parada');
    expect(veredictoDaPorta().codigo).toBe('nao_e_colportor');
    for (const codigo of ['candidatura', 'ficha_parada', 'nao_e_colportor']) expect(RAZOES_DA_PORTA[codigo].titulo).toBeTruthy();
  });
});

describe('abreSemSessao', () => {
  it('entrar, recuperar a palavra-passe, as regras e a candidatura abrem sem sessão; a loja não', () => {
    for (const c of ['/login', '/login/', '/forgot-password', '/reset-password', '/privacidade', '/termos', '/colportor/candidatura', '/colportor/verificar/CPT-0007', '/recibo/0123456789abcdef0123456789abcdef']) {
      expect(abreSemSessao(c), c).toBe(true);
    }
    for (const c of ['/', '/shop', '/colportor', '/admin', '/profile', '/loginx', '/colportor/candidaturas-falsas']) expect(abreSemSessao(c), c).toBe(false);
  });
});

describe('a porta lembrada', () => {
  it('fica 30 dias para a mesma conta, e esquece-se', () => {
    const a = armazem();
    const agora = Date.UTC(2026, 11, 4);
    expect(portaLembrada('u1', agora, a)).toBe(false);
    lembrarPorta('u1', agora, a);
    expect(portaLembrada('u1', agora + 29 * 86400000, a)).toBe(true);
    expect(portaLembrada('u2', agora, a)).toBe(false);
    expect(portaLembrada('u1', agora + 31 * 86400000, a)).toBe(false);
    expect(portaLembrada(null, agora, a)).toBe(false);
    esquecerPorta(a);
    expect(portaLembrada('u1', agora, a)).toBe(false);
  });

  it('sem armazenamento, não lembra nem rebenta', () => {
    const partido = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); }, removeItem: () => { throw new Error('x'); } };
    expect(portaLembrada('u1', Date.now(), partido)).toBe(false);
    expect(() => lembrarPorta('u1', Date.now(), partido)).not.toThrow();
    expect(() => esquecerPorta(partido)).not.toThrow();
  });
});

describe('o modo colportor', () => {
  it('só na app, com sessão, para o colportor activo fora da equipa', () => {
    const activo = { status: 'activo' };
    expect(modoColportor({ nativa: true, userId: 'u1', role: 'customer', ficha: activo })).toBe(true);
    expect(modoColportor({ nativa: false, userId: 'u1', role: 'customer', ficha: activo })).toBe(false);
    expect(modoColportor({ nativa: true, userId: null, role: 'customer', ficha: activo })).toBe(false);
    expect(modoColportor({ nativa: true, userId: 'u1', role: 'admin', ficha: activo })).toBe(false);
    expect(modoColportor({ nativa: true, userId: 'u1', role: 'manager', ficha: activo })).toBe(false);
    expect(modoColportor({ nativa: true, userId: 'u1', role: 'customer', ficha: { status: 'suspenso' } })).toBe(false);
    expect(modoColportor()).toBe(false);
  });

  it('sem rede (ficha null) ou enquanto não se sabe, vale o que o aparelho lembra', () => {
    expect(modoColportor({ nativa: true, userId: 'u1', ficha: null, lembrado: true })).toBe(true);
    expect(modoColportor({ nativa: true, userId: 'u1', ficha: undefined, lembrado: false })).toBe(false);
    // A ficha manda sobre o que estava lembrado.
    expect(modoColportor({ nativa: true, userId: 'u1', ficha: { status: 'inactivo' }, lembrado: true })).toBe(false);
  });

  it('lembra-se por conta, e esquece-se', () => {
    const a = armazem();
    expect(modoLembrado('u1', a)).toBe(false);
    lembrarModo('u1', true, a);
    expect(modoLembrado('u1', a)).toBe(true);
    expect(modoLembrado('u2', a)).toBe(false);
    lembrarModo('u1', false, a);
    expect(modoLembrado('u1', a)).toBe(false);
    expect(modoLembrado(null, a)).toBe(false);
  });

  it('abre a área, a conta e as páginas sem sessão; o resto leva ao Início da área', () => {
    for (const c of ['/colportor', '/colportor?tab=entregas', '/profile', '/perfil', '/login', '/termos', '/colportor/verificar/CPT-0001', '/biblioteca', '/ler/caminho-a-cristo', '/leitura']) {
      expect(abreNoModoColportor(c.split('?')[0]), c).toBe(true);
      expect(destinoNoModoColportor(c.split('?')[0]), c).toBeNull();
    }
    for (const c of ['/', '/shop', '/product/1', '/comunidade', '/admin', '/colportores', '/profiles']) {
      expect(abreNoModoColportor(c), c).toBe(false);
      expect(destinoNoModoColportor(c), c).toBe('/colportor');
    }
    // O aviso de uma mensagem da comunidade abre a conversa na área: o módulo de chat é o mesmo.
    expect(destinoNoModoColportor('/comunidade/mensagens/leitor-abc')).toBe('/colportor?tab=conversas&conversa=leitor-abc');
    expect(destinoNoModoColportor('/comunidade/mensagens')).toBe('/colportor?tab=conversas');
    expect(destinoNoModoColportor('/comunidade/mensagens/a/b')).toBe('/colportor');
    // O de uma resposta da livraria também; os avisos antigos abriam o painel do assistente, que na app não há.
    expect(destinoNoModoColportor('/comunidade/mensagens/livraria-0b8e1c4e-0000-4000-8000-000000000001')).toBe('/colportor?tab=conversas&conversa=livraria-0b8e1c4e-0000-4000-8000-000000000001');
    expect(destinoNoModoColportor('/', '?atendimento=1')).toBe('/colportor?tab=conversas');
    expect(CONTA_DO_COLPORTOR[0]).toBe('notifications');
  });
});
