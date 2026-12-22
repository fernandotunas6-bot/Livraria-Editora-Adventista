// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Materiais para descarregar. O público lê a função `downloads_list` (sem o caminho do
 * ficheiro); descarregar passa por `start_download`, que confirma o acesso, limita e conta, e por
 * um link temporário do bucket privado `downloads`. A equipa do catálogo escreve na tabela.
 * Migrações: 20261106200000_materiais_para_descarregar e 20261106230000_leituras_publicas_por_funcoes.
 */
import pb from '@/lib/dataClient';
import { supabase } from '@/lib/supabaseClient';
import { isMissingTable } from '@/lib/communityApi';
import { downloadFileName, newPdfPath } from '@/lib/downloads';

export { isMissingTable };

const ADMIN_FIELDS = 'id, title, description, kind, edition, cover, file_path, file_name, file_size, access, book_id, variant, published, sort_order, download_count, created, updated, slug, author, collection, source, external_url, area, language, year, pages, license, copied_at, likes_count, rating_sum, rating_count';
const LINK_SECONDS = 120;

function raise(error) {
  if (!error) return;
  const e = new Error(error.message || 'Erro nos materiais.');
  e.code = error.code;
  throw e;
}

/** Materiais publicados; com `bookId`, só os desse produto. */
export async function loadDownloads({ bookId = null } = {}) {
  const { data, error } = await supabase.rpc('downloads_list', { p_book_id: bookId || null });
  raise(error);
  return data || [];
}

/**
 * Confirma o acesso, conta (e, nos pagos, regista) e pede ao Storage um link temporário. Devolve o
 * URL; quem chama abre-o. `mode`: 'download' traz o nome do ficheiro e descarrega; 'open' mostra o
 * PDF no navegador. Aceita um material (`id`) ou uma linha da biblioteca (`download_id`).
 */
export async function getDownloadUrl(item, { mode = 'download' } = {}) {
  const id = item.download_id || item.id;
  const { data, error } = await supabase.rpc('start_download', { p_id: id, p_mode: mode === 'open' ? 'open' : 'download' });
  raise(error);
  // Um livro de outra casa que não está guardado na loja: o endereço oficial.
  if (!data.path && data.url) return data.url;
  const options = mode === 'open' ? undefined : { download: downloadFileName(item.title, data.file_name) };
  const { data: link, error: linkError } = await supabase.storage.from('downloads')
    .createSignedUrl(data.path, LINK_SECONDS, options);
  if (linkError) throw new Error('Não foi possível preparar o download. Tente outra vez.');
  return link.signedUrl;
}

// ── Equipa ───────────────────────────────────────────────────────────────

/** Os materiais que a loja carregou. Os milhares da Biblioteca lêem-se às páginas, por `searchLibrary`. */
export async function loadAllDownloads() {
  const { data, error } = await supabase.from('downloads').select(ADMIN_FIELDS).eq('external_url', '')
    .order('sort_order', { ascending: true }).order('created', { ascending: false }).limit(500);
  raise(error);
  return data || [];
}

/** O acervo da Biblioteca para a equipa, com os que esperam aprovação: `{ rows, total }`. */
export async function searchLibrary({ query = '', area = '', pending = false, from = 0, size = 30 } = {}) {
  let q = supabase.from('downloads').select(ADMIN_FIELDS, { count: 'exact' }).neq('external_url', '');
  if (pending) q = q.eq('published', false);
  if (area) q = q.eq('area', area);
  for (const w of query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).slice(0, 6)) {
    q = q.ilike('search_text', `%${w}%`);
  }
  const { data, error, count } = await q.order('published', { ascending: true }).order('sort_order', { ascending: true }).range(from, from + size - 1);
  raise(error);
  return { rows: data || [], total: count || 0 };
}
/** Quantos livros trazidos pelas fontes esperam aprovação. */
export async function countPending() {
  const { count, error } = await supabase.from('downloads').select('id', { count: 'exact', head: true }).neq('external_url', '').eq('published', false);
  raise(error);
  return count || 0;
}

export async function setPublished(ids, published) {
  const { error } = await supabase.from('downloads').update({ published }).in('id', ids);
  raise(error);
}
export async function loadLibrarySources() {
  const { data, error } = await supabase.from('library_sources').select('id, name, house, kind, enabled, auto_publish, last_run, last_ok, last_new, total_new, last_error').order('sort_order');
  raise(error);
  return data || [];
}
export async function setLibrarySource(id, change) {
  const { error } = await supabase.from('library_sources').update(change).eq('id', id);
  raise(error);
}

/** Lê já as fontes todas: `{ sources, added, copied }`. */
export const updateLibraryNow = () => pb.send('/admin/biblioteca/actualizar', { method: 'POST', body: {} });

/** A regra da descarga e o espaço das cópias (site_settings; só quem gere as configurações). */
export async function loadLibraryRules() {
  const [{ data, error }, copias] = await Promise.all([
    supabase.from('site_settings').select('id, library_download_rule, library_download_books, library_copy_mb').limit(1).maybeSingle(),
    supabase.from('downloads').select('file_size').not('copied_at', 'is', null).limit(5000),
  ]);
  raise(error);
  if (!data) throw new Error('As configurações da loja ainda não existem. Grave-as primeiro em Configurações.');
  const c = copias.data || [];
  return {
    id: data.id, rule: data.library_download_rule, books: data.library_download_books || [], copyMb: data.library_copy_mb,
    copies: c.length, usedMb: Math.round(c.reduce((t, x) => t + (Number(x.file_size) || 0), 0) / 1048576),
  };
}
export async function saveLibraryRules({ id, rule, books, copyMb }) {
  const { error } = await supabase.from('site_settings')
    .update({ library_download_rule: rule, library_download_books: books, library_copy_mb: Math.min(Math.max(Math.round(Number(copyMb) || 0), 0), 100000) }).eq('id', id);
  raise(error);
}

const EDITABLE = ['title', 'description', 'kind', 'edition', 'cover', 'file_path', 'file_name', 'file_size', 'access', 'book_id', 'variant', 'published', 'sort_order',
  'author', 'collection', 'source', 'external_url', 'area', 'language', 'year', 'pages'];
const pick = (row) => Object.fromEntries(EDITABLE.filter((k) => k in row).map((k) => [k, row[k]]));

export async function saveDownload(row) {
  const payload = pick(row);
  if (payload.book_id === '') payload.book_id = null;
  for (const k of ['year', 'pages']) if (k in payload) payload[k] = Number(payload[k]) || null;
  if ('variant' in payload && (payload.variant === '' || payload.variant === undefined)) payload.variant = null;
  const q = row.id
    ? supabase.from('downloads').update(payload).eq('id', row.id)
    : supabase.from('downloads').insert(payload);
  const { data, error } = await q.select(ADMIN_FIELDS).single();
  raise(error);
  return data;
}

/** Envia o PDF para o bucket privado e devolve o caminho, o nome e o tamanho para gravar. */
export async function uploadPdf(file) {
  const path = newPdfPath();
  const { error } = await supabase.storage.from('downloads').upload(path, file, {
    contentType: 'application/pdf',
    upsert: false,
  });
  if (error) {
    const denied = /row-level security|unauthorized|403/i.test(error.message || '');
    throw new Error(denied ? 'Sem permissão para enviar PDFs (precisa de gerir o catálogo).' : error.message || 'Falha ao enviar o PDF.');
  }
  return { file_path: path, file_name: String(file.name || 'material.pdf').slice(0, 200), file_size: file.size };
}

/** Apaga o ficheiro do bucket (ao substituir ou ao apagar o material). Falhar não bloqueia. */
export async function removePdf(path) {
  if (!path) return;
  await supabase.storage.from('downloads').remove([path]).catch(() => {});
}

export async function deleteDownload(row) {
  const { error } = await supabase.from('downloads').delete().eq('id', row.id);
  raise(error);
  await removePdf(row.file_path);
}
