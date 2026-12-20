// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * A publicidade da livraria (migração 20261130150000): o que o site lê (`anuncios_publicos`, uma só chamada para
 * todos os espaços da página, guardada 5 minutos) e o que o painel grava (a tabela `anuncios`, com o RLS de
 * «Marketing»).
 */
import { mediaUrl, supabase } from '@/lib/supabaseClient';
import { nomeDaFotografia, reduzirFotografia, reduzirImagem } from '@/lib/fotografia';

const VALE_MS = 5 * 60 * 1000;
let cache = { ate: 0, pedido: null, lista: [] };

/** Os anúncios em vigor, com o livro e o colportor de agora. Nunca lança: sem rede, sem anúncios. */
export function anunciosPublicos() {
  if (cache.pedido) return cache.pedido;
  if (Date.now() < cache.ate) return Promise.resolve(cache.lista);
  cache.pedido = Promise.resolve()
    .then(() => supabase.rpc('anuncios_publicos'))
    .then(({ data, error }) => (error || !Array.isArray(data) ? [] : data))
    .catch(() => [])
    .then((lista) => {
      cache = { ate: Date.now() + VALE_MS, pedido: null, lista };
      return lista;
    });
  return cache.pedido;
}

/** Para os testes, e depois de gravar no painel: a próxima leitura vai à base. */
export function esquecerAnuncios() {
  cache = { ate: 0, pedido: null, lista: [] };
}

/** Um clique num anúncio. Não espera nem falha: a página segue já para o destino. */
export function registarClique(id) {
  if (!id) return;
  Promise.resolve()
    .then(() => supabase.rpc('anuncio_clique', { p_id: id }))
    .catch(() => {});
}

// --- O painel ----------------------------------------------------------------------------------------------------

const COLUNAS = 'id, nome, modelo, estilo, conteudo, posicoes, prioridade, inicio, fim, activo, cliques, criado, actualizado';

export async function listarAnuncios() {
  const { data, error } = await supabase.from('anuncios').select(COLUNAS).order('activo', { ascending: false })
    .order('prioridade', { ascending: false }).order('actualizado', { ascending: false });
  if (error) throw new Error(erroDosAnuncios(error));
  return data || [];
}

/** Grava (cria, ou altera com `id`) e devolve o anúncio gravado. */
export async function gravarAnuncio(a) {
  const linha = {
    nome: String(a.nome || '').trim(),
    modelo: a.modelo,
    estilo: a.estilo,
    conteudo: limparConteudo(a.conteudo),
    posicoes: a.posicoes || [],
    prioridade: Math.max(-100, Math.min(100, Math.round(Number(a.prioridade) || 0))),
    inicio: a.inicio || null,
    fim: a.fim || null,
    activo: a.activo !== false,
  };
  const pedido = a.id
    ? supabase.from('anuncios').update(linha).eq('id', a.id).select(COLUNAS).single()
    : supabase.from('anuncios').insert(linha).select(COLUNAS).single();
  const { data, error } = await pedido;
  if (error) throw new Error(erroDosAnuncios(error));
  esquecerAnuncios();
  return data;
}

export async function apagarAnuncio(id) {
  const { error } = await supabase.from('anuncios').delete().eq('id', id);
  if (error) throw new Error(erroDosAnuncios(error));
  esquecerAnuncios();
}

/** Os campos vazios saem, e os dados de agora (o livro e o colportor) não se gravam: vêm da base na leitura. */
export function limparConteudo(conteudo) {
  const c = { ...(conteudo || {}) };
  delete c.livro;
  delete c.colportor;
  for (const [k, v] of Object.entries(c)) {
    if (v === '' || v == null) delete c[k];
    else if (typeof v === 'string') c[k] = v.trim();
  }
  return c;
}

/**
 * Carrega uma imagem de um anúncio para media/anuncios/<pasta>/. O rosto corta-se em 3:4, como as fotografias tipo
 * passe; as outras reduzem-se sem cortar. Devolve o endereço público.
 */
export async function carregarImagemAnuncio(pasta, ficheiro, { rosto = false } = {}) {
  const blob = rosto ? await reduzirFotografia(ficheiro, { maxAltura: 1000 }) : await reduzirImagem(ficheiro, { maxLado: 1600 });
  const nome = nomeDaFotografia();
  const { error } = await supabase.storage.from('media').upload(`anuncios/${pasta}/${nome}`, blob, {
    contentType: 'image/jpeg', cacheControl: '31536000', upsert: false,
  });
  if (error) {
    throw new Error(/row-level security|not authorized|unauthorized|403/i.test(error.message || '')
      ? 'Sem permissão para carregar imagens da publicidade.'
      : 'Não foi possível carregar a imagem. Verifique a ligação e tente outra vez.');
  }
  return mediaUrl('anuncios', pasta, nome);
}

/** Os livros à venda cujo título ou autor tem o texto (no máximo 8), para o modelo «Livro em destaque». */
export async function procurarLivros(texto) {
  const t = String(texto || '').trim().replace(/[%_,()]/g, ' ');
  let q = supabase.from('stock_books').select('id, title, author, cover, cover_image, price, sale_price').eq('active', true);
  if (t) q = q.or(`title.ilike.%${t}%,author.ilike.%${t}%`);
  const { data, error } = await q.order('featured', { ascending: false }).order('title').limit(8);
  if (error) throw new Error(erroDosAnuncios(error));
  return data || [];
}

/**
 * Os colportores activos que autorizaram a fotografia na publicidade (a equipa marca-o na ficha), para o modelo
 * «Rosto». Só para quem também gere a colportagem; os outros carregam uma fotografia.
 */
export async function colportoresParaPublicidade() {
  const { data, error } = await supabase.from('colporteurs').select('id, full_name, photo, province_id')
    .eq('status', 'activo').eq('photo_ads', true).neq('photo', '').order('full_name');
  if (error) return [];
  return data || [];
}

export function erroDosAnuncios(error) {
  const msg = String(error?.message || error || '');
  if (/anuncios|anuncio_/.test(msg) && (error?.code === 'PGRST202' || error?.code === 'PGRST205' || /could not find/i.test(msg))) {
    return 'A publicidade ainda não está instalada na base de dados (falta a migração 20261130150000).';
  }
  if (/row-level security|permission denied/i.test(msg)) return 'Sem permissão para a publicidade (precisa de «Marketing»).';
  if (/anuncios_datas_check/.test(msg)) return 'O fim tem de ser depois do início.';
  if (/anuncios_.*_check/.test(msg)) return 'Há um campo com um valor que não serve. Confira o modelo, o estilo e os espaços.';
  return msg || 'Não foi possível gravar.';
}
