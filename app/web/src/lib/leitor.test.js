// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buscarPdf, CACHE_DOS_LIVROS, guardarLivro, guardarPreferencias, juntarLinhas, lerPreferencias, linhasDaPagina, livroGuardado, paragrafosDaPagina, procurarNaPagina, temTexto,
} from './leitor';

const M = { largura: 528, altura: 792 };
const linha = (str, y, { x = 72, h = 12, width = str.length * 5.4 } = {}) => ({ str, transform: [h, 0, 0, h, x, y], width, height: h });

const ler = (f) => readFileSync(path.resolve(__dirname, f), 'utf8');

describe('de uma página de PDF para parágrafos', () => {
  const pagina = [
    linha('O cuidado de Deus', 740, { x: 200 }), linha('5', 40, { x: 260 }), linha('[10]', 610, { x: 34 }),
    linha('Capítulo 1 — O cuidado de Deus', 690, { x: 120, h: 17 }),
    linha('A natureza e a Revelação, ambas dão testemunho do amor de Deus e da Sua', 640, { x: 93 }),
    linha('bondade. Os amáveis passari-', 622), linha('nhos, a encher de música o ar, com seus alegres trinos, cantam ao Criador.', 604),
    linha('Deus é amor, está escrito sobre cada botão que desabrocha e cada haste.', 586, { x: 93 }),
    linha('Outra linha do mesmo parágrafo, para encher a página com texto corrido.', 568),
    linha('“Os olhos de todos esperam em Ti.”', 540, { x: 140 }),
    linha('Salmos 145:15.', 522, { x: 140 }),
  ];
  it('tira o cabeçalho, o número da página e a referência da margem', () => {
    const t = linhasDaPagina(pagina, M).map((l) => l.t);
    expect(t).not.toContain('5');
    expect(t).not.toContain('[10]');
    expect(t).not.toContain('O cuidado de Deus');
  });
  it('separa título, parágrafos e citação, e junta as palavras partidas', () => {
    const p = paragrafosDaPagina(pagina, M);
    expect(p.map((x) => x.tipo)).toEqual(['titulo', 'texto', 'texto', 'citacao']);
    expect(p[1].texto).toContain('Os amáveis passarinhos, a encher de música');
    expect(p[2].texto).toMatch(/^Deus é amor.*corrido\.$/);
    expect(p[3].texto).toBe('“Os olhos de todos esperam em Ti.” Salmos 145:15.');
  });
  it('uma linha curta a meio da página não é uma citação', () => {
    const p = paragrafosDaPagina([linha('Resumo', 700, { x: M.largura / 2 - linha('Resumo', 0).width / 2 }), ...pagina.slice(4, 8)], M);
    expect(p[0]).toMatchObject({ tipo: 'centrado', texto: 'Resumo' });
  });
  it('sabe quando a página continua o parágrafo da anterior', () => {
    const p = paragrafosDaPagina([linha('nhos, a encher de música o ar, com seus alegres trinos; as flores de', 690), linha('delicados matizes, em sua perfeição, impregnando os ares de perfume.', 672)], M);
    expect(p[0].continua).toBe(true);
  });
  it('um índice com pontinhos fica uma linha por capítulo', () => {
    const p = paragrafosDaPagina([linha('Capítulo 1 — O cuidado de Deus . . . . . . . . . 4', 600), linha('Capítulo 2 — A ponte . . . . . . . . . . . . 10', 582)], M);
    expect(p.map((x) => x.texto)).toEqual(['Capítulo 1 — O cuidado de Deus · 4', 'Capítulo 2 — A ponte · 10']);
  });
  it('ignora texto ao alto e aguenta uma página vazia', () => {
    expect(paragrafosDaPagina([], M)).toEqual([]);
    expect(paragrafosDaPagina([{ str: 'Marca de água', transform: [0, 12, -12, 0, 20, 300], width: 80, height: 12 }], M)).toEqual([]);
  });
  it('não perde o hífen dos pronomes', () => {
    expect(juntarLinhas('entregai-', 'vos a Ele')).toBe('entregai-vos a Ele');
    expect(juntarLinhas('maravi-', 'lhosa')).toBe('maravilhosa');
    expect(juntarLinhas('Antigo', 'Testamento')).toBe('Antigo Testamento');
  });
  it('distingue um livro com texto de uma digitalização', () => {
    expect(temTexto([1800, 1500, 2000])).toBe(true);
    expect(temTexto([0, 0, 12])).toBe(false);
    expect(temTexto([])).toBe(false);
  });
});

describe('procurar no livro', () => {
  it('não liga a acentos nem a maiúsculas e mostra o que está à volta', () => {
    const r = procurarNaPagina('Contemplai a ORAÇÃO que sobe. A oração é o abrir da alma.', 'oracao');
    expect(r).toHaveLength(2);
    expect(r[0].achado).toBe('ORAÇÃO');
    expect(r[1].depois).toContain('é o abrir');
    expect(procurarNaPagina('texto', 'x')).toEqual([]);
  });
});

describe('buscar e guardar o livro', () => {
  const bytes = new TextEncoder().encode('%PDF-1.7 livro');
  it('recebe o PDF com progresso e recusa o que não é um PDF', async () => {
    const pedido = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(bytes, { headers: { 'content-length': String(bytes.length) } }));
    const passos = [];
    const r = await buscarPdf('https://x/a.pdf', { onProgresso: (n, t) => passos.push([n, t]) });
    expect([...r]).toEqual([...bytes]);
    expect(passos.at(-1)).toEqual([bytes.length, bytes.length]);
    expect(pedido.mock.calls[0][1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
    pedido.mockResolvedValueOnce(new Response('<html>bloqueado</html>'));
    await expect(buscarPdf('https://x/b.pdf')).rejects.toThrow(/não devolveu o livro/);
    pedido.mockResolvedValueOnce(new Response('', { status: 404 }));
    await expect(buscarPdf('https://x/c.pdf')).rejects.toThrow(/404/);
    pedido.mockRestore();
  });
  it('guarda os últimos doze, e o service worker conhece essa cache', async () => {
    const mapa = new Map();
    const cache = { match: async (k) => mapa.get(k)?.clone(), put: async (k, v) => mapa.set(k, v), delete: async (k) => mapa.delete(k), keys: async () => [...mapa.keys()] };
    vi.stubGlobal('caches', { open: async (n) => { expect(n).toBe(CACHE_DOS_LIVROS); return cache; } });
    for (let i = 1; i <= 14; i += 1) await guardarLivro(`l${i}`, bytes);
    expect(mapa.size).toBe(12);
    expect(await livroGuardado('l1')).toBeNull();
    expect(new TextDecoder().decode(await livroGuardado('l14'))).toBe('%PDF-1.7 livro');
    vi.unstubAllGlobals();
    expect(ler('../../public/sw.js')).toContain(`'${CACHE_DOS_LIVROS}'`);
  });
});

describe('preferências', () => {
  beforeEach(() => localStorage.clear());
  it('guarda-as e corrige o que venha estragado', () => {
    guardarPreferencias({ tema: 'sepia', letra: 24, modo: 'texto', zoom: 1.4 });
    expect(lerPreferencias()).toEqual({ tema: 'sepia', letra: 24, modo: 'texto', zoom: 1.4 });
    localStorage.setItem('livraria:leitor', '{"tema":"roxo","letra":900,"modo":"x","zoom":0}');
    expect(lerPreferencias()).toEqual({ tema: 'claro', letra: 30, modo: '', zoom: 1 });
    localStorage.setItem('livraria:leitor', '{estragado');
    expect(lerPreferencias().tema).toBe('claro');
  });
});
