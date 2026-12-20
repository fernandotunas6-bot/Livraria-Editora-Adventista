// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { cardHtml } from '@/lib/colporteurPrint';

// O cartão do colportor com a fotografia (migração 20261130140000): no lugar que antes ficava para colar à mão.
const CARTAO = {
  code: 'CPT-0001', full_name: 'Ana Colportora', category: 'licenciado', card_check: 'ABCD1234',
  valid_until: '2026-12-31', church: 'Igreja Central do Huambo', photo: '',
};
const opcoes = { verifyUrl: 'https://livrariaadventista.ao/colportor/verificar/CPT-0001' };

describe('o cartão do colportor', () => {
  it('sem fotografia, o lugar para a colar', () => {
    const html = cardHtml(CARTAO, opcoes);
    expect(html).toContain('Fotografia<br>tipo passe');
    expect(html).not.toContain('<img class="foto"');
  });

  it('com fotografia, a imagem no lugar dela', () => {
    const url = 'https://abc.supabase.co/storage/v1/object/public/media/colporteurs/1/foto-x.jpg';
    const html = cardHtml({ ...CARTAO, photo: url }, opcoes);
    expect(html).toContain(`<img class="foto" src="${url}" alt="">`);
    expect(html).not.toContain('Fotografia<br>tipo passe');
  });

  it('o endereço da fotografia vai escapado', () => {
    const html = cardHtml({ ...CARTAO, photo: 'https://x.ao/a.jpg" onerror="alert(1)' }, opcoes);
    expect(html).not.toContain('onerror="alert(1)"');
    expect(html).toContain('&quot;');
  });
});
