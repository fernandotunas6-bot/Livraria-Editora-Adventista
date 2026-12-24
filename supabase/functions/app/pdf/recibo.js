// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O recibo da livraria em PDF: o mesmo desenho para as encomendas do site, para as vendas em mão dos colportores e para
// o que segue por email (a Edge Function). Folha A5, porque quase sempre se abre num telemóvel, no WhatsApp: numa A4 as
// letras ficavam ilegíveis sem ampliar. Quem chama prepara os dados; aqui só se desenha.

import { A5, criarPdf, larguraDoTexto, partirTexto } from './pdf.js';
import { SIMBOLO } from './marca.js';

const TINTA = '#111827';
const SUAVE = '#6b7280';
const RISCO = '#e5e7eb';
const MARCA = '#013766';
const LIGACAO = '#0369a1';
const TONS = {
  pago: { fundo: '#dcfce7', texto: '#166534' },
  falta: { fundo: '#fef3c7', texto: '#92400e' },
  anulado: { fundo: '#fee2e2', texto: '#991b1b' },
};
const MARGEM = 32;
const FUNDO = 46; // o que o rodapé ocupa

/** «11 500,00 Kz»: sempre com as casas decimais e sem depender das línguas instaladas em quem corre (site ou servidor). */
export function valorKz(v) {
  const n = Math.round((Number(v) || 0) * 100);
  const [inteiro, cent] = [Math.floor(Math.abs(n) / 100), Math.abs(n) % 100];
  return `${n < 0 ? '-' : ''}${String(inteiro).replace(/\B(?=(\d{3})+$)/g, '\u00a0')},${String(cent).padStart(2, '0')}\u00a0Kz`;
}
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
/** «22 de Dezembro de 2026, 17h33», na hora de Angola (UTC+1 todo o ano) esteja onde estiver quem o cria. */
export function dataPorExtenso(iso) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return '';
  const d = new Date(t + 3600000);
  return `${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}, ${String(d.getUTCHours()).padStart(2, '0')}h${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** «923 456 789», «+244 923 456 789»; o que não for um número de Angola fica como está. */
export function telefoneLegivel(t) {
  const [, prefixo, a, b, c] = /^(\+?244)?(9\d{2})(\d{3})(\d{3})$/.exec(String(t || '').replace(/[\s-]/g, '')) || [];
  return a ? `${prefixo ? '+244 ' : ''}${a} ${b} ${c}` : String(t || '');
}

/** O nome do ficheiro: «Recibo ENC-1024.pdf», sem o que os telemóveis e o Windows recusam. */
export function nomeDoRecibo(titulo, numero) {
  const limpo = `${titulo || 'Recibo'} ${numero || ''}`.replace(/[^\p{L}\p{N} ._-]+/gu, '-').replace(/\s+/g, ' ').trim();
  return `${limpo.slice(0, 100)}.pdf`;
}

/**
 * O PDF do recibo, em bytes.
 *
 *   titulo      «Recibo» ou «Nota de encomenda»
 *   numero, data (ISO)
 *   loja        { nome, linhas: [contactos, empresa e NIF] }
 *   estado      { texto, tom: pago | falta | anulado } — a etiqueta ao lado do total
 *   dados       [[rótulo, valor]] — cliente, telefone, entrega…
 *   linhas      [{ titulo, nota, qtd, preco, antes }] — `antes`: o preço sem a promoção
 *   somas       [[rótulo, valor já escrito]] — subtotal, envio…
 *   total       número
 *   depois      [[rótulo, valor já escrito]] — pago, em falta, reembolsado
 *   pagamento   [[rótulo, valor]]
 *   vendedor    { nome, funcao }
 *   assinatura  { imagem (de lerImagem) ou null, nome, data }
 *   ligacao     { texto, url }
 *   notas       [texto] — por baixo de tudo, em letra pequena
 */
export function reciboPdf(r) {
  const titulo = r.titulo || 'Recibo';
  const pdf = criarPdf({ formato: A5, titulo: `${titulo} ${r.numero || ''}`.trim(), autor: r.loja?.nome || 'Livraria Adventista', data: r.criado || new Date() });
  const dir = A5.largura - MARGEM;
  const util = dir - MARGEM;
  const limite = A5.altura - FUNDO;
  let y = MARGEM;

  // O cabeçalho: a livraria à esquerda, o documento à direita.
  const alturaDoSimbolo = 36;
  const escala = alturaDoSimbolo / SIMBOLO.altura;
  pdf.caminho(SIMBOLO.desenho, MARGEM, y, escala, SIMBOLO.cor);
  const xNome = MARGEM + SIMBOLO.largura * escala + 9;
  const larguraDoNumero = Math.max(larguraDoTexto(titulo, 13, true), larguraDoTexto(r.numero || '', 9.5)) + 12;
  const larguraDaLoja = dir - xNome - larguraDoNumero;
  let yLoja = y + 11;
  for (const l of partirTexto(r.loja?.nome || 'Livraria Adventista', larguraDaLoja, 12, true)) { pdf.texto(xNome, yLoja, l, { tamanho: 12, negrito: true, cor: MARCA }); yLoja += 13; }
  yLoja -= 2;
  for (const contacto of (r.loja?.linhas || []).filter(Boolean)) {
    for (const l of partirTexto(contacto, larguraDaLoja, 7.5)) { pdf.texto(xNome, yLoja, l, { tamanho: 7.5, cor: SUAVE }); yLoja += 9; }
  }
  pdf.texto(dir, y + 11, titulo, { tamanho: 13, negrito: true, cor: TINTA, alinhar: 'direita' });
  if (r.numero) pdf.texto(dir, y + 24, r.numero, { tamanho: 9.5, cor: TINTA, alinhar: 'direita' });
  y = Math.max(y + alturaDoSimbolo, yLoja - 4) + 9;
  pdf.linha(MARGEM, y, dir, y, { cor: MARCA, espessura: 1.2 });
  y += 26;

  // O que se procura primeiro: quanto foi e se está pago.
  pdf.texto(MARGEM, y, valorKz(r.total), { tamanho: 21, negrito: true, cor: TINTA });
  if (r.estado?.texto) {
    const tom = TONS[r.estado.tom] || TONS.falta;
    const l = larguraDoTexto(r.estado.texto, 9, true) + 16;
    pdf.rectangulo(dir - l, y - 14, l, 18, { cor: tom.fundo, raio: 9 });
    pdf.texto(dir - l / 2, y - 1.8, r.estado.texto, { tamanho: 9, negrito: true, cor: tom.texto, alinhar: 'centro' });
  }
  y += 14;
  const quando = dataPorExtenso(r.data);
  if (quando) { pdf.texto(MARGEM, y, quando, { tamanho: 8.5, cor: SUAVE }); }
  y += 18;

  const novaPagina = () => { pdf.novaPagina(); y = MARGEM + 8; };
  const garantir = (altura) => { if (y + altura > limite) novaPagina(); };

  // Rótulos à esquerda, valores ao lado.
  const pares = (lista) => {
    const cheios = (lista || []).filter(([, v]) => String(v ?? '').trim());
    if (!cheios.length) return;
    const coluna = Math.max(...cheios.map(([k]) => larguraDoTexto(k, 8.5))) + 14;
    for (const [k, v] of cheios) {
      const linhas = partirTexto(v, util - coluna, 9);
      garantir(linhas.length * 11.5);
      pdf.texto(MARGEM, y, k, { tamanho: 8.5, cor: SUAVE });
      for (const l of linhas) { garantir(11.5); pdf.texto(MARGEM + coluna, y, l, { tamanho: 9, cor: TINTA }); y += 11.5; }
      y += 1.5;
    }
    y += 6;
  };
  pares(r.dados);

  // Os produtos.
  const xTotal = dir;
  const larguraDoTotal = Math.max(62, ...(r.linhas || []).map((l) => larguraDoTexto(valorKz(l.preco * l.qtd), 9, true) + 14));
  const larguraDoTitulo = util - larguraDoTotal;
  if (r.linhas?.length) {
    garantir(40);
    y += 2;
    pdf.linha(MARGEM, y - 8, dir, y - 8, { cor: RISCO });
    y += 4;
    for (const l of r.linhas) {
      const nome = partirTexto(l.titulo, larguraDoTitulo, 9.5, true);
      const baixo = partirTexto([`${l.qtd} × ${valorKz(l.preco)}`, l.nota].filter(Boolean).join(' · '), larguraDoTitulo, 8);
      const altura = nome.length * 11.5 + baixo.length * 10 + 11;
      garantir(altura);
      let yl = y;
      pdf.texto(xTotal, yl, valorKz(l.preco * l.qtd), { tamanho: 9, negrito: true, cor: TINTA, alinhar: 'direita' });
      if (Number(l.antes) > Number(l.preco)) {
        const antes = valorKz(l.antes * l.qtd);
        const larg = larguraDoTexto(antes, 7.5);
        pdf.texto(xTotal, yl + 11, antes, { tamanho: 7.5, cor: SUAVE, alinhar: 'direita' });
        pdf.linha(xTotal - larg, yl + 8.6, xTotal, yl + 8.6, { cor: SUAVE, espessura: 0.5 });
      }
      for (const t of nome) { pdf.texto(MARGEM, yl, t, { tamanho: 9.5, negrito: true, cor: TINTA }); yl += 11.5; }
      for (const t of baixo) { pdf.texto(MARGEM, yl, t, { tamanho: 8, cor: SUAVE }); yl += 10; }
      y = yl + 3;
      pdf.linha(MARGEM, y - 5, dir, y - 5, { cor: RISCO });
      y += 8;
    }
  }

  // As contas, à direita, juntas numa só página.
  const soma = (k, v, forte = false) => {
    const t = forte ? 12 : 9;
    pdf.texto(dir, y, v, { tamanho: t, negrito: forte, cor: TINTA, alinhar: 'direita' });
    pdf.texto(dir - Math.max(96, larguraDoTexto(v, t, forte) + 12), y, k, { tamanho: t, negrito: forte, cor: forte ? TINTA : SUAVE, alinhar: 'direita' });
    y += forte ? 16 : 13;
  };
  const somas = r.somas || [];
  const depois = r.depois || [];
  garantir((somas.length + depois.length) * 13 + 24);
  y += 4;
  for (const [k, v] of somas) soma(k, v);
  if (somas.length) y += 2;
  soma('Total', valorKz(r.total), true);
  for (const [k, v] of depois) soma(k, v);
  y += 8;

  if (r.pagamento?.some(([, v]) => String(v ?? '').trim())) {
    garantir(40);
    pares(r.pagamento);
  }

  if (r.vendedor?.nome) {
    garantir(38);
    pdf.rectangulo(MARGEM, y - 8, util, 32, { cor: '#f3f4f6', raio: 6 });
    pdf.texto(MARGEM + 11, y + 5, r.vendedor.nome, { tamanho: 9.5, negrito: true, cor: TINTA });
    pdf.texto(MARGEM + 11, y + 16.5, r.vendedor.funcao || '', { tamanho: 8, cor: SUAVE });
    y += 42;
  }

  if (r.assinatura) {
    const im = r.assinatura.imagem;
    const cabe = im ? Math.min(170 / im.largura, 58 / im.altura) : 0;
    const alturaDaImagem = im ? im.altura * cabe : 0;
    garantir(alturaDaImagem + 44);
    pdf.texto(MARGEM, y, 'Assinatura do comprador', { tamanho: 8.5, cor: SUAVE });
    y += 7;
    if (im) { pdf.imagem(im, MARGEM, y, im.largura * cabe, alturaDaImagem); y += alturaDaImagem + 4; }
    pdf.linha(MARGEM, y, MARGEM + 180, y, { cor: '#9ca3af' });
    y += 11;
    pdf.texto(MARGEM, y, [r.assinatura.nome, dataPorExtenso(r.assinatura.data)].filter(Boolean).join(' · '), { tamanho: 8.5, cor: TINTA });
    y += 20;
  }

  if (r.ligacao?.url) {
    garantir(28);
    const texto = r.ligacao.texto || r.ligacao.url;
    const l = larguraDoTexto(texto, 9.5, true);
    pdf.texto(MARGEM, y + 4, texto, { tamanho: 9.5, negrito: true, cor: LIGACAO });
    pdf.linha(MARGEM, y + 6, MARGEM + l, y + 6, { cor: LIGACAO, espessura: 0.6 });
    pdf.ligacao(MARGEM, y - 8, l, 18, r.ligacao.url);
    y += 24;
  }

  for (const nota of (r.notas || []).filter(Boolean)) {
    const linhas = partirTexto(nota, util, 7.5);
    garantir(linhas.length * 9.5);
    for (const l of linhas) { pdf.texto(MARGEM, y, l, { tamanho: 7.5, cor: SUAVE }); y += 9.5; }
    y += 3;
  }

  // O rodapé de todas as páginas, no fim: só agora se sabe quantas são.
  const total = pdf.paginas;
  for (let i = 0; i < total; i += 1) {
    pdf.irParaPagina(i);
    const yr = A5.altura - 24;
    pdf.linha(MARGEM, yr - 11, dir, yr - 11, { cor: RISCO });
    pdf.texto(MARGEM, yr, r.loja?.site || 'livrariaadventista.ao', { tamanho: 7.5, cor: SUAVE });
    pdf.texto(dir, yr, `${titulo} ${r.numero || ''}${total > 1 ? ` · página ${i + 1} de ${total}` : ''}`.trim(), { tamanho: 7.5, cor: SUAVE, alinhar: 'direita' });
  }
  return pdf.bytes();
}

/**
 * Os dados do recibo de uma encomenda do site. `o` é a encomenda no formato de lib/receipt.js (`receiptFromOrder`, ou a que
 * o checkout guarda); `loja` = { nome, telefone, email, morada, empresa, nif }. Um recibo prova um pagamento: enquanto não
 * está paga, o documento é uma «Nota de encomenda» e di-lo.
 * @param {any} o
 * @param {any} [loja]
 * @param {any} [assinatura]
 */
export function dadosDaEncomenda(o, loja = {}, assinatura = null) {
  const pago = o.paymentStatus === 'paid';
  const recebido = Number(o.amountPaid) || 0;
  const total = Number(o.total) || 0;
  const falta = Math.max(total - recebido, 0);
  const devolvido = Number(o.amountRefunded) || 0;
  const estado = {
    paid: { texto: 'Pago', tom: 'pago' }, partially_paid: { texto: 'Pago em parte', tom: 'falta' },
    awaiting_confirmation: { texto: 'A aguardar confirmação', tom: 'falta' }, refunded: { texto: 'Reembolsado', tom: 'anulado' },
    failed: { texto: 'Pagamento não confirmado', tom: 'anulado' },
  }[o.paymentStatus] || { texto: 'Por pagar', tom: 'falta' };
  const entrega = o.shippingMethod === 'digital' ? 'Edição digital, na biblioteca da conta'
    : o.shippingMethod === 'pickup' ? `Levantamento: ${o.pickupStore || 'loja'}`
      : [o.address, o.city].filter(Boolean).join(', ');
  const itens = Array.isArray(o.items) ? o.items : [];
  // O vale da casa (docs/CLIENTE-DA-CASA.md): na encomenda gravada já está descontado no preço de cada livro (`vale`, por
  // unidade). No papel, cada livro mostra o preço por que foi vendido e o vale tem a sua linha, para as contas baterem certo.
  const embutido = itens.reduce((s, i) => s + (Number(i.vale) || 0) * (Number(i.quantity) || 1), 0);
  const vale = embutido || Number(o.vale) || 0;
  return {
    titulo: pago ? 'Recibo' : 'Nota de encomenda',
    numero: String(o.orderNumber || o.orderId || ''),
    data: o.createdAt || new Date().toISOString(),
    loja: {
      nome: loja.nome || 'Livraria Adventista',
      linhas: [[telefoneLegivel(loja.telefone), loja.email].filter(Boolean).join(' · '), loja.morada, [loja.empresa, loja.nif ? `NIF ${loja.nif}` : ''].filter(Boolean).join(' · ')],
    },
    estado,
    dados: [
      ['Cliente', o.customerName], ['Telefone', telefoneLegivel(o.phone)], ['Email', o.email], ['Entrega', entrega],
      ['Contacto próximo', [o.deliveryRelativeName, telefoneLegivel(o.deliveryRelativePhone)].filter(Boolean).join(' · ')],
    ],
    linhas: itens.map((i) => ({
      titulo: `${i.title || 'Produto'}${String(i.variant_label || '').trim() ? ` (${String(i.variant_label).trim()})` : ''}`,
      nota: i.book_code ? `Cód. ${i.book_code}` : '',
      qtd: Number(i.quantity) || 1, preco: (Number(i.price) || 0) + (Number(i.vale) || 0), antes: Number(i.list_price) || 0,
    })),
    somas: [
      ...(o.subtotal != null ? [['Subtotal', valorKz(Number(o.subtotal) + embutido)]] : []),
      ...(vale > 0 ? [['Vale da casa', valorKz(-vale)]] : []),
      ...(o.shippingCost != null && o.shippingMethod !== 'digital' ? [['Envio', Number(o.shippingCost) > 0 ? valorKz(o.shippingCost) : 'Grátis']] : []),
    ],
    total,
    depois: [
      ...(!pago && recebido > 0 && falta > 0 ? [['Pago', valorKz(recebido)], ['Em falta', valorKz(falta)]] : []),
      ...(devolvido > 0 ? [['Reembolsado', valorKz(devolvido)]] : []),
    ],
    pagamento: [['Pagamento', o.paymentMethod], ['Referência', o.paymentReference]],
    assinatura: assinatura || null,
    ligacao: !pago && /^https:\/\//.test(o.paymentLink || '') ? { texto: 'Pagar agora', url: o.paymentLink } : null,
    notas: [pago ? 'Guarde este documento: é o comprovativo do seu pagamento.' : 'Nota de encomenda: não é recibo nem factura. O recibo fica disponível quando o pagamento for confirmado.'],
  };
}

/**
 * Os dados do recibo de uma venda em mão de um colportor. `venda` = { numero (já escrito: «V-0012»), vendida_em, estado, total,
 * pago, linhas: [{ title, qty, unit_price }], cliente }; `colportor` = { nome, code }; `url`: o recibo no site, onde o
 * cliente avalia o atendimento.
 */
export function dadosDaVenda(venda, colportor = {}, url = '') {
  const total = Number(venda.total) || 0;
  const pago = Math.min(Number(venda.pago) || 0, total);
  const falta = Math.round((total - pago) * 100) / 100;
  const anulada = venda.estado === 'anulada';
  return {
    titulo: 'Recibo',
    numero: venda.numero,
    data: venda.vendida_em,
    loja: { nome: 'Livraria Adventista', linhas: [] },
    estado: anulada ? { texto: 'Venda anulada', tom: 'anulado' } : falta > 0 ? { texto: `Falta ${valorKz(falta)}`, tom: 'falta' } : { texto: 'Pago', tom: 'pago' },
    dados: [['Cliente', venda.cliente], ['Pagamento', venda.pagamento]],
    linhas: (venda.linhas || []).map((l) => ({ titulo: l.title, qtd: Number(l.qty) || 1, preco: Number(l.unit_price) || 0 })),
    somas: [],
    total,
    depois: !anulada && falta > 0 ? [['Pago', valorKz(pago)], ['Em falta', valorKz(falta)]] : [],
    vendedor: { nome: colportor.nome || 'Colportor', funcao: `Colportor da Livraria Adventista${colportor.code ? ` · ${colportor.code}` : ''}` },
    ligacao: url ? { texto: anulada ? 'Ver este recibo na Internet' : 'Ver o recibo e avaliar o atendimento', url } : null,
    notas: ['Guarde este documento: é o comprovativo da sua compra.'],
  };
}
