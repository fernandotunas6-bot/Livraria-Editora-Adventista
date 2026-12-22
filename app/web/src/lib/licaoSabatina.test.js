// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it, vi } from 'vitest';
import { chaveDaLicao, lerChaveDaLicao, licaoComoLivro, licaoDoDia, paraIso, trimestreDoDia } from './licaoSabatina';

const q = (id, start_date, end_date) => ({ id, start_date, end_date });
const LISTA = [q('2027-01-pt', '26/12/2026', '26/03/2027'), q('2026-04-pt', '26/09/2026', '25/12/2026'), q('2026-04', '26/09/2026', '25/12/2026'), q('2026-04-cq', '27/09/2026', '26/12/2026'), q('2026-03-pt', '27/06/2026', '25/09/2026')];

describe('a lição da Escola Sabatina', () => {
  it('escolhe o trimestre do dia, na edição pedida', () => {
    expect(trimestreDoDia(LISTA, '-pt', '2026-12-22').id).toBe('2026-04-pt');
    expect(trimestreDoDia(LISTA, '', '2026-12-22').id).toBe('2026-04');
    expect(trimestreDoDia(LISTA, '-cq', '2026-12-22').id).toBe('2026-04-cq');
    expect(trimestreDoDia(LISTA, '-pt', '2026-12-26').id).toBe('2027-01-pt');
    // O trimestre novo ainda não saiu nesta edição: fica o último.
    expect(trimestreDoDia(LISTA, '', '2027-01-02').id).toBe('2026-04');
    expect(trimestreDoDia([], '', '2027-01-02')).toBeNull();
  });
  it('escolhe a lição da semana', () => {
    const l = [{ id: '12', start_date: '12/12/2026', end_date: '18/12/2026' }, { id: '13', start_date: '19/12/2026', end_date: '25/12/2026' }];
    expect(licaoDoDia(l, '2026-12-22').id).toBe('13');
    expect(licaoDoDia(l, '2027-01-02').id).toBe('13');
    expect(licaoDoDia(l, '2026-12-14').ate).toBe('2026-12-18');
    expect(paraIso('1/2/2026')).toBe('');
  });
  it('a chave do leitor vai e volta, e recusa outras', () => {
    expect(chaveDaLicao('2026-04-pt', '7')).toBe('licao-2026-04-pt-07');
    expect(lerChaveDaLicao('licao-2026-04-pt-07')).toEqual({ trimestre: '2026-04-pt', licao: '07' });
    expect(lerChaveDaLicao('licao-2026-04-../../x-07')).toBeNull();
    expect(lerChaveDaLicao('caminho-a-cristo')).toBeNull();
  });
  it('abre a lição como um livro, só com o PDF da casa certa', async () => {
    const pedido = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => new Response(JSON.stringify(String(url).includes('/lessons/13/')
      ? { lesson: { title: 'Bênçãos', start_date: '19/12/2026', end_date: '25/12/2026' }, pdfs: [{ src: 'https://sabbath-school-pdf.adventech.io/a.pdf' }] }
      : String(url).includes('/lessons/') ? { lesson: { title: 'X' }, pdfs: [{ src: 'https://outra.org/a.pdf' }] } : { quarterly: { id: '2026-04-pt', title: 'O Dom de Profecia' }, lessons: [] })));
    await expect(licaoComoLivro('licao-2026-04-pt-13')).resolves.toMatchObject({ title: 'Lição 13: Bênçãos', author: 'O Dom de Profecia', access: 'free', external_url: 'https://sabbath-school-pdf.adventech.io/a.pdf', ate: '2026-12-25' });
    await expect(licaoComoLivro('licao-2026-04-pt-12')).rejects.toThrow(/ainda não tem PDF/);
    pedido.mockRestore();
  });
});
