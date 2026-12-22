// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/dataClient', () => ({ default: { send: vi.fn() } }));
vi.mock('@/lib/supabaseClient', () => ({ supabase: {} }));
const { PERFIS_KANGEST, REGRAS_DE_AUTORIZACAO, ordenarAutorizacoes, procurarAutorizacoes } = await import('./kangestAutorizacao');

const a = (nome, campos = {}) => ({ nome, numero: 'KG-2026-00001', versao: '1.4.17', perfil: null, renovada_em: '2026-12-01', pedido_em: null, ...campos });

describe('as autorizações do KanGest no painel', () => {
  it('os pedidos de acesso primeiro, depois as mais recentes', () => {
    const lista = [a('Velha'), a('Nova', { renovada_em: '2026-12-20', perfil: 'CAIXA' }), a('Pede', { pedido_em: '2026-11-01', renovada_em: '2026-11-01' })];
    expect(ordenarAutorizacoes(lista).map((x) => x.nome)).toEqual(['Pede', 'Nova', 'Velha']);
    expect(ordenarAutorizacoes(null)).toEqual([]);
  });

  it('procura-se por nome sem acentos, por número e por versão', () => {
    const lista = [a('João Sebastião'), a('Ana', { numero: 'KG-2026-00042', versao: '1.4.16' })];
    expect(procurarAutorizacoes(lista, 'sebastiao')).toHaveLength(1);
    expect(procurarAutorizacoes(lista, '00042')[0].nome).toBe('Ana');
    expect(procurarAutorizacoes(lista, '  ')).toHaveLength(2);
  });

  it('as regras e os perfis são os que a base de dados aceita', () => {
    const sql = fs.readFileSync(path.resolve(__dirname, '../../../../supabase/migrations/20261222140000_kangest_autorizacoes.sql'), 'utf8');
    for (const r of REGRAS_DE_AUTORIZACAO) expect(sql).toContain(`'${r.valor}'`);
    for (const p of Object.keys(PERFIS_KANGEST)) expect(sql).toContain(`'${p}'`);
  });
});
