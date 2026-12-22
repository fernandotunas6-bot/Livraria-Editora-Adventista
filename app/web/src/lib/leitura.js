// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * O que cada pessoa lê: a estante (guardados, onde ia, acabados), as notas e os planos. Com sessão fica na conta
 * (migração 20261222120000_leitura_planos_e_conversas) e vê-se em todos os aparelhos; sem sessão, a estante e as notas ficam
 * neste navegador e passam para a conta na primeira vez que se entra.
 */
import { SUPABASE_URL, supabase } from '@/lib/supabaseClient';

const CHAVE = 'livraria:estante';
const CHAVE_NOTAS = 'livraria:notas-de-leitura';
const MAX_LOCAL = 60;

function lerLocal(chave) {
  try { const v = JSON.parse(localStorage.getItem(chave) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function gravarLocal(chave, lista) {
  try { localStorage.setItem(chave, JSON.stringify(lista.slice(0, chave === CHAVE ? MAX_LOCAL : 300))); } catch { /* sem espaço: não se guarda */ }
}
function falha(error, texto = 'Não foi possível guardar.') {
  if (!error) return;
  const e = new Error(/Já tem 20 planos|2000 notas|já não existe/.test(error.message || '') ? error.message : texto);
  e.code = error.code;
  throw e;
}

/** O livro resumido que fica na estante deste navegador (com sessão, vem da base de dados). */
const resumo = (l) => ({
  id: l.id, slug: l.slug, title: l.title, author: l.author || '', area: l.area || '', language: l.language || 'pt',
  cover: l.cover || '', kind: l.kind || 'livro', external_url: l.external_url || '', collection: l.collection || '',
});

/** A estante: `[{ livro, saved, page, total, finished_at, updated }]`, da leitura mais recente para a mais antiga. */
export async function carregarEstante(userId) {
  if (!userId) return lerLocal(CHAVE);
  const { data, error } = await supabase.from('library_shelf').select('download_id, saved, page, total, finished_at, updated')
    .order('updated', { ascending: false }).limit(200);
  falha(error, 'Não foi possível abrir a sua estante.');
  if (!data?.length) return [];
  // Os livros lêem-se pela lista pública: a tabela só a equipa a lê.
  const { data: livros, error: e2 } = await supabase.rpc('library_books', { p_ids: data.map((r) => r.download_id) });
  falha(e2, 'Não foi possível abrir a sua estante.');
  const porId = Object.fromEntries((livros || []).map((l) => [l.id, l]));
  return data.filter((r) => porId[r.download_id]).map((r) => ({ ...r, livro: porId[r.download_id] }));
}

/** Guarda o que mudou de um livro (`{ saved, page, total, finished_at }`). */
export async function guardarNaEstante(userId, livro, mudanca) {
  if (!livro?.id) return;
  const agora = new Date().toISOString();
  if (!userId) {
    const lista = lerLocal(CHAVE);
    const antes = lista.find((r) => r.livro?.id === livro.id) || { saved: false, page: 0, total: 0, finished_at: null };
    gravarLocal(CHAVE, [{ ...antes, ...mudanca, updated: agora, livro: resumo(livro) }, ...lista.filter((r) => r.livro?.id !== livro.id)]);
    return;
  }
  const { error } = await supabase.from('library_shelf')
    .upsert({ user_id: userId, download_id: livro.id, ...mudanca, updated: agora }, { onConflict: 'user_id,download_id' });
  falha(error);
}

export async function tirarDaEstante(userId, livro) {
  if (!userId) { gravarLocal(CHAVE, lerLocal(CHAVE).filter((r) => r.livro?.id !== livro.id)); return; }
  const { error } = await supabase.from('library_shelf').delete().eq('user_id', userId).eq('download_id', livro.id);
  falha(error);
}

/** O que se sabe de um livro na estante (onde ia, se está guardado), ou `null`. */
export async function lugarNoLivro(userId, livro) {
  if (!userId) return lerLocal(CHAVE).find((r) => r.livro?.id === livro.id) || null;
  const { data, error } = await supabase.from('library_shelf').select('saved, page, total, finished_at, updated').eq('download_id', livro.id).maybeSingle();
  if (error) return null;
  return data;
}

/** Ao entrar na conta: o que estava neste navegador passa para lá, sem recuar o que a conta já tinha. */
export async function levarParaAConta(userId) {
  const estante = lerLocal(CHAVE);
  const notas = lerLocal(CHAVE_NOTAS);
  if (!userId || (!estante.length && !notas.length)) return 0;
  try {
    if (estante.length) {
      const { data } = await supabase.from('library_shelf').select('download_id').in('download_id', estante.map((r) => r.livro.id));
      const tem = new Set((data || []).map((r) => r.download_id));
      const novos = estante.filter((r) => r.livro?.id && !tem.has(r.livro.id))
        .map((r) => ({ user_id: userId, download_id: r.livro.id, saved: !!r.saved, page: r.page || 0, total: r.total || 0, finished_at: r.finished_at || null }));
      if (novos.length) { const { error } = await supabase.from('library_shelf').insert(novos); if (error) return 0; }
      localStorage.removeItem(CHAVE);
    }
    if (notas.length) {
      const { error } = await supabase.from('library_notes').insert(notas.map(({ download_id, page, quote, note }) => ({ user_id: userId, download_id, page, quote, note })));
      if (!error) localStorage.removeItem(CHAVE_NOTAS);
    }
    return estante.length + notas.length;
  } catch {
    return 0;
  }
}

// ── Notas ────────────────────────────────────────────────────────────────────────

export async function carregarNotas(userId, downloadId) {
  if (!userId) return lerLocal(CHAVE_NOTAS).filter((n) => n.download_id === downloadId).sort((a, b) => a.page - b.page);
  const { data, error } = await supabase.from('library_notes').select('id, page, quote, note, created').eq('download_id', downloadId)
    .order('page', { ascending: true }).order('created', { ascending: true }).limit(500);
  falha(error, 'Não foi possível abrir as suas notas.');
  return data || [];
}
export async function guardarNota(userId, downloadId, { page = 0, quote = '', note = '' }) {
  const limpa = { download_id: downloadId, page, quote: String(quote).replace(/\s+/g, ' ').trim().slice(0, 1000), note: String(note).trim().slice(0, 2000) };
  if (!userId) {
    const nova = { ...limpa, id: `local-${Date.now()}-${Math.round(Math.random() * 1e6)}`, created: new Date().toISOString() };
    gravarLocal(CHAVE_NOTAS, [...lerLocal(CHAVE_NOTAS), nova]);
    return nova;
  }
  const { data, error } = await supabase.from('library_notes').insert({ ...limpa, user_id: userId }).select('id, page, quote, note, created').single();
  falha(error, 'Não foi possível guardar a nota.');
  return data;
}
export async function apagarNota(userId, id) {
  if (!userId) { gravarLocal(CHAVE_NOTAS, lerLocal(CHAVE_NOTAS).filter((n) => n.id !== id)); return; }
  const { error } = await supabase.from('library_notes').delete().eq('id', id);
  falha(error, 'Não foi possível apagar a nota.');
}

// ── Planos ───────────────────────────────────────────────────────────────────────

const CAMPOS_DO_PLANO = 'id, download_id, kind, title, unit, total, progress, weekdays, start_date, end_date, remind_at, status, created';

/** Os planos com os dias já lidos em `dias` e o livro (slug) em `livro`. */
export async function carregarPlanos() {
  const { data, error } = await supabase.from('reading_plans').select(`${CAMPOS_DO_PLANO}, reading_plan_days (day, amount)`)
    .order('created', { ascending: false }).limit(60);
  falha(error, 'Não foi possível abrir os seus planos.');
  const planos = (data || []).map(({ reading_plan_days: dias, ...p }) => ({ ...p, dias: dias || [] }));
  const ids = [...new Set(planos.map((p) => p.download_id).filter(Boolean))];
  if (!ids.length) return planos;
  const { data: livros } = await supabase.rpc('library_books', { p_ids: ids });
  const porId = Object.fromEntries((livros || []).map((l) => [l.id, l]));
  return planos.map((p) => ({ ...p, livro: porId[p.download_id] || null }));
}
export async function criarPlano(userId, plano) {
  const { data, error } = await supabase.from('reading_plans').insert({ ...plano, user_id: userId }).select(CAMPOS_DO_PLANO).single();
  falha(error, 'Não foi possível criar o plano.');
  return { ...data, dias: [] };
}
export async function mudarPlano(id, mudanca) {
  const { error } = await supabase.from('reading_plans').update(mudanca).eq('id', id);
  falha(error, 'Não foi possível mudar o plano.');
}
export async function apagarPlano(id) {
  const { error } = await supabase.from('reading_plans').delete().eq('id', id);
  falha(error, 'Não foi possível apagar o plano.');
}
/** «Já li»: a parte de hoje, ou até `pagina`. `desfazer` volta atrás no dia de hoje. */
export async function marcarLeitura(id, { pagina = null, desfazer = false } = {}) {
  const { data, error } = await supabase.rpc('reading_plan_done', { p_plan: id, p_page: pagina, p_undo: desfazer });
  falha(error, 'Não foi possível marcar a leitura.');
  return Array.isArray(data) ? data[0] : data;
}

/** O endereço do calendário desta conta: `{ https, webcal, google }`. */
export async function enderecoDoCalendario({ novo = false } = {}) {
  const { data, error } = await supabase.rpc('reading_calendar_token', { p_renew: novo });
  falha(error, 'Não foi possível preparar o calendário.');
  const https = `${SUPABASE_URL}/functions/v1/app/leitura/calendario?c=${data}`;
  const webcal = https.replace(/^https?:/, 'webcal:');
  return { https, webcal, google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}` };
}
