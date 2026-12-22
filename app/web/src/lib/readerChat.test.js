// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { BARRIERS, chatPath, isReaderChat, semAcentos } from './readerChat';

describe('conversas da comunidade', () => {
  it('o endereço da lista e o de uma conversa', () => {
    expect(chatPath()).toBe('/comunidade/mensagens');
    expect(chatPath('leitor-abc')).toBe('/comunidade/mensagens/leitor-abc');
  });
  it('a sala e as privadas são da comunidade; um uuid não', () => {
    expect(['sala', 'leitor-abc'].every(isReaderChat)).toBe(true);
    expect(['', null, undefined, 'livraria-1', '0b8e1c4e-0000-4000-8000-000000000001'].some(isReaderChat)).toBe(false);
  });
  it('procurar sem acentos deixa cada letra na mesma posição, para se realçar no original', () => {
    expect(semAcentos('O CAPÍTULO da Criação')).toBe('o capitulo da criacao');
    const texto = '👍 «Índice» ünico';
    expect(semAcentos(texto)).toHaveLength(texto.length);
    expect(semAcentos(texto).indexOf('indice')).toBe(texto.indexOf('Índice'));
    expect(semAcentos(null)).toBe('');
  });
  it('cada razão para não se poder escrever tem o seu texto', () => {
    for (const b of ['bloqueou', 'desligadas', 'indisponivel', 'espera', 'sem-acesso']) expect(BARRIERS[b], b).toMatch(/\.$/);
  });
});
