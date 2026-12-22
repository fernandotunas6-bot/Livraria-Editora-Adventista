// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Campanhas, grupos e conversas da colportagem (migração colportagem_campanhas_grupos_conversas): as chamadas à base de
 * dados e as contas que os ecrãs mostram (o estado de uma campanha, o progresso de um grupo, as mensagens por dia).
 */
import { supabase } from '@/lib/supabaseClient';
import { colporteurError } from '@/lib/colporteurApi';
import { nomeDaFotografia, reduzirImagemComMedidas } from '@/lib/fotografia';

async function rpc(fn, args) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(colporteurError(error));
  return data;
}

export const carregarCampanhas = () => rpc('colportagem_campanhas_lista');
export const gravarCampanha = (c) => rpc('colportagem_campanha_gravar', { p: c });
export const gravarGrupo = (g) => rpc('colportagem_grupo_gravar', { p: g });
export const membroDoGrupo = (grupoId, colporteurId, juntar = true) =>
  rpc('colportagem_grupo_membro', { p_grupo: grupoId, p_colporteur: colporteurId, p_juntar: !!juntar });
/** A imagem de um grupo nas conversas ('' retira-a): o líder, a missão ou a livraria. */
export const mudarFotoDoGrupo = (grupoId, caminho) => rpc('colportagem_grupo_foto', { p_grupo: grupoId, p_caminho: caminho || '' });
export const carregarColegas = () => rpc('colportagem_colegas');
export const carregarConversas = () => rpc('colportagem_conversas_minhas');
export const lerMensagens = (conversaId, antes = null) => rpc('colportagem_mensagens_ler', { p_conversa: conversaId, p_antes: antes, p_limite: 60 });
/**
 * Envia uma mensagem; `respondeA` (o id da mensagem citada) e `anexo` ({ caminho, largura, altura } da fotografia já
 * carregada) só vão quando existem.
 */
export const enviarMensagem = (conversaId, corpo, { respondeA = null, anexo = null } = {}) => rpc('colportagem_enviar', {
  p_conversa: conversaId,
  p_corpo: corpo || '',
  ...(respondeA ? { p_responde_a: respondeA } : {}),
  ...(anexo ? { p_anexo: anexo } : {}),
});
/** Procura o texto nas minhas conversas (ou só numa): as últimas 40 mensagens que o têm. */
export const procurarMensagens = (texto, conversaId = null) => rpc('colportagem_procurar', { p_texto: texto, p_conversa: conversaId });

/**
 * Carrega uma fotografia para a conversa: reduzida no telemóvel (lado maior 1600 px, ~200 a 400 KB) e enviada para o
 * balde privado, na pasta da conversa e da conta. Devolve { caminho, largura, altura, blob }.
 */
export async function carregarFotografiaDaConversa(conversaId, contaId, ficheiro) {
  const { blob, largura, altura } = await reduzirImagemComMedidas(ficheiro, { maxLado: 1600, qualidade: 0.82 });
  const caminho = `conversas/${conversaId}/${contaId}/${nomeDaFotografia()}`;
  const { error } = await supabase.storage.from('colportagem').upload(caminho, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) {
    throw new Error(/row-level security|not authorized|unauthorized|403/i.test(error.message || '')
      ? 'Sem permissão para enviar fotografias nesta conversa.'
      : 'Não foi possível enviar a fotografia. Verifique a ligação e tente outra vez.');
  }
  return { caminho, largura, altura, blob };
}

/** O endereço temporário (1 hora) de uma fotografia de uma conversa. */
export async function assinarFotografia(caminho) {
  const { data, error } = await supabase.storage.from('colportagem').createSignedUrl(caminho, 3600);
  return error ? null : data?.signedUrl || null;
}

/** As mensagens rápidas: as do colportor e as da equipa. */
export const MENSAGENS_RAPIDAS = {
  colportor: [
    'Preciso de mais livros.',
    'Já depositei o dinheiro. Envio o talão.',
    'Enviei o relatório da semana.',
    'Estou no terreno, respondo mais tarde.',
    'Pode ligar-me, por favor?',
    'Obrigado!',
  ],
  equipa: [
    'Recebido, obrigado.',
    'O seu relatório foi validado.',
    'Envie a fotografia do talão, por favor.',
    'Passe na loja para levantar os livros.',
    'Ligamos-lhe hoje.',
    'Bom trabalho, continue assim!',
  ],
};

/** O id da primeira mensagem nova (a linha «Mensagens novas» fica antes dela), ou null. */
export const primeiraNova = (mensagens) => (mensagens || []).find((m) => m.nova && !m.minha)?.id ?? null;

/**
 * O estado de uma mensagem minha: 'vista' (✓✓) quando alguém do outro lado a leu, senão 'enviada' (✓). Nas dos outros,
 * ''. Num grupo, o texto diz por quantos foi vista.
 */
export function estadoDaMensagem(m, tipo = 'directa') {
  if (!m?.minha) return { estado: '', texto: '' };
  const n = Number(m.vistas) || 0;
  if (n === 0) return { estado: 'enviada', texto: 'Enviada' };
  if (tipo === 'grupo') return { estado: 'vista', texto: n === 1 ? 'Vista por 1 pessoa' : `Vista por ${n} pessoas` };
  return { estado: 'vista', texto: 'Vista' };
}

/** O texto curto de uma mensagem citada ou da última da lista: «Fotografia» quando só tem a fotografia. */
export const resumoDaMensagem = (m) => (String(m?.corpo || '').trim() || (m?.anexo ? 'Fotografia' : ''));
export const conversaComEquipa = (colporteurId = null) => rpc('colportagem_conversa_equipa', { p_colporteur: colporteurId });
export const conversaDirecta = (outroId) => rpc('colportagem_conversa_directa', { p_outro: outroId });

/** «a decorrer», «por começar» ou «terminada» (em hora de Angola). */
export function estadoDaCampanha(c, hoje = new Date(Date.now() + 3600000).toISOString().slice(0, 10)) {
  if (!c) return '';
  if (c.activa === false) return 'terminada';
  if (hoje < String(c.inicio)) return 'por começar';
  if (hoje > String(c.fim)) return 'terminada';
  return 'a decorrer';
}

/** Os dias que faltam até ao fim da campanha (0 no último dia; null se já acabou). */
export function diasParaAcabar(c, hoje = new Date(Date.now() + 3600000).toISOString().slice(0, 10)) {
  if (!c?.fim) return null;
  const d = Math.round((Date.parse(`${c.fim}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / 86400000);
  return d < 0 ? null : d;
}

/**
 * O que o grupo fez: as horas (as dos relatórios validados, ou as contadas na aplicação se forem mais), as visitas, os
 * estudos e as vendas, e a percentagem da meta de horas da campanha (dividida pelos grupos da campanha).
 */
export function progressoDoGrupo(grupo, campanha = null, gruposDaCampanha = 1) {
  const membros = grupo?.membros || [];
  const horasDe = (m) => Math.max(Number(m.horas_relatorio) || 0, (Number(m.minutos) || 0) / 60);
  // Os totais vêm da base (20261203020000): aos colegas não chegam as vendas, as visitas nem os estudos de cada um, e
  // somá-los aqui dava zero. Sem `totais` (antes da migração), soma-se o que veio.
  const tot = grupo?.totais;
  const t = tot ? {
    horas: Number(tot.horas) || 0,
    visitas: Number(tot.visitas) || 0,
    estudos: Number(tot.estudos) || 0,
    vendas: Number(tot.vendas) || 0,
    membros: Number(tot.membros) || membros.length,
  } : {
    horas: Math.round(membros.reduce((s, m) => s + horasDe(m), 0) * 10) / 10,
    visitas: membros.reduce((s, m) => s + Math.max(Number(m.visitas) || 0, Number(m.visitas_contadas) || 0), 0),
    estudos: membros.reduce((s, m) => s + (Number(m.estudos) || 0), 0),
    vendas: membros.reduce((s, m) => s + (Number(m.vendas) || 0), 0),
    membros: membros.length,
  };
  const meta = campanha?.meta_horas ? Number(campanha.meta_horas) / Math.max(1, gruposDaCampanha) : null;
  t.metaHoras = meta ? Math.round(meta) : null;
  t.percentagem = meta ? Math.min(100, Math.round((t.horas / meta) * 100)) : null;
  return t;
}

/** Os membros do grupo pelas horas, do que fez mais para o que fez menos (o líder à frente nos empates). */
export function ranking(grupo) {
  const horasDe = (m) => Math.max(Number(m.horas_relatorio) || 0, (Number(m.minutos) || 0) / 60);
  return [...(grupo?.membros || [])].sort((a, b) => horasDe(b) - horasDe(a) || Number(b.lider) - Number(a.lider) || String(a.full_name).localeCompare(String(b.full_name)));
}

/** As mensagens agrupadas por dia de Angola: [{ dia: 'Hoje' | 'Ontem' | '02/12/2026', mensagens }]. */
export function mensagensPorDia(mensagens, agora = Date.now()) {
  const diaDe = (t) => new Date(Date.parse(t) + 3600000).toISOString().slice(0, 10);
  const hoje = diaDe(new Date(agora).toISOString());
  const ontem = diaDe(new Date(agora - 86400000).toISOString());
  const grupos = [];
  for (const m of mensagens || []) {
    const d = diaDe(m.created);
    const rotulo = d === hoje ? 'Hoje' : d === ontem ? 'Ontem' : `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
    if (!grupos.length || grupos.at(-1).chave !== d) grupos.push({ chave: d, dia: rotulo, mensagens: [] });
    grupos.at(-1).mensagens.push(m);
  }
  return grupos;
}

/** A hora de uma mensagem em Angola: «14:05». */
export const horaDaMensagem = (t) => new Date(Date.parse(t) + 3600000).toISOString().slice(11, 16);

/** Quando foi a última mensagem, na lista: a hora se foi hoje, «Ontem», ou o dia («02/12», com o ano se for de outro). */
export function quandoFoi(t, agora = Date.now()) {
  if (!t) return '';
  const [{ dia }] = mensagensPorDia([{ created: t }], agora);
  if (dia === 'Hoje') return horaDaMensagem(t);
  return dia === 'Ontem' ? dia : dia.slice(6) === new Date(agora + 3600000).toISOString().slice(0, 4) ? dia.slice(0, 5) : dia;
}

export const totalNaoLidas = (conversas) => (conversas || []).reduce((s, c) => s + (Number(c.nao_lidas) || 0), 0);

export const TIPOS_DE_CONVERSA = {
  grupo: 'Grupo', equipa: 'Equipa', directa: 'Colega',
  // as da comunidade e as da livraria (lib/fontesDasConversas.js)
  sala: 'Aberta', leitor: 'Privada', livraria: 'Atendimento',
};
