// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * A pontuação dos colportores (migração 20261219140000): a base de dados conta os pontos, as estrelas e o nível de cada
 * insígnia; aqui ficam os nomes, o progresso para a próxima estrela e para a próxima insígnia, e as insígnias novas
 * para festejar. As contas são puras, com testes.
 */
import { supabase } from '@/lib/supabaseClient';

const MIGRACAO = 'A pontuação ainda não está na base de dados (migração 20261219140000 por aplicar).';

/** A classificação de um mês ('mes') ou de um ano ('ano'), do período que contém `ref` (AAAA-MM-DD; hoje sem ele). */
export async function carregarClassificacao(periodo = 'mes', ref = null) {
  const { data, error } = await supabase.rpc('colportagem_classificacao', { p_periodo: periodo, p_ref: ref });
  if (error) throw new Error(/colportagem_classificacao|PGRST202|does not exist/i.test(error.message || '') ? MIGRACAO : error.message);
  return data;
}

/** Grava as regras da equipa (só os números que mudam as de omissão). */
export async function gravarRegras(regras) {
  const { error } = await supabase.from('colporteur_settings').update({ pontuacao: limparRegras(regras) }).eq('id', 1);
  if (error) throw new Error(error.message);
}

/** As regras: o nome de cada uma, para o painel. */
export const REGRAS = [
  { id: 'vendas_1000', rotulo: 'Por cada 1 000 Kz vendidos', grupo: 'Vendas e horas' },
  { id: 'hora', rotulo: 'Por hora de trabalho', grupo: 'Vendas e horas' },
  { id: 'visita', rotulo: 'Por visita', grupo: 'Trabalho missionário' },
  { id: 'estudo', rotulo: 'Por estudo bíblico', grupo: 'Trabalho missionário' },
  { id: 'interessado', rotulo: 'Por interessado', grupo: 'Trabalho missionário' },
  { id: 'baptismo', rotulo: 'Por baptismo', grupo: 'Trabalho missionário' },
  { id: 'relatorio_a_tempo', rotulo: 'Por relatório enviado a tempo', grupo: 'Disciplina' },
  { id: 'pagamento_2000', rotulo: 'Por cada 2 000 Kz entregues', grupo: 'Disciplina' },
  { id: 'entrega', rotulo: 'Por encomenda entregue', grupo: 'Disciplina' },
  { id: 'avaliacao_4', rotulo: 'Por avaliação de 4 estrelas', grupo: 'Avaliações dos clientes' },
  { id: 'avaliacao_5', rotulo: 'Por avaliação de 5 estrelas', grupo: 'Avaliações dos clientes' },
];
export const REGRAS_DE_OMISSAO = {
  vendas_1000: 1, hora: 4, visita: 1, estudo: 10, interessado: 5, baptismo: 50,
  relatorio_a_tempo: 20, pagamento_2000: 1, entrega: 15, avaliacao_4: 10, avaliacao_5: 15,
  estrelas: [100, 300, 600, 900, 1300],
};

/**
 * As regras que se gravam: números entre 0 e 10 000, e os 5 limiares das estrelas a subir. Lança um erro em português
 * quando não servem.
 */
export function limparRegras(regras) {
  const out = {};
  for (const { id, rotulo } of REGRAS) {
    const v = Number(regras?.[id]);
    if (!Number.isFinite(v) || v < 0 || v > 10000) throw new Error(`${rotulo}: um número de 0 a 10 000.`);
    out[id] = v;
  }
  const est = (regras?.estrelas || []).map(Number);
  if (est.length !== 5 || est.some((x) => !Number.isFinite(x) || x < 1)) throw new Error('As estrelas precisam de 5 limiares (pontos a partir de 1).');
  if (est.some((x, i) => i > 0 && x <= est[i - 1])) throw new Error('Cada estrela tem de pedir mais pontos do que a anterior.');
  out.estrelas = est;
  return out;
}

/** As categorias dos pontos (o detalhe), pela ordem em que se mostram. */
export const CATEGORIAS = [
  { id: 'vendas', rotulo: 'Vendas', explica: (d) => `${kz(d.valor)} vendidos` },
  { id: 'horas', rotulo: 'Horas', explica: (d) => `${num(d.valor)} h nos relatórios validados` },
  { id: 'trabalho', rotulo: 'Trabalho missionário', explica: (d) => [um(d.visitas, 'visita'), um(d.estudos, 'estudo'), um(d.interessados, 'interessado'), um(d.baptismos, 'baptismo')].join(' · ') },
  { id: 'disciplina', rotulo: 'Disciplina', explica: (d) => `${um(d.a_tempo, 'relatório')} a tempo · ${kz(d.pagamentos)} entregues · ${um(d.entregas, 'entrega')}` },
  { id: 'avaliacoes', rotulo: 'Avaliações dos clientes', explica: (d) => `${num(d.cinco)} de 5 estrelas · ${num(d.quatro)} de 4` },
];

function num(v) { return Number(v || 0).toLocaleString('pt-AO', { maximumFractionDigits: 1 }); }
/** «1 visita», «30 visitas». */
function um(v, nome) { return `${num(v)} ${nome}${Number(v) === 1 ? '' : 's'}`; }
function kz(v) { return `${Math.round(Number(v || 0)).toLocaleString('pt-AO')} Kz`; }

/** As estrelas (0 a 5) e quanto falta para a próxima: { estrelas, proxima, faltam } (proxima null nas 5). */
export function proximaEstrela(pontos, limiares = REGRAS_DE_OMISSAO.estrelas) {
  const p = Number(pontos) || 0;
  const lim = (limiares || []).map(Number);
  const estrelas = lim.filter((l) => l <= p).length;
  const proxima = lim[estrelas] ?? null;
  return { estrelas, proxima, faltam: proxima === null ? 0 : Math.max(0, Math.ceil(proxima - p)) };
}

/** A percentagem do caminho até à próxima estrela (100 nas 5). */
export function percentagemDaEstrela(pontos, limiares = REGRAS_DE_OMISSAO.estrelas) {
  const { estrelas, proxima } = proximaEstrela(pontos, limiares);
  if (proxima === null) return 100;
  const antes = estrelas === 0 ? 0 : Number(limiares[estrelas - 1]);
  return Math.max(0, Math.min(100, Math.round(((Number(pontos) - antes) / (proxima - antes)) * 100)));
}

/** As famílias das insígnias: o nome e como se diz cada meta. */
export const INSIGNIAS = {
  horas: { nome: 'Horas de trabalho', meta: (m) => `${num(m)} horas` },
  vendas: { nome: 'Vendas', meta: (m) => (m >= 1e6 ? `${num(m / 1e6)} ${m === 1e6 ? 'milhão' : 'milhões'} de Kz` : kz(m)) },
  estudos: { nome: 'Estudos bíblicos', meta: (m) => `${num(m)} estudos` },
  baptismos: { nome: 'Baptismos', meta: (m) => (m === 1 ? 'O primeiro baptismo' : `${num(m)} baptismos`) },
  pontual: { nome: 'Relatórios a tempo', meta: (m) => `${num(m)} relatórios a tempo` },
  entregas: { nome: 'Entregas', meta: (m) => `${num(m)} encomendas entregues` },
  anos: { nome: 'Anos de colportagem', meta: (m) => (m === 1 ? '1 ano de colportagem' : `${num(m)} anos de colportagem`) },
  avaliacao: { nome: 'Avaliação dos clientes', meta: (m) => (m === 1 ? 'Média de 4,5 em 5 avaliações' : 'Média de 4,8 em 20 avaliações') },
};
const UNIDADE = { horas: 'horas', estudos: 'estudos', baptismos: 'baptismos', pontual: 'relatórios a tempo', entregas: 'entregas', anos: 'anos' };
const UNIDADE_1 = { horas: 'hora', estudos: 'estudo', baptismos: 'baptismo', pontual: 'relatório a tempo', entregas: 'entrega', anos: 'ano' };
const NIVEIS = ['Bronze', 'Prata', 'Ouro', 'Diamante'];
export const nomeDoNivel = (n) => NIVEIS[Math.max(0, Math.min(NIVEIS.length, Number(n) || 0) - 1)] || '';

/** As insígnias ganhas ({família: nível}) em lista, da mais alta para a mais baixa: [{ familia, nivel, titulo, nome }]. */
export function insigniasGanhas(insignias, metas = {}) {
  return Object.entries(insignias || {})
    .filter(([f, n]) => INSIGNIAS[f] && Number(n) > 0)
    .map(([familia, n]) => {
      const nivel = Number(n);
      const meta = familia === 'avaliacao' ? nivel : Number(metas?.[familia]?.[nivel - 1]);
      return { familia, nivel, nome: INSIGNIAS[familia].nome, titulo: INSIGNIAS[familia].meta(meta), grau: nomeDoNivel(nivel) };
    })
    .sort((a, b) => b.nivel - a.nivel || a.nome.localeCompare(b.nome, 'pt'));
}

/**
 * O caminho de cada insígnia (para o próprio, que recebe os totais de sempre em `vida`): o valor, o nível, a próxima
 * meta e a percentagem até lá. Sem próxima meta: completa.
 */
export function progressoDasInsignias(vida, metas = {}, insignias = {}) {
  return Object.keys(INSIGNIAS).filter((f) => Array.isArray(metas?.[f])).map((familia) => {
    const lista = metas[familia].map(Number);
    const nivel = Number(insignias?.[familia]) || 0;
    if (familia === 'avaliacao') {
      const n = Number(vida?.avaliacoes) || 0;
      const proxima = nivel >= 2 ? null : nivel === 1 ? 20 : 5;
      return {
        familia, nome: INSIGNIAS[familia].nome, nivel, valor: n, proxima,
        texto: proxima === null ? 'Completa' : `${n} de ${proxima} avaliações (média ${nivel === 1 ? '4,8' : '4,5'})`,
        percentagem: proxima === null ? 100 : Math.min(100, Math.round((n / proxima) * 100)),
      };
    }
    const valor = Number(vida?.[familia]) || 0;
    const proxima = lista[nivel] ?? null;
    return {
      familia, nome: INSIGNIAS[familia].nome, nivel, valor, proxima,
      texto: proxima === null ? 'Completa' : (familia === 'vendas' ? `${kz(valor)} de ${kz(proxima)}` : `${num(valor)} de ${num(proxima)} ${(proxima === 1 ? UNIDADE_1 : UNIDADE)[familia]}`),
      percentagem: proxima === null ? 100 : Math.min(100, Math.round((valor / proxima) * 100)),
    };
  });
}

/**
 * As insígnias novas desde a última vez (guardadas no telemóvel por colportor): para festejar uma vez. A primeira vez
 * não festeja nada (só guarda o que já tinha).
 */
export function insigniasNovas(colporteurId, insignias, armazem = globalThis.localStorage) {
  const chave = `colportagem:insignias:${colporteurId}`;
  const atuais = Object.fromEntries(Object.entries(insignias || {}).map(([f, n]) => [f, Number(n) || 0]));
  let antes = null;
  try { antes = JSON.parse(armazem?.getItem(chave) || 'null'); } catch { antes = null; }
  try { armazem?.setItem(chave, JSON.stringify(atuais)); } catch { /* sem espaço */ }
  if (!antes) return [];
  return Object.entries(atuais).filter(([f, n]) => n > (Number(antes[f]) || 0)).map(([familia, nivel]) => ({ familia, nivel }));
}

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
/** «Dezembro de 2026» (mês) ou «2026» (ano), a partir do início do período. */
export function nomeDoPeriodo(inicio, periodo = 'mes') {
  if (!inicio) return '';
  const [a, m] = String(inicio).split('-').map(Number);
  return periodo === 'ano' ? String(a) : `${MESES[m - 1]} de ${a}`;
}

/** O dia de referência do período anterior (-1) ou seguinte (+1). */
export function periodoAo(inicio, periodo = 'mes', passo = -1) {
  const [a, m] = String(inicio).split('-').map(Number);
  if (periodo === 'ano') return `${a + passo}-01-01`;
  const d = new Date(Date.UTC(a, m - 1 + passo, 1));
  return d.toISOString().slice(0, 10);
}

/** «1.º», «2.º»… */
export const lugar = (n) => (n ? `${n}.º` : '—');
