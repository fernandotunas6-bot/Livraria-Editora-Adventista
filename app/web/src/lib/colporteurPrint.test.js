// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { cartaoPapel, desenharQr } from '@/lib/colporteurPrint';
import { criarPdf } from '../../../../packages/pdf/pdf.js';
import { papelPdf, textoDoPapel } from '../../../../packages/pdf/papel.js';

// O cartão do colportor com a fotografia (migração 20261130140000): no lugar que antes ficava para colar à mão.
const CARTAO = {
  code: 'CPT-0001', full_name: 'Ana Colportora', category: 'licenciado', card_check: 'ABCD1234',
  valid_until: '2026-12-31', church: 'Igreja Central do Huambo', photo: '',
};
const verifyUrl = 'https://livrariaadventista.ao/colportor/verificar/CPT-0001';
const FOTO = { largura: 456, altura: 576, cinza: false, filtro: 'DCTDecode', dados: new Uint8Array([255, 216, 255]), alfa: null };

describe('o cartão do colportor', () => {
  it('sem fotografia, o lugar para a colar; com ela, a imagem', () => {
    expect(textoDoPapel(cartaoPapel(CARTAO, { verifyUrl }))).toContain('Fotografia tipo passe');
    const com = cartaoPapel(CARTAO, { verifyUrl, foto: FOTO });
    expect(textoDoPapel(com)).not.toContain('Fotografia tipo passe');
    const pdf = String.fromCharCode(...papelPdf(com));
    expect(pdf).toContain('/Subtype /Image /Width 456 /Height 576');
    expect(String.fromCharCode(...papelPdf(cartaoPapel(CARTAO, { verifyUrl })))).not.toContain('/Subtype /Image');
  });

  it('o código de verificação, a validade e onde se confirma', () => {
    const t = textoDoPapel(cartaoPapel(CARTAO, { verifyUrl }));
    expect(t).toContain('ABCD-1234');
    expect(t).toContain('31/12/2026');
    expect(t).toContain('livrariaadventista.ao/colportor/verificar');
    expect(t).toContain('Igreja Central do Huambo');
  });
});

describe('o QR', () => {
  it('desenha-se dentro da medida pedida', () => {
    const pdf = criarPdf();
    desenharQr(pdf, 'LIVRARIA-RELATORIO|CPT-0001|2026-11-30', 100, 100, 80);
    const barras = [...String.fromCharCode(...pdf.bytes()).matchAll(/([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) re/g)].map((m) => m.slice(1).map(Number));
    expect(barras.length).toBeGreaterThan(50);
    for (const [x, , l] of barras) { expect(x).toBeGreaterThanOrEqual(100); expect(x + l).toBeLessThanOrEqual(180.1); }
  });
});
