// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Campanhas, grupos e conversas da colportagem (migração colportagem_campanhas_grupos_conversas): as chamadas à base de
 * dados e as contas que os ecrãs mostram (o estado de uma campanha, o progresso de um grupo, as mensagens por dia).
 */
import { supabase } from '@/lib/supabaseClient';
import { colporteurError } from '@/lib/colporteurApi';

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
export const carregarColegas = () => rpc('colportagem_colegas');
export const carregarConversas = () => rpc('colportagem_conversas_minhas');
export const lerMensagens = (conversaId, antes = null) => rpc('colportagem_mensagens_ler', { p_conversa: conversaId, p_antes: antes, p_limite: 60 });
export const enviarMensagem = (conversaId, corpo) => rpc('colportagem_enviar', { p_conversa: conversaId, p_corpo: corpo });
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

export const totalNaoLidas = (conversas) => (conversas || []).reduce((s, c) => s + (Number(c.nao_lidas) || 0), 0);

export const TIPOS_DE_CONVERSA = { grupo: 'Grupo', equipa: 'Equipa', directa: 'Colega' };
