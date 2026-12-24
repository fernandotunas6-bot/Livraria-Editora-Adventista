// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { ESTILOS, POSICOES, anuncioDoEspaco, escolherAnuncio, espacosPorGrupo, nomeDoEspaco, validarAnuncio } from './anuncios';
import { ESPACOS_COM_SUGESTOES, sugestoesDeServicos } from './sugestoesDaLivraria';

const daEquipa = (id, posicoes, conteudo = { titulo: id }, modelo = 'campanha') => ({ id, modelo, estilo: 'noite', posicoes, prioridade: 0, conteudo });
const promocao = (id) => ({
  id: `promocao-${id}`, modelo: 'livro', estilo: 'vinho', automatico: true, prioridade: -1000, posicoes: ESPACOS_COM_SUGESTOES, conteudo: { livro: { id, title: id, price: 100, sale_price: 80 } },
});

describe('as sugestões automáticas', () => {
  it('são serviços verdadeiros, com um estilo e um destino do site, e só nos espaços que as aceitam', () => {
    const todas = sugestoesDeServicos('/');
    expect(todas).toHaveLength(5);
    for (const s of todas) {
      expect(ESTILOS[s.estilo], s.id).toBeTruthy();
      expect(validarAnuncio({ ...s, nome: s.id }), s.id).toEqual({});
      expect(s.conteudo.link, s.id).toMatch(/^\/[a-z]/);
    }
    for (const id of ESPACOS_COM_SUGESTOES) expect(POSICOES[id]?.formato, id).toBe('compacto');
    // os espaços das margens, o cartão flutuante e os antigos ficam só para a equipa
    for (const id of ['lateral', 'flutuante', 'inicio-topo', 'loja-topo', 'produto']) expect(escolherAnuncio(todas, id), id).toBeNull();
  });

  it('uma página não se sugere a si própria', () => {
    const ids = (p) => sugestoesDeServicos(p).map((s) => s.id);
    expect(ids('/biblioteca')).not.toContain('servico-biblioteca');
    expect(ids('/biblioteca/o-livro')).not.toContain('servico-biblioteca');
    expect(ids('/lojas')).not.toContain('servico-lojas');
    expect(ids('/comunidade')).not.toContain('servico-comunidade');
    expect(ids('/colportor/candidatura')).not.toContain('servico-colportor');
  });

  it('um anúncio da equipa passa sempre à frente, mesmo com a prioridade mais baixa', () => {
    const equipa = { ...daEquipa('a', ['coluna']), prioridade: -100 };
    for (const semente of ['1', '2', '3', '4', '5']) {
      expect(escolherAnuncio([...sugestoesDeServicos('/faq'), promocao('x'), equipa], 'coluna', { semente, pagina: '/faq' }).id).toBe('a');
    }
  });

  it('rodam com a página: numa visita, as páginas não sugerem todas o mesmo', () => {
    const lista = [...sugestoesDeServicos('/'), promocao('x'), promocao('y')];
    const vistos = new Set(['/faq', '/track', '/novidades', '/colecoes', '/contact', '/termos'].map((pagina) => escolherAnuncio(lista, 'coluna', { semente: 'v', pagina }).id));
    expect(vistos.size).toBeGreaterThan(1);
    // e na mesma página, na mesma visita, é sempre a mesma
    expect(escolherAnuncio(lista, 'coluna', { semente: 'v', pagina: '/faq' }).id).toBe(escolherAnuncio(lista, 'coluna', { semente: 'v', pagina: '/faq' }).id);
  });

  it('a promoção de um livro que já está anunciado por cima não se repete', () => {
    const livro = daEquipa('eq', ['loja-topo'], { livro: { id: 'x' } }, 'livro');
    expect(anuncioDoEspaco([livro, promocao('x')], 'loja-meio', { semente: 's' })).toBeNull();
    expect(anuncioDoEspaco([livro, promocao('x'), promocao('y')], 'loja-meio', { semente: 's' }).id).toBe('promocao-y');
    expect(escolherAnuncio([promocao('x')], 'coluna', { semLivro: 'x' })).toBeNull();
  });

  it('os espaços agrupam-se pela página e têm um nome inteiro', () => {
    const grupos = espacosPorGrupo();
    expect(grupos.map(([g]) => g)).toEqual(['Início', 'Loja', 'Outras páginas', 'Em todas as páginas']);
    expect(grupos.flatMap(([, l]) => l)).toHaveLength(Object.keys(POSICOES).length);
    expect(nomeDoEspaco('inicio-fim')).toBe('Início: antes do rodapé');
    expect(nomeDoEspaco('coluna')).toBe(POSICOES.coluna.nome);
    expect(nomeDoEspaco('de-outra-versao')).toBe('de-outra-versao');
  });
});
