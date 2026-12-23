// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { FAQ_SECTIONS } from './faqData';
import {
  cidadesComLoja, comoSePaga, contextoDaLoja, formasDePagamento, listaOu, listaPt, metodosDePagamento, prazosDeEntrega, prazosParaGravar, prazosParaOFormulario, preencherTexto, textoDoPrazo,
} from './informacaoDaLoja';
import { termsSections } from './termsPolicy';
import { SHIPPING_METHODS, descricaoDoEnvio } from './shipping';

// As lojas e os métodos como estão em produção a 2/12.
const LOJAS = [
  { name: 'Livraria Adventista — Huambo', province: 'Huambo', active: true },
  { name: 'Livraria Adventista — Catumbela', province: 'Benguela', active: true },
  { name: 'Livraria Adventista — Lubango', province: 'Huíla', active: true },
  { name: 'Livraria Adventista — Bié', province: 'Bié', active: false },
];
const METODOS = [
  { name: 'Pagamento na Entrega', enabled: true, shipping_methods: null },
  { name: 'Transferência Bancária', enabled: true },
  { name: 'Multicaixa Express', enabled: false },
  { name: 'Pagar no Balcão', enabled: true, shipping_methods: ['pickup'] },
];

describe('a informação da loja', () => {
  it('as cidades das lojas activas, sem as desligadas', () => {
    expect(cidadesComLoja(LOJAS)).toEqual(['Huambo', 'Catumbela', 'Lubango']);
    expect(cidadesComLoja([{ name: 'Loja Central', province: 'Huambo' }, { name: 'Outra', province: 'Huambo' }])).toEqual(['Huambo']);
  });

  it('os métodos ligados; o de balcão diz que é no levantamento', () => {
    expect(metodosDePagamento(METODOS)).toEqual(['Pagamento na Entrega', 'Transferência Bancária', 'Pagar no Balcão (no levantamento na loja)']);
  });

  it('os prazos: os da configuração em números, e os de omissão no que falta ou não faz sentido', () => {
    const p = prazosDeEntrega({});
    expect([p.local.texto, p.outras.texto, p.expressa.texto, p.devolucao]).toEqual(['5 a 7 dias úteis', '7 a 14 dias úteis', '24 a 48 horas', '30 dias']);
    const q = prazosDeEntrega({ shipping_days: { local: [1, 3], expressa: [0, 1] }, returns_days: 15 });
    expect([q.local.texto, q.outras.texto, q.expressa.texto, q.devolucao]).toEqual(['1 a 3 dias úteis', '7 a 14 dias úteis', 'até 24 horas', '15 dias']);
    expect(prazosDeEntrega({ shipping_days: { local: [3, 1] } }).local.dias).toEqual([5, 7]);
    expect(prazosDeEntrega({ returns_days: 0 }).devolucaoDias).toBe(30);
    expect(prazosDeEntrega({ returns_days: 1 }).devolucao).toBe('1 dia');
  });

  it('o texto de cada prazo', () => {
    expect(textoDoPrazo([1, 1])).toBe('1 dia útil');
    expect(textoDoPrazo([2, 2])).toBe('2 dias úteis');
    expect(textoDoPrazo([0, 2])).toBe('até 2 dias úteis');
    expect(textoDoPrazo([1, 2], { horas: true })).toBe('24 a 48 horas');
    expect(textoDoPrazo([2, 2], { horas: true })).toBe('48 horas');
    expect(textoDoPrazo([2, 5], { horas: true })).toBe('2 a 5 dias úteis');
  });

  it('o formulário das Configurações: ler, validar e gravar', () => {
    const f = prazosParaOFormulario({ local: [1, 3] });
    expect(f).toEqual({ local: { min: 1, max: 3 }, outras: { min: '', max: '' }, expressa: { min: '', max: '' } });
    expect(prazosParaGravar(f)).toEqual({ valor: { local: [1, 3] } });
    expect(prazosParaGravar(prazosParaOFormulario(null))).toEqual({ valor: null });
    expect(prazosParaGravar({ outras: { min: '9', max: '4' } }).erro).toMatch(/outras províncias/);
    expect(prazosParaGravar({ local: { min: '1.5', max: '3' } }).erro).toBeTruthy();
    expect(prazosParaGravar({ expressa: { min: '', max: '2' } })).toEqual({ valor: { expressa: [0, 2] } });
    expect(prazosParaGravar({ local: { min: '2', max: '' } })).toEqual({ valor: { local: [2, 2] } });
  });

  it('listaPt', () => {
    expect(listaPt([])).toBe('');
    expect(listaPt(['a'])).toBe('a');
    expect(listaPt(['a', 'b', 'c'])).toBe('a, b e c');
  });

  it('as perguntas frequentes já não falam de Luanda nem do Multicaixa Express, e não ficam marcadores', () => {
    const ctx = contextoDaLoja({}, LOJAS, METODOS);
    const respostas = FAQ_SECTIONS.flatMap((s) => s.questions.map((q) => preencherTexto(q.answer.replaceAll('{free_threshold}', '20 000 Kz'), ctx)));
    const tudo = respostas.join(' ');
    expect(tudo).not.toMatch(/Luanda|Multicaixa|\{/);
    expect(tudo).toContain('5 a 7 dias úteis nas cidades com loja (Huambo, Catumbela e Lubango)');
    expect(tudo).toContain('Neste momento: Pagamento na Entrega, Transferência Bancária e Pagar no Balcão (no levantamento na loja).');
    expect(tudo).toContain('em até 30 dias a contar da entrega');
  });

  it('sem lojas nem métodos (a carregar), frases que ainda fazem sentido', () => {
    expect(preencherTexto('A {cidades_com_loja}; {metodos_pagamento}.', contextoDaLoja({}, [], []))).toBe('A nas cidades com loja; os que aparecem no checkout.');
  });

  it('os termos e o checkout usam a mesma configuração', () => {
    const devolucoes = termsSections({ returns_days: 14 }).find((x) => x.id === 'devolucoes');
    expect(JSON.stringify(devolucoes)).toContain('Tem 14 dias a contar da entrega');
    expect(descricaoDoEnvio(SHIPPING_METHODS.express, { shipping_days: { expressa: [2, 2] } })).toBe('Prioridade — 48 horas nas cidades com loja');
    expect(descricaoDoEnvio(SHIPPING_METHODS.delivery, {})).toBe('Receba na sua morada');
    expect(JSON.stringify(SHIPPING_METHODS)).not.toContain('Luanda');
  });
});

describe('como se paga', () => {
  const metodos = [
    { code: 'cod', name: 'Pagamento na Entrega', enabled: true, instructions: ' Pague  em dinheiro. ' },
    { code: 'bank', name: 'Transferência Bancária', type: 'transfer', enabled: true },
    { code: 'balcao', name: 'Pagar no Balcão', shipping_methods: ['pickup'], enabled: true },
    { code: 'mcx', name: 'Multicaixa Express', enabled: false },
  ];

  it('em frases, só com os métodos ligados e sem repetir', () => {
    expect(comoSePaga(metodos)).toEqual(['na entrega', 'por transferência', 'no balcão da loja']);
    expect(comoSePaga([...metodos.slice(0, 1), { ...metodos[0] }, { ...metodos[3], enabled: true }])).toEqual(['na entrega', 'por Multicaixa Express']);
    expect(comoSePaga([{ name: 'PayPal' }, null, { name: '' }])).toEqual(['por PayPal']);
    expect(comoSePaga(undefined)).toEqual([]);
  });

  it('«ou» antes do último', () => {
    expect(listaOu(comoSePaga(metodos))).toBe('na entrega, por transferência ou no balcão da loja');
    expect(listaOu(['a', 'b'])).toBe('a ou b');
    expect(listaOu([])).toBe('');
  });

  it('as instruções públicas, e o que é só na loja', () => {
    expect(formasDePagamento(metodos)).toEqual([
      { nome: 'Pagamento na Entrega', instrucoes: 'Pague em dinheiro.', soLevantamento: false },
      { nome: 'Transferência Bancária', instrucoes: '', soLevantamento: false },
      { nome: 'Pagar no Balcão', instrucoes: '', soLevantamento: true },
    ]);
  });
});
