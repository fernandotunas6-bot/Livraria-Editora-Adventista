// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { proximosPassos } from '@/lib/proximosPassos';

const titulos = (o) => proximosPassos(o).map((p) => p.title);
const texto = (o) => proximosPassos(o).map((p) => p.desc).join(' ');

describe('proximosPassos', () => {
  it('na entrega, combina-se a morada', () => {
    expect(titulos({ envio: 'delivery' })).toEqual(['Confirmação', 'Preparação', 'Entrega']);
    expect(texto({ envio: 'delivery' })).toContain('na sua morada');
  });
  it('no levantamento, ninguém promete ir a casa', () => {
    const o = { envio: 'pickup', loja: 'Loja do Huambo' };
    expect(titulos(o)).toEqual(['Confirmação', 'Preparação', 'Levantamento']);
    expect(texto(o)).toContain('Loja do Huambo');
    expect(texto(o)).not.toContain('morada');
    expect(texto({ ...o, isWhatsApp: true })).not.toContain('morada');
  });
  it('por pagar, o pagamento é o primeiro passo; a edição digital acaba na biblioteca', () => {
    expect(titulos({ envio: 'digital', payLater: true })).toEqual(['Pagamento', 'Confirmação', 'Na sua biblioteca']);
    expect(proximosPassos({ envio: 'digital', payLater: true }).map((p) => p.step)).toEqual([1, 2, 3]);
  });
  it('sem os dados da compra (página aberta noutro separador), conta como entrega', () => {
    expect(titulos({ envio: undefined })).toEqual(['Confirmação', 'Preparação', 'Entrega']);
  });
});
