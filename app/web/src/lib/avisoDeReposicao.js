// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * «Avise-me quando chegar» (migração 20261129120000_avise_me_quando_chegar): quem tem conta pede o aviso de um produto
 * esgotado; quando o stock volta, recebe-o no sino da conta, por email e por push, uma vez.
 */
import { supabase } from '@/lib/supabaseClient';

const semFuncao = (e) => e?.code === 'PGRST202' || e?.code === 'PGRST205' || e?.code === '42P01';

/** Os produtos de que a pessoa com sessão espera aviso, do mais recente para o mais antigo; null sem a migração. */
export async function avisosPendentes() {
  const { data, error } = await supabase.from('avisos_de_reposicao')
    .select('book_id').is('avisado_em', null).order('criado', { ascending: false }).limit(100);
  if (error) return semFuncao(error) ? null : [];
  return (data || []).map((r) => r.book_id);
}

/** Pede o aviso: 'pedido', ou 'disponivel' se o produto já voltou a estar à venda. */
export async function pedirAviso(bookId) {
  const { data, error } = await supabase.rpc('aviso_de_reposicao_pedir', { p_book_id: bookId });
  if (error) throw new Error(error.message || 'Não foi possível pedir o aviso.');
  return data;
}

export async function cancelarAviso(bookId) {
  const { error } = await supabase.rpc('aviso_de_reposicao_cancelar', { p_book_id: bookId });
  if (error) throw new Error(error.message || 'Não foi possível cancelar o aviso.');
}

/** Para a equipa: Map produto → { pessoas, desde }. Sem permissão ou sem a migração, um Map vazio. */
export async function pessoasAEspera() {
  const { data, error } = await supabase.rpc('avisos_de_reposicao_resumo');
  if (error) return new Map();
  return new Map((data || []).map((r) => [r.book_id, { pessoas: Number(r.pessoas) || 0, desde: r.desde }]));
}

/** «1 pessoa à espera», «3 pessoas à espera». */
export const textoAEspera = (n) => (n === 1 ? '1 pessoa à espera' : `${n} pessoas à espera`);
