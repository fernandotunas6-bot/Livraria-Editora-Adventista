// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it, vi } from 'vitest';
import { juntarAoFormulario, lerFolha, numeroDoTexto, numerosDaFolha } from './leituraDaFolha';

const linha = (texto, x, y, w = 300, h = 30, elementos = null) => ({
  texto,
  caixa: { x, y, w, h },
  elementos: elementos || texto.split(' ').map((t, i, a) => ({ texto: t, caixa: { x: x + (i * w) / a.length, y, w: w / a.length, h } })),
});

// A folha como o leitor a vê: duas colunas de caixas, o número escrito à mão à direita de cada rótulo.
const FOLHA = {
  largura: 1600,
  altura: 2200,
  blocos: [
    { linhas: [linha('Relatório semanal do colportor', 80, 120, 700, 40)] },
    { linhas: [linha('Escreva os números dentro das caixas, com algarismos grandes.', 80, 220, 900)] },
    { linhas: [linha('Horas de trabalho', 80, 400)] },
    { linhas: [linha('32', 560, 395, 60, 50)] },
    { linhas: [linha('Casas / famílias visitadas', 820, 400, 380)] },
    { linhas: [linha('4O', 1350, 398, 60, 50)] },
    { linhas: [linha('Orações feitas', 80, 500)] },
    { linhas: [linha('l5', 560, 497, 60, 50)] },
    { linhas: [linha('Literatura oferecida', 820, 500, 380)] },
    { linhas: [linha('120', 1340, 497, 80, 50)] },
    { linhas: [linha('Inscrições em estudos bíblicos', 80, 600, 380)] },
    // a caixa dos estudos ficou vazia
    { linhas: [linha('Interessados para o pastor 3', 820, 600, 460)] },
    { linhas: [linha('Baptismos', 80, 700, 200)] },
    { linhas: [linha('O', 560, 698, 40, 50)] },
    { linhas: [linha('Livros vendidos', 80, 900, 300)] },
    // em baixo, outra vez «estudos bíblicos», com números que não são das caixas
    { linhas: [linha('Interessados (estudos bíblicos, visita, oração)', 80, 1400, 700)] },
    { linhas: [linha('923 456 789', 900, 1450, 300)] },
  ],
};

describe('a leitura da folha em papel', () => {
  it('lê o número escrito à mão à direita de cada caixa, e diz as que ficaram por ler', () => {
    const r = numerosDaFolha(FOLHA);
    expect(r.valores).toEqual({ hours: 32, visits: 40, prayers: 15, free_literature: 120, interests: 3, baptisms: 0 });
    expect(r.lidos).toBe(6);
    expect(r.porLer).toEqual(['Estudos bíblicos']);
  });

  it('não lê um número da coluna do lado, nem um número fora do razoável', () => {
    const r = numerosDaFolha({
      blocos: [
        { linhas: [linha('Horas de trabalho', 80, 400)] },
        { linhas: [linha('Casas / famílias visitadas', 820, 400, 380)] },
        { linhas: [linha('25', 1350, 398, 60, 50)] },
        { linhas: [linha('Orações feitas', 80, 500)] },
        { linhas: [linha('9999', 560, 497, 90, 50)] },
      ],
    });
    expect(r.valores).toEqual({ visits: 25 });
  });

  it('os números escritos à mão', () => {
    expect(numeroDoTexto('32')).toBe(32);
    expect(numeroDoTexto('12,5', { decimal: true })).toBe(12.5);
    expect(numeroDoTexto('12.5')).toBeNull();
    expect(numeroDoTexto('4O')).toBe(40);
    expect(numeroDoTexto('l5')).toBe(15);
    expect(numeroDoTexto('feitas')).toBeNull();
    expect(numeroDoTexto('Bo')).toBeNull();
    expect(numeroDoTexto('')).toBeNull();
    expect(numeroDoTexto('1234567')).toBeNull();
  });

  it('sem leitura (fotografia em branco), nada lido', () => {
    expect(numerosDaFolha(null)).toEqual({ valores: {}, lidos: 0, porLer: expect.any(Array) });
  });
});

describe('juntar ao formulário', () => {
  it('preenche os vazios e deixa escolher os que o colportor já escreveu com outro número', () => {
    const r = juntarAoFormulario({ hours: '', visits: '40', prayers: '10', bible_studies: '0' }, { hours: 32, visits: 40, prayers: 15, bible_studies: 2 });
    expect(r.form).toMatchObject({ hours: '32', visits: '40', prayers: '10', bible_studies: '2' });
    expect(r.preenchidos).toEqual(['hours', 'bible_studies']);
    expect(r.diferentes).toEqual([{ campo: 'prayers', antes: '10', lido: 15 }]);
  });
});

describe('lerFolha', () => {
  it('sem o plugin (o site, o iPhone), devolve null sem preparar a imagem', async () => {
    const preparar = vi.fn();
    expect(await lerFolha(new Blob(), { plugin: async () => null, preparar })).toBeNull();
    expect(preparar).not.toHaveBeenCalled();
  });

  it('com o plugin, lê e devolve os números', async () => {
    const ler = vi.fn(async () => FOLHA);
    const r = await lerFolha(new Blob(), { plugin: async () => ({ ler }), preparar: async () => 'base64' });
    expect(ler).toHaveBeenCalledWith({ imagem: 'base64' });
    expect(r.valores.hours).toBe(32);
  });

  it('uma aplicação antiga (sem o plugin no APK) ou um erro do leitor: null, sem rebentar', async () => {
    const r = await lerFolha(new Blob(), { plugin: async () => ({ ler: async () => { throw new Error('not implemented'); } }), preparar: async () => 'x' });
    expect(r).toBeNull();
  });
});
