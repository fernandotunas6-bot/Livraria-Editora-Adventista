// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { portesEmTexto, resumoDasPoliticas, salesPolicySections } from './politicasDeVenda';
import { contextoDaLoja } from './informacaoDaLoja';
import { calcShippingCents } from './shipping';
import { formatCurrency } from '@/api/EcommerceApi';

const settings = { shipping_standard_cost: 1500, free_shipping_threshold: 20000, shipping_days: { local: [2, 3], outras: [6, 9], expressa: [1, 1] }, returns_days: 15 };
const lojas = [{ name: 'Livraria Adventista — Huambo', active: true }, { name: 'Livraria Adventista — Bié', active: true }];
const metodos = [
  { code: 'cod', name: 'Pagamento na Entrega', enabled: true, instructions: 'Pague em dinheiro.' },
  { code: 'bank', name: 'Transferência Bancária', type: 'transfer', enabled: true, instructions: 'Transfira o total.' },
  { code: 'balcao', name: 'Pagar no Balcão', enabled: true, instructions: 'Dirija-se à loja.', shipping_methods: ['pickup'] },
  { code: 'mcx', name: 'Multicaixa Express', enabled: false, instructions: 'Desligado.' },
];
const ctx = contextoDaLoja(settings, lojas, metodos);
const semNbsp = (t) => String(t).replace(/\s/g, ' ');
const texto = (s) => semNbsp(JSON.stringify(s));

describe('políticas de venda', () => {
  it('os portes são os do checkout', () => {
    const p = portesEmTexto(settings);
    expect(semNbsp(p.normal)).toBe(semNbsp(formatCurrency(calcShippingCents('delivery', 0, settings))));
    expect(semNbsp(p.expressa)).toBe(semNbsp(formatCurrency(calcShippingCents('express', 0, settings))));
    expect(semNbsp(p.gratisDesde)).toBe('Kz 20 000');
    // o preço não parte a linha entre «Kz» e o número
    expect(p.normal).not.toMatch(/ /);
  });

  it('o resumo responde com os valores da loja', () => {
    const r = Object.fromEntries(resumoDasPoliticas(settings, ctx).map((i) => [i.id, i]));
    expect(semNbsp(r.portes.valor)).toBe('Kz 1 500');
    expect(semNbsp(r.portes.nota)).toBe('grátis a partir de Kz 20 000');
    expect(r.prazo.valor).toBe('2 a 3 dias úteis');
    expect(r.prazo.nota).toContain('6 a 9 dias úteis');
    expect(r.pagar).toMatchObject({ valor: 'na entrega', nota: 'por transferência ou no balcão da loja' });
    expect(r.devolver.valor).toBe('15 dias');
  });

  it('sem lojas nem métodos, não promete nenhum', () => {
    const vazio = contextoDaLoja({}, [], []);
    const r = resumoDasPoliticas({}, vazio).find((i) => i.id === 'pagar');
    expect(r.valor).toBe('No checkout');
    const t = texto(salesPolicySections({}, vazio));
    expect(t).not.toContain('Temos loja em');
    expect(t).toContain('aparecem no checkout');
  });

  it('as secções usam os prazos, as cidades e os métodos ligados', () => {
    const s = salesPolicySections(settings, ctx);
    expect(s.map((x) => x.id)).toEqual(['entrega', 'precos', 'vales', 'pagamento', 'cancelar', 'devolver', 'digital']);
    const t = texto(s);
    for (const parte of ['2 a 3 dias úteis', '6 a 9 dias úteis', '24 horas', '**15 dias**', 'Huambo e Bié', 'Pague em dinheiro.', '**Pagar no Balcão (no levantamento na loja).**']) {
      expect(t, parte).toContain(parte);
    }
    expect(t).not.toMatch(/Multicaixa Express|undefined|null|\{[a-z_]+\}/);
  });

  it('com envio sempre grátis, não fala de mínimo', () => {
    const gratis = { ...settings, shipping_standard_cost: 0 };
    if (calcShippingCents('delivery', 0, gratis) === 0) expect(portesEmTexto(gratis).gratisDesde).toBeNull();
    expect(texto(salesPolicySections({ ...settings, free_shipping_threshold: 0 }, ctx))).not.toMatch(/a partir de Kz 0\b/);
  });
});
