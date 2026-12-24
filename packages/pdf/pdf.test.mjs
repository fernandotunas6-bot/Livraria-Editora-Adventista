// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { bytesDoEndereco, emBase64 } from './base64.js';
import { A5, codificar, criarPdf, larguraDoTexto, lerImagem, partirTexto } from './pdf.js';
import { SIMBOLO } from './marca.js';
import { dadosDaEncomenda, dadosDaVenda, dataPorExtenso, nomeDoRecibo, reciboPdf, telefoneLegivel, valorKz } from './recibo.js';

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, '../..');
const texto = (bytes) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');
/** Tudo o que está escrito nas páginas, por ordem. */
const escrito = (bytes) => [...texto(bytes).matchAll(/<([0-9a-f]*)> Tj/g)]
  .map(([, h]) => new TextDecoder('windows-1252').decode(Uint8Array.from(h.match(/../g) || [], (x) => parseInt(x, 16))).replace(/\u00a0/g, ' '));

describe('o gerador de PDF', () => {
  it('escreve um ficheiro com a tabela no sítio certo', () => {
    const pdf = criarPdf({ formato: A5, titulo: 'Acção', data: new Date('2026-12-22T10:00:00Z') });
    pdf.texto(20, 30, 'Olá, irmão (1)');
    pdf.novaPagina().texto(20, 30, 'Segunda');
    const t = texto(pdf.bytes());
    expect(t.startsWith('%PDF-1.4')).toBe(true);
    expect(t.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(t).toContain('/Count 2');
    const onde = Number(/startxref\n(\d+)/.exec(t)[1]);
    expect(t.slice(onde, onde + 4)).toBe('xref');
    // cada entrada da tabela aponta para o objecto com esse número
    const entradas = [...t.slice(onde).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    entradas.forEach((inicio, i) => expect(t.slice(inicio).startsWith(`${i + 1} 0 obj`)).toBe(true));
    // o comprimento de cada bloco é o que lá está
    for (const m of t.matchAll(/\/Length (\d+) >>\nstream\n/g)) {
      const fim = m.index + m[0].length + Number(m[1]);
      expect(t.slice(fim, fim + 10)).toBe('\nendstream');
    }
  });

  it('os acentos do português saem certos, e o que a letra não tem não estraga o resto', () => {
    expect(codificar('Conceição – 5 €')).toEqual([67, 111, 110, 99, 101, 105, 231, 227, 111, 32, 0x96, 32, 53, 32, 0x80]);
    expect(codificar('e\u0301')).toEqual([0xe9]); // escrito num Mac, com o acento à parte
    expect(codificar('Ana 🙏🏾 Rui')).toEqual([...'Ana  Rui'].map((c) => c.charCodeAt(0)));
    expect(codificar('Łódź 李')).toEqual([63, 243, 100, 122, 32, 63]);
    expect(codificar('1\u202f000')).toEqual([49, 32, 48, 48, 48]);
  });

  it('parte as linhas dentro da largura, até uma palavra sem espaços', () => {
    const l = partirTexto('Bíblia Sagrada com letra grande e índice lateral', 100, 10);
    expect(l.length).toBeGreaterThan(1);
    for (const x of [...l, ...partirTexto('a'.repeat(80), 100, 10)]) expect(larguraDoTexto(x, 10)).toBeLessThanOrEqual(100.01);
    expect(l.join(' ')).toBe('Bíblia Sagrada com letra grande e índice lateral');
    expect(partirTexto('a'.repeat(80), 100, 10).join('')).toBe('a'.repeat(80));
    expect(partirTexto('', 100, 10)).toEqual(['']);
  });

  it('uma ligação só leva a endereços da Internet, e um parêntese não parte o ficheiro', () => {
    const pdf = criarPdf();
    pdf.ligacao(0, 0, 10, 10, 'javascript:alert(1)');
    pdf.ligacao(0, 0, 10, 10, 'https://x.ao/p?a=1&b=(2)');
    const t = texto(pdf.bytes());
    expect(t.match(/\/URI \(/g)).toHaveLength(1);
    expect(t).toContain('/URI (https://x.ao/p?a=1&b=\\(2\\))');
    expect(t).not.toContain('javascript');
  });

  it('lê um PNG com transparência e recusa o que não conhece, sem rebentar', async () => {
    const pedaco = (nome, corpo) => {
      const b = Buffer.alloc(12 + corpo.length);
      b.writeUInt32BE(corpo.length, 0); b.write(nome, 4, 'latin1'); Buffer.from(corpo).copy(b, 8);
      return b;
    };
    const ihdr = Buffer.from([0, 0, 0, 2, 0, 0, 0, 2, 8, 6, 0, 0, 0]);
    // duas linhas de dois pontos: a segunda com o filtro «Up», igual à de cima
    const pontos = Buffer.from([0, 255, 0, 0, 255, 0, 255, 0, 128, 2, 0, 0, 0, 0, 0, 0, 0, 0]);
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), pedaco('IHDR', ihdr), pedaco('IDAT', deflateSync(pontos)), pedaco('IEND', [])]);
    const im = await lerImagem(`data:image/png;base64,${png.toString('base64')}`);
    expect(im).toMatchObject({ largura: 2, altura: 2, cinza: false, filtro: 'FlateDecode' });
    expect(im.alfa.length).toBeGreaterThan(0);
    expect(await lerImagem('data:image/webp;base64,UklGRg==')).toBe(null);
    expect(await lerImagem('')).toBe(null);
    expect(await lerImagem(`data:image/png;base64,${png.subarray(0, 50).toString('base64')}`)).toBe(null);
  });

  it('base64 de ida e volta', () => {
    const b = Uint8Array.from({ length: 70000 }, (_, i) => i % 256);
    expect(bytesDoEndereco(`data:application/pdf;base64,${emBase64(b)}`)).toEqual(b);
  });
});

describe('o recibo', () => {
  const loja = { nome: 'Livraria Adventista', telefone: '923 000 000', empresa: 'Livraria e Editora Adventista', nif: '5417000000' };
  const encomenda = {
    orderNumber: 'ENC-1', createdAt: '2026-12-22T23:30:00Z', customerName: 'Ana Conceição', phone: '923 456 789', email: 'ana@exemplo.ao',
    address: 'Rua 12, Talatona', items: [{ title: 'O Desejado', quantity: 2, price: 5500, list_price: 6500 }, { title: 'Camisola', variant_label: 'M', quantity: 1, price: 500.5 }],
    subtotal: 11500.5, shippingCost: 1000, total: 12500.5, paymentMethod: 'Multicaixa Express', paymentReference: 'MCX-9', paymentStatus: 'paid', amountPaid: 12500.5,
  };

  it('os valores e as datas são os de Angola em qualquer lado', () => {
    expect(valorKz(1234567.5)).toBe('1\u00a0234\u00a0567,50\u00a0Kz');
    expect(valorKz(25)).toBe('25,00\u00a0Kz');
    expect(valorKz(-1000)).toBe('-1\u00a0000,00\u00a0Kz');
    expect(dataPorExtenso('2026-12-22T23:30:00Z')).toBe('23 de Dezembro de 2026, 00h30');
    expect(dataPorExtenso('')).toBe('');
    expect(['929329830', '+244 923456789', '244923456789', '222 000', '+351 912 345 678', null].map(telefoneLegivel)).toEqual(['929 329 830', '+244 923 456 789', '+244 923 456 789', '222 000', '+351 912 345 678', '']);
    expect(nomeDoRecibo('Recibo', 'ENC/2026:1')).toBe('Recibo ENC-2026-1.pdf');
  });

  it('pago: é um recibo, com as contas certas', () => {
    const t = escrito(reciboPdf(dadosDaEncomenda(encomenda, loja)));
    expect(t.slice(0, 5)).toEqual(['Livraria Adventista', '923 000 000', 'Livraria e Editora Adventista · NIF 5417000000', 'Recibo', 'ENC-1']);
    for (const x of ['Pago', 'Ana Conceição', 'Camisola (M)', '11 000,00 Kz', '13 000,00 Kz', 'Subtotal', '11 500,50 Kz', 'Envio', '1 000,00 Kz', '12 500,50 Kz', 'Multicaixa Express', 'MCX-9']) expect(t).toContain(x);
    expect(t.join(' ')).not.toContain('Nota de encomenda');
    expect(t).not.toContain('Em falta');
  });

  it('por pagar: é uma nota de encomenda, diz o que falta e que não é recibo', () => {
    const dados = dadosDaEncomenda({ ...encomenda, paymentStatus: 'partially_paid', amountPaid: 5000, paymentLink: 'https://pagar.ao/x' }, loja);
    const t = escrito(reciboPdf(dados)).join('\n');
    expect(dados.titulo).toBe('Nota de encomenda');
    expect(t).toContain('Pago em parte');
    expect(t).toContain('Em falta\n');
    expect(t).toContain('7 500,50 Kz');
    expect(t).toContain('não é recibo nem factura');
    expect(t).toContain('Pagar agora');
  });

  it('com um vale da casa: do carrinho ou da base de dados, o papel é o mesmo e as contas batem certo', () => {
    const comum = { ...encomenda, total: 11500, shippingCost: 1000 };
    const doCarrinho = dadosDaEncomenda({ ...comum, items: [{ title: 'O Desejado', quantity: 2, price: 5750 }], subtotal: 11500, vale: 1000 }, loja);
    const daBase = dadosDaEncomenda({ ...comum, items: [{ title: 'O Desejado', quantity: 2, price: 5250, vale: 500 }], subtotal: 10500 }, loja);
    expect(daBase).toEqual(doCarrinho);
    const t = escrito(reciboPdf(daBase));
    for (const x of ['Subtotal', '11 500,00 Kz', 'Vale da casa', '-1 000,00 Kz', 'Envio', '1 000,00 Kz']) expect(t).toContain(x);
    expect(escrito(reciboPdf(dadosDaEncomenda(encomenda, loja)))).not.toContain('Vale da casa');
  });

  it('edição digital: a entrega é a biblioteca, sem envio nem morada', () => {
    const t = escrito(reciboPdf(dadosDaEncomenda({ ...encomenda, shippingMethod: 'digital' }, loja)));
    expect(t).toContain('Edição digital, na biblioteca da conta');
    expect(t).not.toContain('Envio');
    expect(t).not.toContain('Rua 12, Talatona');
  });

  it('a venda de um colportor: o que falta, quem vendeu e a ligação para avaliar', () => {
    const url = 'https://livrariaadventista.ao/recibo/0123456789abcdef0123456789abcdef';
    const venda = { numero: 'V-0012', vendida_em: '2026-12-22T10:00:00Z', estado: 'feita', total: 8000, pago: 5000, linhas: [{ title: 'Caminho a Cristo', qty: 3, unit_price: 1000 }, { title: 'O Grande Conflito', qty: 1, unit_price: 5000 }] };
    const bytes = reciboPdf(dadosDaVenda(venda, { nome: 'Bento João', code: 'C-014' }, url));
    const t = escrito(bytes);
    for (const x of ['V-0012', 'Falta 3 000,00 Kz', '3 × 1 000,00 Kz', '8 000,00 Kz', 'Bento João', 'Colportor da Livraria Adventista · C-014']) expect(t).toContain(x);
    expect(texto(bytes)).toContain(`/URI (${url})`);
    expect(escrito(reciboPdf(dadosDaVenda({ ...venda, pago: 8000 })))).toContain('Pago');
    const anulada = escrito(reciboPdf(dadosDaVenda({ ...venda, estado: 'anulada' }))).join('\n');
    expect(anulada).toContain('Venda anulada');
    expect(anulada).not.toContain('Em falta');
  });

  it('muitas linhas passam para outras páginas, todas numeradas, sem nada fora da folha', () => {
    const items = Array.from({ length: 40 }, (_, i) => ({ title: `Livro número ${i + 1} com um título comprido que ocupa mais de uma linha na folha`, quantity: 1, price: 100 }));
    const bytes = reciboPdf(dadosDaEncomenda({ ...encomenda, items, subtotal: 4000, total: 5000 }, loja));
    const t = escrito(bytes);
    const paginas = Number(/\/Count (\d+)/.exec(texto(bytes))[1]);
    expect(paginas).toBeGreaterThan(2);
    expect(t).toContain(`Recibo ENC-1 · página ${paginas} de ${paginas}`);
    for (const n of [1, 20, 40]) expect(t.some((x) => x.startsWith(`Livro número ${n} `))).toBe(true);
    for (const [, x, y] of texto(bytes).matchAll(/Tf (-?[\d.]+) (-?[\d.]+) Td/g)) {
      expect(Number(x)).toBeGreaterThanOrEqual(20);
      expect(Number(y)).toBeGreaterThan(15);
      expect(Number(y)).toBeLessThan(A5.altura - 20);
    }
  });
});

describe('as cópias', () => {
  it('a Edge Function usa os mesmos ficheiros (cp packages/pdf/*.js supabase/functions/app/pdf/)', () => {
    const daqui = readdirSync(aqui).filter((f) => f.endsWith('.js'));
    const pasta = join(raiz, 'supabase/functions/app/pdf');
    expect(existsSync(pasta) && readdirSync(pasta).sort()).toEqual(daqui.sort());
    for (const f of daqui) expect(readFileSync(join(pasta, f), 'utf8'), f).toBe(readFileSync(join(aqui, f), 'utf8'));
  });
  it('o símbolo é o do site', () => {
    const svg = readFileSync(join(raiz, 'app/web/public/logo-icon.svg'), 'utf8');
    const numeros = (d) => d.match(/[MLCZ]|-?\d*\.?\d+/g).map((x) => (/[MLCZ]/.test(x) ? x : Number(x)));
    expect(numeros(SIMBOLO.desenho)).toEqual(numeros(/<path fill="#013766" d="([^"]+)"/.exec(svg)[1]));
  });
});
