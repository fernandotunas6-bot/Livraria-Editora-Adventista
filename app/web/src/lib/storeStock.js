// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Disponibilidade por loja: cada loja marca nos produtos «temos» ou «não temos» (tabela
 * public.store_stock, migração 20261114180000_lojas_donas_dos_dados).
 *
 * Sem marca é «por marcar»: não se sabe, e o site nunca o mostra como «não temos». Por isso, no
 * levantamento, uma loja só deixa de se poder escolher quando disse «não temos» a algum livro do
 * carrinho; uma loja que ainda não marcou nada continua a poder escolher-se, como antes.
 *
 * As quantidades de cada loja (migração 20261128160000, public.disponibilidade_por_loja) vêm do
 * KanGest dela, quando o tem a sincronizar; até 20 (acima disso, «mais de 20»). Uma quantidade
 * conhecida vale por cima da marca: uma loja com 3 não serve um levantamento de 5, e o servidor
 * recusa-o com a loja que tem tudo (docs/STOCK-POR-LOJA.md).
 *
 * Uma loja sem o KanGest escreve à mão quantos pode vender (migração 20261128180000,
 * public.store_stock_contar): o número conta como o do KanGest durante o prazo das regras da loja,
 * e o site desconta-lhe o que vende dessa loja depois da contagem.
 */
import { supabase } from '@/lib/supabaseClient';
import { productOnlyDigital } from '@/lib/digitalEditions';

export const ESTADOS = {
  temos: { label: 'Temos', tone: 'green' },
  'nao-temos': { label: 'Não temos', tone: 'red' },
  'por-marcar': { label: 'Por marcar', tone: 'muted' },
};

const semAcentos = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** O estado de um produto numa loja, a partir das marcas dela (Map: produto → true/false). */
export function estadoDe(marcas, bookId) {
  const v = marcas?.get(bookId);
  if (v === true) return 'temos';
  if (v === false) return 'nao-temos';
  return 'por-marcar';
}

/** Os produtos que se marcam: os que têm alguma coisa física (um só digital não tem stock). */
export const produtoComStock = (p) => !!p && !productOnlyDigital(p);

/** Quantos há em cada estado (para o topo do ecrã e os filtros). */
export function contagens(produtos, marcas) {
  const c = { temos: 0, 'nao-temos': 0, 'por-marcar': 0, total: 0 };
  for (const p of produtos) {
    c[estadoDe(marcas, p.id)] += 1;
    c.total += 1;
  }
  return c;
}

/**
 * A lista do painel, filtrada: `procura` no título, no autor e no código (sem acentos nem
 * maiúsculas; várias palavras têm de estar todas), `estado` ('todos' ou um de ESTADOS) e `tipo`
 * (o tipo de produto, ou vazio para todos).
 */
export function filtrarProdutos(produtos, marcas, { procura = '', estado = 'todos', tipo = '' } = {}) {
  const palavras = semAcentos(procura).split(/\s+/).filter(Boolean);
  return produtos.filter((p) => {
    if (estado !== 'todos' && estadoDe(marcas, p.id) !== estado) return false;
    if (tipo && (p.product_type || 'livro') !== tipo) return false;
    if (!palavras.length) return true;
    const texto = semAcentos(`${p.title || ''} ${p.author || ''} ${p.book_code || ''} ${p.sku || ''}`);
    return palavras.every((w) => texto.includes(w));
  });
}

/** As lojas (da lista dada, pela ordem dela) que marcaram «temos» neste produto. */
export function lojasComProduto(marcasDoProduto, lojas) {
  const tem = new Set((marcasDoProduto || []).filter((m) => m.available === true).map((m) => m.store_id));
  return (lojas || []).filter((l) => tem.has(l.id));
}

/**
 * O que cada loja diz dos livros impressos do carrinho, para o levantamento.
 * `itens`: [{ bookId, title }] (só os que se levantam; sem repetidos). Devolve um Map
 * loja → { faltam: [títulos com «não temos»], temTudo: todos com «temos», podeEscolher }.
 */
export function levantamentoPorLoja(lojas, marcas, itens, quantidades = []) {
  const porLoja = new Map();
  for (const m of marcas || []) {
    if (!porLoja.has(m.store_id)) porLoja.set(m.store_id, new Map());
    porLoja.get(m.store_id).set(m.book_id, m.available);
  }
  // as quantidades conhecidas (null é «a loja não sabe», e fica a marca)
  const quantos = new Map();
  for (const d of quantidades || []) {
    if (d?.quantidade === null || d?.quantidade === undefined) continue;
    if (!quantos.has(d.store_id)) quantos.set(d.store_id, new Map());
    quantos.get(d.store_id).set(d.book_id, { tem: Number(d.quantidade), maisDe20: !!d.mais_de_20 });
  }
  const resultado = new Map();
  for (const loja of lojas || []) {
    const daLoja = porLoja.get(loja.id) || new Map();
    const qDaLoja = quantos.get(loja.id) || new Map();
    const faltam = [];
    const curtos = [];
    let temTudo = itens.length > 0;
    for (const i of itens) {
      const pedido = Number(i.quantity) || 1;
      const q = qDaLoja.get(i.bookId);
      if (q) {
        if (q.tem <= 0) faltam.push(i.title);
        else if (!q.maisDe20 && q.tem < pedido) curtos.push({ title: i.title, tem: q.tem, pedido });
        if (q.tem <= 0 || (!q.maisDe20 && q.tem < pedido)) temTudo = false;
      } else {
        if (daLoja.get(i.bookId) === false) faltam.push(i.title);
        if (daLoja.get(i.bookId) !== true) temTudo = false;
      }
    }
    resultado.set(loja.id, { faltam, curtos, temTudo, podeEscolher: faltam.length === 0 && curtos.length === 0 });
  }
  // A transferência entre lojas (migração 20261128170000, decisão do dono de 28/11): o que falta numa loja vem das
  // outras, se elas o tiverem (pelas quantidades conhecidas). A loja volta a poder escolher-se, com o aviso.
  for (const loja of lojas || []) {
    const r = resultado.get(loja.id);
    if (r.podeEscolher) continue;
    const vem = [];
    let chega = true;
    for (const i of itens) {
      const pedido = Number(i.quantity) || 1;
      const curto = r.curtos.find((c) => c.title === i.title);
      const falta = curto ? curto.pedido - curto.tem : r.faltam.includes(i.title) ? pedido : 0;
      if (!falta) continue;
      let outras = 0;
      for (const [lojaId, q] of quantos) {
        if (lojaId === loja.id) continue;
        const d = q.get(i.bookId);
        if (d && d.tem > 0) outras += d.tem;
      }
      if (outras >= falta) vem.push({ title: i.title, quantidade: falta });
      else chega = false;
    }
    if (chega && vem.length) resultado.set(loja.id, { ...r, podeEscolher: true, porTransferencia: vem });
  }
  return resultado;
}

/**
 * A quantidade de cada produto em cada loja activa, da base (até 20, com `mais_de_20` acima disso;
 * `quantidade` null quando a loja não a sabe). Antes da migração, ou sem rede, devolve [] e fica a
 * marca «temos / não temos».
 */
export async function quantidadesDosProdutos(bookIds) {
  const ids = [...new Set((bookIds || []).filter(Boolean).map(String))];
  if (!ids.length) return [];
  try {
    const { data, error } = await supabase.rpc('disponibilidade_por_loja', { p_book_ids: ids });
    return error ? [] : data || [];
  } catch {
    return [];
  }
}

/** Os produtos com tamanhos ou edições não levam quantidade à mão (o servidor recusa-a). */
export const temVariantes = (p) => Array.isArray(p?.versions) && p.versions.length > 0;

/**
 * Lê a quantidade escrita à mão: '' apaga a contagem (null); um inteiro de 0 a 100 000 grava-a;
 * qualquer outra coisa é undefined (não se grava).
 */
export function lerQuantidade(texto) {
  const t = String(texto ?? '').trim().replace(/\s+/g, '');
  if (!t) return null;
  if (!/^\d{1,6}$/.test(t)) return undefined;
  const n = Number(t);
  return n <= 100000 ? n : undefined;
}

const DIA = 24 * 60 * 60 * 1000;

/** «hoje», «ontem», «há 3 dias». */
export function haQuantosDias(quando, agora = Date.now()) {
  const t = new Date(quando).getTime();
  if (!Number.isFinite(t)) return '';
  const dias = Math.floor((agora - t) / DIA);
  if (dias <= 0) return 'hoje';
  if (dias === 1) return 'ontem';
  return `há ${dias} dias`;
}

/**
 * O que o painel diz do stock de um produto numa loja (uma linha de public.store_stock_da_loja):
 * de onde vem o número, quando se contou e quantos ficam à venda no site.
 */
export function textoDaContagem(linha, agora = Date.now()) {
  if (!linha) return '';
  if (linha.origem === 'kangest') return `Do KanGest: ${linha.aVenda} à venda no site`;
  if (linha.contado === null || linha.contado === undefined) return '';
  const quando = haQuantosDias(linha.contadoEm, agora);
  const contados = `Contado${linha.contado === 1 ? '' : 's'} ${linha.contado} ${quando}`;
  if (!linha.valida) return `${contados}: já não conta (passou o prazo). Conte de novo.`;
  if (linha.aVenda === linha.contado) return contados;
  return `${contados} · ${linha.aVenda} à venda no site`;
}

/** «3», «mais de 20» ou '' (sem quantidade conhecida), para mostrar ao lado do nome da loja. */
export function textoDaQuantidade(d) {
  if (!d || d.quantidade === null || d.quantidade === undefined) return '';
  if (d.mais_de_20) return 'mais de 20';
  return String(d.quantidade);
}

/** Os produtos de um carrinho que se levantam numa loja: sem as edições digitais e sem repetidos. */
export function itensParaLevantar(cartItems, { isDigital = () => false, titleOf = (i) => i?.product?.title || '' } = {}) {
  const vistos = new Map();
  for (const item of cartItems || []) {
    const bookId = item?.product?.id;
    if (!bookId || isDigital(item)) continue;
    const quantos = Number(item?.quantity) || 1;
    // o mesmo livro em várias linhas (tamanhos, edições) soma-se: é o que a loja tem de ter
    if (vistos.has(bookId)) vistos.get(bookId).quantity += quantos;
    else vistos.set(bookId, { bookId: String(bookId), title: titleOf(item), quantity: quantos });
  }
  return [...vistos.values()];
}

// --- Base de dados ------------------------------------------------------------------------------

function mensagem(error) {
  if (!error) return 'Não foi possível guardar.';
  if (error.code === '42501') return 'Sem permissão para marcar o stock desta loja.';
  if (error.code === '42P01' || error.code === 'PGRST205' || error.code === 'PGRST202') {
    return 'A disponibilidade por loja ainda não está na base de dados (migração por aplicar).';
  }
  return error.message || 'Não foi possível guardar.';
}

/** As lojas que esta pessoa pode marcar: todas, a quem gere o catálogo; a sua, a quem tem «Stock da loja». */
export async function lojasQuePossoMarcar() {
  const { data, error } = await supabase.rpc('store_stock_my_stores');
  if (error) throw new Error(mensagem(error));
  return data || [];
}

/** As marcas de uma loja: Map produto → true («temos») ou false («não temos»). */
export async function marcasDaLoja(storeId) {
  const { data, error } = await supabase.from('store_stock').select('book_id, available').eq('store_id', storeId);
  if (error) throw new Error(mensagem(error));
  return new Map((data || []).map((r) => [r.book_id, r.available]));
}

/** Marca vários produtos numa loja: true = temos, false = não temos, null = por marcar. Devolve quantos mudaram. */
export async function marcar(storeId, bookIds, available) {
  const { data, error } = await supabase.rpc('store_stock_set', { p_store_id: storeId, p_book_ids: bookIds, p_available: available });
  if (error) throw new Error(mensagem(error));
  return Number(data) || 0;
}

/**
 * O stock de cada produto de uma loja, como o painel o mostra: Map produto → { aVenda, origem,
 * contado, contadoEm, valida }. Sem a migração aplicada, devolve um Map vazio e o ecrã fica só
 * com «temos» e «não temos».
 */
export async function quantidadesDaLoja(storeId) {
  const { data, error } = await supabase.rpc('store_stock_da_loja', { p_store_id: storeId });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') return new Map();
    throw new Error(mensagem(error));
  }
  return new Map((data || []).map((r) => [r.produto, {
    aVenda: r.a_venda, origem: r.origem, contado: r.contado, contadoEm: r.contado_em, valida: !!r.contagem_valida,
  }]));
}

/** Grava contagens numa loja: { produto: quantidade } (null apaga a contagem). Devolve quantos mudaram. */
export async function contar(storeId, contagens) {
  const { data, error } = await supabase.rpc('store_stock_contar', { p_store_id: storeId, p_contagens: contagens });
  if (error) throw new Error(mensagem(error));
  return Number(data) || 0;
}

/**
 * As marcas de alguns produtos, em todas as lojas à vista (para a página do produto e o
 * levantamento). Nunca falha: sem a tabela ou sem rede, devolve uma lista vazia e o site mostra o
 * que mostrava antes.
 */
export async function marcasDosProdutos(bookIds) {
  const ids = [...new Set((bookIds || []).filter(Boolean).map(String))];
  if (!ids.length) return [];
  try {
    const { data, error } = await supabase.from('store_stock').select('store_id, book_id, available').in('book_id', ids);
    return error ? [] : data || [];
  } catch {
    return [];
  }
}

const livrosPorLoja = new Map();

/**
 * Os ids dos livros que uma loja marcou como «temos» (a página das lojas), guardados durante a visita. Nunca falha: sem
 * rede, ou sem marcas, devolve uma lista vazia.
 */
export async function livrosDaLoja(storeId) {
  if (!storeId) return [];
  if (livrosPorLoja.has(storeId)) return livrosPorLoja.get(storeId);
  try {
    const { data, error } = await supabase.from('store_stock').select('book_id').eq('store_id', storeId).eq('available', true);
    if (error) return [];
    const ids = (data || []).map((m) => String(m.book_id));
    livrosPorLoja.set(storeId, ids);
    return ids;
  } catch {
    return [];
  }
}

/** Para os testes. */
export const esquecerLivrosDasLojas = () => livrosPorLoja.clear();
