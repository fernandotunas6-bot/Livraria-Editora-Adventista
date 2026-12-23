// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os papéis de trabalho em PDF (guias, extractos, relatórios, listas): um documento é uma lista de blocos e aqui desenha-se.
// Quem o pede diz o que lá vai; a paginação, as larguras das colunas e os rodapés são sempre os mesmos.
//
//   { titulo, ficheiro, deitado, marca, canto, blocos: [
//     { tipo: 'missao', linhas }                     o cabeçalho ao centro, como no modelo em papel das missões
//     { tipo: 'titulo' | 'subtitulo', texto }
//     { tipo: 'texto', texto, rotulo, forte, suave, tamanho }
//     { tipo: 'campos', pares: [[rótulo, valor]], colunas }
//     { tipo: 'caixas', itens: [[rótulo, valor]], colunas }
//     { tipo: 'tabela', colunas: [{ t, n, f }], linhas: [[…]], antes, total: […], vazio, altura }  `n`: números, à direita;
//                                                    `f` em todas: a parte da folha que cada uma ocupa (tabelas em branco)
//     { tipo: 'assinaturas', nomes }
//     { tipo: 'pagina' }                             o que vem a seguir começa noutra folha
//     { tipo: 'desenho', altura, fazer(pdf, x, y, largura) }
//   ] }

import { A4, criarPdf, larguraDoTexto, partirTexto } from './pdf.js';
import { SIMBOLO } from './marca.js';

const TINTA = '#111827';
const SUAVE = '#6b7280';
const RISCO = '#d1d5db';
const MARGEM = 40;
const FUNDO = 44; // o que o rodapé ocupa
const texto = (v) => String(v ?? '');
const maiorPalavra = (t, tamanho, negrito) => Math.max(0, ...texto(t).split(/\s+/).map((p) => larguraDoTexto(p, tamanho, negrito)));

/**
 * As larguras das colunas para uma tabela que ocupa `util`: os números nunca se partem e o texto cede o que for preciso.
 * Null se nem com o texto apertado couber (quem chama tenta com letra mais pequena).
 */
export function largurasDasColunas(colunas, linhas, util, tamanho) {
  if (colunas.every((c) => c.f)) return colunas.map((c) => (c.f * util) / colunas.reduce((s, x) => s + x.f, 0));
  const medidas = colunas.map((c, i) => {
    const cabeca = maiorPalavra(c.t.toUpperCase(), tamanho * 0.76, true);
    const celulas = linhas.map((l) => texto(l[i]));
    const cheia = Math.max(cabeca, 0, ...celulas.map((t) => larguraDoTexto(t, tamanho, true)));
    const minima = c.n ? cheia : Math.min(cheia, Math.max(cabeca, 44, Math.min(110, ...[Math.max(0, ...celulas.map((t) => maiorPalavra(t, tamanho)))])));
    const folga = 8 + (c.n && colunas[i + 1] && !colunas[i + 1].n ? 8 : 0); // um número encostado ao texto seguinte lia-se junto
    return { cheia: cheia + folga, minima: minima + folga };
  });
  const somar = (k) => medidas.reduce((s, m) => s + m[k], 0);
  const [cheias, minimas] = [somar('cheia'), somar('minima')];
  if (cheias <= util) {
    // o que sobra vai para as colunas de texto; sem nenhuma, para todas
    const quem = colunas.some((c) => !c.n) ? colunas.map((c) => !c.n) : colunas.map(() => true);
    const cada = (util - cheias) / quem.filter(Boolean).length;
    return medidas.map((m, i) => m.cheia + (quem[i] ? cada : 0));
  }
  if (minimas > util) return null;
  const k = (util - minimas) / (cheias - minimas);
  return medidas.map((m) => m.minima + (m.cheia - m.minima) * k);
}

/** O papel em PDF, em bytes. */
export function papelPdf(m) {
  const formato = m.deitado ? { largura: A4.altura, altura: A4.largura } : A4;
  const pdf = criarPdf({ formato, titulo: m.titulo, autor: m.marca || 'Livraria Adventista', data: m.criado || new Date() });
  const dir = formato.largura - MARGEM;
  const util = dir - MARGEM;
  const limite = formato.altura - FUNDO;
  let y = MARGEM;
  const novaPagina = () => { pdf.novaPagina(); y = MARGEM; };
  const garantir = (altura) => { if (y + altura > limite) novaPagina(); };
  /** Um parágrafo; `rotulo`: as primeiras palavras a negrito, na mesma linha. */
  const paragrafo = (t, { tamanho = 9, negrito = false, cor = TINTA, rotulo = '', entre = 1.32 } = {}) => {
    const avanco = rotulo ? larguraDoTexto(`${rotulo} `, tamanho, true) : 0;
    let linhas = partirTexto(t, util - avanco, tamanho, negrito);
    // com rótulo, só a primeira linha vai encurtada: o resto do texto parte-se outra vez à largura toda
    if (rotulo && linhas.length > 1) linhas = [linhas[0], ...partirTexto(texto(t).replace(/\s+/g, ' ').trim().slice(linhas[0].length).trim(), util, tamanho, negrito)];
    linhas.forEach((l, i) => {
      garantir(tamanho * entre);
      y += tamanho;
      if (rotulo && !i) pdf.texto(MARGEM, y, rotulo, { tamanho, negrito: true, cor: TINTA });
      pdf.texto(MARGEM + (i ? 0 : avanco), y, l, { tamanho, negrito, cor });
      y += tamanho * (entre - 1);
    });
  };

  if (m.marca) {
    const escala = 22 / SIMBOLO.altura;
    pdf.caminho(SIMBOLO.desenho, MARGEM, y, escala, SIMBOLO.cor);
    pdf.texto(MARGEM + SIMBOLO.largura * escala + 7, y + 14.5, m.marca, { tamanho: 10.5, negrito: true, cor: SIMBOLO.cor });
    if (m.canto) pdf.texto(dir, y + 14.5, m.canto, { tamanho: 7.5, cor: SUAVE, alinhar: 'direita' });
    y += 36;
  }

  const fazer = {
    missao({ linhas }) {
      const cheias = linhas.filter(Boolean);
      cheias.forEach((l, i) => {
        const ultima = i === cheias.length - 1;
        y += 11;
        pdf.texto((MARGEM + dir) / 2, y, texto(l).toUpperCase(), { tamanho: ultima ? 8.5 : 9.5, negrito: !ultima, cor: TINTA, alinhar: 'centro' });
        y += 2;
      });
      y += 14;
    },
    titulo({ texto: t }) { garantir(40); paragrafo(t, { tamanho: 14.5, negrito: true, entre: 1.25 }); y += 3; },
    subtitulo({ texto: t }) { garantir(54); y += 12; paragrafo(t, { tamanho: 10.5, negrito: true }); y += 1; },
    texto(b) { paragrafo(b.texto, { tamanho: b.tamanho || 9, negrito: b.forte, cor: b.suave ? SUAVE : TINTA, rotulo: b.rotulo }); y += b.suave ? 1.5 : 2; },
    campos({ pares, colunas = 4 }) {
      const cheios = pares.filter(([, v]) => texto(v).trim());
      const larg = util / colunas;
      y += 5;
      for (let i = 0; i < cheios.length; i += colunas) {
        const fila = cheios.slice(i, i + colunas).map(([k, v]) => [k, partirTexto(v, larg - 10, 9)]);
        const altura = 10 + Math.max(...fila.map(([, l]) => l.length)) * 11.5;
        garantir(altura + 4);
        fila.forEach(([k, l], c) => {
          pdf.texto(MARGEM + c * larg, y + 7, texto(k).toUpperCase(), { tamanho: 6.5, cor: SUAVE });
          l.forEach((t, n) => pdf.texto(MARGEM + c * larg, y + 18 + n * 11.5, t, { tamanho: 9, cor: TINTA }));
        });
        y += altura + 4;
      }
      y += 3;
    },
    caixas({ itens, colunas = 4 }) {
      const espaco = 7;
      const larg = (util - espaco * (colunas - 1)) / colunas;
      y += 7;
      for (let i = 0; i < itens.length; i += colunas) {
        const fila = itens.slice(i, i + colunas).map(([k, v]) => [partirTexto(texto(k).toUpperCase(), larg - 14, 6.5), partirTexto(v, larg - 14, 10.5, true)]);
        const altura = 13 + Math.max(...fila.map(([k, v]) => k.length * 8 + v.length * 12.5));
        garantir(altura + espaco);
        fila.forEach(([k, v], c) => {
          const x = MARGEM + c * (larg + espaco);
          pdf.rectangulo(x, y, larg, altura, { contorno: RISCO, raio: 5 });
          k.forEach((t, n) => pdf.texto(x + 7, y + 12.5 + n * 8, t, { tamanho: 6.5, cor: SUAVE }));
          v.forEach((t, n) => pdf.texto(x + 7, y + 16 + k.length * 8 + n * 12.5, t, { tamanho: 10.5, negrito: true, cor: TINTA }));
        });
        y += altura + espaco;
      }
      y += 2;
    },
    tabela({ colunas, linhas, antes = [], total = null, vazio = '', altura: alturaMinima = 0 }) {
      const todas = [...linhas, ...antes, ...(total ? [total] : [])];
      // letra mais pequena só quando a tabela não cabe
      let tamanho = 8.6;
      let larguras = null;
      for (; tamanho >= 5.8 && !larguras; tamanho -= 0.4) larguras = largurasDasColunas(colunas, todas, util, tamanho);
      tamanho += 0.4;
      if (!larguras) larguras = colunas.map(() => util / colunas.length);
      const xs = larguras.map((_, i) => MARGEM + larguras.slice(0, i).reduce((s, l) => s + l, 0));
      const cabeca = colunas.map((c, i) => partirTexto(c.t.toUpperCase(), larguras[i] - 6, tamanho * 0.76, true));
      const linhasDaCabeca = Math.max(...cabeca.map((l) => l.length));
      const por = (i, yy, t, letra) => (colunas[i].n
        ? pdf.texto(xs[i] + larguras[i] - (i === colunas.length - 1 ? 0 : colunas[i + 1].n ? 4 : 12), yy, t, { ...letra, alinhar: 'direita' })
        : pdf.texto(xs[i], yy, t, letra));
      const desenharCabeca = () => {
        const passo = tamanho * 0.95;
        cabeca.forEach((l, i) => l.forEach((t, k) => por(i, y + (linhasDaCabeca - l.length + k + 1) * passo, t, { tamanho: tamanho * 0.76, negrito: true, cor: SUAVE })));
        y += linhasDaCabeca * passo + 4;
        pdf.linha(MARGEM, y, dir, y, { cor: '#9ca3af', espessura: 0.7 });
      };
      const entre = tamanho * 1.24;
      const desenhar = (celulas, { negrito = false } = {}) => {
        const partes = celulas.map((t, i) => partirTexto(texto(t), larguras[i] - 6, tamanho, negrito));
        const altura = Math.max(alturaMinima, Math.max(...partes.map((p) => p.length)) * entre + 6.5);
        if (y + altura > limite) { novaPagina(); desenharCabeca(); }
        if (negrito) pdf.linha(MARGEM, y, dir, y, { cor: TINTA, espessura: 1.1 });
        partes.forEach((p, i) => p.forEach((t, k) => por(i, y + 3 + tamanho * 0.92 + k * entre, t, { tamanho, negrito, cor: TINTA })));
        y += altura;
        pdf.linha(MARGEM, y, dir, y, { cor: RISCO, espessura: 0.5 });
      };
      y += 8;
      garantir(linhasDaCabeca * tamanho + entre + 14);
      desenharCabeca();
      if (!linhas.length && vazio) { pdf.texto(MARGEM, y + 12, vazio, { tamanho: 8.6, cor: SUAVE }); y += 19; pdf.linha(MARGEM, y, dir, y, { cor: RISCO, espessura: 0.5 }); }
      for (const l of [...linhas, ...antes]) desenhar(l);
      if (total) desenhar(total, { negrito: true });
      y += 6;
    },
    assinaturas({ nomes }) {
      garantir(74);
      y += 50;
      const espaco = 34;
      const larg = (util - espaco * (nomes.length - 1)) / nomes.length;
      nomes.forEach((nome, i) => {
        const x = MARGEM + i * (larg + espaco);
        pdf.linha(x, y, x + larg, y, { cor: TINTA, espessura: 0.7 });
        pdf.texto(x + larg / 2, y + 11, nome, { tamanho: 8.5, cor: TINTA, alinhar: 'centro' });
      });
      y += 18;
    },
    pagina() { novaPagina(); },
    desenho({ altura, fazer: desenhar }) { garantir(altura); desenhar(pdf, MARGEM, y, util); y += altura; },
  };
  for (const b of m.blocos.filter(Boolean)) fazer[b.tipo](b);

  const total = pdf.paginas;
  for (let i = 0; i < total; i += 1) {
    pdf.irParaPagina(i);
    pdf.texto(MARGEM, formato.altura - 22, m.titulo, { tamanho: 7, cor: SUAVE });
    if (total > 1) pdf.texto(dir, formato.altura - 22, `página ${i + 1} de ${total}`, { tamanho: 7, cor: SUAVE, alinhar: 'direita' });
  }
  return pdf.bytes();
}

/** Tudo o que vai escrito num papel, um bocado por linha (as células de uma linha separadas por « | »). Para os testes. */
export function textoDoPapel(m) {
  const r = [m.titulo];
  for (const b of m.blocos.filter(Boolean)) {
    if (b.tipo === 'missao') r.push(...b.linhas.filter(Boolean).map((l) => texto(l).toUpperCase()));
    else if (b.tipo === 'tabela') r.push(...[b.colunas.map((c) => c.t), ...(b.linhas.length ? b.linhas : [[b.vazio || '']]), ...(b.antes || []), ...(b.total ? [b.total] : [])].map((l) => l.map(texto).join(' | ')));
    else if (b.tipo === 'campos' || b.tipo === 'caixas') r.push(...(b.pares || b.itens).filter(([, v]) => texto(v).trim()).map(([k, v]) => `${k}: ${v}`));
    else if (b.tipo === 'assinaturas') r.push(b.nomes.join(' | '));
    else if (b.tipo === 'pagina') r.push('—');
    else if (b.tipo === 'desenho') r.push(...(b.textos || []));
    else r.push([b.rotulo, b.texto].filter(Boolean).join(' '));
  }
  return r.map((l) => l.replace(/\u00a0/g, ' ')).join('\n');
}
