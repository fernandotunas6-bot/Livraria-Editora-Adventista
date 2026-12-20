// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { lojasAttention } from './lojasAttention';

describe('o que precisa de atenção nas lojas', () => {
  it('sem nada, nenhum aviso', () => {
    expect(lojasAttention({})).toEqual([]);
    expect(lojasAttention({ dividas_vencidas: { quantidade: 0, total: 0 } })).toEqual([]);
  });

  it('as séries repetidas são críticas e levam à ligação ao KanGest', () => {
    const [a] = lojasAttention({ series_repetidas: [{ tipo_codigo: 'FR', serie: 'N2026', postos: ['Huambo', 'Lubango'], documentos: 4 }] });
    expect(a).toMatchObject({ id: 'lojas-series-repetidas', severity: 'critical', action: { section: 'kangest' } });
    expect(a.detail).toContain('FR N2026 em Huambo e Lubango');
  });

  it('os fechos com diferença: o maior, e um aviso mais forte a partir de 10 000 Kz', () => {
    const itens = lojasAttention({ fechos_com_diferenca: [
      { numero_z: 3, loja: 'Livraria do Huambo', posto: 'Balcão', diferenca: -50000 },
      { numero_z: 4, loja: 'Livraria do Huambo', posto: 'Balcão', diferenca: -1200000 },
    ] });
    expect(itens[0]).toMatchObject({ severity: 'warning', action: { section: 'documentos-kangest', view: 'fechos' } });
    expect(itens[0].title).toBe('2 fechos de caixa com diferença nos últimos 7 dias');
    expect(itens[0].detail.replace(/ /g, ' ')).toContain('Z n.º 4 da Livraria do Huambo (Balcão), falta 12 000,00 Kz');
  });

  it('os postos parados e com erro, e as dívidas vencidas', () => {
    const itens = lojasAttention({
      postos_parados: [{ nome: 'Huambo 1', loja: 'Livraria do Huambo', ultima_sinc: null }],
      postos_com_erro: [{ nome: 'Huambo 1', erro: 'Sem Internet' }],
      dividas_vencidas: { quantidade: 2, total: 3140, lojas: ['Livraria do Huambo'] },
    });
    expect(itens.map((i) => i.id)).toEqual(['lojas-postos-parados', 'lojas-postos-com-erro', 'lojas-dividas-vencidas']);
    expect(itens[0].detail).toContain('Huambo 1 (Livraria do Huambo): nunca');
    expect(itens[2].title.replace(/ /g, ' ')).toBe('2 dívidas vencidas: 3 140,00 Kz por receber');
    expect(itens[2].action).toEqual({ section: 'documentos-kangest', view: 'dividas' });
  });
});
