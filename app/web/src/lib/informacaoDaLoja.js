// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * O que se diz ao cliente sobre entregas, pagamentos e devoluções, a partir da configuração e não de texto escrito à
 * mão: os prazos (Configurações → Envio), as cidades com loja (as lojas activas), os métodos de pagamento ligados e o
 * prazo das devoluções. As perguntas frequentes, a página Políticas de venda, a página de cada produto (as datas de
 * chegada), o checkout, os termos e o assistente dizem todos o mesmo.
 *
 * Antes, sete sítios prometiam «5 a 7 dias úteis em Luanda» e «expressa em 24 a 48 horas em Luanda» (a livraria não
 * tem loja em Luanda) e o «Multicaixa Express», que está desligado.
 *
 * Os prazos são números (dias úteis, mínimo e máximo): dão o texto («5 a 7 dias úteis», «24 a 48 horas») e as datas
 * da página de cada produto (lib/deliveryEstimate.js), que assim nunca discordam.
 *
 * supabase/functions/app/chatKnowledge.ts repete estas regras para o assistente (a Edge Function não importa o site):
 * o chatKnowledge.test.ts compara os dois.
 */

/** Os prazos que valem enquanto a loja não escreve os seus (os que o site sempre mostrou), em dias úteis. */
export const PRAZOS_POR_OMISSAO = Object.freeze({
  local: Object.freeze([5, 7]),
  outras: Object.freeze([7, 14]),
  expressa: Object.freeze([1, 2]),
  devolucaoDias: 30,
});

const texto = (v, max = 60) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** [min, max] de um valor guardado ([5, 7] ou { min, max }), ou o de omissão. Entre 0 e 90 dias, min ≤ max. */
function intervalo(v, omissao) {
  const par = Array.isArray(v) ? v : (v && typeof v === 'object' ? [v.min, v.max] : null);
  const a = Number.parseInt(par?.[0], 10);
  const b = Number.parseInt(par?.[1] ?? par?.[0], 10);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 1 || b > 90 || a > b) return [...omissao];
  return [a, b];
}

/** «5 a 7 dias úteis», «1 dia útil»; na expressa até 3 dias, em horas: «24 a 48 horas». */
export function textoDoPrazo([min, max], { horas = false } = {}) {
  if (horas && max <= 3) {
    const [h1, h2] = [min * 24, max * 24];
    if (h1 === h2) return `${h2} horas`;
    return h1 ? `${h1} a ${h2} horas` : `até ${h2} horas`;
  }
  if (min === max) return `${max} ${max === 1 ? 'dia útil' : 'dias úteis'}`;
  return min ? `${min} a ${max} dias úteis` : `até ${max} ${max === 1 ? 'dia útil' : 'dias úteis'}`;
}

/** «30 dias», «1 dia». */
export const textoDosDias = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;

/**
 * Os prazos da configuração (site_settings.shipping_days = { local: [5, 7], outras: [7, 14], expressa: [1, 2] } e
 * returns_days), com os de omissão no que faltar: { local: { dias, texto }, outras, expressa, devolucaoDias, devolucao }.
 */
export function prazosDeEntrega(settings = {}) {
  const g = settings?.shipping_days && typeof settings.shipping_days === 'object' ? settings.shipping_days : {};
  const local = intervalo(g.local, PRAZOS_POR_OMISSAO.local);
  const outras = intervalo(g.outras, PRAZOS_POR_OMISSAO.outras);
  const expressa = intervalo(g.expressa, PRAZOS_POR_OMISSAO.expressa);
  const dias = Number.parseInt(settings?.returns_days, 10);
  const devolucaoDias = Number.isFinite(dias) && dias >= 1 && dias <= 365 ? dias : PRAZOS_POR_OMISSAO.devolucaoDias;
  return {
    local: { dias: local, texto: textoDoPrazo(local) },
    outras: { dias: outras, texto: textoDoPrazo(outras) },
    expressa: { dias: expressa, texto: textoDoPrazo(expressa, { horas: true }) },
    devolucaoDias,
    devolucao: textoDosDias(devolucaoDias),
  };
}

/** «a», «a e b», «a, b e c». */
export function listaPt(itens) {
  const l = (itens || []).filter(Boolean);
  if (l.length <= 1) return l.join('');
  return `${l.slice(0, -1).join(', ')} e ${l.at(-1)}`;
}

/**
 * As cidades das lojas activas: o que vem depois do travessão no nome («Livraria Adventista — Huambo» → «Huambo»), ou
 * a província. Sem repetições, pela ordem das lojas.
 */
export function cidadesComLoja(lojas) {
  const nomes = [];
  for (const l of lojas || []) {
    if (!l || l.active === false) continue;
    const partes = String(l.name || '').split(/\s+[—–-]\s+/);
    const cidade = texto(partes.length > 1 ? partes.at(-1) : l.province, 40);
    if (cidade && !nomes.includes(cidade)) nomes.push(cidade);
  }
  return nomes;
}

/** «nas cidades com loja (Huambo, Catumbela e Lubango)», ou só «nas cidades com loja». */
export const nasCidadesComLoja = (cidades) => (cidades?.length ? `nas cidades com loja (${listaPt(cidades)})` : 'nas cidades com loja');

/** Os métodos de pagamento ligados, em texto: o de levantamento diz que é só na loja. */
export function metodosDePagamento(metodos) {
  return (metodos || [])
    .filter((m) => m && m.enabled !== false && texto(m.name, 80))
    .map((m) => {
      const so = Array.isArray(m.shipping_methods) ? m.shipping_methods : [];
      return so.length === 1 && so[0] === 'pickup' ? `${texto(m.name, 80)} (no levantamento na loja)` : texto(m.name, 80);
    });
}

/**
 * Os métodos ligados numa frase («na entrega, por transferência ou no balcão da loja»), para dizer como se paga sem
 * repetir os nomes do painel. Um método que não se reconhece fica com o nome dele. Sem métodos, ''.
 */
export function comoSePaga(metodos) {
  const frases = [];
  for (const m of metodos || []) {
    const nome = texto(m?.name, 80);
    if (!m || m.enabled === false || !nome) continue;
    const chave = `${m.code || ''} ${nome}`.toLowerCase();
    const frase = /entrega/.test(chave) ? 'na entrega'
      : /balc/.test(chave) ? 'no balcão da loja'
        : /express|mcx/.test(chave) ? 'por Multicaixa Express'
          : /transfer/.test(chave) || m.type === 'transfer' ? 'por transferência'
            : `por ${nome}`;
    if (!frases.includes(frase)) frases.push(frase);
  }
  return frases;
}

/** «a», «a ou b», «a, b ou c», para as formas de pagamento. */
export function listaOu(itens) {
  const l = (itens || []).filter(Boolean);
  if (l.length <= 1) return l.join('');
  return `${l.slice(0, -1).join(', ')} ou ${l.at(-1)}`;
}

/** Os métodos ligados com as instruções públicas, para as políticas de venda: [{ nome, instrucoes, soLevantamento }]. */
export function formasDePagamento(metodos) {
  return (metodos || [])
    .filter((m) => m && m.enabled !== false && texto(m.name, 80))
    .map((m) => {
      const so = Array.isArray(m.shipping_methods) ? m.shipping_methods : [];
      return { nome: texto(m.name, 80), instrucoes: texto(m.instructions, 400), soLevantamento: so.length === 1 && so[0] === 'pickup' };
    });
}

/** O contexto dos textos: { prazos, cidades, metodos, pagamentos, comoSePaga }. */
export function contextoDaLoja(settings = {}, lojas = [], metodos = []) {
  return {
    prazos: prazosDeEntrega(settings),
    cidades: cidadesComLoja(lojas),
    metodos: metodosDePagamento(metodos),
    pagamentos: formasDePagamento(metodos),
    comoSePaga: comoSePaga(metodos),
  };
}

/**
 * Preenche um texto com {prazo_local}, {prazo_outras}, {prazo_expressa}, {devolucao_dias} («30 dias»),
 * {cidades_com_loja} («nas cidades com loja (Huambo, Catumbela e Lubango)») e {metodos_pagamento}. Os outros marcadores
 * ficam.
 */
export function preencherTexto(t, ctx) {
  const { prazos = prazosDeEntrega({}), cidades = [], metodos = [] } = ctx || {};
  return String(t ?? '')
    .replaceAll('{prazo_local}', prazos.local.texto)
    .replaceAll('{prazo_outras}', prazos.outras.texto)
    .replaceAll('{prazo_expressa}', prazos.expressa.texto)
    .replaceAll('{devolucao_dias}', prazos.devolucao)
    .replaceAll('{cidades_com_loja}', nasCidadesComLoja(cidades))
    .replaceAll('{metodos_pagamento}', metodos.length ? listaPt(metodos) : 'os que aparecem no checkout');
}

// ---------------------------------------------------------------------------------------------------------------------
// O formulário das Configurações → Envio
// ---------------------------------------------------------------------------------------------------------------------

export const TIPOS_DE_PRAZO = [
  { chave: 'local', rotulo: 'Entrega nas cidades com loja' },
  { chave: 'outras', rotulo: 'Entrega nas outras províncias' },
  { chave: 'expressa', rotulo: 'Entrega expressa (nas cidades com loja)' },
];

/** O que está guardado, para o formulário: { local: { min: '5', max: '7' }, … }; vazio onde não há nada. */
export function prazosParaOFormulario(guardado) {
  const g = guardado && typeof guardado === 'object' && !Array.isArray(guardado) ? guardado : {};
  return Object.fromEntries(TIPOS_DE_PRAZO.map(({ chave }) => {
    const v = Array.isArray(g[chave]) ? g[chave] : [];
    return [chave, { min: v[0] ?? '', max: v[1] ?? '' }];
  }));
}

/**
 * O formulário para gravar: { local: [1, 3], … } só com os prazos preenchidos (null se nenhum), ou { erro } com a frase
 * a mostrar. As mesmas regras da base (private.prazos_de_entrega_validos).
 */
export function prazosParaGravar(form) {
  const out = {};
  for (const { chave, rotulo } of TIPOS_DE_PRAZO) {
    const f = form?.[chave] || {};
    const vazio = (x) => x === '' || x === null || x === undefined;
    if (vazio(f.min) && vazio(f.max)) continue;
    const min = vazio(f.min) ? 0 : Number(f.min);
    const max = vazio(f.max) ? min : Number(f.max);
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < 1 || max > 90 || min > max) {
      return { erro: `${rotulo}: escreva dias inteiros, o mínimo não maior do que o máximo, e no máximo 90.` };
    }
    out[chave] = [min, max];
  }
  return { valor: Object.keys(out).length ? out : null };
}
