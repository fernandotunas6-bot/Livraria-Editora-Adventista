// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * A Biblioteca (antes «Materiais»): livros em PDF por áreas, para ler no site e descarregar.
 *
 * O catálogo está na tabela `downloads` (migrações 20261222110000 a 20261222114000) e lê-se às páginas por
 * `library_list`. Quase todos os livros são de outras casas — o Ellen G. White Estate, o Centro White, as universidades
 * adventistas, a Adventist Pioneer Library, o Internet Archive — e o ficheiro fica lá: aqui só se guarda o endereço.
 */
import { APP_API_URL, supabase } from '@/lib/supabaseClient';

export const POR_PAGINA = 24;

/** As áreas, pela ordem em que aparecem. As mesmas chaves da restrição `downloads_area`. `cor`: a capa desenhada. */
export const AREAS = [
  { id: 'ellen-white', nome: 'Ellen G. White', frase: 'Caminho a Cristo, O Grande Conflito e toda a sua obra', cor: 'petroleo' },
  { id: 'biblia', nome: 'Estudo da Bíblia', frase: 'Comentários, introduções e exegese', cor: 'indigo' },
  { id: 'doutrina', nome: 'Doutrina e teologia', frase: 'O que a Bíblia ensina, tema a tema', cor: 'ameixa' },
  { id: 'salvacao', nome: 'Salvação e vida de Cristo', frase: 'A cruz, a graça, o santuário', cor: 'carmim' },
  { id: 'profecia', nome: 'Profecia', frase: 'Daniel, Apocalipse e a esperança', cor: 'noite' },
  { id: 'sabado', nome: 'Sábado e lei de Deus', frase: 'História e teologia do dia do Senhor', cor: 'ocre' },
  { id: 'historia', nome: 'História da igreja', frase: 'Reforma, pioneiros e movimento adventista', cor: 'castanho' },
  { id: 'biografias', nome: 'Biografias', frase: 'Vidas de fé, contadas de perto', cor: 'azeitona' },
  { id: 'missao', nome: 'Missão e ministério', frase: 'Evangelismo, África, pregação', cor: 'floresta' },
  { id: 'vida', nome: 'Vida cristã e família', frase: 'Oração, lar e devoção', cor: 'rosa' },
  { id: 'adoracao', nome: 'Adoração e música', frase: 'Hinos, culto e louvor', cor: 'violeta' },
  { id: 'educacao', nome: 'Educação', frase: 'Ensinar para a vida', cor: 'azul' },
  { id: 'saude', nome: 'Saúde', frase: 'Corpo são, temperança e alimentação', cor: 'verde' },
  { id: 'liberdade', nome: 'Liberdade religiosa', frase: 'Consciência, Igreja e Estado', cor: 'ardosia' },
];
const AREA = Object.fromEntries(AREAS.map((a) => [a.id, a]));
export const areaDe = (id) => AREA[id] || null;

export const LINGUAS = [
  { id: 'pt', nome: 'Português', curta: 'PT' },
  { id: 'es', nome: 'Espanhol', curta: 'ES' },
  { id: 'en', nome: 'Inglês', curta: 'EN' },
];
export const linguaDe = (id) => LINGUAS.find((l) => l.id === id) || LINGUAS[0];

export const ORDENS = [
  { id: '', nome: 'Recomendados' },
  { id: 'novos', nome: 'Novidades' },
  { id: 'gostos', nome: 'Mais gostados' },
  { id: 'lidos', nome: 'Mais lidos' },
  { id: 'titulo', nome: 'Título, A a Z' },
  { id: 'ano', nome: 'Ano, do mais novo' },
];

/**
 * Como se lê um livro dentro do site:
 * - `leitor`: o leitor da loja recebe o PDF do nosso bucket (`stored`) ou da casa que o oferece, quando ela deixa (CORS aberto);
 * - `copia`: tem licença para ser guardado; ao abrir, a loja guarda a sua cópia (POST /biblioteca/copiar) e lê-se daí;
 * - `arquivo`: o leitor próprio do Internet Archive, feito para ser posto noutras páginas;
 * - `moldura`: o PDF numa moldura, em computador; no telemóvel abre no leitor do aparelho;
 * - `fora`: a casa só deixa ler lá: abre-se noutro separador.
 */
export function modoDeLeitura(item) {
  if (!item) return 'fora';
  const url = String(item.external_url || '');
  if (item.stored || !url) return 'leitor';
  let u;
  try { u = new URL(url); } catch { return 'fora'; }
  const h = u.hostname;
  if (/(^|\.)egwwritings\.org$/.test(h) || h === 'sabbath-school-pdf.adventech.io') return 'leitor';
  if (item.license && CASAS_COM_LICENCA.includes(h)) return 'copia';
  if (h === 'archive.org') return 'arquivo';
  if (/(^|\.)centrowhite\.org\.br$/.test(h)) return 'moldura';
  return 'fora';
}
/** As mesmas casas de `COPY_HOSTS` (supabase/functions/app/library.ts; há um teste que as compara). */
export const CASAS_COM_LICENCA = [
  'www.aplib.org', 'revistas.unasp.edu.br', 'adventista.emnuvens.com.br', 'publicaciones.uap.edu.ar', 'revistas.upeu.edu.pe',
];
export const LICENCAS = {
  'dominio-publico': 'Domínio público', 'cc-by': 'CC BY', 'cc-by-sa': 'CC BY-SA', 'cc-by-nc': 'CC BY-NC', 'cc-by-nd': 'CC BY-ND',
  'cc-by-nc-sa': 'CC BY-NC-SA', 'cc-by-nc-nd': 'CC BY-NC-ND',
};
/** Lê-se nesta página, sem sair do site? */
export const leSeAqui = (item) => modoDeLeitura(item) !== 'fora';

/** `https://archive.org/download/<id>/<ficheiro>.pdf` → o endereço do leitor do Internet Archive. */
export function enderecoDoArquivo(url, pagina = 0) {
  const m = /^https:\/\/archive\.org\/download\/([A-Za-z0-9._-]+)\//.exec(String(url || ''));
  if (!m) return '';
  return `https://archive.org/embed/${m[1]}${pagina > 1 ? `#page/n${pagina - 1}/mode/1up` : ''}`;
}

/** «1892 · 184 páginas · 3,2 MB», só com o que se sabe. */
export function pormenores(item, tamanho = '') {
  return [
    item?.year || '',
    item?.edition || '',
    item?.pages ? `${item.pages} páginas` : '',
    tamanho,
  ].filter(Boolean).join(' · ');
}

/** Um livro em inglês ou espanhol diz a língua; em português não é preciso. */
export const etiquetaDaLingua = (item) => (item?.language && item.language !== 'pt' ? linguaDe(item.language).nome : '');

export const caminhoDoLivro = (item) => `/biblioteca/${encodeURIComponent(item.slug || item.library_slug || item.id)}`;
export const caminhoDoLeitor = (item) => `/ler/${encodeURIComponent(item.slug || item.download_id || item.id)}`;

/** Milhares com espaço: 5354 → «5 354» (o Intl do pt-AO não agrupa quatro algarismos). */
export const milhares = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** Os filtros da página, do endereço e para o endereço (o que está por omissão não aparece). */
export function lerFiltros(params) {
  const area = params.get('area') || '';
  const lingua = params.get('lingua') || '';
  const tipo = params.get('tipo') || '';
  const ordem = params.get('ordem') || '';
  return {
    area: AREA[area] ? area : '',
    lingua: LINGUAS.some((l) => l.id === lingua) ? lingua : '',
    tipo: ['livro', 'estudo'].includes(tipo) ? tipo : '',
    ordem: ORDENS.some((o) => o.id === ordem) ? ordem : '',
    estante: String(params.get('estante') || '').slice(0, 60),
    q: String(params.get('q') || '').slice(0, 120),
  };
}
export function escreverFiltros(f) {
  const p = new URLSearchParams();
  for (const k of ['area', 'lingua', 'tipo', 'ordem', 'estante', 'q']) if (f[k]) p.set(k, f[k]);
  return p;
}
export const temFiltros = (f) => !!(f.area || f.lingua || f.tipo || f.estante || f.q);

function falha(error) {
  if (!error) return;
  const e = new Error(error.message || 'Erro na Biblioteca.');
  e.code = error.code;
  throw e;
}

/** Uma página do catálogo: `{ livros, total }`. */
export async function listarLivros({ area = '', lingua = '', tipo = '', ordem = '', estante = '', q = '' } = {}, { desde = 0, limite = POR_PAGINA } = {}) {
  const { data, error } = await supabase.rpc('library_list', {
    p_area: area || null, p_language: lingua || null, p_kind: tipo || null, p_query: q || null,
    p_sort: ordem || null, p_offset: desde, p_limit: limite, p_shelf: estante || null,
  });
  falha(error);
  const livros = data || [];
  return { livros, total: Number(livros[0]?.total || 0) };
}

/** Um livro pelo endereço de leitura (ou pelo id), ou `null`. */
export async function abrirLivro(chave) {
  const { data, error } = await supabase.rpc('downloads_list', { p_book_id: null, p_key: String(chave || '') });
  falha(error);
  return (data || [])[0] || null;
}

let numeros = null;
/** Quantos livros há por área: `{ livros, estudos, linguas: {pt,es,en}, areas: { biblia: {total, pt, es, en} } }`. */
export async function contarAreas() {
  if (numeros) return numeros;
  const { data, error } = await supabase.rpc('library_areas');
  falha(error);
  const r = { livros: 0, estudos: 0, linguas: { pt: 0, es: 0, en: 0 }, areas: {} };
  for (const a of data || []) {
    const n = Number(a.books || 0) + Number(a.studies || 0);
    r.livros += Number(a.books || 0);
    r.estudos += Number(a.studies || 0);
    r.linguas[a.language] = (r.linguas[a.language] || 0) + n;
    const x = (r.areas[a.area] ||= { total: 0, pt: 0, es: 0, en: 0 });
    x.total += n;
    x[a.language] += n;
  }
  if (r.livros) numeros = r;
  return r;
}
export const esquecerNumeros = () => { numeros = null; };

/** Quantas publicações da Comunidade falam de cada um destes livros: `{ id: n }`. Falhar não impede ler. */
export async function conversasDosLivros(ids) {
  const lista = [...new Set((ids || []).filter(Boolean))].slice(0, 60);
  if (!lista.length) return {};
  try {
    const { data, error } = await supabase.rpc('library_talk', { p_ids: lista });
    if (error) return {};
    return Object.fromEntries((data || []).map((r) => [r.download_id, Number(r.posts)]));
  } catch {
    return {};
  }
}

/** Pede à loja que guarde a cópia de um estudo com licença. `true` se ficou (e já se lê daqui). */
export async function guardarCopia(id) {
  try {
    const res = await fetch(`${APP_API_URL}/biblioteca/copiar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
    return res.ok && (await res.json()).stored === true;
  } catch {
    return false;
  }
}

// ── Gostos, avaliações e descarga ────────────────────────────────────────────────

/** O que esta conta já marcou: `{ gosto, estrelas }`. */
export async function oMeuGosto(userId, id) {
  if (!userId) return { gosto: false, estrelas: 0 };
  const [g, a] = await Promise.all([
    supabase.from('library_likes').select('download_id').eq('user_id', userId).eq('download_id', id).maybeSingle(),
    supabase.from('library_ratings').select('stars').eq('user_id', userId).eq('download_id', id).maybeSingle(),
  ]);
  return { gosto: !!g.data, estrelas: Number(a.data?.stars || 0) };
}
export async function gostarDoLivro(userId, id, gosto) {
  const { error } = gosto
    ? await supabase.from('library_likes').upsert({ user_id: userId, download_id: id }, { onConflict: 'user_id,download_id', ignoreDuplicates: true })
    : await supabase.from('library_likes').delete().eq('user_id', userId).eq('download_id', id);
  falha(error);
}
/** Dá as estrelas (0 tira a avaliação). */
export async function avaliarLivro(userId, id, estrelas) {
  const { error } = estrelas
    ? await supabase.from('library_ratings').upsert({ user_id: userId, download_id: id, stars: estrelas }, { onConflict: 'user_id,download_id' })
    : await supabase.from('library_ratings').delete().eq('user_id', userId).eq('download_id', id);
  falha(error);
}

/** Pode descarregar? `{ allowed, rule, signed_in, books }`; `books`: os livros à venda que dão o acesso. */
export async function acessoADescarga() {
  const { data, error } = await supabase.rpc('library_access');
  falha(error);
  return data || { allowed: false, rule: 'compra', signed_in: false, books: [] };
}
/** Um livro oferecido por email (painel → Livro de oferta) descarrega-se sem mais nada. */
export async function ehOferta(id) {
  const { data } = await supabase.rpc('library_gifts');
  return Array.isArray(data) && data.includes(id);
}
/** Os livros da Biblioteca seguem a regra da descarga; os materiais de um produto e os comprados têm a sua. */
export const segueARegra = (item) => item?.access !== 'paid' && !item?.book_id;

// ── Partilhar ────────────────────────────────────────────────────────────────────

const siteDaqui = () => (typeof window !== 'undefined' ? window.location.origin : '');
export const ligacaoDoLivro = (item, site = siteDaqui()) => `${site}${caminhoDoLivro(item)}`;
/** O texto da partilha: o livro, o autor e a ligação da livraria. */
export function textoDaPartilha(item, site = siteDaqui()) {
  return [`*${item.title}*${item.author ? `, de ${item.author}` : ''}`, 'Leia na Biblioteca da Livraria Adventista:', ligacaoDoLivro(item, site)].join('\n');
}
export const partilhaWhatsApp = (item, site) => `https://wa.me/?text=${encodeURIComponent(textoDaPartilha(item, site))}`;
