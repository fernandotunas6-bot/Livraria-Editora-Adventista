// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabaseClient', () => ({ APP_API_URL: 'https://api.exemplo/app', supabase: {} }));
const {
  AREAS, CASAS_COM_LICENCA, caminhoDoLeitor, caminhoDoLivro, enderecoDoArquivo, escreverFiltros, lerFiltros, leSeAqui, milhares, modoDeLeitura,
  partilhaWhatsApp, pormenores, segueARegra, temFiltros, textoDaPartilha,
} = await import('./biblioteca');

const ler = (f) => readFileSync(path.resolve(__dirname, f), 'utf8');

describe('como se lê cada livro', () => {
  const modo = (external_url, mais = {}) => modoDeLeitura({ external_url, ...mais });
  it('abre no leitor o que é nosso, o do White Estate e a lição', () => {
    expect(modo('')).toBe('leitor');
    expect(modo('https://www.aplib.org/a.pdf', { stored: true })).toBe('leitor');
    expect(modo('https://media4.egwwritings.org/pdf/pt_CC.pdf')).toBe('leitor');
    expect(modo('https://sabbath-school-pdf.adventech.io/x.pdf')).toBe('leitor');
    expect(modo('https://egwwritings.org.outra.com/x.pdf')).toBe('fora');
  });
  it('só copia o que tem licença e vem de uma casa da lista', () => {
    expect(modo('https://www.aplib.org/a.pdf', { license: 'dominio-publico' })).toBe('copia');
    expect(modo('https://www.aplib.org/a.pdf')).toBe('fora');
    expect(modo('https://outra.org/a.pdf', { license: 'cc-by' })).toBe('fora');
  });
  it('usa o leitor do Internet Archive e a moldura do Centro White; o resto abre na fonte', () => {
    expect(modo('https://archive.org/download/x/x.pdf')).toBe('arquivo');
    expect(modo('https://cdn.centrowhite.org.br/a.pdf')).toBe('moldura');
    expect(leSeAqui({ external_url: 'https://digitalcommons.andrews.edu/a.pdf' })).toBe(false);
    expect(enderecoDoArquivo('https://archive.org/download/historyofsabbath/historyofsabbath.pdf', 12)).toBe('https://archive.org/embed/historyofsabbath#page/n11/mode/1up');
    expect(enderecoDoArquivo('https://archive.org/details/x')).toBe('');
  });
  it('as casas de onde se copia são as mesmas do servidor', () => {
    const servidor = ler('../../../../supabase/functions/app/library.ts');
    const lista = /COPY_HOSTS[^=]*=\s*(?:new Set\()?\[([^\]]+)\]/.exec(servidor)[1].match(/["']([^"']+)["']/g).map((x) => x.slice(1, -1));
    expect([...lista].sort()).toEqual([...CASAS_COM_LICENCA].sort());
  });
  it('a política de segurança do site deixa ler de cada fonte', () => {
    const csp = /Content-Security-Policy: (.+)/.exec(ler('../../public/_headers'))[1];
    const regra = (nome) => csp.split(';').map((x) => x.trim()).find((x) => x.startsWith(`${nome} `));
    for (const h of ['media2.egwwritings.org', 'media4.egwwritings.org', 'sabbath-school.adventech.io', 'sabbath-school-pdf.adventech.io']) expect(regra('connect-src')).toContain(`https://${h}`);
    for (const h of ['archive.org', 'cdn.centrowhite.org.br', 'centrowhite.org.br']) expect(regra('frame-src')).toContain(`https://${h}`);
  });
});

describe('os filtros no endereço', () => {
  it('vão e voltam, e ignoram o que não existe', () => {
    const f = lerFiltros(new URLSearchParams('area=profecia&lingua=pt&tipo=estudo&ordem=gostos&q=daniel'));
    expect(f).toEqual({ area: 'profecia', lingua: 'pt', tipo: 'estudo', ordem: 'gostos', estante: '', q: 'daniel' });
    expect(escreverFiltros(f).toString()).toBe('area=profecia&lingua=pt&tipo=estudo&ordem=gostos&q=daniel');
    const mau = lerFiltros(new URLSearchParams('area=xx&lingua=fr&tipo=1&ordem=zz'));
    expect(temFiltros(mau)).toBe(false);
  });
  it('as áreas são as da base de dados', () => {
    const sql = ler('../../../../supabase/migrations/20261222110000_biblioteca_livre.sql');
    for (const a of AREAS) expect(sql).toContain(`'${a.id}'`);
  });
});

describe('partilhar', () => {
  const livro = { id: 'x1', slug: 'caminho-a-cristo', title: 'Caminho a Cristo', author: 'Ellen G. White' };
  it('leva o título, o autor e a ligação da livraria', () => {
    expect(textoDaPartilha(livro, 'https://loja.ao')).toBe('*Caminho a Cristo*, de Ellen G. White\nLeia na Biblioteca da Livraria Adventista:\nhttps://loja.ao/biblioteca/caminho-a-cristo');
    expect(partilhaWhatsApp(livro, 'https://loja.ao')).toBe(`https://wa.me/?text=${encodeURIComponent(textoDaPartilha(livro, 'https://loja.ao'))}`);
    expect(caminhoDoLivro({ id: 'só id' })).toBe('/biblioteca/s%C3%B3%20id');
    expect(caminhoDoLeitor(livro)).toBe('/ler/caminho-a-cristo');
  });
  it('a regra da descarga é só a dos livros gratuitos da Biblioteca', () => {
    expect(segueARegra({ access: 'free' })).toBe(true);
    expect(segueARegra({ access: 'paid' })).toBe(false);
    expect(segueARegra({ access: 'free', book_id: 'b1' })).toBe(false);
  });
  it('mostra os números legíveis', () => {
    expect(milhares(6659)).toBe('6 659');
    expect(pormenores({ year: 1892, pages: 184 }, '3,2 MB')).toBe('1892 · 184 páginas · 3,2 MB');
  });
});
