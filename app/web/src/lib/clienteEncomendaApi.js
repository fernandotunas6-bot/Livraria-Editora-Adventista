// O cliente ajusta a sua encomenda e troca um livro (migração 20261202200000_cliente_ajusta_a_encomenda.sql). As regras
// e as permissões (só o dono da encomenda) estão na base de dados; aqui só se chama.
import { supabase } from '@/lib/supabaseClient';

const falhou = (error, recurso) => {
  if (error) throw new Error(error.message || recurso);
};

/** Muda o modo de pagamento e/ou os dados da entrega. Devolve { mudou: [...] }. */
export async function ajustarEncomenda(orderId, dados) {
  const { data, error } = await supabase.rpc('encomenda_cliente_ajustar', { p_order_id: orderId, p_dados: dados });
  falhou(error, 'Não foi possível guardar as alterações.');
  return data || { mudou: [] };
}

/** Até 12 livros da mesma categoria, à venda e com stock, com a diferença do preço. */
export async function sugestoesDeTroca(orderId, bookId) {
  const { data, error } = await supabase.rpc('encomenda_sugestoes_troca', { p_order_id: orderId, p_book_id: bookId });
  falhou(error, 'Não foi possível procurar livros parecidos.');
  return data || [];
}

/** Troca um livro da encomenda por outro da mesma categoria. Devolve { total, diferenca, titulo }. */
export async function trocarLivro(orderId, livroAntigo, livroNovo) {
  const { data, error } = await supabase.rpc('encomenda_cliente_trocar', { p_order_id: orderId, p_book_antigo: livroAntigo, p_book_novo: livroNovo });
  falhou(error, 'Não foi possível trocar o livro.');
  return data || {};
}

/** Os municípios de uma província (a morada muda dentro da mesma província). */
export async function municipiosDaProvincia(provinceId) {
  if (!provinceId) return [];
  const { data } = await supabase.from('angola_municipalities').select('id, name').eq('province', provinceId).order('sort_order').order('name');
  return data || [];
}
