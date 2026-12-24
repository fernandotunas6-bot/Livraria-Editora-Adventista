// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const reduzirImagem = vi.hoisted(() => vi.fn());
vi.mock('@/lib/fotografia', () => ({ MAXIMO_BYTES: 15 * 1024 * 1024, reduzirImagem }));
import { ehPdf, prepararComprovativo, problemaDoComprovativo, tamanho } from '@/lib/comprovativo';

const pdf = new File(['%PDF-1.4'], 'transferência.pdf', { type: 'application/pdf' });
const foto = new File(['abc'], 'talao.jpg', { type: 'image/jpeg' });
const comTamanho = (f, size) => Object.defineProperty(new File(['x'], f.name, { type: f.type }), 'size', { value: size });

describe('o comprovativo, no aparelho de quem compra', () => {
  beforeEach(() => reduzirImagem.mockReset().mockResolvedValue(new Blob(['pequena'], { type: 'image/jpeg' })));

  it('aceita fotografias e PDF, e diz porque recusa o resto', () => {
    expect(problemaDoComprovativo(pdf)).toBe('');
    expect(problemaDoComprovativo(foto)).toBe('');
    // o Chrome do Windows nem sempre diz o tipo
    expect(ehPdf(new File(['%PDF'], 'talao.PDF'))).toBe(true);
    expect(problemaDoComprovativo(null)).toMatch(/Escolha a fotografia/);
    expect(problemaDoComprovativo(new File(['x'], 'talao.docx', { type: 'application/msword' }))).toMatch(/fotografia \(JPG ou PNG\) ou um PDF/);
    expect(problemaDoComprovativo(comTamanho(pdf, 6 * 1024 * 1024))).toMatch(/5 MB/);
    expect(problemaDoComprovativo(comTamanho(foto, 8 * 1024 * 1024))).toBe('');
    expect(problemaDoComprovativo(comTamanho(foto, 16 * 1024 * 1024))).toMatch(/15 MB/);
  });

  it('a fotografia vai reduzida; o PDF do banco vai como está', async () => {
    expect(await prepararComprovativo(foto)).toEqual({ ficheiro: btoa('pequena'), nome: 'talao.jpg' });
    expect(await prepararComprovativo(pdf)).toEqual({ ficheiro: btoa('%PDF-1.4'), nome: 'transferência.pdf' });
    expect(reduzirImagem).toHaveBeenCalledTimes(1);
    await expect(prepararComprovativo(new File(['x'], 'a.txt', { type: 'text/plain' }))).rejects.toThrow(/PDF/);
  });

  it('o tamanho lê-se em português', () => {
    expect(tamanho(200)).toBe('1 KB');
    expect(tamanho(320 * 1024)).toBe('320 KB');
    expect(tamanho(1.4 * 1024 * 1024)).toBe('1,4 MB');
  });
});
