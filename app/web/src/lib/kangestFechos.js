// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { csvSafeText } from '@/lib/orderExport';

/**
 * O resumo de vários fechos de caixa dos postos (o dono, 1/12: «melhorar os relatórios de fecho de caixa»), a partir
 * das linhas de kangest_fechos. É o mesmo do «Resumo do período» do KanGest (app/kangest-sistema, services/caixa.rs,
 * `somar_fechos`), com a loja de cada fecho. Os valores em cêntimos; as faltas, em positivo.
 *
 * Cada linha traz as colunas da tabela e o `resumo` que o posto mandou (ou só as partes dele que a soma usa: os
 * pagamentos, a sessão, as entradas e saídas, os documentos, o resumo das vendas e as vendas online).
 */
export function resumirFechos(fechos, nomeDaLoja = () => '') {
  const n = (v) => Number(v) || 0;
  const porModo = new Map();
  const porDia = new Map();
  const porOperador = new Map();
  const porLoja = new Map();
  const g = { fundo: 0, entradas: 0, saidas: 0, esperado: 0, contado: 0, sobras: 0, faltas: 0, com_diferenca: 0, sem_explicacao: 0 };
  const online = { quantidade: 0, total: 0 };
  const vendas = { vendas: 0, devolucoes: 0, devolvido: 0, descontos: 0 };
  let total = 0;
  let documentos = 0;
  const lista = [];
  const juntar = (mapa, chave, novo, somar) => {
    if (!mapa.has(chave)) mapa.set(chave, novo());
    somar(mapa.get(chave));
  };
  for (const f of fechos || []) {
    const r = f.resumo || {};
    const s = r.sessao || {};
    const v = n(f.total_vendido);
    const esp = n(f.numerario_esperado);
    const cont = f.valor_contado === null || f.valor_contado === undefined ? null : n(f.valor_contado);
    const dif = cont === null ? 0 : cont - esp;
    const obs = String(s.observacoes ?? '').trim() || null;
    total += v;
    documentos += n(r.documentos);
    g.fundo += n(s.valor_inicial);
    g.entradas += n(r.entradas);
    g.saidas += n(r.saidas);
    g.esperado += esp;
    g.contado += cont ?? 0;
    if (dif > 0) g.sobras += dif;
    else g.faltas -= dif;
    if (dif !== 0) {
      g.com_diferenca += 1;
      if (!obs) g.sem_explicacao += 1;
    }
    for (const m of r.por_modo || []) {
      const chave = m.codigo || m.descricao;
      juntar(porModo, chave, () => ({ codigo: chave, descricao: m.descricao || chave, total: 0 }), (x) => { x.total += n(m.total); });
    }
    const on = f.online_incluidas === false ? 0 : n(f.online_total);
    if (on) {
      online.total += on;
      online.quantidade += n(r.online?.quantidade);
    }
    const res = r.analise?.resumo || {};
    vendas.vendas += n(res.vendas);
    vendas.devolucoes += n(res.devolucoes);
    vendas.devolvido += n(res.devolvido);
    vendas.descontos += n(res.descontos);
    const dia = String(f.fechada_em || '').slice(0, 10);
    juntar(porDia, dia, () => ({ dia, fechos: 0, vendido: 0, diferenca: 0 }), (x) => { x.fechos += 1; x.vendido += v; x.diferenca += dif; });
    const quem = f.fechado_por || f.operador || '—';
    juntar(porOperador, quem, () => ({ nome: quem, fechos: 0, vendido: 0, diferenca: 0, sobras: 0, faltas: 0 }), (x) => {
      x.fechos += 1;
      x.vendido += v;
      x.diferenca += dif;
      if (dif > 0) x.sobras += dif;
      else x.faltas -= dif;
    });
    const loja = nomeDaLoja(f.store_id) || 'Sem loja';
    juntar(porLoja, loja, () => ({ loja, fechos: 0, vendido: 0, diferenca: 0, online: 0 }), (x) => { x.fechos += 1; x.vendido += v; x.diferenca += dif; x.online += on; });
    lista.push({
      id: f.id,
      numero_z: f.numero_z ?? null,
      loja,
      posto: f.posto || 'Posto',
      operador: quem,
      aberta_em: f.aberta_em,
      fechada_em: f.fechada_em,
      vendido: v,
      esperado: esp,
      contado: cont,
      diferenca: dif,
      observacoes: obs,
      online: on,
      reconstruido: !!f.reconstruido,
    });
  }
  const porNome = (a, b) => String(a).localeCompare(String(b), 'pt');
  return {
    fechos: lista.length,
    lojas: [...porLoja.keys()].sort(porNome),
    total_vendido: total,
    documentos,
    por_modo: [...porModo.values()].filter((m) => m.total !== 0).sort((a, b) => b.total - a.total),
    gaveta: { ...g, diferenca: g.sobras - g.faltas },
    online,
    vendas,
    por_dia: [...porDia.values()].sort((a, b) => a.dia.localeCompare(b.dia)),
    por_operador: [...porOperador.values()].sort((a, b) => porNome(a.nome, b.nome)),
    por_loja: [...porLoja.values()].sort((a, b) => porNome(a.loja, b.loja)),
    lista: lista.sort((a, b) => String(a.fechada_em).localeCompare(String(b.fechada_em))),
  };
}

/** Cêntimos em kwanzas para o CSV, com a vírgula decimal (o Excel em português). */
const csvKz = (c) => (c === null || c === undefined ? '' : (Number(c) / 100).toFixed(2).replace('.', ','));
/** Texto para o CSV: as explicações e os nomes são escritos à mão, e um texto começado por = + - @ viraria fórmula. */
const csvTexto = (t) => `"${csvSafeText(t).replace(/"/g, '""')}"`;

/** O resumo em CSV para o Excel em português: um fecho por linha, separador «;» e a marca UTF-8 (para os acentos). */
export function csvDoResumo(res) {
  const cab = ['Z', 'Loja', 'Posto', 'Quem fechou', 'Abertura', 'Fecho', 'Vendido', 'Esperado', 'Contado', 'Diferença', 'Online', 'Explicação'];
  const linhas = res.lista.map((z) => [
    z.numero_z ?? '',
    csvTexto(z.loja),
    csvTexto(z.posto),
    csvTexto(z.operador),
    z.aberta_em || '',
    z.fechada_em || '',
    csvKz(z.vendido),
    csvKz(z.esperado),
    csvKz(z.contado),
    csvKz(z.diferenca),
    csvKz(z.online),
    csvTexto(z.observacoes),
  ].join(';'));
  const totais = ['Total', '', '', '', '', '', csvKz(res.total_vendido), csvKz(res.gaveta.esperado), csvKz(res.gaveta.contado), csvKz(res.gaveta.diferenca), csvKz(res.online.total), ''];
  return `﻿${[cab.join(';'), ...linhas, totais.join(';')].join('\r\n')}\r\n`;
}

/**
 * O que se pede à base para o resumo: as colunas e só as partes do resumo de cada fecho que a soma usa (sem os
 * artigos nem os documentos, que pesam).
 */
export const COLUNAS_DO_RESUMO = [
  'id, store_id, numero_z, posto, aberta_em, fechada_em, operador, fechado_por, total_vendido, numerario_esperado',
  'valor_contado, online_total, online_incluidas, reconstruido',
  'por_modo:resumo->por_modo, sessao:resumo->sessao, entradas:resumo->entradas, saidas:resumo->saidas',
  'documentos:resumo->documentos, vendas:resumo->analise->resumo, online_quantidade:resumo->online->quantidade',
].join(', ');

/** Volta a pôr as partes pedidas em `COLUNAS_DO_RESUMO` dentro de `resumo`, como `resumirFechos` as lê. */
export function linhaDoResumo(f) {
  const { por_modo: porModo, sessao, entradas, saidas, documentos, vendas, online_quantidade: quantidade, ...resto } = f;
  return {
    ...resto,
    resumo: { por_modo: porModo, sessao, entradas, saidas, documentos, analise: { resumo: vendas }, online: { quantidade } },
  };
}
